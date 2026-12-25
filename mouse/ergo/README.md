# Ergo: build version

Ergo rebuilt around the real electronics: the **TM250G** board from the pink mouse. It isn't an M185.
`python3 ergo.py` regenerates the parts and prints a fit report.

![renders](renders/ergo_sheet.png)

## What changed from the round 4 Ergo

- **Fits the real parts.** The board, wheel, switches, an AA battery, the lens and the on/off switch all sit inside.
  The fit check reports no overlaps between any printed part and any electronic part, or between printed parts.
- **Pushed further.** The clay pod is now a pedestal with a pinched waist, standing on a tucked foot.
  The cream sheet looks like it floats on it. The waist doubles as the thumb groove.
  The sheet always overhangs the pod, so there is one continuous shadow line all the way round.
  Under the buttons that line opens to 1.4 mm. That gap is the click travel, and it tells you where the buttons are.
- **Cleaned up.** The thumb-edge roll is gone, so there are no more lumps at the front corners.
  The step at the back of the pod is smoothed. No pin or screw shows from above.
  The outline is one clean curve.
- Size: 113 × 71 × 41 mm, about the original's footprint. Tilted 10° toward the thumb.

## Parts (Bambu P1S)

| part | colour | print | notes |
|---|---|---|---|
| `ergo_sheet.stl` | cream | top up, organic tree supports under the curl and the nose | buttons + palm + curl in one piece; the buttons flex at a thinned hinge line |
| `ergo_pod.stl` | clay | upside down (big opening on the plate), no supports | hollow pedestal; spine tube inside |
| `ergo_base.stl` | sand / any | flat, no supports | chassis: board clips, lens pocket, battery holders |
| `ergo_door.stl` | same as base | flat | battery door: two tongues + a snap latch |

PETG or PLA. Use 0.12 mm layers for the sheet and pod (they're the visible surfaces) and 0.2 mm for the base and door.

## What you reuse from the old mouse

The **board**, which keeps its wheel and switches, the clear **sensor lens** (it lifts out of the pink base),
the **two AA battery contacts**, and the **screw**. Snip off the contact loops that were for the AAA battery.

## Assembly (one screw)

1. **Lens** drops into its pocket in the base, flat side down.
2. **Board** goes in rear edge first. Its two front holes go over the pegs, then press it down until the four hooks click.
   The on/off switch lines up with its slot in the floor.
3. **Battery contacts** slide down into the two slots at the ends of the battery bay: spring on one side, flat contact on the other.
   The wires stay soldered.
4. **Pod** lowers over the base. The base walls slip inside the waist.
5. **Sheet** goes on with the curl foot dropped into its seat on the pod's tail (a hidden pin locates it).
   The spine post goes down through the pod.
6. **Screw** from underneath, through the base, into the spine post.
   This one screw pulls the sheet down onto the pod and the pod down onto the base.
7. **Battery** goes in from below, then clip the door shut. Add five 10 mm PTFE foot dots in their recesses.

To service it, take out the battery and the screw, then lift the sheet off.

## Measurements

Measured from the photos, using the AA battery (50.5 × 14.5 mm) as the scale.
They're at the top of `ergo.py` (MEASURED block), so a real number is a one-line change.

| what | value | confidence |
|---|---|---|
| board | 41 W × 33 D × 1.2 mm, 3 mm chamfers at the front | good (±1 mm) |
| wheel | Ø 20 × 7 mm, axle 9.3 mm above the board | good |
| click switches | 6 × 6 mm, top 7 mm above the board, at y = ±15.7 | good |
| board height above desk | 7.4 mm (set by the lens) | **estimate** |
| sensor lens | 13 × 11 × 5 mm envelope | **not measured**: no photo shows it out of the base |

**The board height and the lens are the two numbers I need from you.** Take a photo of the lens next to the battery,
and one of the pink base from the side with the board in it. Everything else came from the photos.
