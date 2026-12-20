# Cloud Keys: mechanical keyboard built on the MK270's electronics

A 3D-printed mechanical keyboard that reuses everything electronic from her
**Logitech MK270**: the controller board, the 2.4 GHz wireless link, the USB
receiver (it stays plugged into the dock's hub) and the AAA battery contacts. Nothing
needs reprogramming: each mechanical switch is wired to the same two contacts its
membrane key used, so the controller can't tell the difference.

**Printed:** the case (two halves), the switch plate (built into the case), the
bottom cover (two halves), keycaps, stabiliser sliders, feet and joining keys.
**Bought:** switches, steel wire for the stabilisers, thin hook-up wire.

## The three options

| | A. Full size | B. 65% | C. 65% + glow |
|---|---|---|---|
| Picture | ![A](renders/A-full.png) | ![B](renders/B-65.png) | ![C](renders/C-65-glow.png) |
| Keys | 108: everything the MK270 has, including the number pad, F-keys and 7 media keys | 68: letters, numbers, arrows, plus a right-hand column of `, vol+, vol- and play | Same as B |
| Case | 445 × 147 mm, 2 halves | 321 × 123 mm, 2 halves | Same as B, plus a 6 mm translucent ring |
| Switches to buy | 108 (buy a 110-pack) | 68 (buy a 70-pack) | 68 |
| Keycap print plates | 2 | 1 | 1 |
| Extra | | | USB LED strip, about $5–8 |
| What she gives up | Nothing | F-keys, number pad, Print Screen and similar | Same as B |

The prices below are rough guides, not quotes. With a budget switch pack (Outemu
or Gateron about $15–30) plus wire, A or B costs **about $25–45** in parts.
C adds about **$5–8**.

**About B and C on a Mac:** the MK270's controller can't add a function layer,
so keys that aren't on the board are gone. The free app **Karabiner-Elements**
can bring them back in software, for example holding Caps Lock to turn 1–0 into F1–F10.

**C's lights, as cheap and easy as possible:** a translucent PETG ring sits between
the case and the bottom cover. A **5 V USB LED strip** sticks to a ledge inside it,
and the whole edge glows. The strip's USB plug goes out a slot at the back into a
spare USB port on the dock's hub. The keys stay wireless; only the light has a cable.
- **Warm white:** about $5.
- **Colour (RGB) with a little remote:** about $8.
- **Glow with no cable:** a small LiPo cell with a TP4056 USB-C charger board (about
  $5 more) fits in the case. Ask and I'll add a bay for it.

## Bill of materials

| Item | A | B | C | Notes |
|---|---|---|---|---|
| MX-style switches (3- or 5-pin) | 108 | 68 | 68 | Linear (smooth) or tactile (bump), her choice. Budget packs are fine. |
| 1.2 mm steel wire (music wire) | ~40 cm | ~25 cm | ~25 cm | For the stabilisers. Stiff paperclips work in a pinch. |
| Thin hook-up wire (30 AWG wire-wrap or enamelled) | 1 spool | 1 spool | 1 spool | For wiring switches to the controller. |
| Soldering iron with a fine tip, solder, multimeter | ✓ | ✓ | ✓ | Borrow if needed. |
| 5 V USB LED strip, 1 m, **5 mm wide** (slim 2835 or COB) | | | ✓ | Warm white or RGB. |
| Filament | ~0.9 kg | ~0.6 kg | ~0.6 kg + 80 g translucent PETG | Rough figures. |
| From the MK270 | controller, receiver, battery contacts, 2× AAA | same | same | |

## Printing (Bambu P1S)

Every file in `stl/<option>/` comes out already in print orientation. None needs supports.

| File | What | Notes |
|---|---|---|
| `top_left`, `top_right` | Case halves with the switch plate | Printed plate-side down for a clean top. 4 walls, 20% infill. |
| `cover_left`, `cover_right` | Bottom cover halves | Its seam is offset from the case seam, so the cover locks the two case halves together. |
| `ring_left`, `ring_right` | Option C glow ring | Translucent PETG. |
| `caps_1`, `caps_2` | Keycaps, laid out on plates | 0.12 mm layers, top face down (legends come out crisp). Print the modifiers in pink if you like. |
| `sliders` | Stabiliser sliders | 0.12 mm layers. |
| `feet` | Two rear feet | They set the typing angle. |
| `keys` | Bow-tie keys | They join the cover halves. |

## Build steps

1. **Open the MK270.** Take out the batteries, remove every screw (some hide under
   the feet and the label), and pry the halves apart with a plastic card. Lift out
   the dome sheet and the membrane flat, without creasing them.
2. **Send me photos:**
   - the controller board, both sides;
   - where the membrane's tail meets the board;
   - each membrane layer laid flat on white paper, ideally lit from behind.

   From those I'll make a **wiring map**: which two contacts on the board belong
   to each key. If you'd rather do it yourself, a multimeter can confirm each key:
   press it and check which two tail pads connect.
3. **Check the board can be soldered.** The membrane tail presses on gold contact
   pads. Gold pads take solder fine. If they're black carbon ink instead, tell me
   before going further: there's a different way to connect (a printed clamp that
   presses a wired strip onto the pads).
4. **Print a test piece first:** one case half and four keycaps. Check that
   switches click firmly into the plate and the caps sit snugly.
5. **Fit switches** into the plate from the top. Fit the stabiliser sliders and bend
   the wires to the sizes below.
6. **Wire it.** Each of the controller's contact pads gets one wire, and that wire
   chains to every switch that uses that pad. Each switch ends up joined to exactly
   two pads, just as its membrane key was.
7. **Battery:** the original spring and plate contacts slide into the slots at each
   end of the battery cradle on the cover. Wire them to the board's battery pads.
8. Lay the controller in its fence on the cover, then click the cover on (plus the
   ring for C). Press the feet into their holes and fit the keycaps.

### Stabiliser wire sizes (1.2 mm wire)
A **U shape**: a straight run with both ends bent 90° into arms **6.5 mm** long.
The arms point back, into the sliders.

| Key | Distance between arms |
|---|---|
| 2u to 2.75u (delete, return, shift, num +, num enter, num 0) | 23.9 mm |
| Spacebar (6.25u) | 100 mm |

The straight run snaps up into the little clips under the plate, in front of the switch.

## Changing things

Open `mech.scad` in OpenSCAD, or upload it to MakerWorld's Parametric Model Maker.
- **Option:** `layout` and `lights`.
- **Keycap legends:** in the `L65` / `LFULL` tables. Set `legends=false` for blank caps.
- **Wall, border and feet sizes:** in the Case section.
- **Controller size:** `ctrl_w`, `ctrl_d`, `ctrl_x`, once the MK270 is open.

To rebuild everything, run `./build.sh`.
