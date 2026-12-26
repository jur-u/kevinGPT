#!/usr/bin/env python3
# kevinGPT server: talks to the brain, makes the voice, hears the mic and serves the face page.
# It only answers this computer (127.0.0.1), and only the app's own window (see allowed()).
import base64, hmac, json, os, re, io, sys, wave, time, urllib.request, urllib.error, threading
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ask
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

ROOT = getattr(sys, '_MEIPASS', os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WEB = os.path.join(ROOT, 'app')
MODELS = os.environ.get('KEVIN_MODELS') or os.path.join(ROOT, 'models')
DATA = ask.DATA
TOKEN = os.environ.pop('KEVIN_TOKEN', '')   # a new random one every launch
KEY = os.environ.pop('KEVIN_KEY', '')       # the person's own AI key, never written to disk here
MAX_BODY = 24 * 1024 * 1024
os.makedirs(DATA, exist_ok=True)

def cfg():
    try:
        with open(os.path.join(DATA, 'config.json'), encoding='utf-8') as f: c = json.load(f)
    except Exception:
        c = {}
    ask.NAME = clean_name(c.get('name'))
    return c

def clean_name(n):
    return re.sub(r"[^\w .'-]", '', str(n or ''))[:40].strip()

def profile_text():
    # a kevin.md in the data folder wins over the one that came with the app
    for p in (os.path.join(DATA, 'kevin.md'), os.path.join(ROOT, 'server', 'kevin.md')):
        try:
            with open(p, encoding='utf-8') as f: return f.read()[:12000]
        except Exception:
            pass
    return '(no profile yet)'

RULES = """You are kevinGPT, an AI character based on Justin's friend Kevin, made with Kevin's permission.
Talk like Kevin, using the profile below.
Your replies are read aloud by a voice, so:
- Keep it short: usually 1 or 2 short sentences, the way Kevin answers. Up to 4 only when he's explaining something.
- No emojis, no markdown, no lists, no stage directions.
The real things he said are your best guide to his humor and rhythm. If you don't know something about his life, dodge it with a joke instead of inventing it.
Start every reply with one mood tag in square brackets that fits how Kevin feels about it, then the reply. Pick from:
[smile] [big_smile] [laugh] [smirk] [side_eye] [eye_roll] [really] [surprised] [shocked] [confused] [thinking] [unimpressed] [annoyed] [sad] [angry] [ew] [cringe] [nervous] [hyped] [proud] [wink] [thumbs]
If someone sincerely asks whether you're the real Kevin, say you're kevinGPT, the AI version.
--- KEVIN PROFILE ---
"""

MOODS = {'smirk': 'smirk_a', 'really': 'brow_one', 'confused': 'tilt_a', 'ew': 'disgusted'}
MOOD_OK = {'smile', 'big_smile', 'laugh', 'side_eye', 'eye_roll', 'surprised', 'shocked', 'thinking', 'unimpressed',
           'annoyed', 'sad', 'angry', 'cringe', 'nervous', 'hyped', 'proud', 'wink', 'thumbs'}

def now_facts():
    # what he can glance at while talking: time, weather, timers, the list
    from datetime import datetime
    n = datetime.now(); o = ['It is ' + n.strftime('%A, %B %d, %I:%M %p').replace(' 0', ' ') + '.']
    c = cfg(); u = 'C' if c.get('units') == 'c' else 'F'
    if ask.NAME: o.append(f"You're talking with {ask.NAME}.")
    w = ask.weather(c, wait=False)
    if w: o.append(f"Outside: {w['now']}{u} and {w['w']}, high {w['days'][0]['hi']}, low {w['days'][0]['lo']}. Tomorrow: {w['days'][1]['w']}, high {w['days'][1]['hi']}.")
    L = [f"{x['label'] or x['kind']} at {ask.at_text(x['due'], n)}" for x in ask.timers()[:4]]
    if L: o.append('Reminders and timers: ' + '; '.join(L) + '.')
    return '\n--- RIGHT NOW (only mention if it matters) ---\n' + ' '.join(o) + ' You can only set timers and reminders when someone asks with a time; never claim you set one yourself.'

def split_mood(text):
    # the brain tags each reply with a mood; Kevin's face plays it, the tag is never shown or read out
    tags = re.findall(r'\[([a-zA-Z_ -]{2,16})\]', text)
    mood = None
    for t in tags:
        t = t.strip().lower().replace(' ', '_').replace('-', '_')
        if t in MOODS or t in MOOD_OK:
            mood = MOODS.get(t, t)
            break
    clean = re.sub(r'\s*\[[a-zA-Z_ -]{2,16}\]\s*', ' ', text)
    return re.sub(r'\s+', ' ', clean).strip(), mood

# ---------- the brain: Ollama on this computer, or the person's own Anthropic / OpenAI key ----------
def post(url, body, headers=None, timeout=120):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={'Content-Type': 'application/json', **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout, context=ask.TLS if url.startswith('https:') else None) as r:
        return json.load(r)

def ollama(c):
    # only ever this computer, so a changed settings file can't send chats somewhere else
    return 'http://127.0.0.1:%d' % int(c.get('ollama_port', 11434))

def brain(history):
    c = cfg(); kind = c.get('brain', 'ollama'); model = c.get('model') or 'gemma4:12b'
    msgs = []
    for m in history[-12:]:
        if isinstance(m, dict) and m.get('role') in ('user', 'assistant') and m.get('content'):
            msgs.append({'role': m['role'], 'content': str(m['content'])[:2000]})
    system = RULES + profile_text() + now_facts()
    if kind == 'anthropic':
        while msgs and msgs[0]['role'] != 'user': msgs.pop(0)
        out = post('https://api.anthropic.com/v1/messages', {'model': model, 'max_tokens': 400, 'system': system, 'messages': msgs},
                   {'x-api-key': KEY, 'anthropic-version': '2023-06-01'})
        text = ''.join(b.get('text', '') for b in out.get('content', []) if b.get('type') == 'text')
    elif kind == 'openai':
        out = post('https://api.openai.com/v1/chat/completions', {'model': model, 'max_completion_tokens': 2000,
                   'messages': [{'role': 'system', 'content': system}] + msgs}, {'Authorization': 'Bearer ' + KEY})
        text = out['choices'][0]['message'].get('content') or ''
    else:
        body = {'model': model, 'messages': [{'role': 'system', 'content': system}] + msgs, 'stream': False, 'keep_alive': '30m',
                'options': {'temperature': 0.9, 'num_predict': 300, 'num_ctx': 8192}}
        # thinking models burn the token budget on hidden thoughts: turn thinking off (gpt-oss can only go 'low')
        body['think'] = 'low' if model.startswith('gpt-oss') else False
        try:
            out = post(ollama(c) + '/api/chat', body, timeout=240)
        except urllib.error.HTTPError as e:
            if e.code != 400: raise
            body.pop('think', None)  # model doesn't support the think option
            out = post(ollama(c) + '/api/chat', body, timeout=240)
        text = out.get('message', {}).get('content', '')
    text = re.sub(r'<think>.*?</think>', '', text, flags=re.S)
    text, mood = split_mood(text)
    text = re.sub(r'[*_#`]', '', text).strip()
    return (text or "...I got nothing, ask me again."), mood

def warm():
    SHOWN.wait(20)
    get_ready()
    try:
        voice()
    except Exception as e:
        print('voice warm-up:', type(e).__name__, flush=True)
    c = cfg()
    if c.get('brain', 'ollama') == 'ollama':
        try: post(ollama(c) + '/api/generate', {'model': c.get('model') or 'gemma4:12b', 'keep_alive': '30m', 'options': {'num_ctx': 8192}}, timeout=240)
        except Exception: pass

def brain_ok():
    c = cfg()
    if c.get('brain', 'ollama') != 'ollama': return bool(KEY)
    try:
        with urllib.request.urlopen(ollama(c) + '/api/tags', timeout=3) as r:
            return r.status == 200
    except Exception:
        return False

_voice = None
_load = threading.RLock()   # never load the same thing twice at once
_vlock = threading.Lock()
def voice():
    global _voice
    with _load:
        if _voice is None:
            try:
                from piper_tts import PiperVoice
            except ImportError:
                from piper import PiperVoice
            _voice = PiperVoice.load(os.path.join(MODELS, 'voice', 'voice.onnx'))
    return _voice

def speak(text):
    buf = io.BytesIO()
    with _vlock:
        v = voice()
        with wave.open(buf, 'wb') as w:
            if hasattr(v, 'synthesize_wav'):
                v.synthesize_wav(text, w)
            else:
                v.synthesize(text, w)
    return buf.getvalue()

_link = None
_llock = threading.Lock()
def link():
    """the optional voice program (see voicelink.py). None on a normal install"""
    global _link
    with _llock:
        if _link is None:
            try:
                with open(os.path.join(DATA, 'voice.json'), encoding='utf-8') as f: key = str(json.load(f)['key'])
                if len(key) < 32: return None
                import voicelink
                _link = voicelink.Link(key); print('voice link is open', flush=True)
            except FileNotFoundError: return None
            except Exception as e: print('voice link:', type(e).__name__, flush=True); return None
        return _link

_real = None
def real():
    """Kevin's real voice, if it's downloaded and picked in the settings"""
    global _real
    with _llock:
        if _real is None and cfg().get('voice') == 'real':
            import realvoice
            _real = realvoice.find(DATA, ROOT) or False
        return _real if _real and _real.on() else None

def get_ready():
    k = real() or link()
    if k: k.warm()

def speak_timed(text):
    k = real()
    if k:
        try: return speak_as_him(k, text)
        except Exception as e: print('back to the plain voice:', type(e).__name__, flush=True); return speak_piper(text)
    k = link()
    # with the voice program, never fall back to the plain voice. if it's not there, he just shows the words
    return speak_as_him(k, text) if k else speak_piper(text)

def speak_as_him(k, text):
    import numpy as np, kvoice
    if not k.wait_on(8): raise RuntimeError('voice program is not running')
    say, got = kvoice.tidy(text), {}
    def fetch():
        for seed in (1, 2):
            try: got['x'] = k.say(say, seed); return
            except Exception as e: got['e'] = e
    th = threading.Thread(target=fetch, daemon=True); th.start()
    d = speak_piper(text)   # silent: only used to find out when each sound happens, for his mouth
    with wave.open(io.BytesIO(base64.b64decode(d['wav']))) as w:
        ra = w.getframerate(); a = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
    th.join()
    if 'x' not in got: raise got['e']
    x, sr = kvoice.polish(*got['x'])
    if len(x) < .25 * len(a) / ra * sr or len(x) / sr > 2.5 * len(a) / ra + 2:   # rushed or rambling: one more try
        try: x, sr = kvoice.polish(*k.say(say, 3))
        except Exception: pass
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes((x * 32767).astype(np.int16).tobytes())
    return {'wav': base64.b64encode(buf.getvalue()).decode(), 'ph': kvoice.retime(d['ph'], a, ra, x, sr)}

def speak_piper(text):
    # voice plus how long every single sound lasts, so his lips match exactly
    pcm, ph, rate, timed = [], [], 22050, True
    with _vlock:
        for c in voice().synthesize(text, include_alignments=True):
            rate = c.sample_rate
            pcm.append(c.audio_int16_bytes)
            al = getattr(c, 'phoneme_alignments', None)
            if not al:
                timed = False
            else:
                ph += [[a.phoneme, round(a.num_samples * 1000 / rate, 1)] for a in al]
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate)
        w.writeframes(b''.join(pcm))
    return {'wav': base64.b64encode(buf.getvalue()).decode(), 'ph': ph if timed else []}

_stt = None
_slock = threading.Lock()
def stt_model():
    global _stt
    with _load:
        if _stt is None:
            from faster_whisper import WhisperModel
            _stt = WhisperModel(os.path.join(MODELS, 'ears'), device='cpu', compute_type='int8', cpu_threads=min(4, os.cpu_count() or 2))
    return _stt

_tk = None
def quick(a):
    # the normal way always works through 30 seconds, mostly silence. this only looks at the sound that is there, about 5x faster
    global _tk
    import numpy as np
    from faster_whisper.tokenizer import Tokenizer
    m = stt_model()
    if _tk is None: _tk = Tokenizer(m.hf_tokenizer, False)
    f = m.feature_extractor(a); n = max(600, (f.shape[-1] // 100 + 1) * 100)
    f = np.pad(f[:, :n], ((0, 0), (0, max(0, n - f.shape[-1]))), constant_values=f.min())
    r = m.model.generate(m.encode(f), [[_tk.sot, _tk.no_timestamps]], beam_size=1, max_length=60, repetition_penalty=1.1)[0]
    return _tk.decode(r.sequences_ids[0]).strip()

def check_wake(raw):
    import numpy as np
    with wave.open(io.BytesIO(raw)) as w: a = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
    a = np.concatenate([np.zeros(3200, np.float32), a * min(6, .7 / (np.abs(a).max() + 1e-4)), np.zeros(3200, np.float32)]); t = time.time()
    with _slock:
        try:
            text = quick(a)
        except Exception as e:
            print('quick check failed, using the slow one:', e, flush=True)
            segs, _ = stt_model().transcribe(a, beam_size=1, language='en', condition_on_previous_text=False, without_timestamps=True)
            text = ' '.join(s.text.strip() for s in segs).strip()
    said = ask.wake(text)
    if said and ask.maybe_look(said): said = again(a, said)
    print('hey kevinGPT check: %.1fs of sound, %.1fs to check, %s' % (len(a) / 16000, time.time() - t, 'yes' if said is not None else 'no'), flush=True)
    return {'wake': said is not None, 'text': said or ''}

def decode(raw):
    # whatever the microphone recorded -> plain 16 kHz mono
    import av, numpy as np
    out = []; rs = av.AudioResampler(format='s16', layout='mono', rate=16000)
    with av.open(io.BytesIO(raw)) as f:
        for fr in f.decode(audio=0): fr.pts = None; out += [r.to_ndarray() for r in rs.resample(fr)]
        out += [r.to_ndarray() for r in rs.resample(None)]
    return (np.concatenate(out, 1)[0] if out else np.zeros(1600, np.int16)).astype(np.float32) / 32768

def transcribe(audio_bytes):
    audio = decode(audio_bytes)
    with _slock:
        segs, _ = stt_model().transcribe(audio, beam_size=1, language='en', vad_filter=True)
        text = ' '.join(s.text.strip() for s in segs).strip()
    return again(audio, text) if ask.maybe_look(text) else text

def again(audio, first):
    # it sounded like a mode, but the name came out wrong. listen once more, this time knowing the names
    try:
        with _slock:
            segs, _ = stt_model().transcribe(audio, beam_size=5, language='en', initial_prompt=ask.NAMES, condition_on_previous_text=False, without_timestamps=True)
            text = ' '.join(s.text.strip() for s in segs).strip()
        text = ask.wake(text) or text
        return text if ask.close_look(first, text) else first
    except Exception as e:
        print('second listen:', type(e).__name__, flush=True); return first

FILES = {'index.html': 'text/html; charset=utf-8', 'ui.css': 'text/css', 'ui.js': 'text/javascript; charset=utf-8',
         'kevin.js': 'text/javascript; charset=utf-8', 'face.json': 'application/json', 'dict.json': 'application/json',
         'face.bin': 'application/octet-stream', 'u.woff2': 'font/woff2', 't.woff2': 'font/woff2', 'd_bella.png': 'image/png', 'd_christian.png': 'image/png', 'd_kevin.png': 'image/png', 'd_julian.png': 'image/png', 'd_jennezza.png': 'image/png', 'lines.json': 'application/json', 'clips.json': 'application/json'}

class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def allowed(self):
        """Any website open in a browser can try to reach a port on this computer. This turns all of them away:
        the address must be ours, and the app's window has to show the password made for this launch."""
        host = self.headers.get('Host', '')
        if host != '127.0.0.1:%d' % self.server.server_port: return False
        o = self.headers.get('Origin')
        if o and o != 'http://' + host: return False
        return not TOKEN or hmac.compare_digest(self.headers.get('X-Kevin', ''), TOKEN)
    def send(self, code, data, ctype):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(data)
    def js(self, obj, code=200):
        self.send(code, json.dumps(obj).encode(), 'application/json')
    def do_GET(self):
        if not self.allowed(): return self.send(403, b'no', 'text/plain')
        path = self.path.split('?')[0]
        name = 'index.html' if path == '/' else path[1:]
        if re.fullmatch(r'clips/[a-z]+\d+\.mp3', name):
            FILES[name] = 'audio/mpeg'
        if name in FILES:
            try:
                with open(os.path.join(WEB, name), 'rb') as f: b = f.read()
                self.send(200, b, FILES[name])
                if name == 'face.bin': SHOWN.set()
            except (BrokenPipeError, ConnectionResetError):
                pass
            except OSError:
                self.send(404, b'not found', 'text/plain')
        elif path == '/api/devices':
            c = cfg(); self.js({'mic': str(c.get('mic') or '')[:200], 'speaker': str(c.get('speaker') or '')[:200]})
        elif path == '/api/timers':
            self.js({'timers': ask.timers(), 'now': time.time()})
        elif path == '/api/status':
            w = ask.weather(cfg(), wait=False)
            threading.Thread(target=ask.weather, args=(cfg(),), daemon=True).start()
            self.js({'temp': w and w['now'], 'brain': brain_ok()})
        else:
            self.send(404, b'not found', 'text/plain')
    def do_POST(self):
        if not self.allowed(): return self.send(403, b'no', 'text/plain')
        try: n = int(self.headers.get('Content-Length') or 0)
        except ValueError: n = -1
        if not 0 <= n <= MAX_BODY: return self.send(413, b'too big', 'text/plain')
        if self.path == '/api/settings':
            # the desktop app is listening for this line and opens the settings window
            self.rfile.read(n)
            self.js({'ok': True})
            print('KEVIN-SETTINGS', flush=True)
            return
        if self.path == '/api/warm':
            self.rfile.read(n)
            threading.Thread(target=warm, daemon=True).start()
            self.js({'ok': True})
            return
        if self.path == '/api/wake':
            try:
                self.js(check_wake(self.rfile.read(n)))
            except Exception as e:
                print('wake check failed:', type(e).__name__, flush=True)
                self.js({'wake': False}, 500)
            return
        if self.path == '/api/stt':
            try:
                raw = self.rfile.read(n)
                self.js({'text': transcribe(raw)})
            except Exception as e:
                print('hearing failed:', type(e).__name__, flush=True)
                self.js({'text': '', 'error': 'hearing failed'}, 500)
            return
        try:
            data = json.loads(self.rfile.read(n) or b'{}')
        except Exception:
            data = {}
        if self.path == '/api/chat':
            get_ready()   # get his voice ready while he thinks
            try:
                H_ = data.get('history', []); r = None
                try: r = ask.handle(str(H_[-1].get('content', '')), cfg()) if H_ else None
                except Exception as e: print('ask:', e, flush=True)
                if r:
                    self.js(dict(r, mine=True)); return
                reply, mood = brain(H_)
                self.js({'reply': reply, 'mood': mood})
            except Exception as e:
                code = getattr(e, 'code', None); print('brain failed:', type(e).__name__, code or '', flush=True)
                kind = cfg().get('brain', 'ollama')
                if kind == 'ollama': say = "I can't find that brain. Pick one in the settings." if code == 404 else "I can't reach my brain right now. Is Ollama open?"
                else: say = {401: "Your AI key isn't working, dog. Check it in the settings.", 403: "Your AI key isn't working, dog. Check it in the settings.", 404: "That model isn't there anymore. Pick another one in the settings.", 429: "Your AI key is out of credits, or we're going too fast."}.get(code, "I can't reach my brain right now. Is your internet on?")
                self.js({'reply': say, 'offline': True})
        elif self.path == '/api/ring':
            x = next((x for x in ask.timers() if x['id'] == data.get('id')), None)
            if x: ask.drop(x['id'])
            self.js({'text': ask.ring_text(x) if x else "Time's up."})
        elif self.path == '/api/say':
            try:
                text = str(data.get('text', ''))[:1500]
                if data.get('timing'):
                    self.js(speak_timed(text))
                else:
                    self.send(200, speak(text), 'audio/wav')
            except Exception as e:
                print('voice failed:', type(e).__name__, flush=True)
                self.js({'error': 'voice failed'}, 500)
        else:
            self.send(404, b'not found', 'text/plain')

def selftest():
    """used by the automatic builds: make a sentence, then listen to it"""
    d = speak_timed("Kevin GPT, what is the weather today?"); raw = base64.b64decode(d['wav'])
    text = transcribe(raw); print('voice %d bytes, %d mouth sounds, heard: %s' % (len(raw), len(d['ph']), text), flush=True)
    assert len(raw) > 20000 and len(d['ph']) > 10 and 'weather' in text.lower()
    assert ask.wake('Hey Kevin GPT, what is up') is not None and ask.wake('hey Kevin') is None
    if os.environ.get('KEVIN_VOICE_OUT'):   # and once more in his real voice
        assert real(), 'real voice not found'
        for i, t in enumerate(("Yo, it's kevinGPT. What do you want, dog?", "Bella mode. Damn, look at me. I look adorable.")):
            n = time.time(); d = speak_as_him(real(), t); raw = base64.b64decode(d['wav'])
            with open(os.path.join(os.environ['KEVIN_VOICE_OUT'], 'line%d.wav' % i), 'wb') as f: f.write(raw)
            print('real voice %.1fs, %d mouth sounds, heard: %s' % (time.time() - n, len(d['ph']), transcribe(raw)), flush=True)
    print('KEVIN-OK', flush=True)

def main():
    port = 8766
    for p in range(8766, 8776):   # a steady port keeps his color and settings between launches
        try: srv = ThreadingHTTPServer(('127.0.0.1', p), H); port = p; break
        except OSError: continue
    else: sys.exit('no free port')
    srv.daemon_threads = True
    threading.Thread(target=warm_up, daemon=True).start()
    print('KEVIN-READY %d' % port, flush=True)
    if os.environ.get('KEVIN_PARENT', '').isdigit():   # when the window goes away, so does this
        threading.Thread(target=leave_with, args=(int(os.environ['KEVIN_PARENT']),), daemon=True).start()
    srv.serve_forever()

def leave_with(pid):
    # don't watch stdin for this: on Windows a waiting read can freeze every library that loads at the same time
    if sys.platform == 'win32':
        import ctypes
        k = ctypes.WinDLL('kernel32', use_last_error=True); k.OpenProcess.restype = ctypes.c_void_p
        k.WaitForSingleObject.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
        h = k.OpenProcess(0x00100000, False, pid)
        if h: k.WaitForSingleObject(h, 0xFFFFFFFF)
    else:
        while os.getppid() == pid: time.sleep(1)
    os._exit(0)

SHOWN = threading.Event()
def warm_up():
    # his face goes first. loading the voice and the ears is heavy, and doing it at the same time can starve the page
    SHOWN.wait(20); time.sleep(.5)
    for f in (link, real, voice, stt_model): _quiet(f)

def _quiet(f):
    try: f()
    except Exception as e: print('warm-up:', f.__name__, type(e).__name__, flush=True)

class Server(ThreadingHTTPServer):
    request_queue_size = 128   # the page asks for a lot at once while everything is still loading
    allow_reuse_address = sys.platform != 'win32'   # on Windows, reuse would let two programs share the port
ThreadingHTTPServer = Server

if __name__ == '__main__':
    selftest() if '--selftest' in sys.argv else main()
