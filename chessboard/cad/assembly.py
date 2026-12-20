"""Both boards assembled in board coordinates, as lists of named parts, for the tests and the renders.

assemble(it, xm, ym, lift) puts Iteration 2's gantry with the magnet at (xm, ym), lifted (1) or dropped (0).
Bought parts are in the list too (group 'vendor'), so clearances are checked against the real motors and servo.
"""

import math
from dataclasses import dataclass
from functools import lru_cache

from manifold3d import Manifold

import frame
import gantry as g
import vendor
from layout import BEAM_Y_OFF, BOARD, GRID_T, HOME_MAG, PINION_R, SKIN_T, SQ, X_SHAFT_DY, Y_SHAFT_X, zd
from printables import dark_tile, skin_quadrant


@dataclass
class Part:
    name: str
    m: Manifold
    group: str          # static | moving | vendor
    printed: bool = True


def mx(m):
    return frame.mirror_x(m)


def my(m):
    return frame.mirror_y(m)


# ---------------------------------------------------------------------------------------------------------------
# Static parts


@lru_cache(None)
def static_parts(it):
    zb = zd(it)
    P = []
    sw = frame.side_wall(it)
    ew = frame.end_wall(it)
    for i, s in enumerate(frame.wall_split(sw, frame.WALL_SPLITS, "y")):
        P += [Part(f"wall_left_{i}", s, "static"), Part(f"wall_right_{i}", mx(s), "static")]
    for i, s in enumerate(frame.wall_split(ew, frame.END_SPLITS, "x")):
        P += [Part(f"wall_front_{i}", s, "static"), Part(f"wall_back_{i}", my(s), "static")]
    ring = frame.ring_plain(it)
    for k, s in frame.ring_segments(ring, it).items():
        P.append(Part(f"ring_{k}", s, "static"))
    # Deck at z = zd .. zd + 4
    for q in ("SW", "SE", "NW", "NE"):
        P.append(Part(f"grid_{q}", frame.deck_quadrant(q).translate([0, 0, zb]), "static"))
        ox = 0 if q[1] == "W" else BOARD / 2
        oy = 0 if q[0] == "S" else BOARD / 2
        P.append(Part(f"skin_{q}", skin_quadrant().translate([ox, oy, zb + GRID_T]), "static"))
    for i, s in enumerate(frame.side_band_halves()):
        P += [Part(f"band_left_{i}", s.translate([0, 0, zb]), "static"), Part(f"band_right_{i}", mx(s).translate([0, 0, zb]), "static")]
    for i, s in enumerate(frame.tray_halves()):
        P += [Part(f"tray_front_{i}", s.translate([0, 0, zb]), "static"), Part(f"tray_back_{i}", my(s).translate([0, 0, zb]), "static")]
    if it == 1:
        for i, (x, y) in enumerate(frame.FOOT_XY):
            P.append(Part(f"foot_{i}", frame.foot(it).translate([x, y, 0]), "static"))
    else:
        for i, s in enumerate(frame.rack_rail_bars()):
            P += [Part(f"rackrail_left_{i}", s, "static"), Part(f"rackrail_right_{i}", mx(s), "static")]
        st = frame.y_stop()
        P += [Part("ystop_left", st, "static"), Part("ystop_right", mx(st), "static")]
    return P


def dark_tiles(it):
    zb = zd(it) + GRID_T + SKIN_T - 0.8
    return [dark_tile().translate([SQ * f, SQ * r, zb]) for f in range(8) for r in range(8) if (f + r) % 2 == 0]


# ---------------------------------------------------------------------------------------------------------------
# Pinion phase: found once by turning the pinion against the rack until it sits in the middle of its free play.


def _rack_y_section():
    rr = frame.rack_rail_full()
    k0, k1 = frame.rack_z()
    return rr ^ g.box(-90, -70, -60, 470, k0, k1)


@lru_cache(None)
def y_pinion_part():
    return g.pinion(hub=False).mirror([0, 0, 1]).translate([0, 0, 7.0])   # chamfer up, toward the motor


@lru_cache(None)
def x_pinion_part():
    return g.pinion(hub=True)


def _free_angles(make, test, step=0.25, period=15.0):
    ok = [a * step for a in range(int(period / step)) if (make(a * step) ^ test).volume() < 1e-3]
    return ok


def _mid_of_free(ok, period=15.0):
    if not ok:
        raise RuntimeError("pinion never clears the rack")
    # free angles form one run (maybe wrapping round the period): take its middle
    ok = sorted(ok)
    gaps = [(ok[(i + 1) % len(ok)] - ok[i]) % period for i in range(len(ok))]
    i = max(range(len(ok)), key=lambda k: gaps[k])
    start = ok[(i + 1) % len(ok)]
    span = (ok[i] - start) % period
    return (start + span / 2) % period


Y_REF = 200.0   # beam y where the Y phase is found


@lru_cache(None)
def y_phase():
    rack = _rack_y_section()
    z0 = zd(2) + g.DZ["ypinion"][0]
    p = y_pinion_part()

    def make(a):
        return p.rotate([0, 0, a]).translate([Y_SHAFT_X, Y_REF, z0])
    return _mid_of_free(_free_angles(make, rack))


X_REF = 200.0


@lru_cache(None)
def x_phase():
    beam = g.beam_full()
    z0 = zd(2) + g.DZ["xpinion"][0]
    p = x_pinion_part()

    def make(a):
        return p.rotate([0, 0, a]).translate([X_REF, X_SHAFT_DY, z0])
    return _mid_of_free(_free_angles(make, beam))


def y_pinion_at(yb, side="left"):
    a = y_phase() + math.degrees((yb - Y_REF) / PINION_R)
    m = y_pinion_part().rotate([0, 0, a]).translate([Y_SHAFT_X, yb, zd(2) + g.DZ["ypinion"][0]])
    return m if side == "left" else mx(m)


def x_pinion_at(xm, yb):
    a = x_phase() - math.degrees((xm - X_REF) / PINION_R)
    return x_pinion_part().rotate([0, 0, a]).translate([xm, yb + X_SHAFT_DY, zd(2) + g.DZ["xpinion"][0]])


# ---------------------------------------------------------------------------------------------------------------
# Moving parts (Iteration 2)


@lru_cache(None)
def _gantry_cached():
    return dict(beam=g.beam_segments(), shoe=g.shoe_left(), keeper=g.keeper(), carriage=g.carriage(),
                ymotor=g.ymotor_placement()(vendor.byj48(shaft=False)),
                xmotor=g.xmotor_placement()(vendor.byj48(shaft=False)),
                servo=g.servo_placement()(vendor.sg90()))


def moving_parts(xm, ym, lift=1.0):
    c = _gantry_cached()
    yb = ym + BEAM_Y_OFF
    P = []
    for i, s in enumerate(c["beam"]):
        P.append(Part(f"beam_{i}", s.translate([0, yb, 0]), "moving"))
    for side, f in (("left", lambda m: m), ("right", mx)):
        P.append(Part(f"shoe_{side}", f(c["shoe"]).translate([0, yb, 0]), "moving"))
        P.append(Part(f"keeper_{side}", f(c["keeper"]).translate([0, yb, 0]), "moving"))
        P.append(Part(f"ymotor_{side}", f(c["ymotor"]).translate([0, yb, 0]), "vendor", False))
        P.append(Part(f"ypinion_{side}", y_pinion_at(yb, side), "moving"))
    zt = zd(2) + g.CRADLE_Z[1]
    uln = vendor.uln2003_board()
    bb = vendor.mini_breadboard()
    (bx0, _), (by0, _) = g.BB_XY
    (ux0, _), (uy0, _) = g.ULN_Y_XY
    P.append(Part("breadboard", bb.rotate([0, 0, 90]).translate([bx0 + 35, by0 + yb, zt]), "vendor", False))
    ul = uln.rotate([0, 0, 90]).translate([ux0 + 32, uy0 + yb, zt])   # 32 across, 35 along y
    P.append(Part("uln_left", ul, "vendor", False))
    P.append(Part("uln_right", mx(ul), "vendor", False))
    (cx0, _), (cy0, _) = g.ULN_X_XY
    P.append(Part("uln_x", uln.rotate([0, 0, 90]).translate([xm + cx0 + 32, ym + cy0, zt]), "vendor", False))
    P.append(Part("carriage", c["carriage"].translate([xm, ym, 0]), "moving"))
    P.append(Part("xmotor", c["xmotor"].translate([xm, ym, 0]), "vendor", False))
    P.append(Part("xpinion", x_pinion_at(xm, yb), "moving"))
    P.append(Part("servo", c["servo"].translate([xm, ym, 0]), "vendor", False))
    P.append(Part("plunger", g.plunger(lift).translate([xm, ym, 0]), "moving"))
    P.append(Part("horn_pin", g.horn_pin(g.servo_angle_for(lift)).translate([xm, ym, 0]), "vendor", False))
    top = zd(2) + g.MAGNET_UP_DZ - (1 - lift) * g.MAGNET_STROKE
    P.append(Part("magnet", vendor.magnet_15x5().translate([xm, ym, top - 5.05]), "vendor", False))
    return P


def assemble(it, xm=None, ym=None, lift=1.0):
    P = list(static_parts(it))
    if it == 2:
        xm = HOME_MAG[0] if xm is None else xm
        ym = HOME_MAG[1] if ym is None else ym
        P += moving_parts(xm, ym, lift)
    return P
