"""The 12 printed chess pieces (6 shapes, print each in two colours). Turned Staunton-style profiles sized from
layout.BASE / layout.HEIGHT, the same numbers the simulator's planner routes with.

Every piece has a sealed 10 x 3 mm magnet pocket 0.6 mm above its bottom face: pause the print at the layer that starts
at z = POCKET[1], drop the magnet in (north up, the same way in every piece), resume. Stick a 0.5 mm felt disc under it.
Nothing on a piece reaches wider than its base, so the planner's base circles are the true footprint.
"""

import math

from manifold3d import CrossSection, Manifold

from layout import BASE, HEIGHT
from printables import box, cyl, union

POCKET = (0.6, 3.8)       # z range of the magnet pocket (10.3 dia)
POCKET_R = 10.3 / 2
FN = 96
CHAMFER = 0.4             # bottom edge chamfer against elephant's foot


def arc(cx, cz, r, a0, a1, n=12):
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cz + r * math.sin(math.radians(a0 + (a1 - a0) * i / n)))
            for i in range(n + 1)]


def foot(R):
    """Common base: chamfered disc, cove, bead. Returns profile points from the axis outward and up to z = 11."""
    return [(0, 0), (R - CHAMFER, 0), (R, CHAMFER), (R, 3.0)] + arc(R - 1.5, 4.5, 1.5, -90, 90, 6)[1:] + \
        [(R - 2.5, 6.0)] + arc(R - 4.0, 8.0, 1.5, -60, 60, 6) + [(R - 5.0, 10.0), (R - 5.5, 11.0)]


def lathe(profile):
    m = CrossSection([profile]).revolve(FN)
    return m


def pocket():
    return cyl(0, 0, POCKET_R, POCKET[0], POCKET[1], 64)


def pawn():
    R, H = BASE["p"] / 2, HEIGHT["p"]
    head_r = 7.0
    pts = foot(R) + [(3.6, 18.0), (3.3, 28.0), (6.0, 29.0), (6.0, 31.0), (3.5, 32.5)]
    pts += arc(0, H - head_r, head_r, -60, 90, 14)[1:]
    return lathe(pts) - pocket()


def rook():
    R, H = BASE["r"] / 2, HEIGHT["r"]
    pts = foot(R) + [(7.5, 14.0), (7.0, 32.0), (9.5, 34.0), (9.5, 36.0), (8.5, 37.0), (10.0, 39.0), (10.5, H),
                     (7.5, H), (7.5, H - 3.0), (0, H - 3.0)]
    m = lathe(pts)
    slots = union([box(-1.8, 1.8, 0, 12, H - 5.0, H + 1).rotate([0, 0, a]) for a in (0, 72, 144, 216, 288)])
    return m - slots - pocket()


def bishop():
    R, H = BASE["b"] / 2, HEIGHT["b"]
    pts = foot(R) + [(5.5, 16.0), (3.8, 34.0), (7.5, 36.0), (7.5, 38.5), (4.0, 40.0)]
    # mitre: an ogive from r 7 at z 46 to a point at z 58
    pts += [(6.0, 42.0), (7.0, 46.0), (6.6, 51.0), (5.0, 55.0), (2.6, 57.5), (1.6, 58.5)]
    pts += arc(0, H - 2.6, 2.6, -40, 90, 8)[1:]
    m = lathe(pts)
    cut = box(-10, 10, -0.9, 0.9, 0, 12).rotate([0, 0, 0]).rotate([0, 35, 0]).translate([0, 0, 47.0])
    return m - cut.translate([2.0, 0, 0]) - pocket()


def queen():
    R, H = BASE["q"] / 2, HEIGHT["q"]
    pts = foot(R) + [(6.5, 16.0), (4.2, 44.0), (8.5, 46.0), (8.5, 48.5), (4.5, 50.0), (5.0, 58.0), (10.0, 66.0),
                     (10.0, 68.0), (6.0, 68.5), (5.0, 70.0)]
    pts += arc(0, H - 3.4, 3.4, -55, 90, 8)[1:]
    m = lathe(pts)
    balls = union([Manifold.sphere(1.8, 24).translate([9.0 * math.cos(math.radians(a)), 9.0 * math.sin(math.radians(a)), 68.0])
                   for a in range(0, 360, 45)])
    notches = union([Manifold.sphere(2.6, 24).translate([10.6 * math.cos(math.radians(a)), 10.6 * math.sin(math.radians(a)), 68.6])
                     for a in range(22, 360, 45)])
    return union([m - notches, balls]) - pocket()


def king():
    R, H = BASE["k"] / 2, HEIGHT["k"]
    top = H - 9.0
    pts = foot(R) + [(6.8, 16.0), (4.4, 46.0), (9.0, 48.0), (9.0, 50.5), (4.8, 52.0), (5.4, 60.0), (9.0, top - 3),
                     (9.0, top - 1), (6.0, top), (0, top)]
    m = lathe(pts)
    t = 4.4
    cross = union([box(-t / 2, t / 2, -t / 2, t / 2, top - 0.5, H), box(-4.5, 4.5, -t / 2, t / 2, H - 6.5, H - 2.1)])
    return union([m, cross]) - pocket()


def knight():
    R, H = BASE["n"] / 2, HEIGHT["n"]
    base = lathe(foot(R) + [(6.0, 12.5), (0, 12.5)])
    # Side view (u forward, z up), extruded 10 mm wide.
    prof = [(-8.5, 10.0), (6.5, 10.0), (7.0, 20.0), (9.5, 30.0), (11.5, 40.0), (11.5, 44.5), (9.0, 46.0), (4.0, 47.5),
            (1.5, 52.0), (1.0, H - 1.5), (-1.0, H), (-3.0, H - 1.0), (-5.5, 50.0), (-9.0, 44.0), (-11.0, 34.0),
            (-11.0, 24.0), (-9.5, 16.0)]
    w = 10.0
    head = CrossSection([prof]).extrude(w).transform([[1, 0, 0, 0], [0, 0, 1, -w / 2], [0, 1, 0, 0]])
    # mane ridge, eye and nostril marks
    mane = CrossSection([[(-11.0, 26.0), (-9.0, 44.0), (-5.5, 50.0), (-3.0, H - 1.0), (-4.5, H - 2.5), (-7.5, 48.0),
                          (-10.0, 40.0), (-12.0, 28.0)]]).extrude(13.0).transform([[1, 0, 0, 0], [0, 0, 1, -6.5], [0, 1, 0, 0]])
    eyes = union([cyl(0, 0, 1.3, 0, 3, 24).rotate([90, 0, 0]).translate([2.5, s * (w / 2 + 0.8), 44.0]) for s in (-1, 1)])
    m = union([base, head, mane]) - eyes
    return (m ^ cyl(0, 0, R - 0.01, -1, H + 1, FN)) - pocket()


MAKERS = {"p": pawn, "n": knight, "b": bishop, "r": rook, "q": queen, "k": king}
NAMES = {"p": "pawn", "n": "knight", "b": "bishop", "r": "rook", "q": "queen", "k": "king"}
COUNT = {"p": 16, "n": 4, "b": 4, "r": 4, "q": 2, "k": 2}


def all_pieces():
    return {k: f() for k, f in MAKERS.items()}
