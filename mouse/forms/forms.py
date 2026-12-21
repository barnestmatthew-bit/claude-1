"""Form studies for the desk mouse (see ../DESIGN_BIBLE.md).

Each concept is one smooth parametric surface, then seams, slot and colour
splits are cut with exact mesh booleans (manifold3d). Writes one STL per
colour part to out/<concept>_<part>.stl and out/scene.json for the renderer.

    python3 forms.py            # all concepts
    python3 forms.py stone      # one concept
"""
import json
import math
import os
import sys

import numpy as np
import trimesh
from manifold3d import CrossSection, Manifold, Mesh

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")

CREAM = "#F1E8DA"
SAND = "#D9CBB6"
STONE = "#CFC6B8"
CLAY = "#B4623F"
CHAR = "#3A3430"
BLUSH = "#DDA184"

CONCEPTS = {
    # ---------------------------------------------------------------- stone
    "stone": dict(
        title="Sculpted river stone",
        a_f=50.0, a_b=55.0,          # half-length front / back of centre
        w_l=32.5, w_r=30.0,          # half-width thumb side (+y) / pinky side
        n=2.25, egg=0.07,
        H=37.0, hump=-10.0, H_nose=21.0, H_tail=24.0,
        tilt=0.07,                   # thumb side higher (mm per mm)
        p=2.3,                       # side roll exponent
        tuck=6.5,                    # undercut radius where it meets the desk
        plinth=None,
        seam=0.55, seam_z=6.5, btn=(19.0, 23.5), btn_back=2.0, side_seams=False,
        wheel=(27.0, 17.0, 6.5), wheel_col="#9C9284",
        colors=dict(body=STONE), split=None, button_col=None,
    ),
    # -------------------------------------------------------------- minimal
    "minimal": dict(
        title="Soft Japanese minimal",
        a_f=50.0, a_b=54.0,
        w_l=30.0, w_r=30.0,
        n=3.6, egg=0.02,
        H=31.0, hump=-6.0, H_nose=24.5, H_tail=25.5,
        tilt=0.0,
        p=4.2,
        tuck=1.6,
        plinth=dict(inset=3.0, h=3.4),   # shadow gap over a thin inset plinth
        seam=0.65, seam_z=5.0, btn=(15.0, 15.0), btn_back=4.0, side_seams=True,
        wheel=(30.0, 16.0, 6.0), wheel_col=CHAR,
        colors=dict(body=CREAM, accent=CLAY), split="plinth", button_col=None,
    ),
    # ---------------------------------------------------------------- retro
    "retro": dict(
        title="Retro-cute",
        a_f=48.0, a_b=52.0,
        w_l=31.5, w_r=31.5,
        n=2.1, egg=0.09,
        H=38.0, hump=-9.0, H_nose=24.0, H_tail=26.0,
        tilt=0.0,
        p=2.15,
        tuck=2.5,
        plinth=None,
        seam=0.9, seam_z=8.0, btn=(19.5, 25.0), btn_back=-1.0, side_seams=True,
        wheel=(27.0, 18.0, 7.0), wheel_col=CLAY,
        colors=dict(body=CREAM, accent=CLAY), split=8.0, button_col=BLUSH,
    ),
}


def spow(v, e):
    return np.sign(v) * np.abs(v) ** e


def surface(c, NT=320, NS=110, NK=28, NB=24):
    """Watertight mesh of the outer form (vertices, faces)."""
    t = np.linspace(0, 2 * np.pi, NT, endpoint=False)
    ct, st = np.cos(t), np.sin(t)
    ax = np.where(ct > 0, c["a_f"], c["a_b"])
    wy = np.where(st > 0, c["w_l"], c["w_r"])
    px = ax * spow(ct, 2 / c["n"])
    py = wy * spow(st, 2 / c["n"]) * (1 - c["egg"] * px / ax)
    pr = np.hypot(px, py)

    def Hc(x):
        a = np.where(x >= c["hump"], (c["H"] - c["H_nose"]) / (c["a_f"] - c["hump"]) ** 2,
                     (c["H"] - c["H_tail"]) / (c["a_b"] + c["hump"]) ** 2)
        return c["H"] - a * (x - c["hump"]) ** 2

    zb = c["tuck"]
    rows = []
    # top: s from ~0 to 1, dense toward the edge
    for k in range(1, NS + 1):
        s = math.sin(0.5 * math.pi * k / NS)
        x, y = s * px, s * py
        top = c["topfn"](x, y) if "topfn" in c else Hc(x) + c["tilt"] * y
        roll = np.clip(1 - s ** c["p"], 0, None) ** (1 / c["p"])
        rows.append(np.stack([x, y, zb + (top - zb) * roll], 1))
    # tuck: quarter circle in, down to the desk
    for k in range(1, NK + 1):
        ph = 0.5 * math.pi * k / NK
        d = zb * (1 - math.cos(ph))
        f = (pr - d) / pr
        rows.append(np.stack([px * f, py * f, np.full_like(px, zb - zb * math.sin(ph))], 1))
    # flat bottom inward
    f0 = (pr - zb) / pr
    for k in range(1, NB):
        f = f0 * (1 - k / NB)
        rows.append(np.stack([px * f, py * f, np.zeros_like(px)], 1))

    x0 = 0.0
    top0 = c["topfn"](np.array(x0), np.array(0.0)) if "topfn" in c else Hc(np.array(x0))
    top_pole = [x0, 0.0, float(top0)]
    verts = [np.array([top_pole])] + rows + [np.array([[0.0, 0.0, 0.0]])]
    V = np.concatenate(verts)
    R = len(rows)
    idx = lambda r, i: 1 + r * NT + (i % NT)
    F = []
    for i in range(NT):
        F.append([0, idx(0, i), idx(0, i + 1)])
    for r in range(R - 1):
        for i in range(NT):
            a, b = idx(r, i), idx(r, i + 1)
            cc, d = idx(r + 1, i + 1), idx(r + 1, i)
            F.append([a, d, cc])
            F.append([a, cc, b])
    bp = len(V) - 1
    for i in range(NT):
        F.append([idx(R - 1, i), bp, idx(R - 1, i + 1)])
    F = np.array(F)
    m = trimesh.Trimesh(V, F, process=True)
    if m.volume < 0:
        m.invert()
    return m, (px, py)


def to_manifold(m):
    return Manifold(Mesh(vert_properties=np.asarray(m.vertices, np.float32),
                         tri_verts=np.asarray(m.faces, np.uint32)))


def to_trimesh(M):
    me = M.to_mesh()
    return trimesh.Trimesh(np.asarray(me.vert_properties)[:, :3], np.asarray(me.tri_verts))


def prism(poly, z0, z1):
    return Manifold.extrude(CrossSection([poly]), z1 - z0).translate([0, 0, z0])


def box(x0, x1, y0, y1, z0, z1):
    return prism([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1)


def stadium(cx, length, width, z0, z1, seg=48):
    r = width / 2
    pts = []
    for e, a0 in ((1, -90), (-1, 90)):
        for k in range(seg // 2 + 1):
            a = math.radians(a0 + 180 * k / (seg // 2))
            pts.append([cx + e * (length / 2 - r) + r * math.cos(a), r * math.sin(a)])
    return prism(pts, z0, z1)


def build(name):
    c = CONCEPTS[name]
    outer, (px, py) = surface(c)
    M = to_manifold(outer)
    top = 80.0
    g = c["seam"]
    zc = c["seam_z"]
    xb = c["btn_back"]
    b0, b1 = c["btn"]
    xf = c["a_f"] + 10

    def bw(x):
        return b0 + (b1 - b0) * (x - xb) / (c["a_f"] - xb)

    def region(d, x0):
        return [[x0, -(bw(x0) + d)], [xf, -(bw(xf) + d)], [xf, bw(xf) + d], [x0, bw(x0) + d]]

    cut = Manifold()
    if c["side_seams"]:
        cut = cut + (prism(region(g / 2, xb), zc - g / 2, top) - prism(region(-g / 2, xb - 6), zc + g / 2, top))
        for s in (-1, 1):
            cut = cut + Manifold.cylinder(top, g / 2, quality=24).translate([xb, s * b0, zc])
    else:
        # stone: buttons are only separated from each other (centre split);
        # the flexure is printed thin from inside later, nothing shows outside
        pass
    cut = cut + box(xb, xf, -g / 2, g / 2, zc, top)
    cut = cut + Manifold.cylinder(top, g / 2, quality=24).translate([xb, 0, zc])
    wx, wd, ww = c["wheel"]
    cut = cut + stadium(wx, wd - 2.0, ww + 1.0, zc, top)
    body = M - cut

    parts = {}
    btn_poly = region(-g / 2, xb)
    if c["button_col"]:
        btn = body ^ prism(btn_poly, zc, top)
        body = body - prism(btn_poly, zc - 0.01, top)
        parts["buttons"] = (btn, c["button_col"])
    if c["split"] == "plinth":
        pl = c["plinth"]
        # cut a shadow gap: the shell stops pl["h"] above the desk, an inset plinth carries it
        shell = body - box(-80, 80, -60, 60, -1, pl["h"])
        foot_poly = [[float(x), float(y)] for x, y in
                     zip(px * (1 - (c["tuck"] + pl["inset"]) / np.hypot(px, py)),
                         py * (1 - (c["tuck"] + pl["inset"]) / np.hypot(px, py)))]
        plinth = prism(foot_poly, 0, pl["h"] + 0.5)
        body = shell
        parts["accent"] = (plinth, c["colors"]["accent"])
    elif isinstance(c["split"], float):
        acc = body ^ box(-80, 80, -60, 60, -1, c["split"])
        body = body - box(-80, 80, -60, 60, -1, c["split"])
        # hairline groove at the colour break
        parts["accent"] = (acc, c["colors"]["accent"])
    parts["body"] = (body, c["colors"]["body"])

    # wheel (stand-in, top shows ~1.8 mm above the surface at the slot)
    def zat(x):
        return float(np.max(to_trimesh(M ^ box(x - 0.4, x + 0.4, -0.4, 0.4, 0, top)).vertices[:, 2]))
    zs = zat(wx)
    zmin = min(zat(wx - (wd - 2) / 2 + 0.5), zat(wx + (wd - 2) / 2 - 0.5))
    wz = zs + 1.2 - wd / 2
    # dark well: the slot shows a shell-thick cream lip, then darkness
    parts["well"] = (M ^ stadium(wx, wd - 2.0, ww + 1.0, zc, zmin - 2.2), CHAR)
    # rounded-tyre wheel: revolve a rounded rectangle
    from manifold3d import JoinType
    rr = 1.6
    prof = CrossSection.square([wd / 2 - rr, ww - 2 * rr]).translate([0, -(ww / 2 - rr)]).offset(rr, JoinType.Round, quality=32)
    prof = prof ^ CrossSection.square([wd, ww * 2]).translate([0, -ww])
    wheel = Manifold.revolve(prof, 120).rotate([90, 0, 0]).translate([wx, 0, wz])
    parts["wheel"] = (wheel, c["wheel_col"])

    os.makedirs(OUT, exist_ok=True)
    scene = []
    for pname, (pm, col) in parts.items():
        tm = to_trimesh(pm)
        fn = f"{name}_{pname}.stl"
        tm.export(os.path.join(OUT, fn))
        scene.append(dict(file=fn, color=col, part=pname))
    ext = to_trimesh(M).extents
    print(f"{name}: L {ext[0]:.1f}  W {ext[1]:.1f}  H {ext[2]:.1f}  parts {list(parts)}")
    return dict(name=name, title=c["title"], parts=scene,
                size=[round(float(e), 1) for e in ext])


if __name__ == "__main__":
    names = sys.argv[1:] or list(CONCEPTS)
    meta_path = os.path.join(OUT, "scene.json")
    meta = {}
    if os.path.exists(meta_path):
        meta = json.load(open(meta_path))
    for n in names:
        meta[n] = build(n)
    json.dump(meta, open(meta_path, "w"), indent=1)
