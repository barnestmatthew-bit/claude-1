"""Ten-minute sizing test for the Ergo shell on its new printed base. Print it in
the same PLA before the real parts.

  fit_board - the front of the new base: the original circuit board should press
              down onto its two pegs and click under the four hooks; the clear
              sensor lens drops into its pocket; the on/off switch's slider shows
              through its slot.
  fit_peg, fit_hole - the white part's press-fit peg and the orange roof's hole.

Run:  python3 fit_test.py   ->  stl/fit_*.stl
"""
import math
from manifold3d import Manifold, OpType
import ergo as E
from ergo import F

S, C, pk = E.sheet_body()
sheet = E.make_sheet(S, C, pk)
base = E.make_base()

# board area: board outline plus its hooks, floor and all
x0 = E.XP - E.PCB_L / 2 - 3.5
board = base ^ F.box(x0, E.XP + E.PCB_L / 2 + 3.5, -E.PCB_W / 2 - 3.5, E.PCB_W / 2 + 3.5, -1, 30)
# lighten: only a 1.2 mm frame of floor, tying the pegs, hooks, standoffs, lens pocket
# and switch slot together (keeps it a ten-minute print)
def bar(p, q, w=3.2):
    c = lambda x, y: Manifold.cylinder(1.2, w / 2, quality=16).translate([x, y, 0])
    return Manifold.hull(c(*p) + c(*q))
loop = [(8.6, 12), (12.5, 15), (40.5, 13), (42.4, 9.5), (42.4, -9.5), (40.5, -13), (19.0, -19.5),
        (12.5, -11), (8.6, -11)]
frame = Manifold.batch_boolean([bar(loop[i], loop[(i + 1) % len(loop)]) for i in range(len(loop))] +
                               [bar((12.5, -11), (12.5, 15)), bar((27.0, -7.0), (27.0, 7.0)),
                                bar((12.5, -7.0), (27.0, -7.0)), bar((12.5, 7.0), (27.0, 7.0)),
                                bar((15.5, -19.5), (21.5, -19.5)), bar((15.0, -11.5), (21.5, -11.5)),
                                bar((15.0, -19.5), (15.0, -11.5)), bar((21.5, -19.5), (21.5, -11.5))], OpType.Add)
frame = frame.translate([0, 0, E.FLOOR - 1.2])
board = (board ^ F.box(-90, 90, -90, 90, E.FLOOR, 30)) + frame
board = max(board.decompose(), key=lambda p: p.volume())   # (drop wall slivers at the corners)
lx, ly = E.P(E.SEN_X, 0)
board = board - F.box(lx - E.LENS["win"][0] / 2, lx + E.LENS["win"][0] / 2, -E.LENS["win"][1] / 2, E.LENS["win"][1] / 2, -1, 5)
kx, ky = E.P(E.K1[0], E.K1[1])
board = board - F.box(kx - E.K1[3] / 2 - 0.6, kx + E.K1[3] / 2 + 0.6, ky - E.K1[2] / 2 - 0.6, ky + E.K1[2] / 2 + 0.6, -1, 5)
# AA cradle, rear end: the contact slot and end wall
d = (E.AA_L + E.CONTACT_GAP) / 2 + 0.45
a = math.radians(E.AA_ANG)
cx, cy = E.BAY[0] + d * math.cos(a), E.BAY[1] + d * math.sin(a)
bay = base ^ F.box(-7, 5, -11, 11, -1, 30).rotate([0, 0, E.AA_ANG]).translate([cx, cy, 0])
bay = bay ^ F.box(-90, 90, -90, 90, -1, 12.0)            # low: the slot shows from the floor up

zt, zr = E.peg_levels(S)
peg = sheet ^ Manifold.cylinder(zr + E.WALL - (zr - 3.5), 3.4, quality=48).translate([E.SPINE_X, 0, zr - 3.5])
peg = peg + Manifold.cylinder(1.2, 6.0, quality=64).translate([E.SPINE_X, 0, zr + E.WALL])
peg = peg.mirror([0, 0, 1])
b = peg.bounding_box(); peg = peg.translate([-E.SPINE_X, 0, -b[2]])
hole = F.box(-8, 8, -8, 8, 0, E.WALL) - Manifold.cylinder(10, 3.05, quality=48).translate([0, 0, -1])

PIECES = dict(fit_board=board, fit_peg=peg, fit_hole=hole)

if __name__ == "__main__":
    for n, m in PIECES.items():
        bb = m.bounding_box()
        F.to_trimesh(m.translate([0, 0, -bb[2]])).export(f"stl/{n}.stl")
        print(n, f"{bb[3]-bb[0]:.1f} x {bb[4]-bb[1]:.1f} x {bb[5]-bb[2]:.1f} mm, {m.volume()/1000:.2f} cm3, parts {len(m.decompose())}")
