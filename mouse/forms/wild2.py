"""Round 3 form studies: each concept breaks several mouse "rules" at once.

  scallop - fan of ribs over a clay core
            (breaks: closed surface, one material, smooth top)
  pillbug - overlapping shingled segments, colour stepping clay to cream
            (breaks: smooth surface, one colour, one continuous form)
  split   - two leaning halves in two colours with a canyon between them
            (breaks: one body, symmetry, hidden seams)
  cloud   - a cluster of fused bubbles
            (breaks: one outline, product language, a defined front)
  pollen  - perforated shell over a clay core, holes growing toward the palm
            (breaks: closed surface, one layer, plain surface)
  origami - a folded-paper, low-poly, asymmetric form with a crisp ridge
            (breaks: smoothness, symmetry, soft language)

    python3 wild2.py [names...]
"""
import json
import math
import os
import sys

import numpy as np
import trimesh
from manifold3d import CrossSection, JoinType, Manifold

import forms as F
import wild as W

OUT = F.OUT
CREAM, SAND, CLAY, CHAR, BLUSH = F.CREAM, F.SAND, F.CLAY, F.CHAR, W.BLUSH
TERRA, SILK = W.TERRA, W.SILK
BASE = dict(a_f=51.0, a_b=53.0, w_l=31.5, w_r=31.5, n=2.3, egg=0.05, H=37.0, hump=-9.0,
            H_nose=21.0, H_tail=25.0, tilt=0.0, p=2.3, tuck=4.0)


def form(**kw):
    c = dict(BASE)
    c.update(kw)
    return F.to_manifold(F.surface(c)[0])


def shrunk(g, **kw):
    """The base form, shrunk by about g all round (for shells and cores)."""
    c = dict(BASE)
    c.update(kw)
    c.update(a_f=c["a_f"] - g, a_b=c["a_b"] - g, w_l=c["w_l"] - g, w_r=c["w_r"] - g,
             H=c["H"] - g, H_nose=c["H_nose"] - g, H_tail=c["H_tail"] - g)
    return F.to_manifold(F.surface(c)[0])


def strip(x0, y0, ang, length, width, z0=-1, z1=90):
    """A straight strip from (x0, y0) at angle ang (deg), as a prism."""
    a = math.radians(ang)
    d = np.array([math.cos(a), math.sin(a)])
    nrm = np.array([-d[1], d[0]]) * width / 2
    p0 = np.array([x0, y0])
    p1 = p0 + d * length
    poly = [list(p0 - nrm), list(p1 - nrm), list(p1 + nrm), list(p0 + nrm)]
    return F.prism(poly, z0, z1)


def wheel_on(M, wx=27.0, lift=1.2):
    return W.wheel(wx, W.ztop_at(M, wx) + lift)


# --------------------------------------------------------------- concepts
def scallop():
    O = form()
    shell = O - shrunk(2.4)
    core = shrunk(3.4)
    # fan of gaps from a point behind the mouse; keep a solid foot ring
    apex = (-95.0, 0.0)
    gaps = Manifold()
    for ang in np.linspace(-21, 21, 7):
        gaps = gaps + strip(apex[0], apex[1], ang, 190, 2.6, 9.0, 90)
    ribs = shell - gaps
    ribs = ribs - F.stadium(27.0, 15.0, 7.5, 9.0, 90)
    core = core - F.stadium(27.0, 15.0, 7.5, 9.0, 90)
    return [(ribs, SILK, "ribs"), (core, CLAY, "core"), (wheel_on(O), CHAR, "wheel")]


def pillbug():
    pitch, amp, drop = 13.0, 1.9, 1.3
    x0 = -60.0

    def hc(x):
        a = np.where(x >= BASE["hump"], (BASE["H"] - BASE["H_nose"]) / (BASE["a_f"] - BASE["hump"]) ** 2,
                     (BASE["H"] - BASE["H_tail"]) / (BASE["a_b"] + BASE["hump"]) ** 2)
        return BASE["H"] - a * (x - BASE["hump"]) ** 2

    def top(x, y):
        u = (x - x0) / pitch
        f = u - np.floor(u)                      # 0 at the back of a segment, 1 at its front
        rise = np.where(f < 1 - drop / pitch, f / (1 - drop / pitch),
                        (1 - f) / (drop / pitch))  # swell forward, then a quick step down
        return hc(x) + amp * np.clip(rise, 0, 1) ** 0.7

    O = form(topfn=top, H=36.0, tuck=5.0)
    cols = [TERRA, CLAY, CLAY, BLUSH, BLUSH, SAND, CREAM, CREAM, CREAM]
    parts = []
    body = O - F.box(2.0, 80, -0.3, 0.3, 6.0, 90) - F.stadium(27.0, 15.0, 7.5, 6.0, 90)
    for i in range(9):
        xa, xb = x0 + i * pitch, x0 + (i + 1) * pitch
        seg = body ^ F.box(xa, xb, -60, 60, -1, 90)
        if not seg.is_empty():
            parts.append((seg, cols[i], f"seg{i}"))
    parts.append((W.well(O, 27.0, 6.0), CHAR, "well"))
    parts.append((wheel_on(O), CHAR, "wheel"))
    return parts


def split():
    O = form(tilt=0.16, H=38.0, w_l=33.5, w_r=30.5)
    # V canyon: 3 mm wide at the floor (z = 10), 13 mm at the top
    v = Manifold.extrude(CrossSection([[[-1.8, 10.0], [1.8, 10.0], [13.0, 48.0], [-13.0, 48.0]]]), 200)
    v = v.rotate([90, 0, 90]).translate([-100, 0, 0])
    v = v ^ F.box(-44, 90, -40, 40, 0, 90)          # the canyon opens at the front, closes before the tail
    v = v + Manifold.cylinder(60, 1.5, quality=32).translate([-44, 0, 10])
    body = O - v
    left = body ^ F.box(-80, 80, 0, 60, -1, 90)
    right = body ^ F.box(-80, 80, -60, 0, -1, 90)
    return [(left, CREAM, "left"), (right, CLAY, "right"), (W.wheel(27.0, 27.5), CHAR, "wheel")]


def cloud():
    from skimage.measure import marching_cubes
    h = 0.55
    xs, ys, zs = np.arange(-62, 62, h), np.arange(-40, 40, h), np.arange(-1, 46, h)
    X, Y, Z = np.meshgrid(xs, ys, zs, indexing="ij")

    def ell(c, r):
        q = np.sqrt(((X - c[0]) / r[0]) ** 2 + ((Y - c[1]) / r[1]) ** 2 + ((Z - c[2]) / r[2]) ** 2)
        return (q - 1) * min(r)

    def smin(a, b, k):
        hh = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
        return b * (1 - hh) + a * hh - k * hh * (1 - hh)

    blobs = [((-14, 0, 12), (33, 28, 24)),      # palm
             ((25, 13.5, 11), (22, 13.5, 16)),  # finger bubbles
             ((25, -13.5, 11), (22, 13.5, 16)),
             ((-6, 24, 8), (17, 10, 11)),       # thumb-side puff
             ((-8, -24, 8), (16, 9.5, 10)),     # pinky-side puff
             ((-41, 9, 9), (14, 13, 12)),       # tail puffs
             ((-40, -10, 8), (13, 12, 11)),
             ((2, 0, 6), (50, 30, 8))]          # flat belly over the electronics
    d = ell(*blobs[0])
    for c, r in blobs[1:]:
        d = smin(d, ell(c, r), 5.0)
    d = np.maximum(d, -Z)                       # flat on the desk
    # wheel channel between the finger bubbles
    v, f, _, _ = marching_cubes(d, 0.0, spacing=(h, h, h))
    v += np.array([xs[0], ys[0], zs[0]])
    m = trimesh.Trimesh(v, f[:, ::-1], process=True)
    trimesh.smoothing.filter_taubin(m, iterations=8)
    if m.volume < 0:
        m.invert()
    M = F.to_manifold(m)
    body = M - F.stadium(25.0, 15.0, 7.5, 6.0, 90)
    zt = min(W.ztop_at(M, 25.0, 6.0), W.ztop_at(M, 25.0, -6.0))
    return [(body, CREAM, "body"), (W.well(M, 25.0, 6.0), CHAR, "well"), (W.wheel(25.0, zt + 2.0), CLAY, "wheel")]


def pollen():
    O = form()
    shell = O - shrunk(1.8)
    core = shrunk(3.0)
    holes = []
    sp = 6.4
    for j, y in enumerate(np.arange(-34, 34.1, sp * math.sqrt(3) / 2)):
        for x in np.arange(-60, 60, sp) + (sp / 2 if j % 2 else 0):
            if x > 0 and abs(y) < 3.5:
                continue                         # keep the button split clean
            if abs(x - 27) < 11 and abs(y) < 7:
                continue                         # and the wheel's surround
            t = np.clip((-x + 55) / 110, 0, 1)
            r = 0.7 + 2.15 * t ** 1.2            # tiny at the fingertips, open under the palm
            holes.append(Manifold.cylinder(90, r, quality=20).translate([x, y, 11.0]))
    perf = Manifold.batch_boolean(holes, OpType_add()) if holes else Manifold()
    shell = shell - perf
    shell = shell - F.box(2.0, 80, -0.3, 0.3, 11.0, 90) - F.stadium(27.0, 15.0, 7.5, 11.0, 90)
    core = core - F.stadium(27.0, 15.0, 7.5, 11.0, 90)
    return [(shell, SILK, "shell"), (core, CLAY, "core"), (wheel_on(O), CHAR, "wheel")]


def OpType_add():
    from manifold3d import OpType
    return OpType.Add


def origami():
    rng = np.random.default_rng(7)

    def top(x, y):
        # a crisp ridge running from the back of the pinky side to the front of the thumb side
        ridge = -6.0 + 0.16 * x
        base = 41.0 - 0.0046 * (x + 10) ** 2
        return base - 0.50 * np.abs(y - ridge) + 0.05 * y

    c = dict(BASE)
    c.update(topfn=top, n=2.0, p=1.6, tuck=3.0, a_f=51, a_b=52, w_l=32, w_r=30)
    m, _ = F.surface(c, NT=13, NS=5, NK=2, NB=2)
    m.vertices += rng.normal(0, 0.8, m.vertices.shape) * (m.vertices[:, 2:3] > 1.0)
    m.vertices[:, 2] = np.maximum(m.vertices[:, 2], 0)
    M = F.to_manifold(m)
    body = M - F.box(4.0, 80, -0.35, 0.35, 5.0, 90) - F.stadium(27.0, 15.0, 7.5, 5.0, 90)
    return [(body, "#E2B79D", "body", True), (W.well(M, 27.0, 5.0), CHAR, "well", True),
            (wheel_on(M), CLAY, "wheel", False)]


CONCEPTS = dict(scallop=scallop, pillbug=pillbug, split=split, cloud=cloud, pollen=pollen, origami=origami)
TITLES = dict(scallop="Scallop", pillbug="Pill bug", split="Split", cloud="Cloud", pollen="Pollen", origami="Origami")

# electronics envelope: the original bottom half (95 x 56 x 12) must sit inside
CORE = Manifold.extrude(CrossSection.circle(1.0, 96).scale([47.5, 28.0]), 11.0).translate([0, 0, 1.0])

if __name__ == "__main__":
    names = sys.argv[1:] or list(CONCEPTS)
    meta_path = os.path.join(OUT, "scene.json")
    meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
    for n in names:
        parts = CONCEPTS[n]()
        scene, allm = [], Manifold()
        for p in parts:
            pm, col, pname = p[:3]
            flat = p[3] if len(p) > 3 else False
            fn = f"{n}_{pname}.stl"
            F.to_trimesh(pm).export(os.path.join(OUT, fn))
            scene.append(dict(file=fn, color=col, part="wheel" if pname == "wheel" else pname, flat=flat))
            if pname not in ("wheel", "well"):
                allm = allm + pm
        ext = F.to_trimesh(allm).extents
        # fit: how much of the bottom half pokes outside the form's envelope (hull of the parts)
        env = allm.hull() if n in ("scallop", "pollen", "split") else allm
        out = (CORE - env).volume() / CORE.volume() * 100
        print(f"{n}: {ext[0]:.1f} x {ext[1]:.1f} x {ext[2]:.1f}   bottom half outside: {out:.1f} %")
        meta[n] = dict(name=n, title=TITLES[n], parts=scene, size=[round(float(e), 1) for e in ext])
    json.dump(meta, open(meta_path, "w"), indent=1)
