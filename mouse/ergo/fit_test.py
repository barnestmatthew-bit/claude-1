"""Ten-minute sizing test for the Ergo shell on its new printed base. Print it in
the same PLA before the real parts.

  fit_board - the front of the new base: the original circuit board should press
              down onto its two pegs and click under the four hooks; the clear
              sensor lens drops into its pocket; the on/off switch's slider shows
              through its slot.
  fit_lens  - a plain 12 x 15 x 5 mm stand-in for the clear lens, to check the board
              height without the real lens.
  fit_slots - the two battery-contact slot sizes: the AA plates go in the wider one (the low lip faces the battery),
              the AAA plates in the narrower one.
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
def bar(p, q, w=2.6):
    c = lambda x, y: Manifold.cylinder(1.2, w / 2, quality=16).translate([x, y, 0])
    return Manifold.hull(c(*p) + c(*q))
segs = [((19.5, 21.0), (38.2, 21.0)), ((19.5, -21.0), (38.2, -21.0)),          # under the side clips
        ((38.2, 21.0), (40.5, 13.0)), ((40.5, 13.0), (40.5, -13.0)), ((40.5, -13.0), (38.2, -21.0)),
        ((19.5, 21.0), (10.7, 7.5)), ((19.5, -21.0), (18.6, -17.6)), ((15.4, -12.0), (10.7, -10.0))]
frame = Manifold.batch_boolean([bar(p, q) for p, q in segs], OpType.Add)
lx, ly = E.P(E.SEN_X, E.SEN_Y)
cy = ly + E.LENS["dy"]
kx, ky = E.P(E.K1[0], E.K1[1])
frame = frame + F.box(lx - E.LENS["l"] / 2 - 1.4, lx + E.LENS["l"] / 2 + 1.4, cy - E.LENS["w"] / 2 - 1.4,
                      cy + E.LENS["w"] / 2 + 1.4, 0, 1.2)                       # floor under the lens
frame = frame + F.box(kx - 4.0, kx + 4.0, ky - 3.2, ky + 3.2, 0, 1.2)             # floor round the switch collar
frame = frame.translate([0, 0, E.FLOOR - 1.2])
board = (board ^ F.box(-90, 90, -90, 90, E.FLOOR, 30)) + frame
board = max(board.decompose(), key=lambda p: p.volume())   # (drop wall slivers at the corners)
wy = ly + E.LENS["dy"] / 2
board = board - F.box(lx - E.LENS["win"][0] / 2, lx + E.LENS["win"][0] / 2, wy - E.LENS["win"][1] / 2, wy + E.LENS["win"][1] / 2, -1, 5)
board = board - F.box(kx - E.K1[3] / 2 - 0.6, kx + E.K1[3] / 2 + 0.6, ky - E.K1[2] / 2 - 0.6, ky + E.K1[2] / 2 + 0.6, -1, 20)

# contact slots: one block per slot width, as in the cradle ends (AA 12.2, AAA 11.6, 0.8 mm)
slots = Manifold()
for i, w in enumerate((12.2, 11.6)):
    blk = F.box(-w / 2 - 1.2, w / 2 + 1.2, -1.4, 1.4, 0, 4.5) - F.box(-w / 2, w / 2, -0.4, 0.4, 1.0, 10)
    blk = blk - F.box(-w / 2 - 2, w / 2 + 2, -2, -0.4, 1.0 + E.LIP_H, 10)   # battery side: low lip only (outer wall stays full height)
    slots = slots + blk.translate([0, i * 6.0, 0])

zt, zr = E.peg_levels(S)
peg = sheet ^ Manifold.cylinder(zr + E.WALL - (zr - 3.5), 3.4, quality=48).translate([E.SPINE_X, 0, zr - 3.5])
peg = peg + Manifold.cylinder(1.2, 6.0, quality=64).translate([E.SPINE_X, 0, zr + E.WALL])
peg = peg.mirror([0, 0, 1])
b = peg.bounding_box(); peg = peg.translate([-E.SPINE_X, 0, -b[2]])
hole = F.box(-8, 8, -8, 8, 0, E.WALL) - Manifold.cylinder(10, 3.05, quality=48).translate([0, 0, -1])

lens = E.lens_model()                                     # 5 mm stand-in for the clear lens
PIECES = dict(fit_board=board, fit_lens=lens, fit_slots=slots, fit_peg=peg, fit_hole=hole)

if __name__ == "__main__":
    for n, m in PIECES.items():
        bb = m.bounding_box()
        F.to_trimesh(m.translate([0, 0, -bb[2]])).export(f"stl/{n}.stl")
        print(n, f"{bb[3]-bb[0]:.1f} x {bb[4]-bb[1]:.1f} x {bb[5]-bb[2]:.1f} mm, {m.volume()/1000:.2f} cm3, parts {len(m.decompose())}")
