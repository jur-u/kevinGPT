"""Builds kevin-voice, the small program that makes Kevin's real voice on a graphics card (Vulkan on Windows, Metal on Mac).
It takes one exact version of llama.cpp-omni (MIT), makes a few small fixes, and compiles it with kevin-voice.cpp on top.
You need git, CMake and a C++ compiler, and on Windows also the Vulkan SDK. The result goes to engine/."""
import os, shutil, subprocess as S, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
URL, VERSION = 'https://github.com/tc-mb/llama.cpp-omni.git', '6d905c5f894c01188be50c3c6d0eefb28c2cb73c'
WORK = os.environ.get('KV_WORK') or os.path.join(ROOT, 'build-voice'); SRC = os.path.join(WORK, 'src'); V = os.path.join(SRC, 'tools', 'omni', 'voxcpm2')
def run(*a, **k): print('+', *a, flush=True); S.run(a, check=True, **k)
def fix(path, *pairs):
    with open(path, encoding='utf-8', newline='') as f: s = f.read().replace('\r\n', '\n')
    for old, new, times in pairs:
        if s.count(old) != times: sys.exit('the engine changed, look at ' + path + ': ' + old[:60])
        s = s.replace(old, new)
    with open(path, 'w', encoding='utf-8', newline='\n') as f: f.write(s)

if not os.path.isdir(os.path.join(SRC, '.git')):
    os.makedirs(SRC, exist_ok=True); run('git', 'init', '-q', SRC); run('git', '-C', SRC, 'remote', 'add', 'origin', URL)
    run('git', '-C', SRC, 'config', 'core.longpaths', 'true')
run('git', '-C', SRC, 'fetch', '-q', '--depth', '1', 'origin', VERSION); run('git', '-C', SRC, 'checkout', '-q', '-f', VERSION)

# 1. some compilers don't accept this line twice under two names, and Windows needs to be told what text is
fix(os.path.join(SRC, 'src', 'llama-model-loader.cpp'), ('    template bool llama_model_loader::get_key_or_arr<std::array<uint32_t, 512>>(enum llm_kv kid, std::array<uint32_t, 512> & result, uint32_t n, bool required);\n', '', 1))
fix(os.path.join(SRC, 'src', 'llama-mmap.h'), ('#pragma once\n', '#pragma once\n\n#include <string>\n', 1))
# 2. his lines are short, so it doesn't need room for half an hour of talking
fix(os.path.join(V, 'voxcpm2_llm.cpp'), ('= 32768;', '= 4096;', 1))
# 3. reuse memory between steps instead of keeping everything: 2 GB less at the start of every line
fix(os.path.join(V, 'voxcpm2_runtime.cpp'), ('config.max_length     = 32768;', 'config.max_length     = 4096;', 1),
    ('BackendBufferGuard buffer(ggml_backend_alloc_ctx_tensors(ctx, backend));', 'GraphMemGuard buffer(backend, graph);', 7),
    ('struct BackendBufferGuard {', '''struct GraphMemGuard {
    ggml_gallocr_t buffer = nullptr;
    GraphMemGuard(ggml_backend_t b, ggml_cgraph * g) {
        buffer = ggml_gallocr_new(ggml_backend_get_default_buffer_type(b));
        if (buffer && !ggml_gallocr_alloc_graph(buffer, g)) { ggml_gallocr_free(buffer); buffer = nullptr; }
    }
    ~GraphMemGuard() { if (buffer) ggml_gallocr_free(buffer); }
};

struct BackendBufferGuard {''', 1))
# 4. let kevin-voice.cpp turn the result into sound one bite at a time
fix(os.path.join(V, 'voxcpm2_runtime.h'), ('  private:\n    ggml_backend_t ', '  public:\n    ggml_backend_t ', 1))
shutil.copy(os.path.join(HERE, 'kevin-voice.cpp'), os.path.join(V, 'voxcpm2_cli.cpp'))

win, mac = sys.platform == 'win32', sys.platform == 'darwin'
flags = ['-DCMAKE_BUILD_TYPE=Release', '-DBUILD_SHARED_LIBS=OFF', '-DLLAMA_BUILD_TESTS=OFF', '-DLLAMA_BUILD_EXAMPLES=OFF', '-DLLAMA_BUILD_SERVER=OFF', '-DLLAMA_CURL=OFF', '-DLLAMA_OPENSSL=OFF', '-DGGML_NATIVE=OFF', '-DGGML_OPENMP=OFF']
if win: flags += ['-DGGML_VULKAN=ON', '-DCMAKE_MSVC_RUNTIME_LIBRARY=MultiThreaded', '-DCMAKE_POLICY_DEFAULT_CMP0091=NEW']
if mac: flags += ['-DGGML_METAL=ON', '-DGGML_METAL_EMBED_LIBRARY=ON', '-DCMAKE_OSX_DEPLOYMENT_TARGET=14.0', '-DCMAKE_OSX_ARCHITECTURES=arm64']
B = os.path.join(WORK, 'b')
run('cmake', '-S', SRC, '-B', B, *flags)
run('cmake', '--build', B, '--config', 'Release', '--target', 'voxcpm2-cli', '--parallel', str(os.cpu_count() or 2))
name = 'voxcpm2-cli.exe' if win else 'voxcpm2-cli'
made = next(p for p in (os.path.join(B, 'bin', 'Release', name), os.path.join(B, 'bin', name)) if os.path.exists(p))
out = os.path.join(ROOT, 'engine'); shutil.rmtree(out, ignore_errors=True); os.makedirs(out)
shutil.copy(made, os.path.join(out, 'kevin-voice.exe' if win else 'kevin-voice'))
with open(os.path.join(SRC, 'LICENSE'), 'rb') as f, open(os.path.join(out, 'LICENSE-engine.txt'), 'wb') as g: g.write(f.read())
print('engine ready')
