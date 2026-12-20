# Cloud Dock: measurement sheet

Fill in the **Measured** column and send it back, or type the numbers into the
top of `dock.scad` yourself (see "How to change a number" below).

**Tools.** A $10–15 digital caliper is best. Without one, take photos instead:
lay the item on plain white paper next to a **credit card** (exactly 85.60 ×
53.98 mm), hold the phone **straight overhead** about 40 cm away and zoom to
2×. I scale everything from the card. Photos get within about 0.5 mm, which is
good enough for every number here except D and E. Those two get fine-tuned with
the test print anyway.

Priority: **must** = needed before the full print · **nice** = the estimate is
probably fine.

## MacBook Pro 14" (M5)

| # | What | Setting in `dock.scad` | Estimate now | Measured | Priority | How |
|---|------|------------------------|--------------|----------|----------|-----|
| A | Depth, front edge to hinge edge | `mbp_depth` | 221.2 (Apple spec) | | nice | Ruler across the closed laptop. |
| B | Thickness, closed, **including the rubber feet** | `mbp_thick` | 15.5 (Apple spec) | | nice | Caliper jaws over the feet. |
| C | Corner radius seen from above | `mbp_corner_r` | 9.5 | | nice | Overhead photo of one corner with the card. |
| D | Centre of the USB-C port you dock into, measured **from the hinge edge** | `port_from_rear` | 39.0 | | **must** | Photo of the left side, straight on, card flat against it. Say which USB-C port (the one nearer MagSafe or the other). |
| E | Centre of that port, measured **up from the table**, laptop lying flat on its feet | `port_from_bottom` | 5.5 | | **must** | Caliper depth rod from the table, or a side photo with the card standing on the table. |

## Benfei hub

From your photo: HDMI on one end; 3× USB-A and the USB-C power port along one
long side; the cable comes out the other end, next to the light.

| # | What | Setting | Estimate now | Measured | Priority | How |
|---|------|---------|--------------|----------|----------|-----|
| F | Body length, end to end (not the cable) | `hub_l` | 105 | | **must** | Overhead photo with card. |
| G | Body width (the top with the BENFEI logo, short way) | `hub_w` | 30 | | **must** | Same photo. |
| H | Body thickness | `hub_h` | 10.5 | | **must** | Side photo with card standing on edge beside it. |
| I | Distance from each port's centre to the cable end, along the long side | (for checking) | — | | nice | Same overhead photo, ports facing the camera. |
| J | Thickness of the HDMI plug you'll use for the monitor | `hdmi_plug_h` | 11 | | nice | A slim or 90° HDMI plug is safest. |

## Hub's USB-C plug (the one that goes into the laptop)

| # | What | Setting | Estimate now | Measured | Priority | How |
|---|------|---------|--------------|----------|----------|-----|
| K | Overmold width (the wide way, parallel to the metal tip) | `om_w` | 12.0 | | **must** | Photo looking straight at the metal tip, card beside it. |
| L | Overmold thickness (the thin way) | `om_t` | 6.4 | | **must** | Same photo. |
| M | Length of the straight, boxy part of the overmold (metal tip and bendy boot not included) | `om_len` | 16.0 | | **must** | Side photo with card. |
| N | Boot/cable width just below the overmold | `boot_w` | 8.0 | | nice | Same side photo. |
| O | Boot/cable thickness | `boot_t` | 5.0 | | nice | |
| P | Cable diameter | `cable_d` | 4.5 | | nice | |
| Q | Cable length, hub body to plug | (for checking) | — | | **must** | Lay it straight next to a ruler or tape. It has to reach about 9 cm inside the base. |

## After the test print (no measuring, just looking)

Print `coupon.stl` and `carrier.stl`, put the hub plug in the carrier, and lower the
laptop in. Then change one of these and reprint **only the carrier** (about 10 min):

| What you see | Change | Step |
|--------------|--------|------|
| Plug hits the laptop too far toward the hinge or front | `adj_x` (+ = toward the laptop's front edge) | 0.2 |
| Plug hits too close to the lid or the bottom | `adj_y` (+ = toward the laptop's underside) | 0.2 |
| Laptop rests on the plug and won't sit on the floor | `om_sink` up | 0.1 |
| Plug is loose / wiggles in the carrier | `om_fit` down | 0.05 |
| Plug won't go into the carrier | `om_fit` up | 0.05 |
| Laptop too loose / too tight in the slot | `slot_clr` (reprint the coupon) | 0.2 |

## How to change a number

Any one of these works:

1. **Send me the numbers** and I'll update the files.
2. **In your browser, no install:** upload `dock.scad` to Bambu's MakerWorld
   *Parametric Model Maker*. Every setting above shows up as a box or slider, and
   it exports STL files ready for Bambu Studio.
3. **On your computer:** open `dock.scad` in the free OpenSCAD app, open
   *Window → Customizer*, change the values, press F6, then *File → Export → STL*.
   Pick the part from the **Which part** list.
