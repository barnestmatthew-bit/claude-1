# Ergo: build version

Ergo reuses all the electronics of the pink TM250G mouse: board, wheel, sensor lens,
battery contacts and screw. It sits on a **new printed base**, because the original
pink base's side walls rise to about 21 mm mid-length (side photo, 2026-12-25), too
tall for this shell. The new base keeps the same 113 × 62 mm footprint and the same
**X battery bay**: one AA *or* one AAA. Its walls are a low 9 mm.

You print three parts: base, pod (orange) and sheet (white top with both buttons).
How to print and assemble: **[print/PRINTING.md](print/PRINTING.md)**.

`python3 ergo.py` regenerates the parts and prints a fit report.
Interactive 3D model (works on a phone): https://claude.ai/artifact/H4f361NBEhYM1LfwMkZRz1

![renders](renders/ergo_sheet.png)

## Parts

| part | print | notes |
|---|---|---|
| `stl/ergo_base.stl` | flat on its bottom, no supports | X cradles with contact slots, board pegs, posts and hooks, lens pocket, switch slot, screw boss, front slots, feet recesses |
| `stl/ergo_pod.stl` | as modelled (opening on the plate), tree supports | wraps the base; screw boss, two front tongues, locating pin for the sheet |
| `stl/ergo_sheet.stl` | dome up, tree supports underneath | both buttons (0.6 mm flexure hinge), palm rest and rear curl in one piece; solid press-fit peg |

Files for Bambu Studio are in `print/`: `ergo_fit_all.stl` (the whole sizing test,
`fit_test.py`), `ergo_base.3mf` and `ergo_shell.3mf` (`make_plates.py`).
`electronics/` holds stand-ins for the reused parts, for the fit check and the 3D view. Don't print those.

## Fit check

The printed parts don't overlap each other, the board, the switches, the wheel or the battery, with an AA or an AAA.

- The wheel has at least 1 mm of clearance all round in its slot, and shows 5 mm above the sheet.
- The button posts sit 0.2 mm above the click switches; each button can travel 1.3 mm.
- Walls are at least 0.8 mm everywhere except feathered edges and the button hinge (0.6 mm, on purpose).
- Size: 124 × 72 × 42 mm.

## Measurements

These are all taken from your photos, using the AA battery (50.5 mm) as the scale. They're at the top of `ergo.py`.

| what | value | confidence |
|---|---|---|
| pink base outline | 113 × 62 mm, traced from the underside photo (`base_outline.csv`) | good (±1 mm) |
| X bay centre / screw | 22 / 39 mm behind the middle | good |
| board | 41 × 33 mm, front edge 14 mm behind the base's nose | good |
| wheel | Ø 20 mm, axle 9.3 mm above the board | good |
| original base walls | 9 mm at the ends, about 21 mm mid-length (side photo) | good (±1.5 mm) |
| sensor lens | 12 × 15 × 5 mm (measured) | good |
| board height above desk | 6.8 mm: floor 1.8 + lens 5 (sensor flush with the board) | good (sizing test) |

The sizing test checks the board, lens and switch slot before the real parts.
