"""Round 2 form studies: concepts that each break a different mouse "rule".

  ribbon  - a single bent sheet floating over a clay pod, curling down at the back
            (breaks: solid body; the rear is a loop, not a hump)
  pierced - a sandstone pebble with a flared tunnel through it (breaks: closed form)
  cairn   - four balanced stones: base, palm stone and two finger stones
            (breaks: one-piece shell)
  strata  - terraced contour layers that fade clay -> cream, printed by layer colour
            (breaks: smooth surface; colour follows print height)
  cushion - a little piped pillow (breaks: hard-product language)

    python3 wild.py [names...]
"""
import json
import math
import os
import sys

import numpy as np
import trimesh
from manifold3d import CrossSection, JoinType, Manifold

import forms as F

OUT = F.OUT
CREAM, SAND, CLAY, CHAR, BLUSH = F.CREAM, F.SAND, F.CLAY, F.CHAR, "#DDA184"
SILK = "#EFE4D2"
SANDSTONE = "#D7C3A6"
TERRA = "#9E4E2E"


# --------------------------------------------------------------- helpers
def mesh_manifold(V, Fc):
    m = trimesh.Trimesh(V, Fc, process=True)
    trimesh.repair.fix_normals(m)
    if m.volume < 0:
        m.invert()
    M = F.to_manifold(m)
    assert M.status().name == "NoError", (M.status(), m.is_watertight)
    return M


def catmull(pts, n):
    P = np.array(pts, float)
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for t in np.linspace(0, 1, n, endpoint=False):
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(P[-2])
    return np.array(out)


def sweep_xz(C, half_w, half_t, crown, m=6, Q=64):
    """Closed solid swept along a planar (x, z) curve C (Mx2)."""
    Mn = len(C)
    V, Fc = [], []
    phis = np.linspace(0, 2 * np.pi, Q, endpoint=False)
    cphi, sphi = F.spow(np.cos(phis), 2 / m), F.spow(np.sin(phis), 2 / m)
    for i in range(Mn):
        a, b = C[max(i - 1, 0)], C[min(i + 1, Mn - 1)]
        T = (b - a) / np.linalg.norm(b - a)
        N = np.array([T[1], -T[0]])  # (x, z) normal, outer side of the loop
        for k in range(Q):
            bb = half_w[i] * cphi[k]
            nn = half_t * sphi[k] + crown[i] * (1 - cphi[k] ** 2)
            V.append([C[i][0] + nn * N[0], bb, C[i][1] + nn * N[1]])
    for i in range(Mn - 1):
        for k in range(Q):
            a, b = i * Q + k, i * Q + (k + 1) % Q
            c, d = (i + 1) * Q + (k + 1) % Q, (i + 1) * Q + k
            Fc += [[a, b, c], [a, c, d]]
    for i, flip in ((0, True), (Mn - 1, False)):
        ctr = len(V)
        V.append(list(np.mean(np.array(V[i * Q:(i + 1) * Q]), 0)))
        for k in range(Q):
            a, b = i * Q + k, i * Q + (k + 1) % Q
            Fc.append([ctr, b, a] if flip else [ctr, a, b])
    return mesh_manifold(np.array(V), np.array(Fc))


def tube_loop(P, r, Q=24):
    """Round tube along a closed 3D loop P (Mx3)."""
    Mn = len(P)
    V, Fc = [], []
    for i in range(Mn):
        T = P[(i + 1) % Mn] - P[i - 1]
        T /= np.linalg.norm(T)
        up = np.array([0, 0, 1.0])
        N1 = up - T * np.dot(up, T)
        N1 /= np.linalg.norm(N1)
        N2 = np.cross(T, N1)
        for k in range(Q):
            a = 2 * np.pi * k / Q
            V.append(P[i] + r * (math.cos(a) * N1 + math.sin(a) * N2))
    for i in range(Mn):
        j = (i + 1) % Mn
        for k in range(Q):
            a, b = i * Q + k, i * Q + (k + 1) % Q
            c, d = j * Q + (k + 1) % Q, j * Q + k
            Fc += [[a, b, c], [a, c, d]]
    return mesh_manifold(np.array(V), np.array(Fc))


def wheel(wx, ztop, wd=17.0, ww=6.5, rr=1.6):
    prof = CrossSection.square([wd / 2 - rr, ww - 2 * rr]).translate([0, -(ww / 2 - rr)]).offset(rr, JoinType.Round, quality=32)
    prof = prof ^ CrossSection.square([wd, ww * 2]).translate([0, -ww])
    return Manifold.revolve(prof, 120).rotate([90, 0, 0]).translate([wx, 0, ztop - wd / 2])


def ztop_at(M, x, y=0.0):
    return float(np.max(F.to_trimesh(M ^ F.box(x - 0.4, x + 0.4, y - 0.4, y + 0.4, -1, 90)).vertices[:, 2]))


def form(**kw):
    base = dict(a_f=50.0, a_b=50.0, w_l=30.0, w_r=30.0, n=2.3, egg=0.0, H=30.0, hump=0.0,
                H_nose=25.0, H_tail=25.0, tilt=0.0, p=2.5, tuck=4.0)
    base.update(kw)
    return F.to_manifold(F.surface(base)[0])


def plan_outline(a_f, a_b, w, n, N=240):
    t = np.linspace(0, 2 * np.pi, N, endpoint=False)
    c, s = np.cos(t), np.sin(t)
    x = np.where(c > 0, a_f, a_b) * F.spow(c, 2 / n)
    y = w * F.spow(s, 2 / n)
    return np.stack([x, y], 1)


SEAM = 0.6


def split_and_slot(M, x0, x1, wx, z0=0.0):
    cut = F.box(x0, x1, -SEAM / 2, SEAM / 2, z0, 90) + Manifold.cylinder(90, SEAM / 2, quality=24).translate([x0, 0, z0])
    cut = cut + F.stadium(wx, 15.0, 7.5, z0, 90)
    return M - cut


def well(M, wx, z0):
    zmin = min(ztop_at(M, wx - 6.5), ztop_at(M, wx + 6.5))
    return M ^ F.stadium(wx, 15.0, 7.5, z0, zmin - 2.2)


# --------------------------------------------------------------- concepts
def ribbon():
    # side-profile centre line of the sheet: low blade at the front, rising over the
    # palm, then curling down at the back into the pod
    ctrl = [(60, 22.0), (44, 24.6), (28, 27.4), (10, 31.0), (-10, 35.0), (-28, 37.2),
            (-42, 34.6), (-51, 26.5), (-53, 16.5), (-49, 9.0), (-43, 6.0)]
    C = catmull(ctrl, 18)
    W = 32.0
    hw = []
    peak = int(np.argmin(np.abs(C[:, 0] + 28)))
    for i, (x, z) in enumerate(C):
        if i <= peak:
            u = max(0.0, x - 4) / 56.0          # rounded nose in plan
            hw.append(max(0.8, W * (1 - min(u, 1) ** 2.6) ** (1 / 2.6)))
        else:
            f = (i - peak) / (len(C) - 1 - peak)
            hw.append(W - 8.0 * f)
    hw = np.array(hw)
    crown = np.full(len(C), 1.8)
    ht = 1.35
    leaf = sweep_xz(C, hw, ht, crown, m=8)
    # pod: fills the space under the sheet (0.8 mm shadow line) up to x = -26,
    # then drops low so the curl frames a see-through eye at the back
    front = [(float(x), float(z - ht - 0.8)) for x, z in C[:peak + 1] if x >= -26]
    zu = front[-1][1]
    tail = catmull([(-26.0, zu), (-29.0, zu - 6.0), (-33.0, 17.0), (-39.0, 11.5), (-47.0, 9.6), (-60.0, 9.5)], 10)
    poly = front + [(float(x), float(z)) for x, z in tail[1:]] + [(-70.0, 9.5), (-70.0, -1.0), (75.0, -1.0), (75.0, front[0][1])]
    under = Manifold.extrude(CrossSection([poly]), 100).rotate([90, 0, 0]).translate([0, 50, 0])
    pod = form(a_f=50, a_b=49, w_l=30, w_r=30, n=2.4, H=40.0, hump=0.0, H_nose=34.0, H_tail=22.0,
               p=2.4, tuck=6.0) ^ under
    wx = 28.0
    leaf = split_and_slot(leaf, 2.0, 70, wx, 10)
    zt = np.interp(wx, C[:peak + 1, 0][::-1], C[:peak + 1, 1][::-1]) + ht + 1.8
    return dict(title="Ribbon", parts=[(leaf, SILK, "leaf"), (pod, CLAY, "pod"),
                                       (wheel(wx, zt + 1.3), CHAR, "wheel")])


def pierced():
    st = dict(F.CONCEPTS["stone"])
    st.update(H=39.0, hump=-14.0, H_tail=27.0, tuck=6.0, p=2.2)
    M = F.to_manifold(F.surface(st)[0])
    # flared tunnel through the rear, left to right, slightly tilted
    ys = np.linspace(-45, 45, 91)
    r = 6.2 + 7.5 * (np.abs(ys) / 45) ** 2.2
    prof = [[0.0, -45.0]] + [[float(ri), float(y)] for ri, y in zip(r, ys)] + [[0.0, 45.0]]
    tun = Manifold.revolve(CrossSection([prof]), 96).rotate([-90, 0, 0])
    tun = tun.scale([1.55, 1, 1]).rotate([0, 0, 8]).translate([-27, 0, 25.5])
    M = M - tun
    wx = 27.0
    body = split_and_slot(M, -6.0, 70, wx, 6.5)
    return dict(title="Pierced stone", parts=[(body, SANDSTONE, "body"),
                                              (well(M, wx, 6.5), CHAR, "well"),
                                              (wheel(wx, ztop_at(M, wx) + 1.2), CHAR, "wheel")])


def cairn():
    base = form(a_f=51, a_b=50, w_l=31, w_r=31, n=2.2, H=15.5, hump=-5, H_nose=13.5, H_tail=13.5, p=3.0, tuck=5.0)
    palm = form(a_f=27, a_b=31, w_l=27.5, w_r=26.5, n=2.2, H=26.0, hump=-6, H_nose=17, H_tail=18,
                p=2.2, tuck=4.0, tilt=0.05).translate([-20, 0, 12.0])
    fingers = Manifold()
    for s in (-1, 1):
        f = form(a_f=21, a_b=20, w_l=12.2, w_r=12.2, n=2.2, H=16.0, hump=-5, H_nose=11, H_tail=12,
                 p=2.2, tuck=3.0).rotate([0, 0, -s * 5]).translate([30, s * 16.5, 12.0])
        fingers = fingers + f
    wx = 29.0
    return dict(title="Cairn", parts=[(base, CLAY, "base"), (palm, CREAM, "palm"),
                                      (fingers, BLUSH, "fingers"), (wheel(wx, 29.5), CHAR, "wheel")])


def strata():
    st = dict(F.CONCEPTS["stone"])
    st.update(w_l=31.5, w_r=31.5, tilt=0.0, egg=0.05, tuck=3.0, H=37.0)
    M = F.to_manifold(F.surface(st)[0])
    step, gap = 2.6, 0.7
    cols = [TERRA, CLAY, BLUSH, SAND, CREAM, CREAM]
    groups = [Manifold() for _ in cols]
    z = 0.0
    k = 0
    while z < 36.8:
        sec = M.slice(min(z + step / 2, 36.6))
        if sec.is_empty():
            break
        layer = Manifold.extrude(sec, step - gap).translate([0, 0, z])
        neck = Manifold.extrude(sec.offset(-0.9, JoinType.Round), gap).translate([0, 0, z + step - gap])
        gi = min(len(cols) - 1, int(k * len(cols) / 14))
        groups[gi] = groups[gi] + layer + neck
        z += step
        k += 1
    wx = 27.0
    parts = []
    for gi, g in enumerate(groups):
        if not g.is_empty():
            parts.append((split_and_slot(g, -4.0, 70, wx, 9.0), cols[gi], f"band{gi}"))
    parts.append((well(M, wx, 8.0), CHAR, "well"))
    parts.append((wheel(wx, ztop_at(M, wx) + 1.0), CHAR, "wheel"))
    return dict(title="Strata", parts=parts)


def cushion():
    ridge = 10.0
    M = form(a_f=49, a_b=50, w_l=31, w_r=31, n=3.2, H=33.0, hump=-8, H_nose=24, H_tail=26,
             p=1.45, tuck=ridge)
    P = plan_outline(49 - 0.4, 50 - 0.4, 31 - 0.4, 3.2)
    loop = np.column_stack([P, np.full(len(P), ridge)])
    piping = tube_loop(loop, 1.5)
    wx = 28.0
    body = split_and_slot(M, -2.0, 70, wx, ridge + 2)
    return dict(title="Cushion", parts=[(body, "#F3E6DC", "body"), (piping, CLAY, "piping"),
                                        (well(M, wx, ridge + 2), CHAR, "well"),
                                        (wheel(wx, ztop_at(M, wx) + 1.2), CLAY, "wheel")])


CONCEPTS = dict(ribbon=ribbon, pierced=pierced, cairn=cairn, strata=strata, cushion=cushion)

if __name__ == "__main__":
    names = sys.argv[1:] or list(CONCEPTS)
    meta_path = os.path.join(OUT, "scene.json")
    meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
    os.makedirs(OUT, exist_ok=True)
    for n in names:
        d = CONCEPTS[n]()
        scene = []
        allm = Manifold()
        for pm, col, pname in d["parts"]:
            fn = f"{n}_{pname}.stl"
            F.to_trimesh(pm).export(os.path.join(OUT, fn))
            scene.append(dict(file=fn, color=col, part="wheel" if "wheel" in pname else pname))
            allm = allm + pm
        ext = F.to_trimesh(allm).extents
        print(f"{n}: {ext[0]:.1f} x {ext[1]:.1f} x {ext[2]:.1f}")
        meta[n] = dict(name=n, title=d["title"], parts=scene, size=[round(float(e), 1) for e in ext])
    json.dump(meta, open(meta_path, "w"), indent=1)
