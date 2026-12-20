"""Printable parts for the remote chess board: sensor-grid quadrants, the test strip, the reed bend comb and magnet test pucks.

Run:  python chessboard/cad/printables.py          (needs: pip install manifold3d trimesh numpy)
Writes STLs to chessboard/cad/stl/. Units are mm. Every part fits the Bambu P1S bed (256 x 256).

Square-local layout (origin at the square centre, x along the rank, y along the file, z up from the grid's underside):

        y
        ^         column wire (top channel, x = -15)
        |         |
   +----|---------|------------------------+
   |    |         |                        |  hole at (d+11, 12): the diode's cathode lead drops through
   |    |         |             o  <-------+  to the row wire in the groove on the underside (y = +12)
   |    |         |             #  diode   |
   |    |         |             #  (y 3..7.8)
   |    |    =====+===[  reed glass  ]=====+  reed centred at x = d, leads in grooves at y = 0
   |    |         |                        |
   +---------------------------------------+---> x

d is the reed offset from the square centre. A flat reed under a vertical magnet can have a dead spot right at its
centre (both blades see the same pole), so the test strip tries d = 0, 3, 5, 7 and the grid uses REED_OFFSET.
"""

from pathlib import Path

import numpy as np
import trimesh
from manifold3d import CrossSection, Manifold, OpType

OUT = Path(__file__).parent / "stl"

SQ = 50.0
T = 2.8                 # grid plate thickness
REED_OFFSET = 5.0       # change after the test strip tells you which offset trips cleanly
COL_X = -15.0           # column wire channel (top face)
ROW_Y = 12.0            # row wire groove (bottom face)
FN = 32


def box(x0, x1, y0, y1, z0, z1):
    return Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0])


def cyl(x, y, r, z0, z1, fn=FN):
    return Manifold.cylinder(z1 - z0, r, r, fn).translate([x, y, z0])


def union(parts):
    parts = [p for p in parts if p is not None]
    return Manifold.batch_boolean(parts, OpType.Add) if len(parts) > 1 else parts[0]


# ---------------------------------------------------------------------------------------------------------------
# One square's cut-outs


def module_cuts(d, top=T, through_bottom=0.0, glass_depth=2.3, lead_depth=1.6):
    """Reed + diode L-shaped pocket (snap fit: 2.4 mm trough for 2.0 mm glass, 2.3 for a 1.9 mm diode)."""
    xr = d + 11.0  # where the right reed lead turns 90 degrees, 4 mm from the glass
    up = top + 1
    return [
        box(d - 7.3, d + 7.3, -1.2, 1.2, top - glass_depth, up),             # reed glass
        box(COL_X, d - 7.3, -0.5, 0.5, top - lead_depth, up),                # left lead to the column wire
        box(d + 7.3, xr + 0.7, -0.7, 0.7, top - lead_depth, up),             # right lead to the bend
        box(xr - 0.7, xr + 0.7, -0.7, ROW_Y, top - lead_depth, up),          # anode/reed lead joint, then cathode lead
        box(xr - 1.15, xr + 1.15, 3.0, 7.8, top - glass_depth, up),          # diode body
        cyl(xr, ROW_Y, 0.6, -1 - through_bottom, up),                        # cathode lead through the plate
    ]


def square_cuts(cx, cy, d):
    cuts = module_cuts(d)
    cuts.append(cyl(d + 11.0, ROW_Y, 1.6, -1, 1.0))  # counterbore: the solder blob stays below the flat underside
    return [c.translate([cx, cy, 0]) for c in cuts]


def bus_cuts(x0, x1, y0, y1, cols_x, rows_y):
    """Column channels on top (along y) and row grooves underneath (along x), running off the part's edges."""
    cuts = [box(x - 0.5, x + 0.5, y0 - 1, y1 + 1, T - 1.5, T + 1) for x in cols_x]
    cuts += [box(x0 - 1, x1 + 1, y - 0.5, y + 0.5, -1, 1.0) for y in rows_y]
    return cuts


# ---------------------------------------------------------------------------------------------------------------
# Dovetails: a tab sticks out of an internal edge, the neighbour has the matching socket (0.15 mm clearance).


def dovetail(clear=0.0, h=T):
    neck, head, depth = 9.0 + 2 * clear, 14.0 + 2 * clear, 6.0 + clear
    pts = [(-neck / 2, -0.01), (neck / 2, -0.01), (head / 2, depth), (-head / 2, depth)]
    return CrossSection([pts]).extrude(h + (2 if clear else 0)).translate([0, 0, -1 if clear else 0])


def place_tail(m, edge, pos, size):
    """edge: 'E' (x = size, pointing +x), 'W', 'N' (y = size, pointing +y), 'S'. pos runs along the edge."""
    if edge == "N":
        return m.translate([pos, size, 0])
    if edge == "S":
        return m.rotate([0, 0, 180]).translate([pos, 0, 0])
    if edge == "E":
        return m.rotate([0, 0, -90]).translate([size, pos, 0])
    return m.rotate([0, 0, 90]).translate([0, pos, 0])


# Positions along each seam that miss the wire channels (columns at 10, 60, 110, 160; rows at 37, 87, 137, 187).
TAIL_POS = [35.0, 85.0, 135.0, 185.0]
TAIL_POS_SIDE = [12.0, 62.0, 112.0, 162.0]


def quadrant(name):
    """name: SW, SE, NW, NE. Tabs point north (from S quadrants) and east (from W quadrants); sockets receive them."""
    size = 4 * SQ
    plate = box(0, size, 0, size, 0, T)
    tabs, sockets = [], []
    if name[0] == "S":
        tabs += [place_tail(dovetail(), "N", p, size) for p in TAIL_POS]
    else:
        sockets += [place_tail(dovetail(0.15), "N", p, 0) for p in TAIL_POS]
    if name[1] == "W":
        tabs += [place_tail(dovetail(), "E", p, size) for p in TAIL_POS_SIDE]
    else:
        sockets += [place_tail(dovetail(0.15), "E", p, 0) for p in TAIL_POS_SIDE]
    plate = union([plate] + tabs)
    centres = [SQ / 2 + SQ * i for i in range(4)]
    cuts = []
    for cy in centres:
        for cx in centres:
            cuts += square_cuts(cx, cy, REED_OFFSET)
    cuts += bus_cuts(0, size, 0, size, [c + COL_X for c in centres], [c + ROW_Y for c in centres])
    cuts += sockets
    m = plate - union(cuts)
    # Orientation dimples: a1 corner of the whole board gets one dot, so the quadrants can't be swapped.
    dots = {"SW": 1, "SE": 2, "NW": 3, "NE": 4}[name]
    m = m - union([cyl(6 + 3 * i, 6, 0.8, T - 0.4, T + 1) for i in range(dots)])
    return m


def test_strip():
    """Four squares in a row, one rank: reed offsets 0, 3, 5, 7 mm. Dimples (1..4) on each square name its offset."""
    offsets = [0.0, 3.0, 5.0, 7.0]
    plate = box(0, 4 * SQ, 0, SQ, 0, T)
    cuts = []
    for i, d in enumerate(offsets):
        cx = SQ / 2 + SQ * i
        cuts += square_cuts(cx, SQ / 2, d)
        cuts += [cyl(cx - 18 + 2.6 * k, 6, 0.8, T - 0.4, T + 1) for k in range(i + 1)]
    cuts += bus_cuts(0, 4 * SQ, 0, SQ, [SQ / 2 + SQ * i + COL_X for i in range(4)], [SQ / 2 + ROW_Y])
    return plate - union(cuts)


# ---------------------------------------------------------------------------------------------------------------
# Reed bend comb: lays 8 reed + diode modules out exactly as the grid pocket wants them.

COMB_PITCH = 22.0
COMB_T = 4.0


def bend_comb(d=REED_OFFSET):
    n = 8
    x0, x1 = -24.0, d + 16.0
    plate = box(x0, x1, -6, COMB_PITCH * (n - 1) + 16, 0, COMB_T)
    cuts, posts = [], []
    for i in range(n):
        y = COMB_PITCH * i
        for c in module_cuts(d, top=COMB_T, glass_depth=2.2, lead_depth=1.3):
            cuts.append(c.translate([0, y, 0]))
        # Left lead runs on to a trim line: cut it where it leaves the comb, the right length for the column wire.
        cuts.append(box(x0 - 1, COL_X, -0.5 + y, 0.5 + y, COMB_T - 1.3, COMB_T + 1))
        # Finger notch to lift the finished module out.
        cuts.append(cyl(d, y - 3.2, 2.2, COMB_T - 1.8, COMB_T + 1))
        # Bend post: the right lead wraps around it, a 1 mm radius 4 mm from the glass, so the glass seal never cracks.
        posts.append(cyl(d + 11.0 - 1.6, y + 1.6, 0.9, COMB_T - 1.3, COMB_T))
    # Label stripe: one engraved line per slot along the left edge (count while soldering).
    cuts += [box(x0 + 2, x0 + 6, COMB_PITCH * i - 0.4, COMB_PITCH * i + 0.4, COMB_T - 0.4, COMB_T + 1) for i in range(n)]
    return union([plate - union(cuts)] + posts)


def press_bar(d=REED_OFFSET):
    """Flat bar pressed onto the comb: pushes every lead into its groove, with relief over the glass and diode bodies."""
    n = 8
    x0, x1 = -24.0, d + 16.0
    bar = box(x0, x1, -6, COMB_PITCH * (n - 1) + 16, 0, 3.0)
    relief = []
    for i in range(n):
        y = COMB_PITCH * i
        relief.append(box(d - 7.6, d + 7.6, y - 1.5, y + 1.5, -1, 1.2))
        relief.append(box(d + 11 - 1.5, d + 11 + 1.5, y + 2.7, y + 8.1, -1, 1.2))
        relief.append(cyl(d + 11.0, y + ROW_Y, 1.5, -1, 1.2))  # the cathode lead points down; leave it a hole
        relief.append(cyl(d + 11.0 - 1.6, y + 1.6, 1.3, -1, 1.2))  # clears the bend posts
    grip = box(x0 + 6, x1 - 6, COMB_PITCH * 3, COMB_PITCH * 4, 3.0, 12.0)
    return union([bar - union(relief), grip])


# ---------------------------------------------------------------------------------------------------------------
# Magnet test pucks: a pawn-size and a king-size base with a sealed 10x3 magnet, to check the reed before the pieces.

PUCK_H = 8.0
MAG_D, MAG_H = 10.3, 3.2
MAG_Z = 0.6  # floor under the magnet: as close to the sensor as possible


def puck(base):
    body = cyl(0, 0, base / 2, 0, PUCK_H, 96)
    pocket = cyl(0, 0, MAG_D / 2, MAG_Z, MAG_Z + MAG_H, 64)
    notch = box(base / 2 - 1.2, base / 2 + 1, -1, 1, PUCK_H - 2, PUCK_H + 1)  # "north up" mark
    return body - pocket - notch


# ---------------------------------------------------------------------------------------------------------------
# Iteration 2 fit test: a 28BYJ-48 drops into a plate, a press-fit pinion meshes with a short rack.
# Print this before the gantry: it checks the mesh, the shaft fit and the speed with the real motor.

import math

MOD, Z, PA = 1.0, 24, math.radians(20)
GEAR_W = 7.0
BYJ_CAN_D = 28.0
BYJ_EAR_X = 17.5        # ear holes at +-17.5 on the line through the can centre
BYJ_SHAFT_OFF = 8.0     # shaft sits 8 mm off the can centre, at right angles to the ear line


def gear_outline(m=MOD, z=Z, pa=PA, backlash=0.15, n=8):
    r = m * z / 2
    rb, ra, rf = r * math.cos(pa), r + m, r - 1.25 * m
    inv = lambda a: math.tan(a) - a
    half = math.pi / (2 * z) - backlash / (2 * r)
    def phi(rho):
        if rho <= rb:
            return half + inv(pa)
        return half + inv(pa) - inv(math.acos(rb / rho))
    pts = []
    for i in range(z):
        c = 2 * math.pi * i / z
        radii = [rf] + [max(rf, rb) + (ra - max(rf, rb)) * k / n for k in range(n + 1)]
        right = [(rho, c - phi(rho)) for rho in radii]
        left = [(rho, c + phi(rho)) for rho in reversed(radii)]
        for rho, a in right + left:
            pts.append((rho * math.cos(a), rho * math.sin(a)))
    return pts


def pinion():
    """Module 1, 24 teeth (24 mm pitch circle): 1000 half-steps/s gives about 18 mm/s. D-flat bore press-fits the shaft."""
    gear = CrossSection([gear_outline()]).extrude(GEAR_W)
    hub = cyl(0, 0, 7.0, GEAR_W, GEAR_W + 3)
    bore = (Manifold.cylinder(30, 2.55, 2.55, 48).translate([0, 0, -1]) ^ box(-1.55, 1.55, -5, 5, -1, 29))
    chamfer = Manifold.cylinder(1.0, 3.3, 2.55, 48).translate([0, 0, -0.01])
    return (gear + hub) - bore - chamfer


def rack_outline(teeth, m=MOD, pa=PA, backlash=0.15, back=5.0):
    """Teeth pointing -y, pitch line at y = 0."""
    p = math.pi * m
    a, d = m, 1.25 * m
    tip_half = p / 4 - a * math.tan(pa) - backlash / 2
    root_half = p / 4 + d * math.tan(pa) - backlash / 2
    pts = [(0, back), (0, d)]
    for i in range(teeth):
        cx = p * (i + 0.5)
        pts += [(cx - root_half, d), (cx - tip_half, -a), (cx + tip_half, -a), (cx + root_half, d)]
    pts += [(p * teeth, d), (p * teeth, back)]
    return pts


def gantry_fit_test():
    teeth = 20
    L = math.pi * teeth
    plate = box(-L / 2, L / 2, -22, 32, -3, 0)
    # Motor hole with 4 crush ribs: push the can in, it stays. Ear pins stop it turning.
    hole = cyl(0, 0, BYJ_CAN_D / 2 + 0.35, -4, 1, 96)
    ribs = union([box(-0.6, 0.6, -BYJ_CAN_D / 2 - 0.5, -BYJ_CAN_D / 2 + 0.25, -3, 0).rotate([0, 0, a]) for a in (45, 135, 225, 315)])
    pins = union([cyl(x, 0, 1.9, 0, 2.2) for x in (-BYJ_EAR_X, BYJ_EAR_X)])
    # Rack standing on the plate, pitch line 12 mm from the shaft (shaft at y = +8).
    pitch_y = BYJ_SHAFT_OFF + MOD * Z / 2
    rack = CrossSection([rack_outline(teeth)]).extrude(GEAR_W + 4).translate([-L / 2, pitch_y, 0])
    return union([plate - hole, ribs, pins, rack])


# ---------------------------------------------------------------------------------------------------------------
# Playing surface: a light printed skin with 0.8 mm pockets, and dark square tiles that drop in flush.
# Print both with ironing on the top surface: smooth enough for the gantry to slide pieces. No AMS needed.
# The pattern repeats every 4 squares, so one skin STL serves all four quadrants (a1, the SW corner, is dark).

SKIN_T = 1.2
INLAY_T = 0.8
TILE_CLEAR = 0.15
PARK_T = T + SKIN_T      # parking strips are one part, flush with the skin


def skin_quadrant():
    size = 4 * SQ
    plate = box(0, size, 0, size, 0, SKIN_T)
    pockets = [box(SQ * f, SQ * (f + 1), SQ * r, SQ * (r + 1), SKIN_T - INLAY_T, SKIN_T + 1)
               for f in range(4) for r in range(4) if (f + r) % 2 == 0]
    return plate - union(pockets)


def dark_tile():
    c = TILE_CLEAR
    return box(c, SQ - c, c, SQ - c, 0, INLAY_T)


def parking_strip():
    """50 x 200, half of one side's 8 parking pockets. A dark inlay dot marks each pocket centre."""
    plate = box(0, SQ, 0, 4 * SQ, 0, PARK_T)
    dots = [cyl(SQ / 2, SQ / 2 + SQ * i, 4.0, PARK_T - INLAY_T, PARK_T + 1, 48) for i in range(4)]
    return plate - union(dots)


def parking_dot():
    return cyl(0, 0, 4.0 - TILE_CLEAR, 0, INLAY_T, 48)


# ---------------------------------------------------------------------------------------------------------------


def save(m, name):
    mesh = m.to_mesh()
    tm = trimesh.Trimesh(vertices=np.asarray(mesh.vert_properties)[:, :3], faces=np.asarray(mesh.tri_verts), process=False)
    OUT.mkdir(parents=True, exist_ok=True)
    tm.export(OUT / f"{name}.stl")
    lo, hi = tm.bounds
    size = hi - lo
    assert size[0] <= 256 and size[1] <= 256, f"{name} does not fit the P1S bed"
    print(f"{name:22s} {size[0]:6.1f} x {size[1]:6.1f} x {size[2]:5.1f} mm  {m.volume() / 1000:6.1f} cm3  "
          f"{'ok' if m.status().name == 'NoError' else m.status()}")


def main():
    save(test_strip(), "test_strip_4sq")
    for q in ["SW", "SE", "NW", "NE"]:
        save(quadrant(q), f"grid_quadrant_{q}")
    save(bend_comb(), "reed_bend_comb")
    save(press_bar(), "reed_press_bar")
    save(puck(20), "magnet_puck_20")
    save(puck(28), "magnet_puck_28")
    save(skin_quadrant(), "top_skin_quadrant_x4")
    save(dark_tile(), "top_dark_tile_x32")
    save(parking_strip(), "parking_strip_x4")
    save(parking_dot(), "parking_dot_x16")
    save(pinion(), "gantry_pinion_m1_z24")
    save(gantry_fit_test(), "gantry_fit_test")
    pause = MAG_Z + MAG_H
    print(f"\nMagnet pucks and pieces: pause at the first layer above {pause:.1f} mm, drop the magnet in north-up, resume.")


if __name__ == "__main__":
    main()
