# Atlas portfolio: finishing the nine approved pieces on the Mac (Dec 9 to Dec 17)

Each folder holds that day's hand-off: STEPS.md (the session steps), the FBX and data files, piece.json (with Atlas's decision in "decision"), and reference/ (the approved review board, small JPGs). The steps were written for Unreal 5.7; this Mac has 5.9, so expect small menu differences. Units: cm, FBX from Blender.

Atlas's decisions (Dec 17): budgets 15k / 6k / 2k triangles and one 2K map (Dec 9); lightly used wear B (Dec 10); hero camera B, ARM-1 at the fryer (Dec 11); warm morning service is the hero mood (Dec 12, Dec 17); no kit pieces added, stainless counter fronts (Dec 13); brushed steel leads (Dec 14); range and hood shapes as they are (Dec 15); busy service dressing (Dec 16).

## Order: Unreal only, can run now
1. **Dec 12 · UE5 blockout and first light.** New project LineKitchen (UE 5.9), folders per FOLDERS.md, run kitchen_import.py (Kitchen_Greybox.fbx, ARM1_LOD0.fbx, layout.json). Build the warm morning rig from moods.json. Deliver: three screenshots from cameras A, B, C and a Content Browser structure screenshot. Skip the Git LFS part (no repo yet).
2. **Dec 11 · Plan and blockout.** Finished by step 1: the three locked camera views of the greybox (match reference/cam_A, B, C). Save them as this piece's finals.
3. **Dec 17 · Lighting and mood.** In the same level, build all three moods from moods.json, match values to reference/morning_*.jpg and palettes.json. Deliver: 3-up mood comparison from camera B and a light-rig screenshot. Warm morning leads.
4. **Dec 13 · Modular kit.** Import the 17 SM_Kit FBX and textures/, set up trim from trim_bands.json, rebuild the kitchen from the kit with stainless counter fronts. Deliver: kit lineup and the kitchen rebuilt from the kit. The Substance Designer trim graph is Atlas's (Designer not installed).
5. **Dec 14 · Master material.** Build M_Kitchen_Master with the 13 parameters in plan.json and the four instances (tile, brushed steel, butcher block, sealed concrete; swatches.json for values). Without Substance Designer, use simple procedural or flat maps for now. Deliver: material balls in Unreal (brushed steel first) and an instance parameter screenshot.
6. **Dec 16 · PCG set dressing.** PCG plugin on; build the shelf graph from rules.json, busy mood. Deliver: PCG graph screenshot, before and after, short screen recording. The Houdini wire-rack HDA is Atlas's (Houdini not installed); dressing.py shows the Blender version.
7. **Dec 9 · ARM-1 game-ready (Unreal part).** Import ARM1_LOD0/1/2 as one mesh with LODs, screen sizes 0.5 and 0.2; check counts against 15k / 6k / 2k. Deliver: LOD lineup with counts. The Maya check (arm1_maya_check.py) is Atlas's (Maya not installed).
8. **Dec 15 · Range and hood (Unreal part).** Import SM_Range_low and SM_Hood_low; SM_*_high.fbx and props_high_low.blend are the bake sources. A normal bake can run in Blender if it's on the Mac; the Substance Painter texture set is Atlas's. Deliver: in-engine close-ups once baked.
9. **Dec 10 · ARM-1 textured.** Needs Substance Painter (Atlas's licence): ARM1_high/low.fbx and textures/ (ID and normal) are ready. After Painter: hero shots and a turntable in Unreal.

## Needs Atlas first
- Substance Painter and Designer (Dec 10, 13, 14, 15), Maya (Dec 9), Houdini Apprentice (Dec 16): installs, accounts and licences are Atlas's.
- Any Git or LFS repo for the project: Atlas's call.

## Space
About 35 GB free. The project with these assets should stay well under 10 GB; keep Derived Data Cache in the project folder so it can be cleared.
