"""Optional: a better voice from another program on this same computer.
If there is a voice.json with a password in his data folder, a voice program can call in here, pick up a line and send
back the recording. It only answers this computer, and only with that password. No voice.json, no link.
kevinGPT does not come with a voice program, and nobody has permission to clone Kevin's voice (see ASSETS.md)."""
import hmac, io, json, queue, threading, time, wave
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import parse_qs
import numpy as np

class Link:
    def __init__(s, key, port=8768):
        s.key = key; s.q = queue.Queue(); s.jobs = {}; s.n = 0; s.lock = threading.Lock(); s.seen = 0; s.waiting = 0; s.warmed = 0
        L = s
        class H(BaseHTTPRequestHandler):
            timeout = 60
            def log_message(self, *a): pass
            def out(self, code, b=b''):
                self.send_response(code); self.send_header('Content-Length', str(len(b))); self.end_headers()
                if b: self.wfile.write(b)
            def ok(self):
                return self.headers.get('Host') == '127.0.0.1:%d' % port and not self.headers.get('Origin') and hmac.compare_digest(self.headers.get('X-Key') or '', L.key)
            def do_GET(self):
                if self.path != '/voice/next' or not self.ok(): return self.out(404)
                L.seen = time.time(); L.waiting += 1; end = time.time() + 20
                try:
                    while time.time() < end:
                        try: j = L.q.get(timeout=1)
                        except queue.Empty: L.seen = time.time(); continue
                        if j.get('id') and j['id'] not in L.jobs: continue   # nobody is waiting for it any more
                        L.seen = time.time() + 90   # busy making it, that's not a lost connection
                        try: return self.out(200, json.dumps(j).encode())
                        except OSError: L.q.put(j); return
                    self.out(204)
                except OSError: pass
                finally: L.waiting -= 1
            def do_POST(self):
                try: n = int(self.headers.get('Content-Length') or 0)
                except ValueError: n = -1
                if not self.path.startswith('/voice/done?id=') or not self.ok() or not 0 <= n <= 30_000_000: return self.out(404)
                b = self.rfile.read(n); L.seen = time.time(); self.out(200)
                try: j = L.jobs.get(int(parse_qs(self.path.split('?', 1)[1])['id'][0]))
                except ValueError: j = None
                if j: j['wav'] = b; j['ev'].set()
        srv = ThreadingHTTPServer(('127.0.0.1', port), H); srv.daemon_threads = True
        threading.Thread(target=srv.serve_forever, daemon=True).start()
    def on(s):
        return s.waiting > 0 or time.time() - s.seen < 25
    def wait_on(s, sec):
        end = time.time() + sec
        while not s.on() and time.time() < end: time.sleep(.1)
        return s.on()
    def warm(s):
        if time.time() - s.warmed > 60: s.warmed = time.time(); s.q.put({'warm': True})
    def say(s, text, seed=1, wait=100):   # the first line after a break has to load the voice first
        with s.lock: s.n += 1; i = s.n
        j = s.jobs[i] = {'ev': threading.Event(), 'wav': None}
        try:
            s.q.put({'id': i, 'text': text, 'seed': seed})
            if not j['ev'].wait(wait): raise RuntimeError('the voice program took too long')
            if not j['wav']: raise RuntimeError('the voice program could not say it')
            with wave.open(io.BytesIO(j['wav'])) as w:
                return np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768, w.getframerate()
        finally: s.jobs.pop(i, None)
