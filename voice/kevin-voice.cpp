// kevinGPT voice engine. A small front for the VoxCPM2 runtime in llama.cpp-omni.
// kevin-voice --gpu                                             says which graphics card it would use
// kevin-voice <base.gguf> <acoustic.gguf> <voice file> [--cpu]
// stdin:  one line per request:  seed <tab> text
// stdout: "READY <gpu|cpu> <name>\n" once, then for each request "WAV <samples> <rate>\n" + 16-bit sound, or "ERR <why>\n"
#include "voxcpm2_runtime.h"
#include "ggml-backend.h"
#include "llama.h"
#include "log.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iostream>
#include <string>
#include <thread>
#include <vector>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

struct VoiceFile {
    int32_t nr = 0, nq = 0, p = 0, d = 0, nt = 0;
    std::string text;
    std::vector<float> ref, prompt;

    bool load(const char * path) {
        std::ifstream f(path, std::ios::binary);
        char m[8] = {};
        f.read(m, 8);
        if (!f || std::memcmp(m, "KVOICE1", 8) != 0) return false;
        for (int32_t * v : { &nr, &nq, &p, &d, &nt }) f.read(reinterpret_cast<char *>(v), 4);
        if (!f || nr < 1 || nq < 1 || p < 1 || d < 1 || nt < 1 || nr > 4000 || nq > 4000 || p > 64 || d > 4096 || nt > 20000) return false;
        text.resize(nt);
        ref.resize(size_t(nr) * p * d);
        prompt.resize(size_t(nq) * p * d);
        f.read(&text[0], nt);
        f.read(reinterpret_cast<char *>(ref.data()), std::streamsize(ref.size() * 4));
        f.read(reinterpret_cast<char *>(prompt.data()), std::streamsize(prompt.size() * 4));
        return bool(f);
    }
};

static const int32_t AUDIO_START = 101, REF_START = 103, REF_END = 104;

// the clip goes in twice: once as "this is who is talking", once as "this is what he was just saying"
static VoxCPM2PrefillInputs lay_out(const VoiceFile & v, const std::vector<int32_t> & text) {
    VoxCPM2PrefillInputs in;
    const size_t         st  = size_t(v.p) * v.d;
    auto word = [&](int32_t id) {
        in.token_ids.push_back(id); in.text_mask.push_back(1); in.feat_mask.push_back(0);
        in.audio_feat.insert(in.audio_feat.end(), st, 0.0f);
    };
    auto sound = [&](const std::vector<float> & f, int n) {
        for (int i = 0; i < n; ++i) { in.token_ids.push_back(0); in.text_mask.push_back(0); in.feat_mask.push_back(1); }
        in.audio_feat.insert(in.audio_feat.end(), f.begin(), f.end());
    };
    word(REF_START); sound(v.ref, v.nr); word(REF_END);
    for (int32_t id : text) word(id);
    word(AUDIO_START);
    sound(v.prompt, v.nq);
    return in;
}

static bool say(VoxCPM2Runtime & rt, const VoiceFile & v, const std::string & line, uint32_t seed, std::vector<float> & out, std::string & why) {
    const std::string target = " " + line;
    const auto joined = rt.tokenize_text(v.text + target, false, true);
    const int  n      = int(rt.tokenize_text(target, false, true).size());
    if (joined.empty() || n < 1) { why = "no words"; return false; }
    const auto in = lay_out(v, joined);
    VoxCPM2GenerateParams g;
    g.max_steps = std::min(n * 6 + 10, 700);
    const size_t st = size_t(v.p) * v.d;
    const int    lead = std::min(3, int(v.nq));
    for (int turn = 0; turn < 3; ++turn) {
        g.seed = seed + uint32_t(turn) * 7919u;
        if (!rt.prefill(in)) { why = rt.last_error(); return false; }
        // same noise recipe as the original: one normal draw per number, seeded per line
        std::mt19937 rng(g.seed); std::normal_distribution<float> nd(0.0f, 1.0f); std::vector<float> z(st);
        int made = 0;
        for (; made < g.max_steps;) {
            for (float & q : z) q = nd(rng);
            auto r = rt.decode_step(z, g);
            if (r.latent_patch.empty()) { why = rt.last_error().empty() ? "stopped early" : rt.last_error(); return false; }
            ++made;
            if (std::getenv("KV_VERBOSE")) std::fprintf(stderr, "step %d at %.1fs\n", made, double(ggml_time_ms()) / 1000);
            if (made - 1 > g.min_steps && r.should_stop) break;
        }
        if (made >= n * 6 && turn < 2) continue;   // he got lost in the sentence. try again
        // a bit of the clip leads in, so the first word doesn't start from nothing. it's cut off again below
        std::vector<std::vector<float>> pre;
        for (int i = v.nq - lead; i < v.nq; ++i) pre.emplace_back(v.prompt.begin() + std::ptrdiff_t(i * st), v.prompt.begin() + std::ptrdiff_t((i + 1) * st));
        // one bite at a time: same sound, a fraction of the memory
        pre.insert(pre.end(), rt.output_pool.begin(), rt.output_pool.end());
        out.clear();
        if (!rt.audio_vae.stream_begin()) { why = "sound decoder"; return false; }
        for (size_t i = 0; i < pre.size(); ++i) {
            auto c = rt.decode_patch_streaming(pre[i], 48000);
            if (c.empty()) { rt.audio_vae.stream_end(); why = rt.last_error(); return false; }
            if (int(i) >= lead) out.insert(out.end(), c.begin(), c.end());
        }
        rt.audio_vae.stream_end();
        for (float q : out) if (!std::isfinite(q)) { why = "bad numbers"; return false; }
        return true;
    }
    return false;
}

static void quiet(ggml_log_level l, const char * t, void *) { if (l == GGML_LOG_LEVEL_ERROR) std::fputs(t, stderr); }

int main(int argc, char ** argv) {
    if (argc == 2 && !std::strcmp(argv[1], "--gpu")) {
        ggml_log_set(quiet, nullptr); ggml_backend_load_all();
        for (auto want : { GGML_BACKEND_DEVICE_TYPE_GPU, GGML_BACKEND_DEVICE_TYPE_IGPU })
            for (size_t i = 0; i < ggml_backend_dev_count(); ++i) {
                auto * d = ggml_backend_dev_get(i);
                if (ggml_backend_dev_type(d) != want) continue;
                size_t left = 0, all = 0; ggml_backend_dev_memory(d, &left, &all);
                std::printf("GPU %zu %s %s\n", all >> 20, want == GGML_BACKEND_DEVICE_TYPE_GPU ? "own" : "shared", ggml_backend_dev_description(d)); std::fflush(stdout); std::_Exit(0);
            }
        std::printf("NONE\n"); std::fflush(stdout); std::_Exit(0);
    }
    if (argc < 4) { std::fprintf(stderr, "kevin-voice <base.gguf> <acoustic.gguf> <voice file> [--cpu]\n"); return 2; }
#ifdef _WIN32
    _setmode(_fileno(stdout), _O_BINARY); _setmode(_fileno(stdin), _O_BINARY);
#endif
    ggml_time_init();
    if (!std::getenv("KV_VERBOSE")) { llama_log_set(quiet, nullptr); ggml_log_set(quiet, nullptr); common_log_pause(common_log_main()); }
    VoiceFile v;
    if (!v.load(argv[3])) { std::printf("ERR voice file\n"); std::fflush(stdout); std::_Exit(1); }
    const bool cpu = argc > 4 && !std::strcmp(argv[4], "--cpu");
    VoxCPM2Runtime rt;
    if (!rt.init(argv[1], argv[2], cpu ? 0 : -1, !cpu)) { std::printf("ERR %s\n", rt.last_error().c_str()); std::fflush(stdout); std::_Exit(1); }
    rt.set_n_threads(int(std::max(1u, std::min(8u, std::thread::hardware_concurrency()))));   // more than the computer has makes them fight over it
    if (rt.feat_dim() != v.d || rt.patch_size() != v.p) { std::printf("ERR voice file does not fit the model\n"); std::fflush(stdout); std::_Exit(1); }
    const char * name = "cpu"; const char * kind = "cpu";
    if (!cpu)
        for (size_t i = 0; i < ggml_backend_dev_count(); ++i) {
            auto * d = ggml_backend_dev_get(i); auto t = ggml_backend_dev_type(d);
            if (t == GGML_BACKEND_DEVICE_TYPE_GPU || t == GGML_BACKEND_DEVICE_TYPE_IGPU) { name = ggml_backend_dev_description(d); kind = "gpu"; break; }
        }
    std::printf("READY %s %s\n", kind, name); std::fflush(stdout);
    std::string line;
    while (std::getline(std::cin, line)) {
        while (!line.empty() && (line.back() == '\r' || line.back() == ' ')) line.pop_back();
        const size_t tab = line.find('\t');
        if (tab == std::string::npos || tab + 1 >= line.size()) { std::printf("ERR empty\n"); std::fflush(stdout); continue; }
        std::vector<float> x; std::string why = "could not say it";
        if (!say(rt, v, line.substr(tab + 1), uint32_t(std::strtoul(line.c_str(), nullptr, 10)), x, why)) { std::printf("ERR %s\n", why.c_str()); std::fflush(stdout); continue; }
        std::vector<int16_t> o(x.size());
        for (size_t i = 0; i < x.size(); ++i) o[i] = int16_t(std::max(-1.0f, std::min(1.0f, x[i])) * 32767.0f);
        std::printf("WAV %zu %d\n", o.size(), 48000);
        std::fwrite(o.data(), 2, o.size(), stdout); std::fflush(stdout);
    }
    std::_Exit(0);
}
