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

## 1. Sizing test first: `ergo_fit_all.stl` (one file, about 14 minutes, supports off)

Drag it into Bambu Studio; it holds the board frame and the two contact-slot blocks, already laid out. Use your own lens (the 5 mm stand-in, peg and square are no longer in it).

**The board frame:** the board's two front pegs, four springy side clips, the lens
pocket and the switch slot.

1. Drop the clear lens into the rectangular pocket: long side (15 mm) across the
   frame, the end with the round lens bump toward the side without the switch.
2. Lay the board on top, sensor side down, wheel end toward the pegs. Line up its
   two front holes with the pegs and press straight down. The four side clips
   should bend outward on their ramps and snap over the board's edges.
3. Check: board flat and not rocking, all four clips caught, lens still flat in its
   pocket. Turn it over: the on/off slider should show in the slot underneath and
   slide both ways.

**The small pieces:**

- `fit_slots`: two blocks, each with a thin slot: a full wall on one side, a low lip on
  the other. Slide an AA contact plate into the wider one and an AAA plate into the
  narrower one, with the contact facing the lip side (that is where the battery sits).
  Each should go in without forcing, stay put, and leave the contact uncovered.

Report anything tight or loose ("about 1 mm too narrow" is plenty). Each fix is a
single number.

## One plate, one colour: `ergo_mouse_all.stl` (about 5¾ hours, about 100 g)

All three parts (white top, middle shell, base) in one STL, already laid out and
oriented for printing. Drag it in; if Bambu Studio asks whether to load it as one
object with several parts, say no so each part becomes its own object. Don't rotate
them. Turn on supports in Bambu Studio: **tree (auto)**, threshold angle 30 deg,
"on build plate only" off. Plate: Textured PEI or Smooth PEI with glue.

(The separate plates below are the same parts split up, if you'd rather print in turns.)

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
