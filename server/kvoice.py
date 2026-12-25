"""Exact mouth timing for Kevin's voice.
The PC sends a recording but not when each sound happens, so Piper speaks the same words silently,
and the two recordings are lined up to find out."""
import os, re, threading
import numpy as np

def feats(x, sr, hop=.016):
    n = int(sr * .032); h = int(sr * hop)
    x = np.pad(x.astype(np.float32), (n // 2, n))
    m = (len(x) - n) // h
    if m < 2: return np.zeros((2, 24), np.float32)
    f = np.lib.stride_tricks.sliding_window_view(x, n)[::h][:m] * np.hanning(n)
    S = np.abs(np.fft.rfft(f, axis=1)) ** 2
    fr = np.fft.rfftfreq(n, 1 / sr); mel = lambda q: 2595 * np.log10(1 + q / 700)
    e = np.linspace(mel(90), mel(7000), 26); B = []
    for i in range(24):
        B.append(np.clip(np.minimum((mel(fr) - e[i]) / (e[i + 1] - e[i]), (e[i + 2] - mel(fr)) / (e[i + 2] - e[i + 1])), 0, None))
    L = np.log(S @ np.array(B).T + 1e-7)
    L = np.maximum(L, L.max() - 14)
    c = L @ np.cos(np.pi / 24 * (np.arange(24)[:, None] + .5) * np.arange(13))
    c = (c - c.mean(0)) / (c.std(0) + 1e-3)
    c[:, 0] *= 1.6
    return c

def line_up(a, b):
    """for every frame of a, the matching frame of b"""
    D = ((a[:, None] - b[None]) ** 2).sum(2) ** .5
    n, m = D.shape; C = np.full((n + 1, m + 1), 1e9); C[0, 0] = 0; P = np.zeros((n, m), np.int8)
    for i in range(n):
        up = C[i, 1:] + .35; di = C[i, :-1]; best = np.minimum(up, di); p = (up < di).astype(np.int8)
        row = C[i + 1]; d = D[i]; left = 1e9
        for j in range(m):
            v = best[j]
            if left + .35 < v: v = left + .35; p[j] = 2
            left = v + d[j]; row[j + 1] = left
        P[i] = p
    i, j = n - 1, m - 1; M = np.zeros(n)
    while i >= 0 and j >= 0:
        M[i] = j
        q = P[i, j]
        if q == 0: i -= 1; j -= 1
        elif q == 1: i -= 1
        else: j -= 1
    return M

def ends(x, sr, db=38):
    w = int(sr * .01); m = len(x) // w
    r = 20 * np.log10(np.sqrt((x[:m * w].reshape(m, w) ** 2).mean(1)) + 1e-9); k = np.where(r > r.max() - db)[0]
    return (k[0] * w, (k[-1] + 1) * w) if len(k) else (0, len(x))

def retime(ph, pa, sa, pb, sb, hop=.016):
    """ph = [[sound, ms]...] for recording a -> the same sounds timed for recording b"""
    a0, a1 = ends(pa, sa); b0, b1 = ends(pb, sb)
    M = line_up(feats(pa[a0:a1], sa, hop), feats(pb[b0:b1], sb, hop))
    def at(ms):
        t = ms / 1000 - a0 / sa
        if t <= 0: return max(0., b0 / sb + t * (b0 / sb) / max(a0 / sa, 1e-3))
        f = t / hop
        if f >= len(M) - 1: return min(len(pb) / sb, b1 / sb + max(0, t - (a1 - a0) / sa))
        i = int(f); return b0 / sb + (M[i] + (M[i + 1] - M[i]) * (f - i)) * hop
    t = 0; out = []; last = 0
    for p, ms in ph:
        t += ms; e = max(last, at(t) * 1000); out.append([p, round(e - last, 1)]); last = e
    return out

def tidy(text):
    text = re.sub(r'kevin\s?gpt', 'Kevin G P T', text, flags=re.I).strip()
    text = text[:1].upper() + text[1:]
    return text if text[-1:] in ('.', '?', '!') else text + '.'

def polish(x, sr):
    """trim the silence and even out the loudness"""
    b0, b1 = ends(x, sr, 42); x = x[max(0, b0 - int(.03 * sr)):b1 + int(.09 * sr)].copy()
    r = np.sqrt((x ** 2).mean()) + 1e-6; x = np.tanh(x * min(8, .11 / r) * 1.05)
    f = min(int(.012 * sr), len(x) // 2); x[:f] *= np.linspace(0, 1, f); x[len(x) - f:] *= np.linspace(1, 0, f)
    return x, sr
