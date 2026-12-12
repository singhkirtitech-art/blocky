"""sfx_synth.py <out_dir> [name ...]
Synthesises world sounds the library lacks: no recordings, no licence needed. 48 kHz mono 16-bit WAV.
  wing_flap    1.6 s  three heavy wing beats (low filtered-noise whumps with a feathery top)
  flood_rush  14.0 s  a river in flood: a deep churning roar with gurgles and slaps (background layer: give it dur)
  wave_crash   2.6 s  a wave swelling and slapping a wall, then the hissing wash
  bus_engine   7.0 s  an old diesel bus pulling away (background layer)
  fire_breath  2.2 s  a dragon's breath of fire: a rising roaring whoosh
  bloop        0.3 s  a soft round "bloop" for a bubble being born (they never pop)
  rumble_step  1.2 s  a heavy footfall / thud for a stone dragon
Each is a pure function of a fixed seed, so re-running gives the same file."""
import os, sys, wave
import numpy as np

SR = 48000
rng = np.random.default_rng(7)


def band(x, lo=None, hi=None, order=2):
    """zero-phase band filter in the frequency domain (smooth roll-off ~ order*6 dB/oct)"""
    n = len(x); X = np.fft.rfft(x); f = np.fft.rfftfreq(n, 1 / SR); g = np.ones_like(f)
    if hi: g *= 1 / np.sqrt(1 + (f / hi) ** (2 * order))
    if lo: g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1e-3)) ** (2 * order))
    return np.fft.irfft(X * g, n)


def sweep_lp(x, f0, f1, order=2, seg=2048):
    """a low-pass whose cutoff moves from f0 to f1 (geometric) over the sound: overlap-add of windowed segments"""
    out = np.zeros(len(x) + seg); win = np.hanning(seg); hop = seg // 2; n = len(x)
    for s in range(0, n, hop):
        chunk = np.zeros(seg); c = x[s:s + seg]; chunk[:len(c)] = c
        t = min(1, s / max(1, n - seg)); fc = f0 * (f1 / f0) ** t
        out[s:s + seg] += band(chunk * win, hi=fc, order=order)
    return out[:n]


def noise(sec): return rng.standard_normal(int(sec * SR))


def brown(sec):
    w = noise(sec); b = np.cumsum(w); b -= band(b, hi=8)  # remove the drift
    return b / np.max(np.abs(b))


def env(n, pts):
    """piecewise-linear envelope from [(t_sec, gain), ...]"""
    t = np.arange(n) / SR; ts, gs = zip(*pts); return np.interp(t, ts, gs)


def norm(x, peak=0.89):
    x = x - np.mean(x); return x / (np.max(np.abs(x)) + 1e-9) * peak


def fade(x, a=0.01, b=0.05):
    n = len(x); e = np.ones(n); na, nb = int(a * SR), int(b * SR)
    e[:na] = np.linspace(0, 1, na); e[n - nb:] = np.linspace(1, 0, nb); return x * e


def wing_flap():
    sec = 1.6; n = int(sec * SR); out = np.zeros(n)
    for k, t0 in enumerate([0.05, 0.58, 1.08]):
        m = int(0.42 * SR); s = int(t0 * SR)
        body = band(noise(0.42), lo=40, hi=260, order=3) * env(m, [(0, 0), (0.035, 1), (0.12, 0.55), (0.42, 0)])
        air = band(noise(0.42), lo=900, hi=3200) * env(m, [(0, 0), (0.06, 0.35), (0.2, 0.05), (0.42, 0)])
        g = 1 - 0.12 * k
        out[s:s + m] += g * (norm(body) + 0.35 * norm(air))[: n - s]
    return fade(norm(out), 0.002, 0.08)


def flood_rush():
    sec = 14.0; n = int(sec * SR); t = np.arange(n) / SR
    roar = band(brown(sec), lo=30, hi=420, order=2)
    churn = band(noise(sec), lo=300, hi=1600) * (0.55 + 0.45 * np.sin(2 * np.pi * 0.31 * t + 1.3) * np.sin(2 * np.pi * 0.07 * t))
    hiss = band(noise(sec), lo=2500, hi=7000) * 0.25
    gurg = np.zeros(n)
    for _ in range(140):   # gurgles: short resonant blips scattered through the roar
        s = int(rng.uniform(0, sec - 0.2) * SR); m = int(rng.uniform(0.03, 0.09) * SR); f = rng.uniform(260, 900)
        tt = np.arange(m) / SR; gurg[s:s + m] += np.sin(2 * np.pi * (f * tt + 1800 * tt * tt)) * np.exp(-tt * 45) * rng.uniform(0.2, 0.6)
    x = norm(roar) + 0.45 * norm(churn) + 0.12 * norm(hiss) + 0.25 * gurg
    # loopable-ish: crossfade the tail into the head
    L = int(0.8 * SR); x[:L] = x[:L] * np.linspace(0, 1, L) + x[-L:] * np.linspace(1, 0, L)
    return norm(x[:n - L], 0.8)


def wave_crash():
    sec = 2.6; n = int(sec * SR)
    swell = sweep_lp(band(noise(sec), lo=60), 180, 2400, order=2) * env(n, [(0, 0), (0.7, 0.6), (0.82, 1.0), (1.0, 0.7), (2.6, 0)])
    slap = band(noise(0.25), lo=80, hi=1800, order=2) * env(int(0.25 * SR), [(0, 0), (0.008, 1), (0.25, 0)])
    wash = band(noise(sec), lo=1500, hi=9000) * env(n, [(0, 0), (0.8, 0), (1.0, 0.5), (2.6, 0)])
    x = norm(swell) * 0.8 + 0.3 * norm(wash)
    s = int(0.8 * SR); x[s:s + len(slap)] += 0.9 * norm(slap)
    return fade(norm(x), 0.01, 0.2)


def bus_engine():
    sec = 7.0; n = int(sec * SR); t = np.arange(n) / SR
    f = 38 + 20 * np.clip((t - 1.0) / 4.5, 0, 1) ** 1.3   # revs rise as it pulls away
    ph = 2 * np.pi * np.cumsum(f) / SR
    tone = sum(np.sin(k * ph + k * 0.7) / k ** 0.9 for k in range(1, 14))
    knock = (np.sin(ph / 2) > 0.92).astype(float); knock = band(knock, hi=600)
    rumble = band(noise(sec), lo=30, hi=300) * (0.6 + 0.4 * np.sin(ph / 3))
    x = band(tone, hi=900, order=2) + 0.5 * norm(knock) + 0.35 * norm(rumble)
    x *= env(n, [(0, 0), (0.3, 0.7), (1.0, 0.75), (3.0, 1.0), (6.0, 0.8), (7.0, 0)])
    return fade(norm(x, 0.8), 0.05, 0.4)


def fire_breath():
    sec = 2.2; n = int(sec * SR)
    core = sweep_lp(band(noise(sec), lo=50), 300, 3800, order=2) * env(n, [(0, 0), (0.18, 0.8), (0.5, 1.0), (1.6, 0.9), (2.2, 0)])
    rumble = band(brown(sec), lo=25, hi=160) * env(n, [(0, 0), (0.25, 1), (1.7, 0.8), (2.2, 0)])
    crack = np.zeros(n)
    for _ in range(90):
        s = int(rng.uniform(0.2, 2.0) * SR); m = int(0.006 * SR); crack[s:s + m] += rng.uniform(-1, 1, m) * rng.uniform(0.3, 1)
    crack = band(crack, lo=1200)
    x = norm(core) + 0.7 * norm(rumble) + 0.18 * norm(crack)
    return fade(norm(x), 0.01, 0.15)


def bloop():
    sec = 0.3; n = int(sec * SR); t = np.arange(n) / SR
    f = 320 + 520 * (1 - np.exp(-t * 18))   # pitch rises like air filling a bubble
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 11) * np.clip(t / 0.01, 0, 1)
    x += 0.15 * np.sin(2 * np.pi * np.cumsum(2 * f) / SR) * np.exp(-t * 20)
    return fade(norm(x, 0.7), 0.002, 0.05)


def rumble_step():
    sec = 1.2; n = int(sec * SR); t = np.arange(n) / SR
    thud = np.sin(2 * np.pi * (52 * t - 14 * t * t)) * np.exp(-t * 6)
    grit = band(noise(sec), lo=120, hi=900) * np.exp(-t * 14)
    x = norm(thud) + 0.4 * norm(grit)
    return fade(norm(x), 0.001, 0.2)


SOUNDS = {"wing_flap": wing_flap, "flood_rush": flood_rush, "wave_crash": wave_crash, "bus_engine": bus_engine,
          "fire_breath": fire_breath, "bloop": bloop, "rumble_step": rumble_step}

if __name__ == "__main__":
    out = sys.argv[1]; names = sys.argv[2:] or list(SOUNDS)
    os.makedirs(out, exist_ok=True)
    for nm in names:
        x = SOUNDS[nm](); pcm = (np.clip(x, -1, 1) * 32767).astype("<i2")
        with wave.open(os.path.join(out, nm + ".wav"), "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
        print(f"{nm}: {len(x) / SR:.2f} s")
