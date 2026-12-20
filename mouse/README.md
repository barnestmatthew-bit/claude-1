# Matching mouse: new top shell for the MK270 mouse

The MK270 mouse is the same as the Logitech M185. This design **keeps the
original bottom half**: the sensor and lens, PCB, click switches, scroll wheel,
AA battery and door, power switch, feet and the receiver slot. Only the
**top shell** is printed. Because the sensor never moves, tracking stays exactly as it is now.

![assembly](renders/mouse.png)
![cutaway](renders/section.png)

## Taking it apart (2 minutes, Phillips #1 screwdriver)

1. Pop off the battery door and take out the AA battery (and the USB receiver).
2. One screw (Phillips #1, about 5.5 mm) sits inside the battery compartment. Remove it.
3. Lift the top shell from the back, then slide it backwards to unhook the front.
4. Keep the bottom half, the screw and the wheel. The old top shell is no longer needed.

Guides: [iFixit M185 disassembly](https://www.ifixit.com/Guide/logitech-m185-wireless-mouse-disassembly/120635),
[How to open your M185](https://www.ifixit.com/Guide/How+to+Open+Your+Logitech+M185+Wireless+Mouse/195196).

## What the new shell does

- One piece. The left and right buttons are flexure buttons cut into the shell,
  hinged at the back by a thin strip (`hinge_t`).
- A post under each button (`sw_gap` above the switch) presses the original click switch.
- It sits on a ledge around the original bottom half and is held by the original screw, into a boss.
- There is a slot for the original scroll wheel.
- The shape is a soft pebble, matching the dock and keyboard.

## Photos / numbers I need (no calipers: use a credit card for scale)

With the top shell off, take these photos with a credit card lying next to the part, shot straight down:

| # | Photo | Parameter(s) it sets |
|---|-------|----------------------|
| 1 | Bottom half from above, whole outline | `ob_l`, `ob_w` |
| 2 | Bottom half from the side | `ob_h` (rim height) |
| 3 | Close-up of the screw hole, from above | `screw_x`, `screw_y` |
| 4 | Side view of the screw post with the card | `screw_top` |
| 5 | Close-up of both click switches from above | `sw_x`, `sw_y` |
| 6 | Side view of a click switch with the card | `sw_top` |
| 7 | Scroll wheel from above and from the side | `wh_x`, `wh_d`, `wh_w`, `wh_top` |

All numbers are at the top of `mouse.scad`. Until the photos arrive they are estimates.

## Printing (Bambu P1S)

- `stl/shell.stl`: print **upright** (opening down) with **tree supports**, set to
  *support on build plate only*. That puts supports only under the wheel slot and the ledge.
- PLA or PETG, 0.2 mm layers, 3 walls, 15 % infill.
- Optional: paint the two buttons pink in Bambu Studio for a two-tone look (AMS).
- Test fit first. If a button feels pre-pressed or clicks by itself, increase
  `sw_gap`; if it has slack before the click, decrease it. Steps of 0.1 mm.

## Rebuild

```
openscad -o stl/shell.stl -D 'part="shell"' mouse.scad
```
Parts: `preview` (with a ghost of the bottom half), `shell`, `section` (cutaway).
