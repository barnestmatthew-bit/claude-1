"""ERGO, the build version: a Ribbon mouse around the real TM250G electronics.

Parts (all printed, P1S):
  sheet  - the cream ribbon: palm rest, the two buttons (flexure hinge), the
           curl and a spine post. Banked 12 deg toward the thumb; the thumb edge
           rolls down. Held by the original screw (from below) and a key pin.
  pod    - the clay body: hollow shell over the chassis, thumb scoop, the
           see-through eye at the back, open on top over the board.
  base   - chassis: holds the board (2 pegs + 4 snap hooks), the sensor lens,
           the AA (crosswise) with its two contacts, the on/off slot, feet.
  door   - battery door: two tongues + one snap latch.

Reused: board with wheel and switches, the sensor lens (from the old base),
two battery contacts (the AA pair), the original screw.

    python3 ergo.py            # parts -> stl/, scene for the renderer, fit report
"""
import json
import math
import os
import sys

import numpy as np
import trimesh
from manifold3d import CrossSection, JoinType, Manifold, OpType

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "forms"))
import forms as F  # noqa: E402
import wild as W  # noqa: E402

S_GLOBAL = []
STL = os.path.join(HERE, "stl")
OUT = os.path.join(HERE, "..", "forms", "out")

# =====================================================================
#  MEASURED (from the photos, AA battery = 50.5 x 14.5 mm as the scale)
#  Board coordinates: origin at the board centre, x forward, y to the left.
# =====================================================================
PCB_L, PCB_W, PCB_T, PCB_CH = 33.0, 41.0, 1.2, 3.0     # depth, width, thickness, front chamfers
SW_X, SW_Y, SW_H = 10.0, 15.7, 7.0                      # click switches (6 x 6), height above board top
SWM_Y = -9.7                                            # middle switch under the wheel axle
ENC_Y = 7.6                                             # wheel encoder
WH_X, WH_Y, WH_D, WH_W, WH_C = 10.0, 1.2, 20.0, 7.0, 9.3  # wheel: centre, dia, width, axle height above board top
SLOT = (1.7, 15.0, 12.4)                                # board slot under the wheel: x from, x to, width
SEN_X = -6.0                                            # sensor aperture (y = 0)
K1 = (-7.2, -15.4, 4.6, 8.6)                            # on/off slide switch under the board: x, y, size
PADS = (-13.6, -17.6)                                   # battery wire pads (top side, rear right)
HOLES = [(15.0, 13.0), (15.0, -13.0)]                   # board locating holes (front corners)
# NOT YET MEASURED: the clear sensor lens that stays in the old pink base.
LENS = dict(l=13.0, w=11.0, h=5.0, win=(9.0, 7.0))      # envelope under the sensor, floor window
PCB_Z = 7.4                                              # board underside above the desk (lens focus)
AA_L, AA_D = 50.5, 14.5

# =====================================================================
#  LAYOUT
# =====================================================================
XP = 20.0                 # board centre (wheel at x = 30)
YB = -0.6                 # battery offset (toward the pinky side, room for the thumb scoop)
XB = XP - PCB_L / 2 - 2.6 - AA_D / 2   # battery centre, crosswise behind the board
FLOOR0, FLOOR1 = 0.4, 2.0              # chassis floor underside / top (PTFE feet stand 0.4 proud)
POD_Z0 = 0.9                            # pod lower edge
WALL = 1.8                              # pod wall
SPINE_X = -24.6                         # spine post + screw
KEY_X = -38.0                           # key pin under the curl foot
HINGE_X = 4.0                           # button flexure line
HINGE_T = 1.0
SW_GAP = 0.3
SEAM = 0.6
BANK = 10.0
ROLL = 0.0          # thumb-edge roll (deg); 0 = clean edge, the pod waist is the thumb groove

PCB_TOP = PCB_Z + PCB_T
WHEEL_Z = PCB_TOP + WH_C
WHEEL_TOP = WHEEL_Z + WH_D / 2

CREAM, CLAY, CHAR = "#F1E7D8", "#B4623F", "#3A3430"


def P(x, y):  # board coords -> mouse coords
    return XP + x, y


# =====================================================================
#  SHEET
# =====================================================================
CTRL = [(60.0, 16.4), (46.0, 19.4), (30.0, 22.4), (12.0, 27.0), (-6.0, 32.2), (-22.0, 34.0),
        (-36.0, 32.0), (-46.0, 25.0), (-50.0, 16.5), (-47.0, 11.6), (-40.0, 10.4), (-33.0, 10.4)]


def smooth(t):
    t = np.clip(t, 0.0, 1.0)
    return t * t * (3 - 2 * t)


def section(hw, ht, crown, phi, Lr, Mc=44, Mcap=7):
    """Closed 2D outline (b, n) of the sheet across its width: crowned, with the
    thumb edge (+b) rolling down by angle phi over the last Lr mm."""
    Lr = min(Lr, 0.45 * hw)
    u = np.linspace(-hw, hw, Mc)
    b0 = hw - Lr
    pts = []
    for uu in u:
        if phi < 1e-3 or uu <= b0:
            pts.append((uu, crown * (1 - (uu / hw) ** 2)))
        else:
            s0 = b0
            P0 = np.array([s0, crown * (1 - (s0 / hw) ** 2)])
            T0 = np.array([1.0, -2 * crown * s0 / hw ** 2])
            T0 /= np.linalg.norm(T0)
            N0 = np.array([-T0[1], T0[0]])
            rr = Lr / phi
            th = (uu - b0) / rr
            q = P0 + rr * math.sin(th) * T0 - rr * (1 - math.cos(th)) * N0
            pts.append(tuple(q))
    pts = np.array(pts)
    tang = np.gradient(pts, axis=0)
    tang /= np.linalg.norm(tang, axis=1)[:, None]
    nrm = np.stack([-tang[:, 1], tang[:, 0]], 1)
    top = pts + ht * nrm
    bot = pts - ht * nrm
    out = list(top)
    for k in range(1, Mcap):                       # thumb-end cap
        a = math.pi * k / Mcap
        out.append(pts[-1] + ht * (math.cos(a) * nrm[-1] + math.sin(a) * tang[-1]))
    out += list(bot[::-1])
    for k in range(1, Mcap):                       # pinky-end cap
        a = math.pi * k / Mcap
        out.append(pts[0] - ht * (math.cos(a) * nrm[0] + math.sin(a) * tang[0]))
    return np.array(out)


def sheet_body():
    C = W.catmull(CTRL, 18)
    n = len(C)
    peak = int(np.argmax(C[:, 1]))
    ix = int(np.argmax(C[:peak + 1, 0]))
    xmax = C[ix, 0]
    Wd = 34.5
    rings = []
    for i in range(n):
        x = C[i, 0]
        if i <= peak:
            u = max(0.0, max(x, 0) - 4) / (xmax - 4)
            hw = max(0.8, Wd * (1 - min(u, 1) ** 2.5) ** (1 / 2.5))
            ht = 0.8 + 0.6 * smooth((xmax - x) / 70)          # fine blade at the nose
            bank = BANK
            phi = math.radians(ROLL) * smooth((x + 30) / 18) * smooth((30 - x) / 22)
        else:
            f = (i - peak) / (n - 1 - peak)
            hw = Wd - 6.5 * f
            ht = 1.4
            bank = BANK * smooth(1 - f / 0.55)
            phi = math.radians(ROLL) * smooth(1 - f / 0.3) * smooth((x + 30) / 18)
        crown = 1.7 - 1.0 * math.exp(-((x - HINGE_X) / 7.0) ** 2) if i <= peak else 1.4
        sec = section(hw, ht, crown, phi, 13.0)
        be = math.radians(bank)
        b2 = sec[:, 0] * math.cos(be) - sec[:, 1] * math.sin(be)
        n2 = sec[:, 0] * math.sin(be) + sec[:, 1] * math.cos(be)
        a, b = C[max(i - 1, 0)], C[min(i + 1, n - 1)]
        T = (b - a) / np.linalg.norm(b - a)
        N = np.array([T[1], -T[0]])
        rings.append(np.stack([C[i, 0] + n2 * N[0], b2, C[i, 1] + n2 * N[1]], 1))
    Q = len(rings[0])
    V = np.concatenate(rings)
    Fc = []
    for i in range(n - 1):
        for k in range(Q):
            p0, p1 = i * Q + k, i * Q + (k + 1) % Q
            p2, p3 = (i + 1) * Q + (k + 1) % Q, (i + 1) * Q + k
            Fc += [[p0, p1, p2], [p0, p2, p3]]
    V = list(V)
    for i, flip in ((0, True), (n - 1, False)):
        ctr = len(V)
        V.append(np.mean(rings[i], 0))
        for k in range(Q):
            p0, p1 = i * Q + k, i * Q + (k + 1) % Q
            Fc.append([ctr, p1, p0] if flip else [ctr, p0, p1])
    return W.mesh_manifold(np.array(V), np.array(Fc)), C, peak


def zmid(C, peak, x):
    xs, zs = C[:peak + 1, 0][::-1], C[:peak + 1, 1][::-1]
    return float(np.interp(x, xs, zs))


def diamond_post(x, y, z0, z1, w):
    r = w / math.sqrt(2)
    poly = [[x + r, y], [x, y + r], [x - r, y], [x, y - r]]
    return F.prism(poly, z0, z1)


def make_sheet(S, C, peak):
    wx, wy = P(WH_X, WH_Y)
    s = S
    # button posts onto the click switches (diamond section: prints flat on its side)
    sb = math.sin(math.radians(BANK))
    for side in (1, -1):
        x, y = P(SW_X, side * SW_Y)
        top = zmid(C, peak, x) + y * sb
        s = s + diamond_post(x, y, PCB_TOP + SW_H + SW_GAP, top, 4.6)
    # spine post down to the chassis floor, with a pilot for the original screw
    zt = zmid(C, peak, SPINE_X)
    # 0.5 short of the floor: the screw pulls the sheet down onto the pod, the pod onto the base
    spine = Manifold.cylinder(zt - FLOOR1 - 0.5, 3.6, quality=48).translate([SPINE_X, 0, FLOOR1 + 0.5])
    spine = spine - Manifold.cylinder(11, 1.1, quality=24).translate([SPINE_X, 0, FLOOR1 - 1])
    s = s + spine
    # key-pin hole in the curl foot
    s = s - Manifold.cylinder(3.7, 1.75, quality=24).translate([KEY_X, 0, 7.0])   # blind: no dot on top
    # centre split between the buttons, relief hole, wheel slot
    cut = F.box(HINGE_X, 80, -SEAM / 2, SEAM / 2, 12, 60) + \
        Manifold.cylinder(48, 0.9, quality=24).translate([HINGE_X, 0, 12])
    cut = cut + F.stadium(wx, 21.5, WH_W + 1.6, 12, 60).translate([0, wy, 0])
    s = s - cut
    # flexure: thin the sheet from below along the hinge line
    groove = (S ^ S.translate([0, 0, -HINGE_T])) ^ F.box(HINGE_X - 1.2, HINGE_X + 1.2, -40, 40, 12, 60)
    s = s - groove
    return s


# =====================================================================
#  POD
# =====================================================================
POD = dict(a_f=52, a_b=48, w_l=32.5, w_r=32.0, n=2.4, H=46.0, hump=0.0, H_nose=40.0, H_tail=26.0,
           p=2.4, tuck=2.5)
TAIL_Z = 9.0


POD_PLAN = dict(a_f=49.0, a_b=47.0, w=34.0, n=2.7)
TUCK = 3.2      # quarter-round undercut at the pod's foot: lifts it visually off the desk


WAIST = (1.8, 11.0, 30.0)   # waist depth, height of the pinch, height where the wall is full width again


def inset_at(z):
    """How far the pod wall stands in from the plan outline at height z:
    a rounded tuck at the foot, then a soft concave waist, full width up top."""
    h = z - POD_Z0
    foot = TUCK - math.sqrt(max(TUCK ** 2 - (TUCK - h) ** 2, 0)) if h < TUCK else 0.0
    d, zp, zt = WAIST
    if z <= zp:
        w = d * smooth((z - POD_Z0) / (zp - POD_Z0))
    else:
        w = d * smooth((zt - z) / (zt - zp))
    return max(foot, w if z > POD_Z0 + 1.0 else foot)


def pod_form(g=0.0):
    """The pod as a loft: the plan outline, inset per height (tuck + waist),
    up past the sheet. g insets the whole thing (for the cavity)."""
    o = W.plan_outline(POD_PLAN["a_f"], POD_PLAN["a_b"], POD_PLAN["w"], POD_PLAN["n"], N=200)
    t = np.roll(o, -1, 0) - np.roll(o, 1, 0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    nrm = np.stack([t[:, 1], -t[:, 0]], 1)          # outward for a CCW outline
    if np.mean(np.sum(nrm * o, 1)) < 0:
        nrm = -nrm
    zs = list(np.linspace(POD_Z0, POD_Z0 + TUCK, 9)) + list(np.linspace(POD_Z0 + TUCK + 0.8, WAIST[2] + 2, 26)) + [70.0]
    rings = [np.column_stack([o - (inset_at(z) + g) * nrm, np.full(len(o), z)]) for z in zs]
    rings[0] = np.column_stack([o - (TUCK + g) * nrm, np.full(len(o), POD_Z0)])
    Q = len(o)
    V = np.concatenate(rings)
    Fc = []
    for i in range(len(rings) - 1):
        for k in range(Q):
            p0, p1 = i * Q + k, i * Q + (k + 1) % Q
            p2, p3 = (i + 1) * Q + (k + 1) % Q, (i + 1) * Q + k
            Fc += [[p0, p1, p2], [p0, p2, p3]]
    V = list(V)
    for i, flip in ((0, True), (len(rings) - 1, False)):
        c = len(V)
        V.append(np.mean(rings[i], 0))
        for k in range(Q):
            p0, p1 = i * Q + k, i * Q + (k + 1) % Q
            Fc.append([c, p1, p0] if flip else [c, p0, p1])
    m = W.mesh_manifold(np.array(V), np.array(Fc))
    if m.volume() < 0 or m.is_empty():
        m = W.mesh_manifold(np.array(V), np.array(Fc)[:, ::-1])
    return m


def scoop_prism(C, peak, dz=0.0):
    zu = zmid(C, peak, -26) - 1.4 - 0.4 - 1.2
    tail = W.catmull([(-26.0, zu), (-29.0, zu - 6.0), (-33.0, 15.0), (-38.0, TAIL_Z + 0.6),
                      (-44.0, TAIL_Z), (-60.0, TAIL_Z)], 10)
    poly = [(75.0, -1.0), (75.0, 100.0), (-26.0, 100.0)] + [(float(x), float(z + dz)) for x, z in tail] + \
           [(-70.0, TAIL_Z + dz), (-70.0, -1.0)]
    m = Manifold.extrude(CrossSection([poly]), 100).rotate([90, 0, 0]).translate([0, 50, 0])
    if m.volume() <= 0 or m.is_empty():
        m = Manifold.extrude(CrossSection([poly[::-1]]), 100).rotate([90, 0, 0]).translate([0, 50, 0])
    return m


def thumb_scoop(grow=0.0):
    return Manifold.sphere(1.0, 96).scale([24 + grow, 9 + grow, 10 + grow]).translate([12, 32.5 + 6.4, 18])


def make_pod(S, C, peak):
    solid = S ^ F.box(-27, 90, -80, 80, -5, 90)
    stack = Manifold.batch_boolean([solid.translate([0, 0, dz]) for dz in np.arange(-0.4, 60, 1.2)], OpType.Add)
    # under the buttons the rim drops 1.4 mm: click travel, and a reveal line that says "button"
    btn = S ^ F.box(HINGE_X + 1.5, 90, -80, 80, -5, 90)
    stack = stack + Manifold.batch_boolean([btn.translate([0, 0, dz]) for dz in np.arange(-1.4, 4, 0.6)], OpType.Add)
    # the sheet always overhangs the pod: clip the pod to the sheet's plan silhouette
    sil = S.project()
    roof = Manifold.extrude(sil.offset(-0.8, JoinType.Round, quality=48), 80).translate([0, 0, -5])
    roofc = Manifold.extrude(sil.offset(-0.8 - WALL, JoinType.Round, quality=48), 80).translate([0, 0, -5])
    outer = (pod_form() ^ scoop_prism(C, peak) ^ roof) - stack - thumb_scoop()
    cavity = (pod_form(WALL) ^ scoop_prism(C, peak, -WALL) ^ roofc) - stack.translate([0, 0, -WALL]) - thumb_scoop(WALL)
    pod = outer - cavity - F.box(-80, 80, -80, 80, -5, POD_Z0)
    # open roof over the board (the sheet's buttons close it from above)
    sec = cavity.slice(12.0)
    window = Manifold.extrude(sec, 60).translate([0, 0, 10.0]) ^ F.box(HINGE_X - 1.0, 90, -80, 80, 0, 90)
    pod = pod - window
    # spine hole, key pin on the tail
    # spine tube: the one screw pulls the sheet down and the base up against it
    tube = Manifold.cylinder(60, 5.0, quality=48).translate([SPINE_X, 0, FLOOR1 + 2.05]) ^ outer
    pod = pod + tube
    pod = pod - Manifold.cylinder(60, 3.9, quality=48).translate([SPINE_X, 0, 0])
    pod = pod + Manifold.cylinder(1.6, 1.5, quality=24).translate([KEY_X, 0, TAIL_Z - 0.2])
    pod = pod - curl_nest(S)
    return pod, cavity


def curl_nest(S, g=0.3):
    """The seat the sheet's curl foot drops into: the foot grown by g."""
    curl = S ^ F.box(-80, -27, -80, 80, -5, 90)
    d = [(0, 0, 0), (g, 0, 0), (-g, 0, 0), (0, g, 0), (0, -g, 0), (0, 0, g), (0, 0, -g)]
    return Manifold.batch_boolean([curl.translate(list(v)) for v in d], OpType.Add)


# =====================================================================
#  BASE (chassis) and DOOR
# =====================================================================
def base_outline(cavity):
    return cavity.slice(1.2).offset(-0.25, JoinType.Round)


def make_base(cavity):
    out = base_outline(cavity)
    wout = cavity.slice(8.6).offset(-0.3, JoinType.Round)     # walls fit inside the waist
    floor = Manifold.extrude(out, FLOOR1 - FLOOR0).translate([0, 0, FLOOR0])
    wall = Manifold.extrude(wout - wout.offset(-1.4, JoinType.Round), 8.5 - FLOOR1).translate([0, 0, FLOOR1])
    base = floor + wall

    # --- board: 4 standoff pads, 2 locating pegs, 4 snap hooks
    for hx, hy in HOLES:
        x, y = P(hx, hy)
        base = base + Manifold.cylinder(PCB_Z - FLOOR1, 2.6, quality=32).translate([x, y, FLOOR1])
        base = base + Manifold.cylinder(PCB_T + 1.0, 0.95, quality=24).translate([x, y, PCB_Z])
    for bx, by in ((-PCB_L / 2 + 3, 15.0), (-PCB_L / 2 + 3, -11.0)):
        x, y = P(bx, by)
        base = base + Manifold.cylinder(PCB_Z - FLOOR1, 2.4, quality=32).translate([x, y, FLOOR1])
    for bx, by, sx in ((-PCB_L / 2, 12.0, -1), (-PCB_L / 2, -11.0, -1), (PCB_L / 2, 9.5, 1), (PCB_L / 2, -9.5, 1)):
        x, y = P(bx, by)
        # arm just outside the board edge, hook lip reaching 0.8 mm over it
        xa0, xa1 = sorted((x + sx * 0.15, x + sx * 1.55))
        arm = F.box(xa0, xa1, y - 2.5, y + 2.5, FLOOR1, PCB_TOP + 1.2)
        xh0, xh1 = sorted((x - sx * 0.8, x + sx * 1.55))
        hook = F.box(xh0, xh1, y - 2.5, y + 2.5, PCB_TOP + 0.1, PCB_TOP + 1.2)
        base = base + arm + hook

    # --- sensor lens: pocket walls + floor window (LENS not yet measured)
    lx, ly = P(SEN_X, 0)
    pocket = F.box(lx - LENS["l"] / 2 - 1.2, lx + LENS["l"] / 2 + 1.2, ly - LENS["w"] / 2 - 1.2,
                   ly + LENS["w"] / 2 + 1.2, FLOOR1, FLOOR1 + 2.0)
    pocket = pocket - F.box(lx - LENS["l"] / 2, lx + LENS["l"] / 2, ly - LENS["w"] / 2, ly + LENS["w"] / 2, 0, 20)
    base = base + pocket
    base = base - F.box(lx - LENS["win"][0] / 2, lx + LENS["win"][0] / 2, ly - LENS["win"][1] / 2,
                        ly + LENS["win"][1] / 2, -1, FLOOR1 + 0.01)
    # --- on/off switch slot
    kx, ky = P(K1[0], K1[1])
    base = base - F.box(kx - K1[3] / 2 - 0.6, kx + K1[3] / 2 + 0.6, ky - K1[2] / 2 - 0.6, ky + K1[2] / 2 + 0.6, -1, 3)

    # --- battery: door opening, end walls, contact holders
    hx, hy = 8.3, 26.3
    base = base - F.box(XB - hx, XB + hx, YB - hy, YB + hy, -1, FLOOR1 + 0.01)
    for sx in (-1, 1):   # low walls along the battery's front/back
        base = base + F.box(*sorted((XB + sx * (hx + 3.0), XB + sx * (hx + 4.4))), YB - 22, YB + 22, FLOOR1 - 0.5, PCB_Z - 0.2)
    for sy in (-1, 1):   # contact holders: a 0.9 mm slot with a window for the spring / nub
        yc = YB + sy * 27.4
        blk = F.box(XB - 5.5, XB + 5.5, min(yc - sy * 1.3, yc + sy * 1.5), max(yc - sy * 1.3, yc + sy * 1.5), FLOOR1, 14.0)
        blk = blk - F.box(XB - 4.6, XB + 4.6, yc - 0.45, yc + 0.45, FLOOR1 + 1.0, 20)
        blk = blk - F.box(XB - 3.2, XB + 3.2, min(yc, yc - sy * 2), max(yc, yc - sy * 2), FLOOR1 + 3.5, 20)
        base = base + blk
    # --- spine screw: counterbore under the rear foot + locating collar
    base = base + (Manifold.cylinder(2.0, 4.8, quality=48) - Manifold.cylinder(3, 3.75, quality=48)).translate([SPINE_X, 0, FLOOR1])
    base = base - Manifold.cylinder(10, 1.25, quality=24).translate([SPINE_X, 0, -1])
    base = base - Manifold.cylinder(1.6, 2.6, quality=32).translate([SPINE_X, 0, FLOOR0 - 0.01])
    # --- PTFE foot recesses (10 mm dots, 0.4 deep)
    for fx, fy in ((44, 12), (44, -12), (SPINE_X, 0), (-40, 14), (-40, -14)):
        base = base - Manifold.cylinder(0.41, 5.2, quality=48).translate([fx, fy, FLOOR0 - 0.01])
    clip = cavity + Manifold.extrude(cavity.slice(POD_Z0 + 0.05), POD_Z0 + 1.0).translate([0, 0, -1.0])
    base = base ^ clip
    return base - curl_nest(S_GLOBAL[0])


def make_door():
    hx, hy = 8.3 - 0.2, 26.3 - 0.2
    door = F.box(XB - hx, XB + hx, YB - hy, YB + hy, FLOOR0, FLOOR1)
    for ty in (-14, 14):    # tongues over the floor at the back edge
        door = door + F.box(XB - hx - 2.6, XB - hx + 1.0, YB + ty - 4, YB + ty + 4, FLOOR1, FLOOR1 + 0.8)
    # snap latch at the front edge: arm up from the door, lip over the floor edge
    door = door + F.box(XB + hx - 1.6, XB + hx - 0.4, YB - 5, YB + 5, FLOOR1, FLOOR1 + 3.4)
    door = door + Manifold.extrude(CrossSection([[[0, 0], [1.6, 0], [0, 1.2]]]), 10).rotate([90, 0, 0]) \
        .translate([XB + hx - 0.4, YB + 5, FLOOR1 + 0.1])
    # fingernail notch
    door = door - F.box(XB + hx - 3.6, XB + hx - 1.8, YB - 4, YB + 4, FLOOR0 - 1, FLOOR0 + 0.9)
    return door


# =====================================================================
#  ELECTRONICS (stand-ins for the fit check and the exploded view)
# =====================================================================
def electronics():
    e = {}
    bx, by = XP, 0.0
    hl, hw, c = PCB_L / 2, PCB_W / 2, PCB_CH
    outline = [[bx - hl, by - hw], [bx + hl - c, by - hw], [bx + hl, by - hw + c], [bx + hl, by + hw - c],
               [bx + hl - c, by + hw], [bx - hl, by + hw]]
    pcb = F.prism(outline, PCB_Z, PCB_TOP)
    x0, y0 = P(SLOT[0], 0)
    pcb = pcb - F.box(x0, XP + SLOT[1], WH_Y - SLOT[2] / 2, WH_Y + SLOT[2] / 2, 0, 20)
    for hx_, hy_ in HOLES:
        x, y = P(hx_, hy_)
        pcb = pcb - Manifold.cylinder(5, 1.15, quality=24).translate([x, y, PCB_Z - 1])
    e["board"] = pcb
    for side in (1, -1):
        x, y = P(SW_X, side * SW_Y)
        e[f"switch{'L' if side > 0 else 'R'}"] = F.box(x - 3, x + 3, y - 3, y + 3, PCB_TOP, PCB_TOP + SW_H)
    x, y = P(SW_X, SWM_Y)
    e["switchM"] = F.box(x - 3, x + 3, y - 3, y + 3, PCB_TOP, PCB_TOP + 7.5)
    x, y = P(SW_X, ENC_Y)
    e["encoder"] = F.box(x - 5, x + 5, y - 2.2, y + 2.2, PCB_TOP, PCB_TOP + 9.5)
    wx, wy = P(WH_X, WH_Y)
    e["wheel"] = W.wheel(wx, WHEEL_TOP, WH_D, WH_W).translate([0, wy, 0])
    x, y = P(SEN_X + 1.0, 0)
    e["sensor"] = F.box(x - 5, x + 5, y - 5, y + 5, PCB_TOP, PCB_TOP + 3.2)
    x, y = P(PADS[0] + 1, PADS[1] + 7.5)
    e["capacitor"] = Manifold.cylinder(5.6, 2.5, quality=32).translate([x, y, PCB_TOP])
    lx, ly = P(SEN_X, 0)
    e["lens"] = F.box(lx - LENS["l"] / 2 + 0.2, lx + LENS["l"] / 2 - 0.2, ly - LENS["w"] / 2 + 0.2,
                      ly + LENS["w"] / 2 - 0.2, FLOOR1 + 0.2, PCB_Z - 0.05)
    kx, ky = P(K1[0], K1[1])
    e["onoff"] = F.box(kx - K1[3] / 2, kx + K1[3] / 2, ky - K1[2] / 2, ky + K1[2] / 2, 3.6, PCB_Z - 0.05)
    e["battery"] = Manifold.cylinder(AA_L, AA_D / 2, quality=64).rotate([90, 0, 0]) \
        .translate([XB, YB + AA_L / 2 - 0.6, FLOOR1 + AA_D / 2 + 0.1])
    return e


# =====================================================================
def main():
    os.makedirs(STL, exist_ok=True)
    S, C, peak = sheet_body()
    sheet = make_sheet(S, C, peak)
    S_GLOBAL.append(S)
    pod, cavity = make_pod(S, C, peak)
    base = make_base(cavity)
    door = make_door()
    elec = electronics()
    parts = dict(sheet=(sheet, CREAM), pod=(pod, CLAY), base=(base, "#E3D9CB"), door=(door, "#E3D9CB"))

    # ---- fit report: printed parts against the electronics and each other
    print("fit check (overlap volume, mm^3):")
    bad = 0
    for pn, (pm, _) in parts.items():
        for en, em in elec.items():
            v = (pm ^ em).volume()
            if v > 0.5:
                bad += 1
                print(f"  {pn:6s} x {en:10s} {v:8.1f}")
    names = list(parts)
    for i in range(len(names)):
        for j in range(i + 1, len(names)):
            v = (parts[names[i]][0] ^ parts[names[j]][0]).volume()
            if v > 0.5:
                bad += 1
                print(f"  {names[i]:6s} x {names[j]:10s} {v:8.1f}")
    print("  clean" if bad == 0 else f"  {bad} overlaps")
    wx, wy = P(WH_X, WH_Y)
    print(f"wheel shows {WHEEL_TOP - W.ztop_at(S, wx + 7.5, wy):.1f} mm above the sheet at the slot front,"
          f" {WHEEL_TOP - W.ztop_at(S, wx, wy + 5):.1f} beside it")
    for side in (1, -1):
        x, y = P(SW_X, side * SW_Y)
        print(f"post {'L' if side > 0 else 'R'}: {zmid(C, peak, x) + y * math.sin(math.radians(BANK)) - (PCB_TOP + SW_H + SW_GAP):.1f} mm long")

    allm = Manifold.batch_boolean([p for p, _ in parts.values()], OpType.Add)
    ext = F.to_trimesh(allm).extents
    print(f"size: {ext[0]:.1f} x {ext[1]:.1f} x {ext[2]:.1f} mm")

    # ---- export: print parts, plus render scenes (assembled, exploded)
    scene_a, scene_x = [], []
    lift = dict(sheet=66, pod=40, base=0, door=-14)
    for pn, (pm, col) in parts.items():
        F.to_trimesh(pm).export(os.path.join(STL, f"ergo_{pn}.stl"))
        F.to_trimesh(pm).export(os.path.join(OUT, f"eg_{pn}.stl"))
        F.to_trimesh(pm.translate([0, 0, lift[pn]])).export(os.path.join(OUT, f"egx_{pn}.stl"))
        scene_a.append(dict(file=f"eg_{pn}.stl", color=col, part=pn))
        scene_x.append(dict(file=f"egx_{pn}.stl", color=col, part=pn))
    F.to_trimesh(elec["wheel"]).export(os.path.join(OUT, "eg_wheel.stl"))
    scene_a.append(dict(file="eg_wheel.stl", color=CHAR, part="wheel"))
    ecol = dict(board="#3E7D4F", battery="#C98A2B", wheel=CHAR, lens="#BFD9E8")
    for en, em in elec.items():
        F.to_trimesh(em.translate([0, 0, 16])).export(os.path.join(OUT, f"egx_e_{en}.stl"))
        scene_x.append(dict(file=f"egx_e_{en}.stl", color=ecol.get(en, "#2B2B2B"), part="wheel"))
    meta_path = os.path.join(OUT, "scene.json")
    meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
    meta["ergo"] = dict(name="ergo", title="Ergo", parts=scene_a)
    meta["ergo_x"] = dict(name="ergo_x", title="Ergo exploded", parts=scene_x)
    json.dump(meta, open(meta_path, "w"), indent=1)


if __name__ == "__main__":
    main()
