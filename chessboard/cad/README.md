# Printables

`printables.py` generates every STL in `stl/` (units: mm; everything fits the P1S's 256 × 256 bed):

```
pip install manifold3d trimesh numpy
python chessboard/cad/printables.py
```

| STL | What it's for | Print |
|---|---|---|
| `test_strip_4sq` | Four squares with the reed 0, 3, 5, 7 mm off-centre (1–4 dimples). **Print first.** | PLA, 0.2 mm |
| `magnet_puck_20`, `magnet_puck_28` | Pawn-size and king-size bases with a sealed 10×3 magnet, to test the strip | Pause at the first layer above 3.8 mm, drop the magnet in north-up, resume |
| `reed_bend_comb`, `reed_press_bar` | Bends and holds 8 reed + diode modules for soldering | PLA |
| `grid_quadrant_SW/SE/NW/NE` | The sensor grid: 4 quadrants, dovetailed on the inside edges, dimples 1–4 by the a1 corner | PLA, 15% infill, 3 walls |
| `gantry_fit_test`, `gantry_pinion_m1_z24` | Iteration 2: one motor socket, a 20-tooth rack and the press-fit pinion | PLA, pinion with 100% infill |

After the test strip shows which reed offset trips cleanly, set `REED_OFFSET` at the top of `printables.py` (default
5 mm) and regenerate the quadrants and the comb.

The full gantry parts (walls, tie bars, beam, carriage, clips) are described in `../DESIGN.md` §3.1 and §3.5. Their
STLs come after the fit test confirms the mesh and the motor fit.
