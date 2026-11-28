"""Apex GT surface textures: seamless, physically based detail maps.

For each surface: an albedo (colour detail, averaging near white so the
track's own colours still tint it), a normal map (bumps) and a roughness map,
1024 px covering 4 m. Everything is built from periodic noise (FFT-filtered)
and wrap-around Voronoi cells, so the textures tile without seams.

Run: python3 tools/make_textures.py beta/assets/tex
"""
import sys, os
import numpy as np
from PIL import Image

OUT = sys.argv[1] if len(sys.argv) > 1 else 'beta/assets/tex'
os.makedirs(OUT, exist_ok=True)
N = 1024
rng = np.random.default_rng(7)

def fbm(beta=2.0, seed=0, n=N):
    """Periodic fractal noise: white noise shaped to a 1/f^beta spectrum."""
    r = np.random.default_rng(seed)
    f = np.fft.fftfreq(n)[:, None] ** 2 + np.fft.rfftfreq(n)[None, :] ** 2
    f[0, 0] = 1
    spec = (r.normal(size=f.shape) + 1j * r.normal(size=f.shape)) / f ** (beta / 4)
    spec[0, 0] = 0
    out = np.fft.irfft2(spec, s=(n, n))
    return (out - out.mean()) / (out.std() + 1e-9)

def band(lo, hi, seed):
    """Periodic noise with features between lo and hi pixels across."""
    r = np.random.default_rng(seed)
    fy = np.fft.fftfreq(N)[:, None]; fx = np.fft.rfftfreq(N)[None, :]
    f = np.sqrt(fy ** 2 + fx ** 2)
    mask = ((f > 1 / hi) & (f < 1 / lo)).astype(float)
    spec = (r.normal(size=f.shape) + 1j * r.normal(size=f.shape)) * mask
    out = np.fft.irfft2(spec, s=(N, N))
    return (out - out.mean()) / (out.std() + 1e-9)

def voronoi(cells, seed):
    """Wrap-around Voronoi: distance to nearest/second-nearest point, and the cell id."""
    r = np.random.default_rng(seed)
    pts = r.random((cells, cells, 2))
    yy, xx = np.mgrid[0:N, 0:N] / N * cells
    cy, cx = np.floor(yy).astype(int), np.floor(xx).astype(int)
    d1 = np.full((N, N), 9.0); d2 = np.full((N, N), 9.0); cid = np.zeros((N, N), int)
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            ny, nx = (cy + oy) % cells, (cx + ox) % cells
            px = cx + ox + pts[ny, nx, 0]; py = cy + oy + pts[ny, nx, 1]
            d = np.hypot(xx - px, yy - py)
            closer = d < d1
            d2 = np.where(closer, d1, np.minimum(d2, d))
            cid = np.where(closer, ny * cells + nx, cid)
            d1 = np.where(closer, d, d1)
    return d1, d2, cid

def normal_map(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.stack([-dx, -dy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return ((n * 0.5 + 0.5) * 255).astype(np.uint8)

def save(name, albedo, height, rough, strength):
    a = np.clip(albedo, 0, 1)
    Image.fromarray((a * 255).astype(np.uint8)).save(f'{OUT}/{name}-albedo.jpg', quality=80, optimize=True)
    Image.fromarray(normal_map(height, strength)).save(f'{OUT}/{name}-normal.jpg', quality=78, optimize=True)
    r = (np.clip(rough, 0, 1) * 255).astype(np.uint8)
    Image.fromarray(r, 'L').resize((N // 2, N // 2), Image.LANCZOS).save(f'{OUT}/{name}-rough.jpg', quality=80, optimize=True)
    print(name, 'albedo mean', a.mean(axis=(0, 1)).round(3))

def tint(lum, rgb):
    return lum[..., None] * np.array(rgb)[None, None, :]

# ---- Asphalt: bitumen with packed aggregate stones, polish and stains.
d1, d2, cid = voronoi(160, 1)                     # stones ~2.5 cm
stone = np.clip(1 - d1 * 2.2, 0, 1) ** 0.6
lum_stone = (np.random.default_rng(2).random(160 * 160)[cid] * 0.45 + 0.75)
patches = fbm(2.6, 3) * 0.08
stains = np.clip(band(60, 400, 4) - 1.4, 0, 3) * 0.12
grain = band(1.5, 4, 5) * 0.05
lum = 0.78 + (lum_stone - 0.78) * stone * 0.9 + patches + grain - stains
alb = tint(lum, (1.0, 1.0, 1.02))
h = stone * 0.6 + grain * 0.6 + band(8, 40, 6) * 0.15
rough = 0.86 - stone * 0.08 + stains * 0.6 - patches * 0.5
save('asphalt', alb / alb.mean() * 0.92, h, rough, 2.2)

# ---- Grass: many thin blades in light and shadow, with clumps and dry patches.
blades = band(1.2, 3.0, 11) * 0.5 + band(3, 8, 12) * 0.35
clumps = fbm(2.4, 13)
dry = np.clip(band(80, 500, 14) - 0.6, 0, 2) * 0.5
lum = 0.86 + blades * 0.16 + clumps * 0.06
alb = np.stack([lum * (0.9 + dry * 0.22), lum * (1.0 + dry * 0.08), lum * (0.86 - dry * 0.12)], -1)  # dry = straw yellow
h = blades + clumps * 0.3
save('grass', alb / alb.mean() * 0.95, h, 0.92 - blades * 0.03, 1.1)

# ---- Sand (desert run-off and ground): fine grains and wind ripples.
yy, xx = np.mgrid[0:N, 0:N] / N
ripple = np.sin((xx * 22 + band(60, 300, 21) * 0.15) * 2 * np.pi) * 0.5 + 0.5
grain = band(1.2, 3, 22)
lum = 0.9 + grain * 0.07 + ripple * 0.06 + fbm(2.5, 23) * 0.05
alb = tint(lum, (1.0, 0.97, 0.92))
save('sand', alb / alb.mean() * 0.95, ripple * 0.5 + grain * 0.3, 0.93 - grain * 0.03, 1.6)

# ---- Gravel trap: rounded pebbles of mixed stone.
d1, d2, cid = voronoi(64, 31)                     # pebbles ~6 cm
r2 = np.random.default_rng(32).random(64 * 64)
dome = np.clip(1 - (d1 / (d2 + 1e-6)) ** 2, 0, 1)
edge = np.clip((d2 - d1) * 10, 0, 1)
col = (0.68 + r2[cid] * 0.42)[..., None] * np.array([1.0, 0.98, 0.94])  # one stone colour per pebble
lum = (0.55 + dome * 0.45) * edge + 0.3 * (1 - edge)
alb = col * lum[..., None]
alb = alb * np.array([1.0, 0.97, 0.9])
h = dome * edge
save('gravel', alb / alb.mean() * 0.92, h, 0.78 - dome * 0.12, 4.0)

# ---- Concrete (barriers, pit wall): fine pores, trowel marks, grime at the bottom.
pores = np.clip(band(1, 3, 41) - 1.6, 0, 3)
lum = 0.92 + fbm(2.2, 42) * 0.05 + band(4, 20, 43) * 0.02 - pores * 0.12
grime = np.clip(band(30, 200, 44) - 0.8, 0, 2) * 0.06
alb = tint(lum - grime, (1.0, 1.0, 0.98))
save('concrete', alb / alb.mean() * 0.93, fbm(2.0, 45) * 0.3 - pores * 0.4, 0.88 + pores * 0.05, 1.5)
