"""Kevin's real voice, made on this computer's graphics card.
kevin-voice (see voice/) is started when he has something to say and closed again after 15 quiet minutes, so games get their memory back.
The two model files are downloaded from the settings window. Without them, he uses the plain voice."""
import os, re, shutil, subprocess, sys, threading, time
import numpy as np
FILES = {'base.gguf': 1727309920, 'acoustic.gguf': 1825096352}   # name: exact size. the settings window checked the contents

class Real:
    def __init__(s, exe, voice, folder):
        s.exe, s.dir = exe, folder; s.p = None; s.lock = threading.Lock(); s.used = 0; s.bad = 0; s.name = ''
        shutil.copyfile(voice, os.path.join(folder, 'kevin.voice'))
        threading.Thread(target=s.rest, daemon=True).start()
    def on(s): return s.bad < 3
    def wait_on(s, sec): return s.on()
    def warm(s): threading.Thread(target=s._warm, daemon=True).start()
    def _warm(s):
        if s.on() and not s.p and s.lock.acquire(timeout=.01):
            try: s.start()
            except Exception as e: s.fail(e)
            finally: s.lock.release()
    def fail(s, e):
        s.bad += 1; print('real voice:', str(e)[:200], flush=True); s.stop()
    def start(s):
        if s.p and s.p.poll() is None: return
        t = time.time(); s.used = t
        # short names and its own folder, so odd letters in someone's user name can't break it
        s.p = subprocess.Popen([s.exe, 'base.gguf', 'acoustic.gguf', 'kevin.voice'] + (['--cpu'] if os.environ.get('KEVIN_VOICE_CPU') else []), cwd=s.dir, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                               creationflags=0x08000000 if sys.platform == 'win32' else 0)
        w = s.head(150)
        if not w.startswith('READY'): raise RuntimeError('did not start: ' + (w or 'no answer'))
        s.name = w[6:]; print('real voice ready in %.1fs on' % (time.time() - t), s.name, flush=True)
    def stop(s):
        p, s.p = s.p, None
        if p:
            try: p.kill(); p.wait(5)
            except Exception: pass
    def head(s, limit):   # one line of answer. if it hangs, close it, which ends the wait
        p = s.p; t = threading.Timer(limit, p.kill); t.start()
        try: return p.stdout.readline(300).decode('utf-8', 'replace').strip()
        finally: t.cancel()
    def say(s, text, seed=1):
        text = re.sub(r'\s+', ' ', text).strip()
        with s.lock:
            if not s.on(): raise RuntimeError('real voice is off')
            try:
                s.start(); s.p.stdin.write(('%d\t%s\n' % (seed, text)).encode()); s.p.stdin.flush()
                m = re.fullmatch(r'WAV (\d+) (\d+)', s.head(1200 if os.environ.get('KEVIN_VOICE_CPU') else 90))
                if not m or int(m[1]) > 48000 * 130: raise RuntimeError('no sound came back')
                b = s.p.stdout.read(int(m[1]) * 2)
                if len(b) != int(m[1]) * 2: raise RuntimeError('it stopped halfway')
            except Exception as e: s.fail(e); raise
            s.bad = 0; s.used = time.time()
            return np.frombuffer(b, np.int16).astype(np.float32) / 32768, int(m[2])
    def rest(s):
        while True:
            time.sleep(20)
            if s.p and time.time() - s.used > 900 and s.lock.acquire(timeout=.01):
                try:
                    if time.time() - s.used > 900: s.stop()
                finally: s.lock.release()

def find(data, bundle):
    """ready to use, or None"""
    folder = os.path.join(data, 'voice'); exe = os.path.join(bundle, 'engine', 'kevin-voice' + ('.exe' if sys.platform == 'win32' else ''))
    v = os.path.join(bundle, 'voice', 'kevin.voice')
    if not os.path.exists(exe) or not os.path.exists(v): return None
    if any(not os.path.exists(os.path.join(folder, n)) or os.path.getsize(os.path.join(folder, n)) != size for n, size in FILES.items()): return None
    return Real(exe, v, folder)
