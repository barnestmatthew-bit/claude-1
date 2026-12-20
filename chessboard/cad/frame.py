"""Static parts: base walls, Y rack-and-rail bars, wall clips, the frame ring (split for the P1S bed), the deck bands,
and Iteration 1's support feet. All parts are built in board coordinates (see layout.py) and placed where they sit in
the assembled board; build.py lays each one flat for printing.

How it goes together, with no screws:
- The ring's underside has a groove that the wall tops drop into, so the ring locks the walls in line.
- Side walls take the rack-and-rail bars in a dovetail slot on their inner face. The bars' joints are offset from the
  wall joints, so each bar also splices two wall segments together.
- Front and back walls slide down into vertical dovetails in the side walls' corner blocks.
- U-clips slide over the bottom edges where two wall segments meet.
"""

import math

from manifold3d import CrossSection, Manifold

from layout import (BASE_H, BOARD, DECK, DECK_T, FRAME, FRAME_R, GRID_T, LED_FILE_Y, LED_RANK_X, LEDGE_T, LEDGE_W,
                    MOD, PARK_X, RACK_Y0, RING_W, SQ, STATUS_XY, WALL_IN, WALL_T, Y_RACK_PITCH_X, zd)
from printables import INLAY_T, box, cyl, rack_outline, union

FIT = 0.15          # sliding-fit clearance per side
CORNER_BLK = 16.0   # side-wall corner block (square, inside the corner)


def mirror_x(m):
    """Left side -> right side: x' = BOARD - x."""
    return m.mirror([1, 0, 0]).translate([BOARD, 0, 0])


def mirror_y(m):
    return m.mirror([0, 1, 0]).translate([0, BOARD, 0])


def rounded_square(x0, x1, r, fn=48):
    return CrossSection.square([x1 - x0 - 2 * r, x1 - x0 - 2 * r]).translate([x0 + r, x0 + r]).offset(r, quality=fn) \
        if r > 0 else CrossSection.square([x1 - x0, x1 - x0]).translate([x0, x0])


# ---------------------------------------------------------------------------------------------------------------
# Base walls

WALL_SPLITS = [FRAME[0] + (FRAME[1] - FRAME[0]) * k / 3 for k in range(4)]          # side walls: 3 x 194.7
END_SPLITS = [WALL_IN + (FRAME[1] - WALL_T - WALL_IN) * k / 3 for k in range(4)]    # front/back walls: 3 x 190.7
SLOT_Z = (8.0, 25.0)        # Iteration 2: z range of the rack-and-rail dovetail slot on the side walls
SLOT_DEPTH = 3.0


# Corner joint: the front wall ends against the corner block's +x face; a key on a short return behind the wall sticks
# out toward -x into a matching dovetail in the block, and slides down into it from above.

def _corner_key(clear, h, z0):
    """Dovetail in plan (x-y), on the line between the corner block (x < WALL_IN + CORNER_BLK) and the front wall."""
    xj = WALL_IN + CORNER_BLK                    # joint face
    yc = FRAME[0] + WALL_T + CORNER_BLK / 2      # key sits in the block's depth, behind the front wall
    neck, head, depth = 6 + 2 * clear, 10 + 2 * clear, 7 + clear
    pts = [(xj + 0.01, yc - neck / 2), (xj + 0.01, yc + neck / 2), (xj - depth, yc + head / 2), (xj - depth, yc - head / 2)]
    return CrossSection([pts]).extrude(h).translate([0, 0, z0])


TENON = (1.6, 4.4)   # the walls' top tenon, measured in from the outside; it drops 3 mm into the ring's groove


def footprint():
    return rounded_square(FRAME[0], FRAME[1], FRAME_R).extrude(400).translate([0, 0, -100])


def tenon(h):
    a, b = TENON
    ring = rounded_square(FRAME[0] + a, FRAME[1] - a, FRAME_R - a) - rounded_square(FRAME[0] + b, FRAME[1] - b, FRAME_R - b)
    return ring.extrude(3.0 - 0.3).translate([0, 0, h])


def side_wall(it):
    h = BASE_H[it]
    wall = box(FRAME[0], WALL_IN, FRAME[0], FRAME[1], 0, h)
    blk = box(WALL_IN, WALL_IN + CORNER_BLK, FRAME[0], FRAME[0] + WALL_T + CORNER_BLK, 0, h)
    m = union([wall, blk, mirror_y(blk)])
    keys = [_corner_key(FIT, h + 2, 1.5), mirror_y(_corner_key(FIT, h + 2, 1.5))]
    m = m - union(keys)
    m = union([m, tenon(h) ^ box(FRAME[0] - 1, WALL_IN, FRAME[0] - 1, FRAME[1] + 1, h - 1, h + 5)]) ^ footprint()
    if it == 2:
        m = m - rack_slot(FIT)
    return m


def end_wall(it):
    """Front wall between the corner blocks, with a key at each end and a tab behind it reaching the key."""
    h = BASE_H[it]
    x0, x1 = WALL_IN + CORNER_BLK, BOARD - WALL_IN - CORNER_BLK
    wall = box(x0, x1, FRAME[0], FRAME[0] + WALL_T, 0, h)
    # A short return behind the corner block carries the key (the key is inside the block's depth).
    ret = box(x0, x0 + 10, FRAME[0] + WALL_T, FRAME[0] + WALL_T + CORNER_BLK, 0, h)
    key = _corner_key(0, h - 1.5, 1.5)
    left = union([ret, key])
    m = union([wall, left, mirror_x(left), tenon(h) ^ box(x0, x1, FRAME[0] - 1, WALL_IN, h - 1, h + 5)])
    return m


def extrude_xz(cs, y0, y1):
    """Extrude a profile drawn in (x, z) along y from y0 to y1."""
    return cs.extrude(y1 - y0).transform([[1, 0, 0, 0], [0, 0, 1, y0], [0, 1, 0, 0]])


def rack_slot(clear):
    """Dovetail slot in the side wall's inner face that the rack-and-rail bars slide into (along y)."""
    z0, z1 = SLOT_Z
    zc = (z0 + z1) / 2
    neck, head = 8 + 2 * clear, 12 + 2 * clear
    pts = [(WALL_IN + 0.01, zc - neck / 2), (WALL_IN + 0.01, zc + neck / 2), (WALL_IN - SLOT_DEPTH - clear, zc + head / 2),
           (WALL_IN - SLOT_DEPTH - clear, zc - head / 2)]
    y0 = FRAME[0] + WALL_T + CORNER_BLK
    return extrude_xz(CrossSection([pts]), y0 - 0.01, FRAME[1] - WALL_T - CORNER_BLK + 0.01)


def wall_split(m, splits, axis):
    """Cut a wall into segments at the given positions along axis ('x' or 'y')."""
    out = []
    big = 2000
    for a, b in zip(splits[:-1], splits[1:]):
        a = a if a > splits[0] else -big
        b = b if b < splits[-1] else big
        cut = box(a, b, -big, big, -big, big) if axis == "x" else box(-big, big, a, b, -big, big)
        out.append(m ^ cut)
    return out


def wall_clip():
    """U-clip that slides up over the bottom edges of two wall segments where they meet."""
    t, gap, h, w = 1.8, WALL_T + 0.3, 10.0, 24.0
    return box(-w / 2, w / 2, -gap / 2 - t, gap / 2 + t, 0, h) - box(-w / 2 - 1, w / 2 + 1, -gap / 2, gap / 2, t, h + 1)


# ---------------------------------------------------------------------------------------------------------------
# Y rack-and-rail bars (Iteration 2), left side; the right side is mirrored.
# Profile (x-z): dovetail into the wall, rail lip at the bottom, rack teeth above, facing +x.

RR_SPLITS = [RACK_Y0 + 52 * math.pi * MOD * k for k in range(4)]   # 3 bars of 52 teeth (163.4 mm), joints in phase


def rail_z(it=2):
    from gantry import DZ
    return zd(it) + DZ["rail"][0], zd(it) + DZ["rail"][1]


def rack_z(it=2):
    from gantry import DZ
    return zd(it) + DZ["yrack"][0], zd(it) + DZ["yrack"][1]


def rack_rail_full():
    r0, r1 = rail_z()
    k0, k1 = rack_z()
    y0, y1 = RR_SPLITS[0], RR_SPLITS[-1]
    zc = (SLOT_Z[0] + SLOT_Z[1]) / 2
    tongue = CrossSection([[(WALL_IN + 0.01, zc - 4), (WALL_IN + 0.01, zc + 4), (WALL_IN - SLOT_DEPTH, zc + 6),
                            (WALL_IN - SLOT_DEPTH, zc - 6)]])
    back = Y_RACK_PITCH_X - 1.25            # root line of the teeth
    web = CrossSection.square([back - WALL_IN, k1 - min(r0, SLOT_Z[0])]).translate([WALL_IN, min(r0, SLOT_Z[0])])
    rail = CrossSection.square([8.0, r1 - r0]).translate([WALL_IN, r0])
    body = extrude_xz(tongue + web + rail, y0, y1)
    n = int(round((y1 - y0) / (math.pi * MOD)))
    teeth = CrossSection([rack_outline(n, back=1.25)]).extrude(k1 - k0)
    # rack_outline: u along the rack, teeth toward -v, pitch line at v = 0. Map u -> y, v -> pitch - x, so teeth face +x.
    teeth = teeth.transform([[0, -1, 0, Y_RACK_PITCH_X], [1, 0, 0, y0], [0, 0, 1, k0]])
    return union([body, teeth])


def rack_rail_bars():
    full = rack_rail_full()
    return wall_split(full, RR_SPLITS, "y")


def y_stop():
    """Clip-on homing stop: hooks over the rail at the front end. The shoe's jaw drives into its back face, which puts
    the magnet at layout.HOME_MAG[1]."""
    from gantry import JAW_HALF_Y
    from layout import BEAM_Y_OFF, HOME_MAG
    face = HOME_MAG[1] + BEAM_Y_OFF - JAW_HALF_Y
    r0, r1 = rail_z()
    blk = box(Y_RACK_PITCH_X - 1.0, WALL_IN + 14, face - 12, face, r0 - 4, r1 + 3)   # C-clip on the rail lip, clear of the web
    slot = box(WALL_IN - 1, WALL_IN + 8 + 0.3, face - 13, face + 1, r0 - 0.2, r1 + 0.2)
    return blk - slot


# ---------------------------------------------------------------------------------------------------------------
# The deck: grid quadrants + skin over the board, and 4 mm bands around it (parking strips at the sides, capture trays
# front and back). Bands have a rebate under their inner edge that the grid's edge tab fills, so the underside is flat.

TAB_W, TAB_T = 6.0, 1.4


def side_band_halves():
    """Left parking band, two halves (y -50..200 and 200..450), with inlaid pocket dots and wire grooves underneath."""
    out = []
    for y0, y1 in ((DECK[0], BOARD / 2), (BOARD / 2, DECK[1])):
        m = box(DECK[0], 0, y0, y1, 0, DECK_T)
        cuts = [box(-TAB_W, 1, max(y0, 0) - (0 if y0 >= 0 else 0), min(y1, BOARD), -1, TAB_T)]
        cuts += [cyl(PARK_X[0], SQ / 2 + SQ * i, 4.0, DECK_T - INLAY_T, DECK_T + 1, 48)
                 for i in range(8) if y0 <= SQ / 2 + SQ * i < y1]
        # Row wires run out of the grid's left edge, recessed across the band's underside to the ring ledge.
        cuts += [box(DECK[0] - 1, 1, SQ / 2 + SQ * r + 12 - 0.6, SQ / 2 + SQ * r + 12 + 0.6, -1, 1.0)
                 for r in range(8) if y0 <= SQ / 2 + SQ * r + 12 < y1]
        out.append(union([m]) - union(cuts))
    return out


def tray_halves():
    """Front capture tray, two halves (x 0..200 and 200..400). Column wires run down its underside to the ring ledge."""
    out = []
    for x0, x1 in ((0, BOARD / 2), (BOARD / 2, BOARD)):
        m = box(x0, x1, DECK[0], 0, 0, DECK_T)
        cuts = [box(x0 - 1, x1 + 1, -TAB_W, 1, -1, TAB_T)]
        cuts += [box(SQ / 2 + SQ * f - 15 - 0.6, SQ / 2 + SQ * f - 15 + 0.6, DECK[0] - 1, 1, -1, 1.0)
                 for f in range(8) if x0 <= SQ / 2 + SQ * f - 15 < x1]
        out.append(m - union(cuts))
    return out


def deck_quadrant(name):
    """A sensor-grid quadrant (printables.quadrant) placed in board coordinates, with tabs on its outer edges that sit
    in the bands' rebates. Row grooves carry on through the side tabs; at each column a notch lets the wire drop from the
    top channel down through the tab to the groove under the capture tray."""
    from printables import COL_X, ROW_Y, quadrant
    ox = 0.0 if name[1] == "W" else BOARD / 2
    oy = 0.0 if name[0] == "S" else BOARD / 2
    m = quadrant(name).translate([ox, oy, 0])
    tabs, cuts = [], []
    side_x = (-TAB_W, 0) if name[1] == "W" else (BOARD, BOARD + TAB_W)
    tabs.append(box(side_x[0], side_x[1], oy, oy + BOARD / 2, 0, TAB_T))
    cuts += [box(side_x[0] - 1, side_x[1] + 1, SQ / 2 + SQ * r + ROW_Y - 0.6, SQ / 2 + SQ * r + ROW_Y + 0.6, -1, 1.0)
             for r in range(8) if oy <= SQ / 2 + SQ * r + ROW_Y < oy + BOARD / 2]
    if name[0] == "S":
        tabs.append(box(ox, ox + BOARD / 2, -TAB_W, 0, 0, TAB_T))
        cuts += [box(SQ / 2 + SQ * f + COL_X - 0.6, SQ / 2 + SQ * f + COL_X + 0.6, -TAB_W - 1, 1.5, -1, GRID_T - 1.5 + 0.01)
                 for f in range(8) if ox <= SQ / 2 + SQ * f + COL_X < ox + BOARD / 2]
    else:
        tabs.append(box(ox, ox + BOARD / 2, BOARD, BOARD + TAB_W, 0, TAB_T))
    return union([m] + tabs) - union(cuts)


# ---------------------------------------------------------------------------------------------------------------
# Frame ring

RING_SPLITS = (100.0, 300.0)   # cut lines along each side: 2 corner arms of 192 and a 200 middle per side
RING_KEY_Y = FRAME[0] + 8.0    # dovetails sit in the outer part of the band, clear of the LED channel


def ring_plain(it):
    """The ring before ornament: 42 mm band, ledge carrying the deck edge, groove for the wall tops, LED channel."""
    zb = BASE_H[it]
    ztop = zd(it) + DECK_T
    outer = rounded_square(FRAME[0], FRAME[1], FRAME_R)
    inner = rounded_square(DECK[0], DECK[1], 0)
    ledge_in = rounded_square(DECK[0] + LEDGE_W, DECK[1] - LEDGE_W, 0)
    band = (outer - inner).extrude(ztop - zb).translate([0, 0, zb])
    ledge = (inner - ledge_in).extrude(LEDGE_T).translate([0, 0, zb])
    m = union([band, ledge])
    # Wall-top groove: the walls carry a 2.8 mm-wide tenon along their top edge that drops 3 mm into the ring.
    a, b = TENON
    groove = rounded_square(FRAME[0] + a - FIT, FRAME[1] - a + FIT, FRAME_R - a + FIT) - \
        rounded_square(FRAME[0] + b + FIT, FRAME[1] - b - FIT, FRAME_R - b - FIT)
    m = m - groove.extrude(3.0).translate([0, 0, zb - 0.01])
    if it == 1:
        # WS2812B strip channel under the front and left bands, with a window over each LED.
        ch = 10.5
        m = m - box(LED_RANK_X - ch / 2, BOARD - 10, LED_FILE_Y - ch / 2, LED_FILE_Y + ch / 2, zb - 1, zb + 3.2)
        m = m - box(LED_RANK_X - ch / 2, LED_RANK_X + ch / 2, LED_FILE_Y - ch / 2, BOARD - 10, zb - 1, zb + 3.2)
        wins = [cyl(SQ / 2 + SQ * i, LED_FILE_Y, 2.2, zb, ztop + 10) for i in range(8)]
        wins += [cyl(LED_RANK_X, SQ / 2 + SQ * i, 2.2, zb, ztop + 10) for i in range(8)]
        m = m - union(wins)
    else:
        # Light pipe for the ESP32's own status LED, in the front-left corner.
        m = m - cyl(STATUS_XY[0], STATUS_XY[1], 1.6, zb - 1, ztop + 10)
    return m


def _ring_key(pos, side, clear, zb, ztop):
    """Dovetail across a ring joint. side: 'S','N' (joints along x at x = pos), 'W','E' (along y at y = pos)."""
    neck, head, depth = 8 + 2 * clear, 12 + 2 * clear, 7 + clear
    c = RING_KEY_Y + 6
    pts = [(-0.01, c - neck / 2), (depth, c - head / 2), (depth, c + head / 2), (-0.01, c + neck / 2)]  # sticks out +u (CCW)
    m = CrossSection([pts]).extrude(ztop - zb + 2).translate([0, 0, zb - 1])
    # u along the side (toward +x for S), v across (from the outside in)
    if side == "S":
        return m.translate([pos, 0, 0])
    if side == "N":
        return m.mirror([0, 1, 0]).translate([pos, BOARD, 0])
    if side == "W":
        return m.transform([[0, 1, 0, 0], [1, 0, 0, pos], [0, 0, 1, 0]])
    return m.transform([[0, 1, 0, 0], [1, 0, 0, pos], [0, 0, 1, 0]]).mirror([1, 0, 0]).translate([BOARD, 0, 0])


RING_SEGMENTS = ["SW", "S", "SE", "E", "NE", "N", "NW", "W"]


def ring_segments(ring, it):
    """Split a finished ring (with ornament) into 8 printable segments with dovetail joints."""
    zb, ztop = BASE_H[it], zd(it) + DECK_T + 10
    a, b = RING_SPLITS
    big = 3000
    # Cells in plan. Corner cells own the region beyond both cut lines.
    cells = {
        "SW": box(-big, a, -big, a, -big, big),
        "S": box(a, b, -big, DECK[0] + 0.01, -big, big),
        "SE": box(b, big, -big, a, -big, big),
        "E": box(DECK[1] - 0.01, big, a, b, -big, big),
        "NE": box(b, big, b, big, -big, big),
        "N": box(a, b, DECK[1] - 0.01, big, -big, big),
        "NW": box(-big, a, b, big, -big, big),
        "W": box(-big, DECK[0] + 0.01, a, b, -big, big),
    }
    # Each middle segment carries tabs into both neighbouring corners; corners get the sockets.
    joints = [("S", a, "SW"), ("S", b, "SE"), ("N", a, "NW"), ("N", b, "NE"),
              ("W", a, "SW"), ("W", b, "NW"), ("E", a, "SE"), ("E", b, "NE")]
    tabs = {k: [] for k in cells}
    socks = {k: [] for k in cells}
    for side, pos, corner in joints:
        sign = -1 if pos == a else 1   # tab points from the middle segment toward the corner
        key = _ring_key(0, side, 0, zb, ztop)
        keyc = _ring_key(0, side, FIT, zb, ztop)
        if sign < 0:   # point toward -u
            if side in "SN":
                key = key.mirror([1, 0, 0]); keyc = keyc.mirror([1, 0, 0])
            else:
                key = key.mirror([0, 1, 0]); keyc = keyc.mirror([0, 1, 0])
        if side in "SN":
            key, keyc = key.translate([pos, 0, 0]), keyc.translate([pos, 0, 0])
        else:
            key, keyc = key.translate([0, pos, 0]), keyc.translate([0, pos, 0])
        tabs[side].append(key)
        socks[corner].append(keyc)
    out = {}
    for k, cell in cells.items():
        region = union([cell] + tabs[k])
        if socks[k]:
            region = region - union(socks[k])
        out[k] = ring ^ region
    return out


# ---------------------------------------------------------------------------------------------------------------
# Iteration 1 support feet: the deck needs support in the middle when nothing moves underneath.

FOOT_XY = [(x, y) for x in (75.0, 200.0, 325.0) for y in (75.0, 200.0, 325.0)]


def foot(it=1):
    h = zd(it)
    return cyl(0, 0, 7.0, 0, h, 48) - cyl(0, 0, 5.0, 1.2, h + 1, 48)
