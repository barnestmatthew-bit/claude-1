# Printing the Ergo mouse (Bambu Lab P1S, white PLA)

Open the files in Bambu Studio. When it asks, load them as **geometry** (they come
from outside Bambu Studio), then pick the printer, filament and settings below.

| Setting | Value |
|---|---|
| Printer | Bambu Lab P1S, 0.4 mm nozzle |
| Filament | Bambu PLA Basic, white (any white PLA) |
| Process | 0.20 mm Standard |

Three printed parts: the **base** (new: it replaces the original pink one), the
orange **pod**, and the white **sheet** (top with both buttons). The original pink
base's side walls are about 21 mm tall in the middle, too tall for this shell, so
the new base has low 9 mm walls with the same footprint and the same X battery bay.

## 1. Sizing test first: `ergo_fit_test.3mf` (about 14 minutes, about 3 g)

Supports off. Then check these and report back. "Too tight" or "a gap about a
credit-card thick" is plenty.

1. **Board** (`fit_board`): the original circuit board should press down onto the two
   small pegs at the front, sit flat on the four posts, and click under the four
   hooks. Its outline and holes were measured from photos, so this is the main test.
2. **Lens**: the clear sensor lens from the pink base should drop into the
   rectangular pocket in front of the board's rear edge.
3. **On/off switch**: with the board in place, the switch's little slider should
   show through the slot underneath and slide freely.
4. **Peg in hole** (`fit_peg`, `fit_hole`): it should push in firmly with your thumb
   and stay put.

Each of these can be changed with a single number.

## 2. The base: `ergo_base.3mf` (about 47 minutes, about 21 g)

Supports off: it prints flat on its bottom.

## 3. The shell: `ergo_shell.3mf` (about 5 hours, about 80 g with supports)

- **Supports: on, tree (auto).** Print as loaded. The white part's domed top faces up,
  so supports go underneath it and the top stays clean.
- Snap the tree supports off gently around the two button posts and the peg under
  the white part.

Times come from a PrusaSlicer estimate with P1S-like speeds. Bambu Studio will
show its own number.

## Moving the parts from the original mouse

From the pink base, take:
- the **circuit board** (with the wheel),
- the **clear sensor lens**,
- the **battery contacts**: the metal plates and springs at the tube ends, still on
  their wires to the board. Ease each one straight up out of its slot; no
  soldering. They slide down into the matching slots at the ends of the new
  cradles. If one won't come out without force, stop and tell me.
- the **screw**,
- the **feet**, if it has stick-on feet. There are five round 10 mm recesses for them.

## Putting it together

1. Drop the lens into its pocket, then press the board down over it, onto the pegs
   and under the hooks.
2. Slide the battery contacts into their slots; lay the wires along the floor.
3. Put in an AA (one diagonal) or an AAA (the other). It clicks into the open cradle.
4. Lower the orange pod on: front tongues into the two front slots first, then the
   back down. Drive the screw up through the base into it.
5. Set the white part on top: the pin at the back of the pod goes into the hole under
   its tail, then press the peg down through the pod roof until it seats.
6. Click both buttons. Each should click cleanly and come back up on its own.

**Changing the battery:** take out the one screw underneath and lift the pod and
white part off together.

Have someone experienced with 3D printing look the design over before printing.
