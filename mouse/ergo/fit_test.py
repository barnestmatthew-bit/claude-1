"""Ten-minute sizing test for the Ergo shell: print it in the same PLA before the
real parts.

  fit_band  - the bottom 4.6 mm of the pod: slips over the pink base, the two front
              tongues drop into the base's front slots, and a bar across the back
              has a hole over the base's screw hole.
  peg, hole - the sheet's press-fit peg and the pod roof's hole, as two coupons.

Run:  python3 fit_test.py   ->  stl/fit_band.stl, stl/fit_peg.stl, stl/fit_hole.stl
"""
import math
from manifold3d import Manifold
import ergo as E
from ergo import F

S, C, pk = E.sheet_body()
Sf = E.sheet_body(neck=False)[0]
pod, cav = E.make_pod(S, C, pk, Sf)
sheet = E.make_sheet(S, C, pk)

top = E.POD_Z0 + 4.6         # short: just enough to show the fit round the base (ten-minute print)
band = pod ^ F.box(-90, 90, -60, 60, E.POD_Z0, top)
band = band - Manifold.cylinder(top - 1.6 - E.POD_Z0, 3.4, quality=48).translate([E.SCREW[0], E.SCREW[1], E.POD_Z0])  # (boss stub left out: it would start in mid-air)
outer = pod.hull() ^ F.box(-90, 90, -60, 60, E.POD_Z0, top)
sx, sy = E.SCREW
bar = (F.box(-70, sx + 4.5, sy - 3.0, sy + 3.0, top - 1.6, top) ^ outer) + \
    (Manifold.cylinder(1.6, 4.5, quality=48).translate([sx, sy, top - 1.6]))
for tx, ty in E.FRONT_SLOTS:     # tie the front tongues to the band's wall (on the pod they meet it higher up)
    bar = bar + (F.box(tx - 0.6, 70, ty - 3, ty + 3, top - 1.6, top) ^ outer)
band = band + bar - Manifold.cylinder(40, 1.25, quality=32).translate([sx, sy, 0])   # screw clearance hole

# peg coupon: the peg as on the sheet, on a flat 1.6 mm disc, printed disc down
zt = E.zmid(C, pk, E.SPINE_X) - 1.4
zr = zt - 0.4 - E.WALL
peg = sheet ^ Manifold.cylinder(zr + E.WALL - (zr - 3.5), 3.4, quality=48).translate([E.SPINE_X, 0, zr - 3.5])
peg = peg + Manifold.cylinder(1.2, 6.0, quality=64).translate([E.SPINE_X, 0, zr + E.WALL])
peg = peg.mirror([0, 0, 1])
b = peg.bounding_box(); peg = peg.translate([-E.SPINE_X, 0, -b[2]])
# hole coupon: a 16 x 16 piece of pod roof, same wall, same hole
hole = F.box(-8, 8, -8, 8, 0, E.WALL) - Manifold.cylinder(10, 3.05, quality=48).translate([0, 0, -1])

if __name__ == "__main__":
    import trimesh
    for n, m in dict(fit_band=band, fit_peg=peg, fit_hole=hole).items():
        bb = m.bounding_box()
        F.to_trimesh(m.translate([0, 0, -bb[2]])).export(f"stl/{n}.stl")
        print(n, f"{bb[3]-bb[0]:.1f} x {bb[4]-bb[1]:.1f} x {bb[5]-bb[2]:.1f} mm, {m.volume()/1000:.2f} cm3, parts {len(m.decompose())}")
