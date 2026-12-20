# Desk mouse

A beautiful printed shell for the MK270's mouse (an M185 inside), reusing all of its electronics.
Everything follows **[DESIGN_BIBLE.md](DESIGN_BIBLE.md)**: beauty first, comfort close behind, and mechanics fitted last.

## Status: form studies, pick one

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
