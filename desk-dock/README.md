# Cloud Dock

A cute, fully 3D-printed vertical dock for a **MacBook Pro 14" (M5, 2025)** with a
**Benfei 5-in-1 USB-C hub** built into the base. Drop the laptop in and it plugs
itself in. The monitor, keyboard, mouse and power stay plugged into the hub.

![Dock with laptop](renders/assembly.png)
![Back: hub ports and heart-vent lid](renders/back.png)

> **Status: draft.** The hub and plug sizes are estimates from a photo. Fill in
> [MEASUREMENTS.md](MEASUREMENTS.md) and print the test coupon before the full body.

## How it works

- The laptop stands on its **left edge**, lid facing you. The cradle pocket has the
  laptop's own corner radius, so the laptop centres itself as it slides down, and a
  flared top guides it in.
- The hub's USB-C plug points straight up out of the cradle floor. It's held in a
  small **carrier** you can swap: if the plug is a fraction of a millimetre off,
  reprint the 10-minute carrier with `adj_x` / `adj_y`, not the 12-hour body.
- The hub lies in a slot along the back with its USB ports facing out. A
  **heart-vent lid** clicks on top. The HDMI plug sits in a pocket at the hub's
  end, and its cable comes out the back.
- The hub's cable goes down a hole into a hidden **cable cave** under the cradle
  and comes up into the carrier. A **bottom plate** clicks over the cave and props
  the carrier up from underneath.
- No screws, glue, magnets or supports.

**Clamshell mode:** macOS only keeps a closed MacBook awake with an external display,
keyboard/mouse **and power** connected. Plug the power brick into the hub's USB-C PD
port, which passes up to about 90 W through to the laptop.

## Parts (Bambu Lab P1S)

| File | Print orientation | Notes |
|------|-------------------|-------|
| `stl/coupon.stl` | as exported | **Print first.** Just the plug end, to test the fit. |
| `stl/carrier.stl` | as exported (upright) | PETG if you have it (tougher). 100% infill. |
| `stl/wedge.stl` | as exported (on its side) | Tiny. |
| `stl/body.stl` | as exported (upright) | 246 × 110 × 82 mm. No supports. |
| `stl/lid.stl` | as exported (top face down) | Hearts print through cleanly. |
| `stl/plate.stl` | as exported (flat) | |

Suggested settings: 0.2 mm layers, 3 walls, 15% gyroid infill, PLA or PETG. Try a
two-colour look, for example a cream body with a pink lid, carrier and plate.

## Assembly

1. Push the hub's USB-C plug into the **carrier** from the top (the open end), with
   the cable slipping into the side slot. Press the **wedge** into the slot below
   the plug to clamp the cable.
2. Lay the hub in its slot, ports facing out the back. Feed the plug end down the
   hole at the left end into the cable cave.
3. From underneath, push the carrier up into its socket until the flange stops it.
   Its top should sit flush with the cradle floor, with the metal tip pointing up.
   Coil any spare cable in the cave.
4. Click the **bottom plate** on. Its fork props the carrier up.
5. Plug in HDMI (pocket at the right end), power and USB, then click the **lid** on.
6. Drop the laptop in, lid facing you.

## Changing sizes

Every size is a named setting at the top of `dock.scad`. See
[MEASUREMENTS.md](MEASUREMENTS.md) for what each one means and three ways to change
them (send them to me, MakerWorld's browser tool, or OpenSCAD).

To rebuild every STL and preview image (needs OpenSCAD):

```sh
./build.sh
```
