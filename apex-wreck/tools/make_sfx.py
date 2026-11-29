"""Synthesises the game's sound effects into assets/sfx/*.wav (numpy only).

Engine and tyre sounds are seamless loops that the game pitches and fades
with rpm and slip; the rest are one-shots. Run: python make_sfx.py
"""
import os, wave
import numpy as np

SR = 44100
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'sfx')
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(3)

def t(sec):
    return np.arange(int(SR * sec)) / SR

def lowpass(x, cutoff):
    """One-pole low-pass; cutoff may be a number or an array per sample."""
    c = np.broadcast_to(np.asarray(cutoff, dtype=float), x.shape)
    a = 1.0 - np.exp(-2 * np.pi * c / SR)
    y = np.empty_like(x); acc = 0.0
    for i in range(len(x)):
        acc += a[i] * (x[i] - acc); y[i] = acc
    return y

def highpass(x, cutoff):
    return x - lowpass(x, cutoff)

def env(n, attack, decay_sec):
    e = np.exp(-np.arange(n) / (SR * decay_sec))
    a = int(SR * attack)
    if a > 0:
        e[:a] *= np.linspace(0, 1, a)
    return e

def save(name, x, peak=0.9):
    x = x / (np.max(np.abs(x)) + 1e-9) * peak
    data = (x * 32767).astype(np.int16)
    with wave.open(os.path.join(OUT, name + '.wav'), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(data.tobytes())
    print('wrote', name, f'{len(x)/SR:.2f}s')

# Engine loop: firing pulses at 100 Hz (pitch-shifted in game), rich in
# harmonics, with a slight uneven "lope" and intake noise. Exactly 1 s, so
# every harmonic of 100 Hz (and 25 Hz lope) loops seamlessly.
tt = t(1.0)
f0 = 100.0
sig = np.zeros_like(tt)
for h in range(1, 18):
    amp = 1.0 / h ** 0.9 * (1.25 if h % 2 == 0 else 1.0)
    sig += amp * np.sin(2 * np.pi * f0 * h * tt + h * 0.7)
lope = 1.0 + 0.18 * np.sin(2 * np.pi * 25 * tt)
noise = rng.standard_normal(len(tt))
noise = np.roll(noise, 0)
sig = sig * lope + 0.6 * lowpass(noise, 900) * (0.6 + 0.4 * np.sin(2 * np.pi * f0 * tt) ** 2)
sig = np.tanh(sig * 0.6)
save('engine', lowpass(sig, 5000) * 0.9 + sig * 0.1)

# Tyre squeal: band of noise around 900-1400 Hz with wobble. 1 s loop (crossfaded).
n = rng.standard_normal(int(SR * 1.2))
sq = highpass(lowpass(n, 1500), 700)
sq += 0.6 * np.sin(2 * np.pi * 1180 * t(1.2) + 3 * np.sin(2 * np.pi * 7 * t(1.2))) * (0.5 + 0.5 * lowpass(np.abs(n), 20) * 3)
loop = sq[:SR].copy(); fade = int(SR * 0.2)
loop[:fade] = loop[:fade] * np.linspace(0, 1, fade) + sq[SR:SR + fade] * np.linspace(1, 0, fade)
save('tyres', loop, 0.6)

# Wind / road roar loop at speed.
n = rng.standard_normal(int(SR * 1.2))
wind = lowpass(n, 400) + 0.3 * lowpass(n, 2500)
loop = wind[:SR].copy()
loop[:fade] = loop[:fade] * np.linspace(0, 1, fade) + wind[SR:SR + fade] * np.linspace(1, 0, fade)
save('wind', loop, 0.6)

# Chaingun shot: sharp crack + low thump, very short.
n = int(SR * 0.09)
crack = highpass(rng.standard_normal(n), 1500) * env(n, 0.0005, 0.012)
thump = np.sin(2 * np.pi * np.linspace(180, 60, n) * t(0.09)) * env(n, 0.001, 0.03)
save('gun', crack * 0.7 + thump)

# Missile launch: whoosh rising, with rocket roar.
d = 0.9; n = int(SR * d)
roar = lowpass(rng.standard_normal(n), np.linspace(400, 3000, n)) * env(n, 0.02, 0.5)
pop = np.sin(2 * np.pi * 90 * t(d)) * env(n, 0.001, 0.05)
save('missile', roar + pop * 0.8)

# Explosion: big low boom, crackle tail.
d = 2.0; n = int(SR * d)
boom = lowpass(rng.standard_normal(n), np.linspace(1800, 120, n)) * env(n, 0.003, 0.45)
sub = np.sin(2 * np.pi * np.linspace(70, 30, n) * t(d)) * env(n, 0.002, 0.35)
crackle = highpass(rng.standard_normal(n), 2000) * (rng.random(n) > 0.997) * env(n, 0.05, 0.6) * 6
save('explosion', boom * 1.2 + sub * 1.5 + crackle * 0.3)

# Mine drop: metal clank + beep.
d = 0.5; n = int(SR * d)
clank = sum(np.sin(2 * np.pi * f * t(d)) for f in (820, 1340, 2210)) * env(n, 0.0005, 0.06)
beep = np.sin(2 * np.pi * 1900 * t(d)) * ((t(d) > 0.18) & (t(d) < 0.26))
save('mine', clank + beep * 0.5)

# Shield up: rising shimmer.
d = 0.8; n = int(SR * d)
f = np.linspace(300, 1200, n)
sh = np.sin(2 * np.pi * np.cumsum(f) / SR) * (0.6 + 0.4 * np.sin(2 * np.pi * 18 * t(d))) * env(n, 0.03, 0.45)
save('shield', sh + 0.5 * np.sin(2 * np.pi * np.cumsum(f * 1.5) / SR) * env(n, 0.03, 0.3))

# Flares: hiss pops.
d = 0.7; n = int(SR * d)
fl = np.zeros(n)
for k in range(4):
    s = int(SR * k * 0.12); m = n - s
    fl[s:] += highpass(rng.standard_normal(m), 1200) * env(m, 0.002, 0.08)
save('flares', fl)

# Pickup: two-note chime.
d = 0.45; n = int(SR * d)
ch = np.sin(2 * np.pi * 880 * t(d)) * env(n, 0.002, 0.12) + np.sin(2 * np.pi * 1320 * t(d)) * env(n, 0.002, 0.2) * (t(d) > 0.09)
save('pickup', ch)

# Metal hit (bullet impact on a car / ram).
d = 0.25; n = int(SR * d)
hit = highpass(rng.standard_normal(n), 800) * env(n, 0.0005, 0.03) + sum(np.sin(2 * np.pi * f * t(d)) for f in (530, 870)) * env(n, 0.0005, 0.05) * 0.5
save('hit', hit)

# Countdown beeps.
for name, f, d in (('beep', 880, 0.18), ('go', 1320, 0.5)):
    n = int(SR * d)
    save(name, np.sign(np.sin(2 * np.pi * f * t(d))) * 0.4 * env(n, 0.002, d * 0.6) + np.sin(2 * np.pi * f * t(d)) * env(n, 0.002, d * 0.6))
