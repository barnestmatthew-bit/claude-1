# Printing the Ergo shell (Bambu Lab P1S, white PLA)

Open the files in Bambu Studio. When it asks, load them as **geometry** (they come
from outside Bambu Studio), then pick the printer, filament and settings below.

| Setting | Value |
|---|---|
| Printer | Bambu Lab P1S, 0.4 mm nozzle |
| Filament | Bambu PLA Basic, white (any white PLA) |
| Process | 0.20 mm Standard |
| Plate | Textured PEI or Cool Plate, as you normally use |

## 1. Sizing test first: `ergo_fit_test.3mf` (about 10 minutes, about 4 g)

- **Supports: off.** Everything sits flat as loaded.
- `fit_band`: the bottom 4.6 mm of the orange part.
- `fit_peg` and `fit_hole`: the white part's peg, and the hole it pushes into.

When it's done, check these and report back. "Too tight" or "gap of about a
credit-card thickness" is plenty.

1. **Band over the pink base.** It should slide down over the base by hand with a
   little play all round: no forcing, and no gap wider than a sheet of paper.
2. **Front tongues.** The two small tabs at the front should drop into the base's
   two front slots, where the old top hooked in.
3. **Screw hole.** The hole in the bar across the back should sit right over the
   base's screw hole, so the original screw goes through it.
4. **Peg in hole.** Push the peg into the hole with your thumb. It should go in
   firmly and stay put without glue. If it's loose, a drop of glue fixes it. If it
   won't go in, tell me and I'll ease it.

Each of these can be changed with a single number, so the real parts come out right.

## 2. The real parts: `ergo_shell.3mf` (about 3 hours, about 47 g with supports)

- **Supports: on, type tree (auto), "on build plate only" off.** The white part's
  domed top prints facing up, so supports go underneath it; the clean top stays
  untouched.
- Print as loaded. Don't flip the parts.
- `ergo_pod`: the orange part (white for now). `ergo_sheet`: the white top with
  both buttons.
- Snap the tree supports off gently around the two button posts and the peg
  underneath the white part.

Times come from a PrusaSlicer estimate with P1S-like speeds. Bambu Studio will show
its own number.

## Putting it together

1. Take the pink top off the original mouse; keep the base, the screw and the wheel.
2. Lower the orange part onto the base, front tongues into the front slots first,
   then fit the original screw up through the base into it.
3. Make sure the original scroll wheel sits in its holder on the board.
4. Lay the white part on top: the pin at the back of the orange goes through the
   hole in the white part's tail, then press the peg in the middle down through the
   orange roof until it seats.
5. Click both buttons. Each should click cleanly, then come back up on its own.

Have someone experienced with 3D printing look the design over before printing.
