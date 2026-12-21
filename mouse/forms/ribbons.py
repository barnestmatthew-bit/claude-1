"""Round 4: six variations of the chosen Ribbon concept (two put comfort first).

  blade   - refined: the sheet tapers to a fine blade at the nose, charcoal pod
  twin    - two ribbons, one per button, the wheel in the gap between them
  wave    - the nose curls down too and the eye at the back opens taller
  inverse - terracotta sheet over a terraced pod fading cream to sand
  palm    - COMFORT: fuller and taller under the palm, sides wrap the hand,
            slight tilt toward the thumb, softly lipped fingertips
  ergo    - COMFORT: hand rolled 18 deg toward a natural handshake angle and a
            clay thumb shelf

    python3 ribbons.py [names...]
"""
import json
import math
import os
import sys

import numpy as np
from manifold3d import CrossSection, Manifold, OpType

import forms as F
import wild as W

OUT = F.OUT
CREAM, SAND, CLAY, CHAR, BLUSH, SILK, TERRA = F.CREAM, F.SAND, F.CLAY, F.CHAR, W.BLUSH, W.SILK, W.TERRA

BASE_CTRL = [(60, 22.0), (44, 24.6), (28, 27.4), (10, 31.0), (-10, 35.0), (-28, 37.2),
             (-42, 34.6), (-51, 26.5), (-53, 16.5), (-49, 9.0), (-43, 6.0)]
BASE_TAIL = [(-29.0, -6.0), (-33.0, 19.0), (-39.0, 14.0), (-47.0, 12.6), (-60.0, 12.5)]


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def sweep(C, hw, ht, crown, bank, yoff=0.0, m=8, Q=72):
    """Sheet swept along the side-profile curve C, with per-ring half-width,
    half-thickness, crown and bank (deg, + lifts the thumb side)."""
    Mn = len(C)
    V, Fc = [], []
    ph = np.linspace(0, 2 * np.pi, Q, endpoint=False)
    cp, sp = F.spow(np.cos(ph), 2 / m), F.spow(np.sin(ph), 2 / m)
    for i in range(Mn):
        a, b = C[max(i - 1, 0)], C[min(i + 1, Mn - 1)]
        T = (b - a) / np.linalg.norm(b - a)
        N = np.array([T[1], 0.0, -T[0]])
        N = np.array([N[0], 0.0, N[2]])
        Y = np.array([0.0, 1.0, 0.0])
        th = math.radians(bank[i])
        Bv = math.cos(th) * Y + math.sin(th) * N
        Nv = -math.sin(th) * Y + math.cos(th) * N
        c3 = np.array([C[i][0], float(np.broadcast_to(yoff, (Mn,))[i]), C[i][1]])
        for k in range(Q):
            bb = hw[i] * cp[k]
            nn = ht[i] * sp[k] + crown[i] * (1 - cp[k] ** 2)
            V.append(c3 + bb * Bv + nn * Nv)
    for i in range(Mn - 1):
        for k in range(Q):
            p0, p1 = i * Q + k, i * Q + (k + 1) % Q
            p2, p3 = (i + 1) * Q + (k + 1) % Q, (i + 1) * Q + k
            Fc += [[p0, p1, p2], [p0, p2, p3]]
    for i, flip in ((0, True), (Mn - 1, False)):
        ctr = len(V)
        V.append(np.mean(np.array(V[i * Q:(i + 1) * Q]), 0))
        for k in range(Q):
            p0, p1 = i * Q + k, i * Q + (k + 1) % Q
            Fc.append([ctr, p1, p0] if flip else [ctr, p0, p1])
    return W.mesh_manifold(np.array(V), np.array(Fc))


def make(cfg):
    g = dict(ctrl=BASE_CTRL, W=32.0, rear_narrow=8.0, ht=(1.35, 1.35), crown=1.8, bank=0.0,
             twin=False, pod=dict(), tail=BASE_TAIL, colors=(SILK, CLAY, CHAR), thumb=False,
             strata=False, wx=28.0, nose_u=2.6)
    g.update(cfg)
    C = W.catmull(g["ctrl"], 18)
    peak = int(np.argmax(C[:, 1]))
    n = len(C)
    idx = np.arange(n)
    # plan half-width: rounded nose, narrowing through the curl
    hw = np.empty(n)
    ix = int(np.argmax(C[:peak + 1, 0]))
    xmax = C[ix, 0]
    xref = xmax + (8.0 if g.get("lip") else 0.0)
    for i, (x, z) in enumerate(C):
        if i <= peak:
            x = xmax if i < ix else x          # a lip curling under keeps the nose's width
            u = max(0.0, x - 4) / (xref - 4)
            hw[i] = max(0.8, g["W"] * (1 - min(u, 1) ** g["nose_u"]) ** (1 / g["nose_u"]))
        else:
            hw[i] = g["W"] - g["rear_narrow"] * (i - peak) / (n - 1 - peak)
    ht = g["ht"][0] + (g["ht"][1] - g["ht"][0]) * smooth(idx / peak)
    crown = np.full(n, g["crown"])
    bank = g["bank"] * smooth(1 - (idx - peak) / (n - 1 - peak)) if g["bank"] else np.zeros(n)
    bank = np.where(idx <= peak, g["bank"], bank)
    if g["twin"]:
        gap = 4.2
        sub = hw / 2 - gap / 2
        leaf = Manifold()
        for s in (-1, 1):
            leaf = leaf + sweep(C, np.maximum(sub, 0.6), ht, crown * 0.6, bank, yoff=s * (sub + gap / 2))
    else:
        leaf = sweep(C, hw, ht, crown, bank)

    # pod: everything under the sheet (0.8 mm shadow line), scooped low at the back
    p = dict(a_f=50, a_b=49, w_l=30, w_r=30, n=2.4, H=44.0, hump=0.0, H_nose=38.0, H_tail=24.0,
             p=2.4, tuck=6.0)
    p.update(g["pod"])
    pod = W.form(**p)
    zc26 = float(np.interp(-26, C[:peak + 1, 0][::-1], C[:peak + 1, 1][::-1]))
    zu = zc26 - g["ht"][1] - 0.8 - abs(math.sin(math.radians(g["bank"]))) * 24
    tail = [(-26.0, zu)] + [(x, zu + z if x == -29.0 else z) for x, z in g["tail"]]
    tail = W.catmull(tail, 10)
    poly = [(75.0, -1.0), (75.0, 100.0), (-26.0, 100.0)] + [(float(x), float(z)) for x, z in tail] + \
           [(-70.0, 12.5), (-70.0, -1.0)]
    scoop = Manifold.extrude(CrossSection([poly[::-1]]), 100).rotate([90, 0, 0]).translate([0, 50, 0])
    if scoop.volume() < 0 or scoop.is_empty():
        scoop = Manifold.extrude(CrossSection([poly]), 100).rotate([90, 0, 0]).translate([0, 50, 0])
    # the pod is trimmed to sit just under the sheet; use the full single sheet (also for
    # twin, so the gap between the ribbons doesn't fill with pod) and leave the curl out
    solid = sweep(C, hw, ht, crown, bank) if g["twin"] else leaf
    solid = solid ^ F.box(-27, 90, -80, 80, -5, 90)
    stack = Manifold.batch_boolean([solid.translate([0, 0, dz]) for dz in np.arange(-0.8, 60, 1.2)], OpType.Add)
    if g["twin"]:
        stack = stack + (solid.translate([0, 0, -2.5]) ^ F.box(-27, 90, -2.2, 2.2, -5, 90))
    pod = (pod ^ scoop) - stack
    if g["thumb"]:
        shelf = Manifold.sphere(1.0, 96).scale([34, 11.5, 6.0]).translate([-6, 27.5, 3.5]) ^ F.box(-80, 80, -80, 80, 0, 90)
        pod = pod + shelf
    wx = g["wx"]
    zt = W.ztop_at(solid, wx)
    if not g["twin"]:
        leaf = W.split_and_slot(leaf, 2.0, 70, wx, 10)
    else:
        pod = pod - F.stadium(wx, 15.0, 7.5, 10, 90)
    sheet_c, pod_c, wheel_c = g["colors"]
    parts = [(leaf, sheet_c, "leaf")]
    if g["strata"]:
        cols = [SAND, SAND, "#E8DCCB", CREAM, CREAM]
        groups = [Manifold() for _ in cols]
        step, gp = 2.6, 0.7
        z, k = 0.0, 0
        while z < 40:
            sec = pod.slice(z + step / 2)
            if sec.is_empty():
                break
            lay = Manifold.extrude(sec, step - gp).translate([0, 0, z])
            nk = Manifold.extrude(sec.offset(-0.9), gp).translate([0, 0, z + step - gp])
            gi = min(len(cols) - 1, k * len(cols) // 11)
            groups[gi] = groups[gi] + lay + nk
            z += step
            k += 1
        for gi, gm in enumerate(groups):
            if not gm.is_empty():
                parts.append((gm - stack, cols[gi], f"pod{gi}"))
    else:
        parts.append((pod, pod_c, "pod"))
    parts.append((W.wheel(wx, zt + 1.3), wheel_c, "wheel"))
    return parts, pod


VARIANTS = dict(
    blade=dict(title="Blade", cfg=dict(ht=(0.75, 1.7), crown=1.4, W=31.0, colors=(SILK, CHAR, CLAY),
                                         pod=dict(w_l=29.5, w_r=29.5))),
    twin=dict(title="Twin", cfg=dict(twin=True, W=33.0, ht=(1.1, 1.5), colors=(SILK, CLAY, CHAR))),
    wave=dict(title="Wave", cfg=dict(
        ctrl=[(52, 11.0), (58.5, 13.2), (61.5, 18.5), (57, 23.2), (44, 25.0), (28, 27.4), (10, 31.0), (-10, 35.5),
              (-28, 38.6), (-43, 37.0), (-53, 29.0), (-56, 17.5), (-52, 8.5), (-45, 5.5)],
        tail=[(-29.0, -7.0), (-33.0, 17.0), (-39.0, 13.6), (-47.0, 12.6), (-60.0, 12.5)],
        pod=dict(a_f=47.5), ht=(1.1, 1.5), lip=True, nose_u=3.0, colors=(SILK, "#D99877", CLAY))),
    inverse=dict(title="Inverse", cfg=dict(strata=True, ht=(1.0, 1.5), colors=(TERRA, CREAM, CHAR))),
    palm=dict(title="Palm (comfort)", cfg=dict(
        ctrl=[(61, 19.0), (58, 21.8), (44, 24.4), (28, 27.0), (10, 31.0), (-8, 34.6), (-22, 36.4),
              (-36, 35.0), (-47, 28.5), (-52, 19.5), (-50, 10.5), (-44, 6.5)],
        tail=[(-29.0, -4.0), (-35.0, 19.0), (-41.0, 14.0), (-47.0, 12.6), (-60.0, 12.5)],
        W=33.5, crown=3.0, bank=6.0, ht=(1.2, 1.6), nose_u=2.3, colors=(SILK, CLAY, CHAR))),
    ergo=dict(title="Ergo (comfort)", cfg=dict(
        ctrl=[(60, 19.0), (44, 21.8), (28, 25.0), (10, 28.8), (-10, 32.4), (-26, 33.8),
              (-40, 31.0), (-49, 23.5), (-51, 14.5), (-48, 8.0), (-42, 6.0)],
        W=32.5, crown=2.4, bank=15.0, ht=(1.2, 1.6), thumb=True, colors=(SAND, CLAY, CHAR))),
)

CORE = Manifold.extrude(CrossSection.circle(1.0, 96).scale([47.5, 28.0]), 11.0).translate([0, 0, 1.0])

if __name__ == "__main__":
    names = sys.argv[1:] or list(VARIANTS)
    meta_path = os.path.join(OUT, "scene.json")
    meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
    for n in names:
        v = VARIANTS[n]
        parts, pod = make(v["cfg"])
        scene, allm = [], Manifold()
        for pm, col, pname in parts:
            fn = f"rb_{n}_{pname}.stl"
            F.to_trimesh(pm).export(os.path.join(OUT, fn))
            scene.append(dict(file=fn, color=col, part="wheel" if pname == "wheel" else pname))
            if pname != "wheel":
                allm = allm + pm
        ext = F.to_trimesh(allm).extents
        out = (CORE - pod).volume() / CORE.volume() * 100
        print(f"{n}: {ext[0]:.1f} x {ext[1]:.1f} x {ext[2]:.1f}   bottom half outside pod: {out:.1f} %")
        meta["rb_" + n] = dict(name=n, title=v["title"], parts=scene, size=[round(float(e), 1) for e in ext])
    json.dump(meta, open(meta_path, "w"), indent=1)
