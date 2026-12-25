# Desk mouse

A beautiful printed shell for the pink wireless mouse (a **TM250G** board inside), reusing all of its electronics.
Everything follows **[DESIGN_BIBLE.md](DESIGN_BIBLE.md)**: beauty first, comfort close behind, and mechanics fitted last.

## Status: Ergo build version → [ergo/](ergo/README.md)

Ergo sits on the **original pink base**, which is reused as it is. The X battery bay still takes one AA or one AAA, and no electronics change.
You print two parts (sheet and pod) that replace the pink top, held by the original screw and front slots.
Interactive 3D model (phone friendly): https://claude.ai/artifact/H4f361NBEhYM1LfwMkZRz1

![Ergo](ergo/renders/hero.png)

## Round 4: variations of Ribbon (her pick)

Six variations (`forms/ribbons.py`); ★ = comfort first.

| | Variation | What changes |
|---|---|---|
| ![](forms/renders/r4_blade.png) | **Blade** | the sheet tapers to a 1.5 mm blade at the nose; charcoal body, clay wheel |
| ![](forms/renders/r4_twin.png) | **Twin** | two ribbons, one per button, each with its own curl; the wheel sits in the gap |
| ![](forms/renders/r4_wave.png) | **Wave** | the nose curls under too, so it's a wave front and back; taller eye; blush body |
| ![](forms/renders/r4_inverse.png) | **Inverse** | terracotta sheet over a terraced cream body (Ribbon x Strata) |
| ![](forms/renders/r4_palm.png) | **Palm ★** | fuller and taller under the palm, sides wrap down around the hand, a gentle 6° tilt toward the thumb, longer finger area |
| ![](forms/renders/r4_ergo.png) | **Ergo ★** | hand rolled 15° toward a relaxed handshake angle, plus a low clay thumb shelf |

All six hold the original bottom half (fit check: 0–0.5 % outside, which is rounding at the base edge).

## Round 3: multi-rule breakers

Each breaks several rules at once (`forms/wild2.py`):

| | Concept | Rules it breaks |
|---|---|---|
| ![](forms/renders/r3_scallop.png) | **Scallop**: fan of silk ribs over a clay core | closed surface, one material, smooth top |
| ![](forms/renders/r3_pillbug.png) | **Pill bug**: overlapping shingled segments stepping clay to cream | smooth surface, one colour, one continuous form |
| ![](forms/renders/r3_split.png) | **Split**: two leaning halves, cream and clay, with a canyon holding the wheel | one body, symmetry, hidden seams |
| ![](forms/renders/r3_cloud.png) | **Cloud**: fused bubbles, the finger bubbles are the buttons | one outline, product language, a defined shape |
| ![](forms/renders/r3_pollen.png) | **Pollen**: perforated silk shell over a clay core, holes opening toward the palm | closed surface, one layer, plain surface |
| ![](forms/renders/r3_origami.png) | **Origami**: folded-paper low-poly form with an asymmetric ridge | smoothness, symmetry, soft language |

Fit check (original bottom half, 95 x 56 x 12 mm, outside the form): 0 % for scallop, split and pollen;
1.5 % pill bug, 1.6 % cloud and 4.8 % origami, so those get a small scale-up when chosen.

## Round 2: rule-breaking concepts

Round 1 (below) was rejected: three variations of the same smooth hump. Each round-2 concept breaks a different rule
(`forms/wild.py`):

| | Concept | Rule it breaks |
|---|---|---|
| ![](forms/renders/r2_ribbon.png) | **Ribbon**: one bent cream sheet resting on a clay body, curling down at the back to frame a see-through eye | solid body; the back is a loop, not a hump |
| ![](forms/renders/r2_cairn.png) | **Cairn**: balanced stones (clay base, cream palm stone, two blush finger stones) | one-piece shell |
| ![](forms/renders/r2_strata.png) | **Strata**: terraced contour layers fading clay to cream, coloured by print height | smooth surface; colour follows the printer |
| ![](forms/renders/r2_cushion.png) | **Cushion**: a little piped pillow | hard-product language |
| ![](forms/renders/r2_pierced.png) | **Pierced stone**: tunnel through the rear (weakest; reads as a bite) | closed form |

## Round 1 (rejected)

![compare](forms/renders/compare.png)

| Study | Idea |
|---|---|
| ![](forms/renders/stone.png) **Sculpted river stone** (105 × 63 × 37) | Asymmetric, fuller on the thumb side, rests on a deep undercut. One stone colour, only a centre split visible. |
| ![](forms/renders/minimal.png) **Soft Japanese minimal** (104 × 60 × 31) | Taut lozenge floating on a shadow gap over a thin clay plinth. Two parallel seams. |
| ![](forms/renders/retro.png) **Retro-cute** (100 × 63 × 38) | Chubby round dome, blush buttons, clay foot band and wheel. |

Regenerate:

```
cd forms
python3 forms.py                      # meshes -> out/ (needs: pip install manifold3d trimesh)
node shoot.cjs <servedir> <outdir> "stone:hero minimal:side ..."   # studio renders
```
`<servedir>` holds `render.html`, `out/` and `three/` (three.js 0.160), all linked in.

## Taking the mouse apart

The mouse is a TM250G (sz-deying). Take out the battery and remove the screw in the base, then lift off the pink top.
The board lifts out on its two battery wires. The clear lens stays in the pink base and lifts out too.
(Earlier notes here assumed a Logitech M185 and were wrong.)

## Old versions

`v2/`: the functional OpenSCAD shell (fits the electronics, rejected as not beautiful).
Its fit logic (button posts, screw boss, ledge, fit check) gets reused for the chosen form.
