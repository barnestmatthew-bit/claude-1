"""ERGO, the build version: a Ribbon mouse on the original TM250G pink base.

The pink base stays exactly as it is: the board, wheel, switches, lens, on/off
switch, USB storage slot and the X battery bay (one AA or one AAA, your choice),
with its own battery door. Only the pink top is replaced, by two printed parts:

  sheet  - the cream ribbon: palm rest, both buttons (flexure hinge), the rear
           curl. Snaps onto the pod with a printed peg; a hidden pin locates the curl.
  pod    - the clay body. Wraps the pink base like the old top did: two tongues
           hook into the base's front slots and the original screw goes up
           through the base into the pod's boss.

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
# Board measured by Atlas with a ruler (2026-12-25); positions read off the board photo.
PCB_L, PCB_W, PCB_T, PCB_CH = 35.5, 41.5, 1.6, 4.0     # depth, width, thickness (1.5-2), front chamfers
PCB_UNDER = 2.4                                         # parts under the board (4 mm incl. the board)
SW_X, SW_Y, SW_H = 8.95, 15.95, 8.0                     # click switches (pins in the board photo); top of the 1 mm button 8 mm above the board (Atlas)
SWM_Y = -8.95                                           # middle switch under the wheel axle (pins in the photo)
ENC_Y = 9.35                                            # wheel encoder (pins in the photo)
WH_X, WH_Y, WH_D, WH_W, WH_C = 7.6, 0.2, 20.0, 7.0, 8.9  # wheel: centre, dia, width, axle above board top (10.5 above its underside)
SLOT = (0.75, 14.75, 13.1)                              # board window under the wheel: x from, x to, width
SEN_X, SEN_Y = -7.75, 1.25   # +1.0 away from the switch side in all (sizing tests 3 and 4: the lens sat off the sensor)                              # sensor: 10 mm from the back edge, 21 mm from the switch side
K1 = (-7.25, -14.65, 2.0, 4.0)                          # on/off slider under the board: x, y, size y, travel x (1.5 mm slider)
PADS = (-15.85, -17.05)                                 # battery wire pads, rear right corner (photo)
HOLES = [(14.65, 13.0), (14.65, -13.0)]                 # board locating holes, 3.1 mm behind the front edge
# Clear sensor lens (moves over from the pink base): 15 across x 12 long, its optical
# centre 6 mm from its right (switch-side) end: the lens body runs 1.5 mm toward the LED.
LENS = dict(l=12.0, w=15.0, h=5.0, dy=-1.5, win=(6.0, 9.0))   # casing 5 mm tall (Atlas): sits on the floor, the sensor rests on it
FLOOR = 1.8
PCB_Z = FLOOR + LENS["h"]                              # board underside: floor + lens = 6.8 (the sensor is flush with the board underside; sizing test 2)
AA_L, AA_D = 50.5, 14.5

# The pink base (measured from the two base photos, AA = scale)
BASE_OUTLINE = np.loadtxt(os.path.join(HERE, "base_outline.csv"), delimiter=",")   # 113 x 62
BASE_H = 9.0            # ESTIMATE: height of the base's rim above the desk (no side photo yet)
BASE_R = 3.0            # the base's rounded bottom edge
BAY = (-22.0, 2.0)      # centre of the X battery bay
AA_ANG, AAA_ANG = -127.0, 132.0   # bay tube directions (deg from +x): AA front-left -> rear-right
SCREW = (-38.7, -0.2)   # the original screw, up through the base
BOSS_Z = 4.0            # ESTIMATE: top of the base's screw boss
FRONT_SLOTS = [(52.0, 11.0), (52.0, -11.0)]   # where the old top hooked in at the front
USB_BOX = (-5.0, 4.0, -8.0, 8.0, 12.0)        # receiver storage pocket: x0, x1, y0, y1, top

# =====================================================================
#  LAYOUT
# =====================================================================
XP = 25.85                # board centre: its front pegs fit (sizing test), front edge 3.1 mm ahead of them
POD_Z0 = 2.5              # pod lower edge: the base's rounded bottom shows below it
CLEAR = 0.3               # pod to base
WALL = 1.8                # pod wall
SPINE_X = -24.0           # sheet's snap peg, at the palm peak
FACE_X = -47.6            # where the curl's foot enters the pod's rear face
SLEEVE = (3.4, 8.5)       # clay collar round the foot: radius at the face, length it fades over
RINGS = []                # sheet sections
# curl neck: width factor against how far down the curl's back (0 top, 1 at the clay)
NECK = ([0.0, 0.2, 0.45, 0.65, 0.8, 0.92, 1.0], [1.0, 0.97, 0.86, 0.70, 0.56, 0.48, 0.46])
HINGE_X = 4.0             # button flexure line
HINGE_T = 0.6             # flexure skin: 3 layers at 0.2 mm, 5 mm long, so a click is light (PLA, ~0.1% strain)
HINGE_W = 5.0
FOOT_PIN = (-51.5, 1.35)   # locating pin on the pod's tail through the curl foot: x, radius
SW_GAP = 0.2             # post to switch: little free play before the click
SEAM = 0.6
BANK = 10.0
ROLL = 0.0                # thumb-edge roll (deg); 0 = clean edge, the pod waist is the thumb groove
TAIL_Z = BASE_H + WALL + CLEAR + 0.4

PCB_TOP = PCB_Z + PCB_T
WHEEL_Z = PCB_TOP + WH_C
WHEEL_TOP = WHEEL_Z + WH_D / 2

CREAM, CLAY, CHAR = "#F1E7D8", "#B4623F", "#3A3430"


def P(x, y):  # board coords -> mouse coords
    return XP + x, y


# =====================================================================
#  SHEET
# =====================================================================
CTRL = [(61.5, 15.8), (47.0, 19.1), (30.0, 22.4), (12.0, 27.0), (-6.0, 32.2), (-24.0, 34.2),
        (-41.0, 32.6), (-53.5, 26.0), (-59.5, 18.0), (-57.5, TAIL_Z + 2.6), (-52.5, TAIL_Z + 2.0),
        (-49.5, TAIL_Z + 2.0), (-46.3, TAIL_Z + 2.1)]
# the board sits 1.8 mm higher than first guessed and the switches are 8 mm tall (Atlas):
# lift the sheet 2 mm over the buttons and palm, easing to nothing at the curl's foot
SHEET_LIFT = 0.0          # not needed once the board came down 2.4 mm (sizing test 2)
CTRL = [(x, z + SHEET_LIFT * min(max((x + 53.5) / 29.5, 0.0), 1.0)) for x, z in CTRL]   # foot rides 0.6 above the shelf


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


_neck = __import__('scipy.interpolate', fromlist=['PchipInterpolator']).PchipInterpolator(*NECK)


def sheet_body(neck=True):
    C = W.catmull(CTRL, 18)
    n = len(C)
    peak = int(np.argmax(C[:, 1]))
    low = peak + int(np.argmin(C[peak:, 1]))      # where the curl's back meets the tail
    ix = int(np.argmax(C[:peak + 1, 0]))
    xmax = C[ix, 0]
    Wd = 35.0
    rings = []
    for i in range(n):
        x = C[i, 0]
        if i <= peak:
            u = max(0.0, max(x, 0) - 4) / (xmax - 4)
            hw = max(0.8, Wd * (1 - min(u, 1) ** 3.5) ** (1 / 3.5))
            ht = 0.8 + 0.6 * smooth((xmax - x) / 70)          # fine blade at the nose
            bank = BANK
            phi = math.radians(ROLL) * smooth((x + 30) / 18) * smooth((30 - x) / 22)
        else:
            f = (i - peak) / (n - 1 - peak)
            # the foot tapers, thinner and a little narrower, as it goes into the clay
            tf = smooth((f - 0.55) / 0.45)
            # seen from behind, the curl's back pinches in like a vase neck as it comes
            # down, and meets the clay at about 60% of the pod's width (Atlas's sketch)
            zc = C[i, 1] if i <= low else C[low, 1]
            sd = min(max((C[peak, 1] - zc) / (C[peak, 1] - C[low, 1]), 0.0), 1.0)
            hw = (Wd - 6.5 * f) * (float(_neck(sd)) if neck else 1.0)
            ht = 1.4 - 0.75 * tf
            bank = BANK * smooth(1 - f / 0.55)
            phi = math.radians(ROLL) * smooth(1 - f / 0.3) * smooth((x + 30) / 18)
        crown = 1.7 - 1.0 * math.exp(-((x - HINGE_X) / 7.0) ** 2) if i <= peak else 1.4 - 0.65 * tf
        sec = section(hw, ht, crown, phi, 13.0)
        be = math.radians(bank)
        b2 = sec[:, 0] * math.cos(be) - sec[:, 1] * math.sin(be)
        n2 = sec[:, 0] * math.sin(be) + sec[:, 1] * math.cos(be)
        a, b = C[max(i - 1, 0)], C[min(i + 1, n - 1)]
        T = (b - a) / np.linalg.norm(b - a)
        N = np.array([T[1], -T[0]])
        rings.append(np.stack([C[i, 0] + n2 * N[0], b2, C[i, 1] + n2 * N[1]], 1))
        RINGS.append((sec, be, C[i].copy(), N.copy(), i > peak))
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


def peg_levels(S):
    """Top of the peg (1 mm into the sheet) and the underside of the pod roof it passes."""
    col = S ^ F.box(SPINE_X - 0.05, SPINE_X + 0.05, -0.05, 0.05, 0, 80)
    zu = col.bounding_box()[2]               # sheet underside over the peg
    return zu + 1.0, zu - 0.4 - WALL


def make_sheet(S, C, peak):
    wx, wy = P(WH_X, WH_Y)
    s = S
    # button posts onto the click switches (diamond section: prints flat on its side)
    sb = math.sin(math.radians(BANK))
    for side in (1, -1):
        x, y = P(SW_X, side * SW_Y)
        top = zmid(C, peak, x) + y * sb
        s = s + diamond_post(x, y, PCB_TOP + SW_H + SW_GAP, top, 4.6)
    # snap peg: clicks through a hole in the pod's roof (split, with a barb)
    zt, zr = peg_levels(S)
    # solid press-fit peg (a split snap would bend across its print layers and break):
    # four crush ribs 0.1 mm into the hole, a lead-in chamfer, a drop of glue if loose
    zb = zr - 3.0
    peg = Manifold.cylinder(zt - zb, 2.9, quality=48).translate([SPINE_X, 0, zb + 0.0])
    peg = peg ^ Manifold.cylinder(zt - zb, 2.0, 2.0 + (zt - zb), quality=48).translate([SPINE_X, 0, zb])  # 45 deg lead-in
    for a in range(4):
        rib = F.box(-0.4, 0.4, 2.6, 3.08, zb + 0.9, zr + WALL).rotate([0, 0, 45 + 90 * a])   # 0.03 crush (0.1 was too hard)
        peg = peg + (rib.translate([SPINE_X, 0, 0]) ^ Manifold.cylinder(zt - zb, 2.0, 2.0 + (zt - zb), quality=48).translate([SPINE_X, 0, zb]))
    s = s + peg
    # hole in the curl foot for the pod's locating pin
    s = s - Manifold.cylinder(6.55, FOOT_PIN[1] + 0.3, quality=32).translate([FOOT_PIN[0], 0, TAIL_Z - 5])   # blind: 0.4 mm skin stays on top
    # centre split between the buttons, relief hole, wheel slot
    cut = F.box(HINGE_X, 80, -SEAM / 2, SEAM / 2, 12, 60) + \
        Manifold.cylinder(48, 0.9, quality=24).translate([HINGE_X, 0, 12])
    cut = cut + F.stadium(wx, 23.5, WH_W + 2.6, 12, 60).translate([0, wy, 0])   # 1 mm round the original wheel
    s = s - cut
    # flexure: thin the sheet from below along the hinge line
    groove = (S ^ S.translate([0, 0, -HINGE_T])) ^ F.box(HINGE_X - HINGE_W / 2, HINGE_X + HINGE_W / 2, -40, 40, 12, 60)
    s = s - groove
    return s


# =====================================================================
#  POD
# =====================================================================


WAIST = (1.6, 16.0, 30.0)   # waist depth, height of the pinch, height where the wall is full width again


def inset_at(z):
    """How far the pod wall stands in from its foot outline at height z: straight
    round the pink base, then a soft concave waist, full width again up top."""
    d, zp, zt = WAIST
    z0 = BASE_H + 1.0
    if z <= z0:
        return 0.0
    if z <= zp:
        return d * smooth((z - z0) / (zp - z0))
    return d * smooth((zt - z) / (zt - zp))


def pod_form(g=0.0):
    """The pod as a loft: the plan outline, inset per height (tuck + waist),
    up past the sheet. g insets the whole thing (for the cavity)."""
    cs0 = CrossSection([BASE_OUTLINE.tolist()]).offset(CLEAR + WALL, JoinType.Round, quality=48)
    o = np.array(cs0.to_polygons()[0])
    o = o[np.linspace(0, len(o), 220, endpoint=False).astype(int)]
    t = np.roll(o, -1, 0) - np.roll(o, 1, 0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    nrm = np.stack([t[:, 1], -t[:, 0]], 1)          # outward for a CCW outline
    if np.mean(np.sum(nrm * o, 1)) < 0:
        nrm = -nrm
    zs = [POD_Z0 - 1.0] + list(np.linspace(BASE_H + 1.0, WAIST[2] + 2, 24)) + [70.0]
    rings = [np.column_stack([o - (inset_at(z) + g) * nrm, np.full(len(o), z)]) for z in zs]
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


def scoop_prism(C, peak, dz=0.0, dx=0.0):
    zu = zmid(C, peak, -26) - 1.4 - 0.4 - 1.2
    tail = W.catmull([(-26.0, zu), (-31.0, zu - 3.0), (-38.0, 27.0), (-43.0, 23.5),
                      (-46.0, 18.0), (-47.6, TAIL_Z + 2.2), (-51.0, TAIL_Z + 0.1), (-56.0, TAIL_Z),
                      (-61.0, TAIL_Z), (-66.0, TAIL_Z)], 10)
    poly = [(75.0, 100.0), (-26.0, 100.0)] + [(float(x), float(z + dz)) for x, z in tail] + \
           [(-70.0, TAIL_Z + dz), (-70.0, -5.0), (75.0, -5.0)]
    m = Manifold.extrude(CrossSection([poly]), 100).rotate([90, 0, 0]).translate([0, 50, 0])
    if m.volume() <= 0 or m.is_empty():
        m = Manifold.extrude(CrossSection([poly[::-1]]), 100).rotate([90, 0, 0]).translate([0, 50, 0])
    # height field over the back: the tail profile, its steep rear wall curving
    # forward toward the sides so it rolls round into them like the rest of the pod
    # (dx moves it forward for the cavity, so steep faces keep their wall thickness)
    tx, tz = np.asarray(tail)[:, 0][::-1], np.asarray(tail)[:, 1][::-1]
    def h(x, y):
        if x > -26.5:
            return 120.0
        xs = x - 7.0 * (max(abs(y) - 14.0, 0.0) / 20.0) ** 2 - dx     # stays square over the battery tubes
        e = smooth((-26.5 - x) / 3.0)
        return (1 - e) * 120.0 + e * float(np.interp(xs, tx, tz)) + dz
    box = F.box(-70, -24, -50, 50, -6, 1).refine(120)
    def warp(v):
        if v[2] > 0:
            return [v[0], v[1], h(v[0], v[1])]
        return v
    return m ^ (box.warp(warp) + F.box(-24.0 - 1e-3, 80, -50, 50, -6, 101))


def thumb_scoop(grow=0.0):
    return Manifold.sphere(1.0, 96).scale([24 + grow, 9 + grow, 10 + grow]).translate([12, 33.1 + 6.4, 21])


def make_pod(S, C, peak, Sfull=None):
    """S: the sheet as built; the pod's own shape follows Sfull, the sheet without
    the curl's neck pinch, so pinching the white never changes the orange."""
    S_real, S = S, (Sfull if Sfull is not None else S)
    solid = S ^ F.box(-27, 90, -80, 80, -5, 90)
    stack = Manifold.batch_boolean([solid.translate([0, 0, dz]) for dz in np.arange(-0.4, 60, 1.2)], OpType.Add)
    # under the buttons the rim drops 1.4 mm: click travel, and a reveal line that says "button"
    btn = S ^ F.box(HINGE_X + 1.5, 90, -80, 80, -5, 90)
    stack = stack + Manifold.batch_boolean([btn.translate([0, 0, dz]) for dz in np.arange(-1.4, 4, 0.6)], OpType.Add)
    # the sheet always overhangs the pod: clip the pod to the sheet's plan silhouette
    sil = S.project()
    low = F.box(-90, 90, -90, 90, -5, BASE_H + 2.5)      # the skirt round the base may stand proud
    roof = Manifold.extrude(sil.offset(-0.8, JoinType.Round, quality=48), 80).translate([0, 0, -5]) + low
    roofc = Manifold.extrude(sil.offset(-0.8 - WALL, JoinType.Round, quality=48), 80).translate([0, 0, -5]) + low
    outer = (pod_form() ^ scoop_prism(C, peak) ^ roof) - stack - thumb_scoop()
    outer = outer - (gills() - pod_form(GILLS['depth']))          # grooves only: the wall stays closed
    outer = outer - back_neck_cut()
    # left rear (thumb side, seen from behind): round the crease where the side meets the back
    outer = soften_back(outer, r=4.0, vox=0.25, box=(-52.0, -14.0, 8.0, 40.0, TAIL_Z + 0.6, 34.0), lift=0.8)
    cavity = (pod_form(WALL) ^ scoop_prism(C, peak, -WALL, WALL) ^ roofc) - stack.translate([0, 0, -WALL]) - thumb_scoop(WALL + 0.9)   # (ellipsoid grown along its axes: a bit extra keeps the wall full)
    cavity = cavity - back_neck_cut(WALL)
    pod = outer - cavity - F.box(-80, 80, -80, 80, -5, POD_Z0)
    # open roof over the board (the sheet's buttons close it from above)
    sec = cavity.slice(12.0)
    # (kept inside the cavity's own walls, so the waisted walls keep their full thickness)
    window = (Manifold.extrude(sec, 60).translate([0, 0, 10.0]) ^ F.box(HINGE_X - 1.0, 90, -80, 80, 0, 90) ^ pod_form(WALL) ^ roofc) - thumb_scoop(WALL + 0.9)
    pod = pod - window
    # screw boss: the original screw comes up through the base into it
    boss = Manifold.cylinder(60, 3.2, quality=48).translate([SCREW[0], SCREW[1], BOSS_Z + 0.1]) ^ outer
    pod = pod + boss - Manifold.cylinder(60, 0.8, quality=24).translate([SCREW[0], SCREW[1], 0])   # pilot for the 2 mm screw
    # front tongues: hook into the two slots the old top used
    for tx, ty in FRONT_SLOTS:
        pod = pod + F.box(tx - 0.6, tx + 0.6, ty - 3, ty + 3, POD_Z0, BASE_H + 3)          # from the bed: prints without support
        pod = pod + (F.box(tx - 0.6, 62, ty - 3, ty + 3, BASE_H + 0.6, BASE_H + 3) ^ outer)   # bridge to the wall
        pod = pod + F.box(tx + 0.6, tx + 1.4, ty - 3, ty + 3, POD_Z0, 4.2)
    # hole for the sheet's snap peg, key pin on the tail
    pod = pod - Manifold.cylinder(60, 3.05, quality=48).translate([SPINE_X, 0, 0])
    # locating pin up through the curl's foot (stops the sheet turning about its peg)
    pod = pod + Manifold.cylinder(2.0, FOOT_PIN[1], quality=32).translate([FOOT_PIN[0], 0, TAIL_Z - 0.6])   # stops 0.15 under the hole's top: hidden
    pod = pod - curl_nest(S_real)
    return pod, cavity


# the pod's back seen from behind: half-width against height, from Atlas's pen strokes
# on the 3D model (2026-12-25), made symmetric. Full at the very back, fading out forward.
BACK_NECK = ([11.0, 12.5, 15.0, 19.0, 22.0, 24.5, 27.0, 29.5, 32.0, 36.0, 60.0],
             [21.5, 19.5, 17.0, 15.6, 15.8, 18.0, 21.0, 25.0, 28.5, 31.0, 36.0])   # a hair wider low down: AAA tube
BACK_FADE = (-48.5, -42.5)     # x where the neck is full, x where it has faded away


def back_neck_cut(inset=0.0):
    """Two side cutters that pinch the pod's back into a neck under the white's."""
    zs, ws = BACK_NECK
    def wlim(x, z):
        if z < TAIL_Z + 0.1:
            return 80.0
        w = float(np.interp(z, zs, ws))
        # full behind the battery tube ends; above them (z > 21) it may reach further forward
        hi = smooth((z - 17.0) / 12.0)
        x0 = BACK_FADE[0] + 5.0 * hi
        x1 = BACK_FADE[1] + 6.0 * hi
        f = smooth((x - x0) / (x1 - x0))
        w = w + (45.0 - w) * f
        w = w + (60.0 - w) * smooth((TAIL_Z + 2.6 - z) / 2.2)      # ease out at the shelf: no notch
        return w - inset
    box = F.box(-72, -28, 0, 1, TAIL_Z + 0.1, 70).refine(110)
    m = box.warp(lambda v: [v[0], wlim(v[0], v[2]) if v[1] < 0.5 else 80.0, v[2]])
    return m + m.mirror([0, 1, 0])


GILLS = dict(n=5, x0=22.0, pitch=8.0, z0=4.6, z1=15.5, lean=7.0, bow=2.6, w=1.7, depth=0.9)


def gills():
    """Swept gill grooves for both flanks of the pod: thin crescents that lean back
    and bow, longest in the middle, cut 0.9 mm into the 1.8 mm wall."""
    g = GILLS
    cuts = []
    for k in range(g["n"]):
        u = k / (g["n"] - 1)
        size = 0.72 + 0.28 * math.sin(math.pi * u)           # middle ones tallest
        zc = (g["z0"] + g["z1"]) / 2
        hz = (g["z1"] - g["z0"]) / 2 * size
        xb = g["x0"] - k * g["pitch"]
        t = np.linspace(0, 1, 40)
        z = zc - hz + 2 * hz * t
        spine = xb - g["lean"] * t * size - g["bow"] * np.sin(math.pi * t)
        half = g["w"] / 2 * np.sin(math.pi * t) ** 0.7 + 0.05
        pts = [(float(a + b), float(c)) for a, b, c in zip(spine, half, z)] + \
              [(float(a - b), float(c)) for a, b, c in zip(spine[::-1], half[::-1], z[::-1])]
        cs = CrossSection([pts])
        if cs.area() <= 0:
            cs = CrossSection([pts[::-1]])
        cuts.append(Manifold.extrude(cs, 120).rotate([90, 0, 0]).translate([0, 60, 0]))
    return Manifold.batch_boolean(cuts, OpType.Add)


def soften_back(m, r=3.0, vox=0.3, box=(-62.0, -20.0, -40.0, 40.0, 12.5, 40.0), lift=0.25):
    """Round every convex edge of the pod's back (morphological opening of radius r,
    on a distance field), so the corners left showing beside the curl's neck flow
    instead of standing as crisp pillars. Only material is removed; where nothing
    changes the exact surface is kept."""
    from scipy import ndimage
    from skimage import measure
    x0, x1, y0, y1, z0, z1 = box
    xs, ys, zs = (np.arange(a, b + vox, vox) for a, b in ((x0, x1), (y0, y1), (z0, z1)))
    v = _raster(m, xs, ys, zs)
    # extend the solid below the box so the floor of the box is not seen as an edge
    v = np.concatenate([np.repeat(v[:1], 12, 0), v], 0)
    er = ndimage.distance_transform_edt(v) * vox > r
    op = ndimage.distance_transform_edt(~er) * vox             # distance to the eroded core
    op = op[12:]
    rem = ndimage.gaussian_filter(op - r - lift, 2.4)          # > 0: outside the opened solid
    rem[:, [0, -1], :] = rem[:, :, [0, -1]] = -1.0
    rem[[0, -1]] = -1.0
    if rem.max() <= 0:
        return m
    vv, f, _, _ = measure.marching_cubes(rem, 0.0, spacing=(vox, vox, vox))
    vv = vv[:, ::-1] + [x0, y0, z0]
    cut = W.mesh_manifold(vv, f[:, ::-1])
    if cut.volume() < 0:
        cut = W.mesh_manifold(vv, f)
    # stay off the front and the box walls
    cut = cut ^ F.box(x0 + 0.6, x1 - 0.6, y0 + 0.6, y1 - 0.6, z0, z1 - 0.6)
    return m - cut


def _raster(m, xs, ys, zs):
    """Inside mask of a manifold on a voxel grid, one slice per z (even-odd fill)."""
    from skimage.draw import polygon as _poly
    vol = np.zeros((len(zs), len(ys), len(xs)), bool)
    dx = xs[1] - xs[0]
    for k, z in enumerate(zs):
        for p in m.slice(float(z)).to_polygons():
            p = np.asarray(p)
            rr, cc = _poly((p[:, 1] - ys[0]) / dx, (p[:, 0] - xs[0]) / dx, vol.shape[1:])
            vol[k, rr, cc] ^= True
    return vol


def blend(pod, S, k=3.2, vox=0.25):
    """Clay that flows out of the pod's tail and up round the curl's foot: a smooth
    union of the two as distance fields, so the white strip seems to grow out of
    the orange body. Returns only the added clay."""
    from scipy import ndimage
    from skimage import measure
    x0, x1, y0, y1, z0, z1 = -63.0, -38.0, -38.0, 38.0, TAIL_Z - 5.0, TAIL_Z + 9.0
    xs, ys, zs = (np.arange(a, b + vox, vox) for a, b in ((x0, x1), (y0, y1), (z0, z1)))
    foot = S ^ F.box(-80, -38, -80, 80, -5, TAIL_Z + 4.5)
    def sdf(m):
        v = _raster(m, xs, ys, zs)
        return (ndimage.distance_transform_edt(~v) - ndimage.distance_transform_edt(v)) * vox
    a, b = sdf(pod), sdf(foot)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    d = b * (1 - h) + a * h - k * h * (1 - h)
    # where the blend adds (almost) nothing, sink it under the real pod surface so the
    # exact pod shows there and only the fillet itself comes from the voxel field
    g = a - d
    d = d + 0.8 * np.clip(1 - g / 1.4, 0, 1)
    d = ndimage.gaussian_filter(d, 1.6)
    d[[0, -1], :, :] = d[:, [0, -1], :] = d[:, :, [0, -1]] = 1.0       # close the field at the box walls
    v, f, _, _ = measure.marching_cubes(d, 0.0, spacing=(vox, vox, vox))
    v = v[:, ::-1] + [x0, y0, z0]
    m = W.mesh_manifold(v, f[:, ::-1])
    if m.volume() < 0:
        m = W.mesh_manifold(v, f)
    # keep it only near the foot: fade region, not the whole tail
    keep = F.box(-63, -40.5, -80, 80, TAIL_Z - 1.2, TAIL_Z + 8.0)
    # the clay hugs the foot's sides and underside but never films over its top
    over = Manifold.batch_boolean([foot.translate([0, 0, dz]) for dz in np.arange(0.4, 4.5, 0.4)], OpType.Add)
    return (m ^ keep) - pod - over


def curl_nest(S, g=0.3):
    """The seat the sheet's curl foot drops into: the foot grown by g."""
    curl = S ^ F.box(-80, -27, -80, 80, -5, 90)
    d = [(0, 0, 0), (g, 0, 0), (-g, 0, 0), (0, g, 0), (0, -g, 0), (0, 0, g), (0, 0, -g)]
    return Manifold.batch_boolean([curl.translate(list(v)) for v in d], OpType.Add)


# =====================================================================
#  PINK BASE (reused as it is: a stand-in for the fit check and the views)
# =====================================================================
def tube(cx, cy, ang, length, r, z):
    t = Manifold.cylinder(length, r, quality=48, center=True).rotate([0, 90, 0]).rotate([0, 0, ang])
    return t.translate([cx, cy, z])


def make_pink_base():
    cs = CrossSection([BASE_OUTLINE.tolist()])
    layers = []
    for i in range(6):                     # rounded bottom edge
        z0 = BASE_R * i / 6
        inset = BASE_R - math.sqrt(max(BASE_R ** 2 - (BASE_R - (z0 + BASE_R / 12)) ** 2, 0))
        layers.append(Manifold.extrude(cs.offset(-inset, JoinType.Round, quality=32), BASE_R / 6 + 0.01).translate([0, 0, z0]))
    shell = Manifold.batch_boolean(layers + [Manifold.extrude(cs, BASE_H - BASE_R).translate([0, 0, BASE_R])], OpType.Add)
    shell = shell - Manifold.extrude(cs.offset(-1.6, JoinType.Round, quality=32), 40).translate([0, 0, 1.8])
    # the X battery bay: AA and AAA tubes, open where the battery sits
    bx, by = BAY
    zc = 1.8 + AA_D / 2 + 0.5
    bay = tube(bx, by, AA_ANG, 57, AA_D / 2 + 1.4, zc) + tube(bx, by, AAA_ANG, 50, 5.3 + 1.4, 1.8 + 5.8)
    bay = bay - tube(bx, by, AA_ANG, 52, AA_D / 2 + 0.3, zc) - tube(bx, by, AAA_ANG, 46, 5.6, 1.8 + 5.8)
    shell = shell + (bay ^ F.box(-90, 90, -90, 90, 0, 40))
    # screw boss, receiver pocket, slots for the top's tongues
    shell = shell + Manifold.cylinder(BOSS_Z, 3.0, quality=32).translate([SCREW[0], SCREW[1], 0])
    shell = shell - Manifold.cylinder(20, 1.2, quality=24).translate([SCREW[0], SCREW[1], -1])
    x0, x1, y0, y1, zt = USB_BOX
    shell = shell + (F.box(x0, x1, y0, y1, 0, zt) - F.box(x0 + 1.2, x1 - 1.2, y0 + 1.2, y1 - 1.2, -1, zt - 1.2))
    for tx, ty in FRONT_SLOTS:
        shell = shell - F.box(tx - 1, tx + 3, ty - 3.4, ty + 3.4, 2.8, 4.6)
    return shell


# =====================================================================
#  NEW PRINTED BASE (the original pink base's walls rise to ~21 mm mid-length, too tall
#  for this shell: side photo 2026-12-25). Same footprint, same X battery bay (AA or
#  AAA), low 9 mm walls. The original's battery contacts, clear sensor lens and
#  (optional) PTFE feet move across to it.
# =====================================================================
FLOOR = 1.8
# contacts (Atlas, ruler): staple-thin plates; AA 11.5 / 10 wide, ~10 tall, spring 9 mm free;
# AAA 11 / 10 wide, 9-10 tall, spring 6 mm free. Plate-to-plate = battery + this:
CONTACT_GAP = dict(AA=3.5, AAA=2.5)
FEET = [(44, 12), (44, -12), (-40, 14), (-40, -14), (0, 0)]


LIP_T, LIP_H = 0.8, 1.2   # inner lip on the battery side of each contact slot: thickness, height above the slot floor


def bay_tube(ang, r_in, length, zc, slot_w, slot_z0):
    """One open-top battery cradle. length: between the two contact plates. Each end has
    a 0.8 mm slot (slot_w wide, from slot_z0 up) that a contact plate slides down into.
    Behind the plate (away from the battery) the end wall is full height; on the battery
    side only a low 0.8 mm lip holds the plate's bottom edge, so the contact is clear
    (sizing test 3: a full inner wall blocked the terminal)."""
    bx, by = BAY
    length = length + 2 * LIP_T                      # room for the two lips
    L = length + 2 * (0.8 + 1.4)                     # plate slots + end walls
    outer = tube(bx, by, ang, L, r_in + 1.4, zc)
    cut = tube(bx, by, ang, length, r_in, zc)
    for sgn in (-1, 1):
        d = sgn * (length / 2 + 0.4)
        cx, cy = bx + d * math.cos(math.radians(ang)), by + d * math.sin(math.radians(ang))
        cut = cut + F.box(-0.4, 0.4, -slot_w / 2, slot_w / 2, slot_z0, 60).rotate([0, 0, ang]).translate([cx, cy, 0])
    # open top: cut above the centreline + 1 mm so the battery clicks in from above
    cut = cut + (tube(bx, by, ang, length + 1.6, r_in + 2.0, zc) ^ F.box(-90, 90, -90, 90, zc + 1.0, 60))
    # battery-side wall of each slot: everything above a low lip goes; the lip itself stays
    for sgn in (-1, 1):
        lo, hi = sorted((sgn * (length / 2 - LIP_T), sgn * length / 2))
        win = F.box(lo, hi, -slot_w / 2 - 0.6, slot_w / 2 + 0.6, slot_z0 + LIP_H, 60)
        lip = F.box(lo, hi, -slot_w / 2 - 0.03, slot_w / 2 + 0.03, -10, slot_z0 + LIP_H)   # 0.03: no edge-on-edge touch
        cut = cut + win.rotate([0, 0, ang]).translate([bx, by, 0])
        cut = cut - lip.rotate([0, 0, ang]).translate([bx, by, 0])
    return outer, cut


CLIP_IN = 0.425  # each clip in 0.425 mm, 0.85 mm closer together in total (sizing test 3)


def snap_hook(x, y, n):
    """Springy board clip on a side edge at (x, y): n = +1 for the left edge, -1 for the right.
    A 1 mm arm 0.3 mm off the edge, a 45 deg ramp that the board pushes past, a 0.6 mm lip,
    and two separate ledges beside it that carry the board."""
    face = y - n * CLIP_IN                            # arm's inner face, pulled in past the nominal board edge (sizing test 3)
    zb = PCB_TOP + 0.1
    arm = F.box(x - 2.5, x + 2.5, *sorted((face, face + n * 1.3)), FLOOR, zb + 1.2)   # 1.3 x 5 mm: sturdier
    # wedge: 0.9 mm lip at the bottom, sloping up 45 deg-ish to the arm at the top
    y0, y1 = sorted((face - n * 0.7, face + n * 0.05))
    ya, yb = sorted((face, face + n * 0.05))
    lip = Manifold.hull(F.box(x - 2.5, x + 2.5, y0, y1, zb, zb + 0.05) + F.box(x - 2.5, x + 2.5, ya, yb, zb + 1.15, zb + 1.2))
    m = arm + lip
    for dx in (-3.9, 3.9):                            # ledges under the board edge, free of the arm
        m = m + F.box(x + dx - 0.9, x + dx + 0.9, *sorted((y - n * 1.0, y + n * 0.6)), FLOOR, PCB_Z)
    return m


def make_base():
    cs = CrossSection([BASE_OUTLINE.tolist()])
    layers = []
    for i in range(6):                     # rounded bottom edge
        z0 = BASE_R * i / 6
        inset = BASE_R - math.sqrt(max(BASE_R ** 2 - (BASE_R - (z0 + BASE_R / 12)) ** 2, 0))
        layers.append(Manifold.extrude(cs.offset(-inset, JoinType.Round, quality=32), BASE_R / 6 + 0.01).translate([0, 0, z0]))
    base = Manifold.batch_boolean(layers + [Manifold.extrude(cs, BASE_H - BASE_R).translate([0, 0, BASE_R])], OpType.Add)
    base = base - Manifold.extrude(cs.offset(-1.6, JoinType.Round, quality=32), 40).translate([0, 0, FLOOR])
    # X battery bay: AA one way, AAA the other
    za, zb_ = FLOOR + AA_D / 2 + 0.5, FLOOR + 5.8
    wa, ca = bay_tube(AA_ANG, AA_D / 2 + 0.3, AA_L + CONTACT_GAP["AA"], za, 12.2, za - 5.2)
    wb, cb = bay_tube(AAA_ANG, 5.6, 44.5 + CONTACT_GAP["AAA"], zb_, 11.6, zb_ - 5.0)
    base = base + wa + wb - ca - cb
    base = base ^ Manifold.extrude(cs, 60)
    # screw boss: the original screw comes up from underneath into the pod's boss
    base = base + Manifold.cylinder(BOSS_Z, 3.0, quality=32).translate([SCREW[0], SCREW[1], 0])
    # screw (Atlas): 2 mm thread, 3.5 mm head, 9 mm long
    base = base - Manifold.cylinder(20, 1.15, quality=24).translate([SCREW[0], SCREW[1], -1])
    base = base - Manifold.cylinder(1.6, 2.0, quality=32).translate([SCREW[0], SCREW[1], -0.01])   # head recess
    # receiver storage pocket
    x0, x1, y0, y1, zt = USB_BOX
    base = base + (F.box(x0, x1, y0, y1, 0, zt) - F.box(x0 + 1.2, x1 - 1.2, y0 + 1.2, y1 - 1.2, FLOOR, zt + 1))
    # front slots for the pod's tongues
    for tx, ty in FRONT_SLOTS:
        base = base - F.box(tx - 1, tx + 2.4, ty - 3.4, ty + 3.4, 2.3, 4.6)
    # board: 2 standoffs with locating pegs (front holes) and 4 springy side clips with ledges.
    # (the back edge has a shallow notch and parts close to it, so nothing holds it there:
    # the lens carries the board's back, as in the original)
    for hx, hy in HOLES:
        x, y = P(hx, hy)
        base = base + Manifold.cylinder(PCB_Z - FLOOR, 2.4, quality=32).translate([x, y, FLOOR])
        base = base + Manifold.cylinder(PCB_T + 1.0, 0.95, quality=24).translate([x, y, PCB_Z])
        base = base + Manifold.cylinder(0.6, 0.95, 0.4, quality=24).translate([x, y, PCB_Z + PCB_T + 1.0])
    for bx in (-2.0, 8.0):
        for n in (1, -1):
            x, y = P(bx, n * PCB_W / 2)
            base = base + snap_hook(x, y, n)
    # sensor lens (moved over from the pink base): pocket walls + floor window
    lx, ly = P(SEN_X, SEN_Y)
    l, w, cy = LENS["l"] + 0.4, LENS["w"] + 0.4, ly + LENS["dy"]      # 0.2 mm clearance all round
    pocket = F.box(lx - l / 2 - 1.2, lx + l / 2 + 1.2, cy - w / 2 - 1.2, cy + w / 2 + 1.2, FLOOR, FLOOR + 2.0) - \
        F.box(lx - l / 2, lx + l / 2, cy - w / 2, cy + w / 2, 0, 20)
    base = base + pocket
    wy = ly + LENS["dy"] / 2                                          # between the optical centre and the lens middle
    base = base - F.box(lx - LENS["win"][0] / 2, lx + LENS["win"][0] / 2, wy - LENS["win"][1] / 2,
                        wy + LENS["win"][1] / 2, -1, FLOOR + 0.01)
    # on/off switch: a raised collar brings the floor slot up to 0.2 mm under the slider
    kx, ky = P(K1[0], K1[1])
    sx, sy = K1[3] / 2 + 0.6, K1[2] / 2 + 0.6
    base = base + F.box(kx - sx - 1.2, kx + sx + 1.2, ky - sy - 1.2, ky + sy + 1.2, FLOOR, PCB_Z - PCB_UNDER - 0.2)
    base = base - F.box(kx - sx, kx + sx, ky - sy, ky + sy, -1, 20)
    # recesses for the original's PTFE feet (or stick-on ones): 10 mm, 0.4 deep
    for fx, fy in FEET:
        base = base - Manifold.cylinder(0.41, 5.2, quality=48).translate([fx, fy, -0.01])
    return base


def lens_model():
    """Simplified clear sensor lens: a 12 x 15 x 5 mm block on the floor in its pocket,
    with a through hole on the optical axis (under the sensor)."""
    lx, ly = P(SEN_X, SEN_Y)
    cy = ly + LENS["dy"]
    m = F.box(lx - LENS["l"] / 2, lx + LENS["l"] / 2, cy - LENS["w"] / 2, cy + LENS["w"] / 2, FLOOR, FLOOR + LENS["h"])
    return m - Manifold.cylinder(20, 1.5, quality=32).translate([lx, ly, 0])


def battery_in_bay(kind="AA"):
    bx, by = BAY
    if kind == "AA":
        return tube(bx, by, AA_ANG, AA_L, AA_D / 2, 1.8 + AA_D / 2 + 0.5)
    return tube(bx, by, AAA_ANG, 44.5, 5.25, 1.8 + 5.8)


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
    e["battery"] = battery_in_bay("AA")
    e["lens"] = lens_model()
    e["pink_base"] = make_pink_base()
    return e


# =====================================================================
def main():
    os.makedirs(STL, exist_ok=True)
    S, C, peak = sheet_body()
    sheet = make_sheet(S, C, peak)
    pod, cavity = make_pod(S, C, peak, sheet_body(neck=False)[0])
    elec = electronics()
    elec["battery_AAA"] = battery_in_bay("AAA")
    base = make_base() - pod.minkowski_sum(Manifold.sphere(0.25, 8))   # trim anything the shell must pass
    elec.pop("pink_base")
    parts = dict(sheet=(sheet, CREAM), pod=(pod, CLAY), base=(base, CLAY))

    # ---- fit report: printed parts against the electronics, the pink base and each other
    print("fit check (overlap volume, mm^3):")
    bad = 0
    for pn, (pm, _) in parts.items():
        for en, em in elec.items():
            v = (pm ^ em).volume()
            if v > 0.5:
                bad += 1
                print(f"  {pn:6s} x {en:12s} {v:8.1f}")
    for a_, b_ in (("sheet", "pod"), ("sheet", "base"), ("pod", "base")):
        v = (parts[a_][0] ^ parts[b_][0]).volume()
        if v > 0.5:
            bad += 1
            print(f"  {a_:6s} x {b_:12s} {v:8.1f}")
    print("  clean" if bad == 0 else f"  {bad} overlaps")
    wx, wy = P(WH_X, WH_Y)
    print(f"wheel shows {WHEEL_TOP - W.ztop_at(S, wx + 7.5, wy):.1f} mm above the sheet at the slot front,"
          f" {WHEEL_TOP - W.ztop_at(S, wx, wy + 5):.1f} beside it")
    for side in (1, -1):
        x, y = P(SW_X, side * SW_Y)
        print(f"post {'L' if side > 0 else 'R'}: {zmid(C, peak, x) + y * math.sin(math.radians(BANK)) - (PCB_TOP + SW_H + SW_GAP):.1f} mm long")
    allm = Manifold.batch_boolean([sheet, pod, base], OpType.Add)
    ext = F.to_trimesh(allm).extents
    print(f"size: {ext[0]:.1f} x {ext[1]:.1f} x {ext[2]:.1f} mm")

    # ---- export: print parts, the reused electronics (for the 3D view), render scenes
    for pn, (pm, _) in parts.items():
        F.to_trimesh(pm).export(os.path.join(STL, f"ergo_{pn}.stl"))
    EL = os.path.join(HERE, "electronics")
    os.makedirs(EL, exist_ok=True)
    groups = dict(board=["board"], wheel=["wheel"], battery=["battery"], lens=["lens"],
                  parts_on_board=["switchL", "switchR", "switchM", "encoder", "sensor", "capacitor"])
    for g, names in groups.items():
        m = Manifold.batch_boolean([elec[n] for n in names], OpType.Add)
        F.to_trimesh(m).export(os.path.join(EL, f"{g}.stl"))
    ecol = dict(lens="#DDEEF2", pink_base="#E9A3A8", board="#C9A46A", wheel="#F0A6B0", battery="#C98A2B", parts_on_board="#2B2B2B")
    scene_a, scene_x = [], []
    for pn, (pm, col) in parts.items():
        F.to_trimesh(pm).export(os.path.join(OUT, f"eg_{pn}.stl"))
        F.to_trimesh(pm.translate([0, 0, dict(sheet=70, pod=42, base=0)[pn]])).export(os.path.join(OUT, f"egx_{pn}.stl"))
        scene_a.append(dict(file=f"eg_{pn}.stl", color=col, part=pn))
        scene_x.append(dict(file=f"egx_{pn}.stl", color=col, part=pn))
    for g in groups:
        m = trimesh.load(os.path.join(EL, f"{g}.stl"))
        m.export(os.path.join(OUT, f"eg_e_{g}.stl"))
        scene_x.append(dict(file=f"eg_e_{g}.stl", color=ecol[g], part="wheel"))
        if g == "wheel":
            scene_a.append(dict(file=f"eg_e_{g}.stl", color=ecol[g], part="wheel"))
    meta_path = os.path.join(OUT, "scene.json")
    meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
    meta["ergo"] = dict(name="ergo", title="Ergo", parts=scene_a)
    meta["ergo_x"] = dict(name="ergo_x", title="Ergo exploded", parts=scene_x)
    meta["ergo_pod"] = dict(name="ergo_pod", title="Ergo pod", parts=[p for p in scene_a if p["part"] in ("pod", "base")])
    json.dump(meta, open(meta_path, "w"), indent=1)


if __name__ == "__main__":
    main()
