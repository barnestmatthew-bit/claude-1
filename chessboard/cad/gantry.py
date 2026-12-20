"""Iteration 2 gantry: beam, beam-end shoes (with the Y motors), carriage (X motor, servo, magnet plunger), and small
parts. Built in board coordinates for a given magnet position (xm, ym); z = zd(2) + dz, where dz is listed in DZ.

Side view at the left shoe (x across, z up), beam end on the right:

      deck underside  ------------------------------------------------------  dz = 0
                               carriage top plate   [=========]               -2 .. -8.5
                                    beam  [ section 20 x 18, grooves ]        -9 .. -27
          Y motor can (upside down)  ( 28 dia )                               -27.5 .. -46.5
          plate under the motor face  ======                                  -46.5 .. -48
   wall | Y rack (teeth face +x)  <> Y pinion (no hub)                        -46 .. -56 / -48.5 .. -55.5
   wall | rail ##  jaw rests on it                                            -59 .. -63 / -57 .. -59
   wall |      keeper (clips under the rail: the beam can't lift)             -63.3 .. -66
"""

import math

from manifold3d import CrossSection, Manifold

from layout import (BEAM_DZ, BEAM_W, BEAM_X, BEAM_Y_OFF, BOARD, CAR_HALF, MAGNET_STROKE, MAGNET_UP_DZ, MOD, PINION_R,
                    SHOE_IN, WALL_IN, X_RACK_PITCH_DY, X_SHAFT_DY, Y_SHAFT_X, zd)
from printables import box, cyl, gear_outline, rack_outline, union
import vendor

DZ = {
    "rail": (-63.0, -59.0),
    "yrack": (-56.0, -46.0),
    "ypinion": (-55.5, -48.5),
    "ymotor_face": -46.5,      # face down, can up
    "yplate": (-48.0, -46.5),
    "jaw": (-59.0, -57.0),
    "keeper": (-66.0, -63.3),
    "beam": BEAM_DZ,
    "groove": (-16.0, -13.0),
    "xrack": (-26.0, -18.0),
    "xpinion": (-25.5, -18.5),
    "xmotor_face": -27.0,      # face up, can down
    "xplate": (-29.8, -27.8),
    "car_top": (-8.5, -3.5),    # under the ring ledge (dz -3) that the carriage passes beneath at the ends
    "skirt_bot": -17.0,
    "sleeve": (-16.0, -3.5),
    "servo_axis": -24.5,
}
GROOVE_D = 2.5
PIN_R = 2.1          # holes for the 4 mm printed pins
CHEEK_X = (BEAM_X[0], -SHOE_IN)
LAP = 10.0           # half of the beam's half-lap length
BEAM_SPLITS = [BEAM_X[0] + (BEAM_X[1] - BEAM_X[0]) * k / 3 for k in range(4)]
SERVO_R = 10.0       # lift-pin radius on the servo horn
SERVO_X_OFF = -9.3   # servo axis sits this far left of the plunger, so the pin stays near the slot centre
LIFT_ANG = 30.0      # +-30 degrees moves the plunger +-5 mm


def Z(dz, it=2):
    return zd(it) + dz


def zr(key, it=2):
    a, b = DZ[key]
    return Z(a, it), Z(b, it)


def extrude_xz(cs, y0, y1):
    return cs.extrude(y1 - y0).transform([[1, 0, 0, 0], [0, 0, 1, y0], [0, 1, 0, 0]])


def extrude_yz(cs, x0, x1):
    """Profile drawn in (y, z), extruded along x."""
    return cs.extrude(x1 - x0).transform([[0, 0, 1, x0], [1, 0, 0, 0], [0, 1, 0, 0]])


# ---------------------------------------------------------------------------------------------------------------
# Pinions

def pinion(width=7.0, hub=True):
    gear = CrossSection([gear_outline()]).extrude(width)
    parts = [gear]
    if hub:
        parts.append(cyl(0, 0, 7.0, width, width + 3))
    m = union(parts)
    bore = (Manifold.cylinder(40, 2.55, 2.55, 48).translate([0, 0, -1]) ^ box(-1.55, 1.55, -5, 5, -2, 40))
    chamfer = Manifold.cylinder(1.0, 3.3, 2.55, 48).translate([0, 0, -0.01])
    return m - bore - chamfer


# ---------------------------------------------------------------------------------------------------------------
# Beam (built at beam centre line y = 0; placed with .translate([0, yb, 0]))

def beam_full():
    z0, z1 = zr("beam")
    g0, g1 = zr("groove")
    k0, k1 = zr("xrack")
    h = BEAM_W / 2
    body = box(BEAM_X[0], BEAM_X[1], -h, h, z0, z1)
    grooves = [box(BEAM_X[0] - 1, BEAM_X[1] + 1, -h - 1, -h + GROOVE_D, g0, g1),
               box(BEAM_X[0] - 1, BEAM_X[1] + 1, h - GROOVE_D, h + 1, g0, g1)]
    L = BEAM_X[1] - BEAM_X[0]
    n = int(round(L / (math.pi * MOD)))
    # Rack outline: u along x, teeth toward -v, pitch at v = 0. Teeth must face +y with the pitch line at y = 11.25.
    teeth = CrossSection([rack_outline(n, back=1.25)]).extrude(k1 - k0)
    teeth = teeth.transform([[1, 0, 0, BEAM_X[0]], [0, -1, 0, X_RACK_PITCH_DY], [0, 0, 1, k0]])
    pins = [cyl(x, 0, PIN_R, z0 - 1, z1 + 1) for x in ()]
    ends = []
    for xe in (CHEEK_X[0] + (CHEEK_X[1] - CHEEK_X[0]) / 2, BOARD - (CHEEK_X[0] + (CHEEK_X[1] - CHEEK_X[0]) / 2)):
        ends.append(Manifold.cylinder(40, PIN_R, PIN_R, 32).rotate([90, 0, 0]).translate([xe, 20, Z(-18)]))
    m = union([body, teeth]) - union(grooves + ends + pins) if pins else union([body, teeth]) - union(grooves + ends)
    return m


def beam_segments():
    """Three segments joined by half-laps (bottom half from the left segment, top half from the right), 2 pins each."""
    full = beam_full()
    z0, z1 = zr("beam")
    zm = Z(-18.0)   # the lap line: the X rack is all below it, the grooves all above
    big = 1000
    segs = []
    for i in range(3):
        a, b = BEAM_SPLITS[i], BEAM_SPLITS[i + 1]
        region = box(a + LAP if i else -big, b - LAP if i < 2 else big, -big, big, -big, big)
        if i < 2:   # right end: bottom half continues under the next segment
            region = union([region, box(b - LAP, b + LAP, -big, big, -big, zm)])
        if i > 0:   # left end: top half over the previous segment
            region = union([region, box(a - LAP, a + LAP, -big, big, zm, big)])
        segs.append(full ^ region)
    holes = []
    for b in BEAM_SPLITS[1:3]:
        holes += [cyl(b - 5, 0, PIN_R, z0 - 1, z1 + 1), cyl(b + 5, 0, PIN_R, z0 - 1, z1 + 1)]
    return [s - union(holes) for s in segs]


# ---------------------------------------------------------------------------------------------------------------
# Shoe (left; built at beam centre line y = 0)

POST_X = (-52.0, -SHOE_IN)
POST_Y = (12.9, 16.9)   # either side of the beam, clear of the X rack teeth (tips at y 12.25)
JAW_X = (-81.9, -52.0)
KEEPER_X = (-84.0, -52.0)
SHOE_Y = 22.0
JAW_HALF_Y = SHOE_Y - 4
CAN_C = (Y_SHAFT_X + 8.0, 0.0)


def ymotor_placement():
    """Transform for vendor.byj48(): face at the plate, can up, shaft down, can toward +x."""
    # local: shaft +z, can at (0, -8), ears along x. Rotate +90 about z (can -> +x), then flip z (can up, shaft down).
    def place(m):
        return m.rotate([0, 0, 90]).mirror([0, 0, 1]).translate([Y_SHAFT_X, 0, Z(DZ["ymotor_face"])])
    return place


def shoe_left():
    p0, p1 = zr("yplate")
    j0, j1 = zr("jaw")
    b0, b1 = zr("beam")
    kz0 = Z(DZ["keeper"][0])
    parts = []
    # Motor plate (clear of the rack teeth, which end at x = -80).
    parts.append(box(-79.5, POST_X[1], -SHOE_Y, SHOE_Y, p0, p1))
    # Crush-rib collar round the can.
    c = cyl(CAN_C[0], CAN_C[1], 16.3, p1, p1 + 8.5, 96) - cyl(CAN_C[0], CAN_C[1], 14.35, p1 - 1, p1 + 9, 96) - \
        box(CAN_C[0] + 10, CAN_C[0] + 30, -8.5, 8.5, p1 - 1, p1 + 9)    # gap for the motor's cable cover
    ribs = union([box(-0.6, 0.6, 13.9, 14.6, p1, p1 + 8.5).rotate([0, 0, a]).translate([CAN_C[0], CAN_C[1], 0])
                  for a in (45, 135, 225, 315)])
    c = c - union([box(CAN_C[0] - 4.0, CAN_C[0] + 4.0, s * 12.0 - 10, s * 12.0 + 10, p1 - 1, p1 + 1.1) for s in (-1, 1)])  # ears
    parts += [c, ribs]
    # Pins into the ear holes.
    parts += [cyl(CAN_C[0], s * 17.5, 1.8, p1, p1 + 2.0) for s in (-1, 1)]
    # Posts (either side of the can) from the keeper up to the beam top, and cheeks round the beam end.
    for s in (-1, 1):
        y0, y1 = (POST_Y[0], POST_Y[1]) if s > 0 else (-POST_Y[1], -POST_Y[0])
        parts.append(box(POST_X[0], POST_X[1], y0, y1, kz0, b1))
    parts.append(box(CHEEK_X[0], CHEEK_X[1], -POST_Y[1], -BEAM_W / 2 - 0.15, b0, b1))     # front cheek
    parts.append(box(CHEEK_X[0], CHEEK_X[1], X_RACK_PITCH_DY + 1.35, POST_Y[1], b0, b1))   # back cheek, clear of the teeth
    # Jaw resting on the rail.
    parts.append(box(JAW_X[0], JAW_X[1], -JAW_HALF_Y, JAW_HALF_Y, j0, j1))
    # Cradles: mini breadboard in front of the shoe, ULN2003 board behind it (both flat, parts up).
    parts += cradle_trays()
    m = union(parts)
    holes = [cyl(Y_SHAFT_X, 0, 5.0, p0 - 1, p1 + 1),
             Manifold.cylinder(60, PIN_R, PIN_R, 32).rotate([90, 0, 0]).translate([(CHEEK_X[0] + CHEEK_X[1]) / 2, 30, Z(-18)]),
             cyl(CAN_C[0], CAN_C[1], 14.35, p1 - 0.01, p1 + 9.5, 96)]
    return m - union(holes)


CRADLE_Z = (-45.5, -44.0)                     # tray floors (dz), just above the rack-rail tops; boards sit on top
BB_XY = ((-84.0, -49.0), (-SHOE_Y - 48.0, -SHOE_Y - 2.0))       # breadboard 35 x 46, in front of the shoe
ULN_Y_XY = ((-80.5, -48.5), (SHOE_Y + 2.0, SHOE_Y + 37.0))      # ULN2003 32 x 35, behind the shoe


def _tray(xy, wall=1.6, lip=4.0):
    (x0, x1), (y0, y1) = xy
    z0, z1 = Z(CRADLE_Z[0]), Z(CRADLE_Z[1])
    floor = box(x0 - wall, x1 + wall, y0 - wall, y1 + wall, z0, z1)
    rim = box(x0 - wall, x1 + wall, y0 - wall, y1 + wall, z1, z1 + lip) - box(x0 - 0.2, x1 + 0.2, y0 - 0.2, y1 + 0.2, z1 - 1, z1 + lip + 1)
    return union([floor, rim])


def cradle_trays():
    p0 = Z(DZ["yplate"][0])
    trays = [_tray(BB_XY), _tray(ULN_Y_XY)]
    # webs joining each tray to the motor plate's front and back edges
    webs = [box(-79.5, -49.0, -SHOE_Y - 2.0, -SHOE_Y + 2.0, Z(DZ["yplate"][0]), Z(CRADLE_Z[1])),
            box(-79.5, -49.0, SHOE_Y - 2.0, SHOE_Y + 2.0, Z(DZ["yplate"][0]), Z(CRADLE_Z[1]))]
    return trays + webs


def keeper():
    k0, k1 = zr("keeper")
    plate = box(KEEPER_X[0], KEEPER_X[1], -SHOE_Y + 4, SHOE_Y - 4, k0, k1)
    holes = [box(POST_X[0] - 0.05, POST_X[1] + 0.05, y0 - 0.05, y1 + 0.05, k0 - 1, k1 + 1)
             for y0, y1 in ((POST_Y[0], POST_Y[1]), (-POST_Y[1], -POST_Y[0]))]
    # The posts end inside the keeper: open the holes to the right so the keeper slides on from the side.
    return plate - union(holes)


def shoe_right():
    return shoe_left().mirror([1, 0, 0]).translate([BOARD, 0, 0])


# ---------------------------------------------------------------------------------------------------------------
# Carriage (built at magnet (0, 0); beam centre line at y = BEAM_Y_OFF)

YB = BEAM_Y_OFF
SLEEVE_R = (9.8, 12.3)
CUP_R = 9.5
ULN_X_XY = ((-16.0, 16.0), (-61.5, -26.5))   # X motor's ULN2003 board on the carriage, under the servo
SERVO_FACE_DY = -12.5   # the servo's top face, relative to the magnet axis (servo body toward -y)


def xmotor_placement():
    def place(m):
        return m.rotate([0, 0, 180]).translate([0, YB + X_SHAFT_DY, Z(DZ["xmotor_face"])])
    return place


def servo_placement():
    def place(m):
        # local axis +z -> world +y; body length along +x
        return m.rotate([-90, 0, 0]).translate([SERVO_X_OFF, SERVO_FACE_DY, Z(DZ["servo_axis"])])
    return place


def carriage():
    t0, t1 = zr("car_top")
    sb = Z(DZ["skirt_bot"])
    g0, g1 = zr("groove")
    s0, s1 = zr("sleeve")
    xp0, xp1 = zr("xplate")
    h = BEAM_W / 2
    parts = []
    # Saddle over the beam.
    parts.append(box(-CAR_HALF, CAR_HALF, YB - h - 3.0, YB + h + 3.0, t0, t1))
    parts.append(box(-CAR_HALF, CAR_HALF, YB - h - 3.0, YB - h - 0.3, sb, t1))      # front skirt
    parts.append(box(-CAR_HALF, CAR_HALF, YB + h + 0.3, YB + h + 3.0, sb, t1))      # back skirt
    parts.append(box(-CAR_HALF, CAR_HALF, YB - h - 0.3, YB - h + GROOVE_D - 0.3, g0 + 0.3, g1 - 0.3))   # lips
    parts.append(box(-CAR_HALF, CAR_HALF, YB + h - GROOVE_D + 0.3, YB + h + 0.3, g0 + 0.3, g1 - 0.3))
    # Magnet sleeve in front of the beam, and the arm joining it to the saddle.
    parts.append(cyl(0, 0, SLEEVE_R[1], s0, s1, 96))
    wall_y = (SERVO_FACE_DY - 9.3, SERVO_FACE_DY - 6.8)
    parts.append(box(-CAR_HALF, CAR_HALF, wall_y[0], YB - h - 2.9, t0, t1))       # deck from the servo wall to the saddle
    # X motor plate behind the beam, with a crush-rib collar, ear pins, and two columns up to the saddle.
    cy = YB + X_SHAFT_DY + 8.0
    parts.append(box(-CAR_HALF, CAR_HALF, YB + 14.5, YB + 41.5, xp0, xp1))
    col = cyl(0, cy, 16.3, xp0 - 8.0, xp0, 96) - cyl(0, cy, 14.35, xp0 - 9, xp0 + 1, 96) - \
        box(-8.5, 8.5, cy + 10, cy + 30, xp0 - 9, xp0 + 1)          # gap for the motor's cable cover
    parts.append(col)
    parts.append(union([box(-0.6, 0.6, 13.9, 14.6, xp0 - 8, xp0).rotate([0, 0, a]).translate([0, cy, 0]) for a in (45, 135, 225, 315)]))
    parts += [cyl(s * 17.5, cy, 1.8, xp1, xp1 + 0.7) for s in (-1, 1)]
    parts += [box(s0_, s1_, YB + 12.75, YB + 17.0, xp0, t1) for s0_, s1_ in ((-CAR_HALF, -17.0), (17.0, CAR_HALF))]   # clear of the rack teeth
    # Servo cradle: a wall in front of the sleeve with a window the servo body passes through; its tabs rest on it.
    az = Z(DZ["servo_axis"])
    wall = box(-CAR_HALF, CAR_HALF, wall_y[0], wall_y[1], az - 8.5, t1)
    window = box(SERVO_X_OFF - 6.2, SERVO_X_OFF + 17.0, wall_y[0] - 1, wall_y[1] + 1, az - 6.35, az + 6.35)
    parts.append(wall - window)
    parts += [box(*((CAR_HALF - 1.6, CAR_HALF) if s > 0 else (-CAR_HALF, -CAR_HALF + 1.6)), wall_y[1], wall_y[1] + 12, az - 8.5, t1)
              for s in (-1, 1)]   # gussets, outside the servo's tabs
    # ULN2003 tray under the servo, hung from the servo wall.
    (tx0, tx1), (ty0, ty1) = ULN_X_XY
    tz0, tz1 = Z(CRADLE_Z[0]), Z(CRADLE_Z[1])
    parts.append(box(tx0 - 1.6, tx1 + 1.6, ty0 - 1.6, wall_y[1], tz0, tz1))
    parts.append(box(tx0 - 1.6, tx1 + 1.6, ty0 - 1.6, ty0, tz1, tz1 + 4))                # front lip
    parts += [box(*xs, ty0 - 1.6, wall_y[1], tz1, tz1 + 4) for xs in ((tx0 - 1.6, tx0 - 0.2), (tx1 + 0.2, tx1 + 1.6))]
    parts.append(box(tx0 - 1.6, tx1 + 1.6, wall_y[0], wall_y[1], tz0, az - 8.5 + 0.01))   # servo wall carried down, tray width only (clears the shoe trays at home)
    m = union(parts)
    cuts = [cyl(0, 0, SLEEVE_R[0], s0 - 1, t1 + 1, 96),                       # sleeve bore
            cyl(0, cy, 14.35, xp0 - 9, xp1 + 0.01, 96),                       # X motor can
            cyl(0, YB + X_SHAFT_DY, 5.0, xp0 - 1, xp1 + 1)]                    # (shaft boss clearance)
    return m - union(cuts)


def plunger(lift=1.0):
    """Magnet cup + stem + yoke. Built at the raised position (lift=1); placed lower for lift < 1."""
    top = Z(MAGNET_UP_DZ)
    cup = cyl(0, 0, CUP_R, top - 6.4, top, 96) - cyl(0, 0, 7.65, top - 5.2, top + 1, 96)
    stem = cyl(0, 0, 5.0, top - 22.0, top - 6.3, 48)
    yoke = box(-9.0, 9.0, -3.5, 3.5, top - 22.0, top - 15.5)
    slot = box(-6.0, 6.0, -5.0, 5.0, top - 20.15, top - 17.85)   # 2.0 mm pin, 0.15 clearance
    m = union([cup, stem, yoke]) - slot
    return m.translate([0, 0, -(1 - lift) * MAGNET_STROKE])


def plunger_pin_z(lift=1.0):
    return Z(MAGNET_UP_DZ) - 19.0 - (1 - lift) * MAGNET_STROKE


def servo_angle_for(lift):
    """Servo horn angle (degrees) that puts the plunger at lift (0 = down, 1 = up)."""
    dz = plunger_pin_z(lift) - Z(DZ["servo_axis"])
    return math.degrees(math.asin(dz / SERVO_R))


def horn_pin(angle):
    """The horn's lift pin (2 mm dia, 8 long, pointing +y) at a horn angle, in carriage coordinates."""
    a = math.radians(angle)
    x = SERVO_X_OFF + SERVO_R * math.cos(a)
    z = Z(DZ["servo_axis"]) + SERVO_R * math.sin(a)
    return Manifold.cylinder(9.0, 1.0, 1.0, 24).rotate([-90, 0, 0]).translate([x, SERVO_FACE_DY + 8.0, z])


def y_stop_pos(home_yb):
    return home_yb - SHOE_Y


def ybeam(ym):
    return ym + BEAM_Y_OFF


def pin(length):
    return cyl(0, 0, 2.0, 0, length, 32)
