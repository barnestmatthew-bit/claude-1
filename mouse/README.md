# Desk mouse

A beautiful printed shell for the MK270's mouse (an M185 inside), reusing all of its electronics.
Everything follows **[DESIGN_BIBLE.md](DESIGN_BIBLE.md)**: beauty first, comfort close behind, and mechanics fitted last.

## Status: round 3, multi-rule breakers (pick one, or mix with round 2)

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

## Taking the mouse apart (for later)

Take out the AA battery and the receiver. Remove the one Phillips #1 screw in the battery bay,
then lift the top off from the back and slide it backwards.
Guides: [iFixit M185 disassembly](https://www.ifixit.com/Guide/logitech-m185-wireless-mouse-disassembly/120635),
[How to open your M185](https://www.ifixit.com/Guide/How+to+Open+Your+Logitech+M185+Wireless+Mouse/195196).

## Old versions

`v2/`: the functional OpenSCAD shell (fits the electronics, rejected as not beautiful).
Its fit logic (button posts, screw boss, ledge, fit check) gets reused for the chosen form.
