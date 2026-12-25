# Ergo: build version

Ergo is built on the **original pink TM250G base**, left as it is. Nothing in the electronics changes:

- the board stays mounted where it is
- the **X battery bay** still takes one AA *or* one AAA, with its own battery door
- the on/off switch, lens, USB receiver pocket and feet all stay

You print two parts that replace the pink top. They're held the same way the old top was.

`python3 ergo.py` regenerates the parts and prints a fit report.
Interactive 3D model (works on a phone): https://claude.ai/artifact/H4f361NBEhYM1LfwMkZRz1

![renders](renders/ergo_sheet.png)

## Parts

| part | colour | print | notes |
|---|---|---|---|
| `stl/ergo_sheet.stl` | cream | top up, organic tree supports under the curl and the nose | both buttons, palm rest and rear curl in one piece; the buttons flex at a thinned hinge line |
| `stl/ergo_pod.stl` | clay | upside down (big opening on the plate), no supports | wraps the pink base; screw boss and two front tongues inside |

Print in PETG or PLA at 0.12 mm layers, since both parts are visible surfaces.
`electronics/` holds stand-ins for the reused parts (pink base, board, wheel, battery), used for the fit check and the 3D view. Don't print those.

## Assembly (no tools beyond a screwdriver)

1. Unscrew the pink top as usual and lift it off. The pink base, with everything in it, stays together.
2. **Pod** goes over the base, front first. Its two tongues hook into the same two front slots the pink top used, then it drops down around the base.
3. Put the **original screw** back in from underneath, through the battery bay, into the pod's boss.
4. **Sheet** goes on: the rear curl's foot drops into its seat on the pod's tail, where a hidden pin locates it. Press the palm area down until the peg clicks into the pod.
5. Load an AA or an AAA and close the pink battery door, exactly as before.

To change the battery, open the door underneath. Nothing else comes apart.

## Fit check

The printed parts don't overlap the pink base, the X bay, the board, the switches or the wheel.
That holds with an AA or an AAA in the bay.

- The wheel shows 5 mm above the sheet.
- The button posts sit 0.3 mm above the click switches.
- Size: 124 × 72 × 42 mm. The pink top it replaces was 113 × 62 at the base.
- A thin line of the pink base's rounded bottom edge shows under the clay pod. It's the reused part, so it stays pink.

## Measurements

These are all taken from your photos, using the AA battery (50.5 mm) as the scale. They're at the top of `ergo.py`.

| what | value | confidence |
|---|---|---|
| pink base outline | 113 × 62 mm, traced from the underside photo (`base_outline.csv`) | good (±1 mm) |
| X bay centre / screw | 22 / 39 mm behind the middle | good |
| board | 41 × 33 mm, front edge 14 mm behind the base's nose | good |
| wheel | Ø 20 mm, axle 9.3 mm above the board | good |
| base rim height | 9 mm | **estimate** |
| base screw-boss height | 4 mm | **estimate** |
| board height above desk | 7.4 mm | **estimate** |

**One more photo settles the estimates:** the pink base from the side, at table height, with the board in it and the battery next to it.
