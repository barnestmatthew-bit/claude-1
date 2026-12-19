# Line Kitchen: Unreal blockout and first light (about 2 hours)

Made in the cloud on Dec 12. Nothing here has been opened in Unreal yet; kitchen_import.py is untested.
Needs a machine that runs Unreal Engine 5 (the MacBook test, or a rented GPU PC).

## Files
- `Kitchen_Greybox.fbx`: the Dec 11 greybox, every block its own mesh, metres.
- `ARM1_LOD0.fbx`: ARM-1, 12,552 triangles (Dec 9).
- `layout.json`: block sizes, ARM-1 spot and the three cameras (A through the pass, B ARM-1 at the fryer, C across the kitchen).
- `moods.json`: the three lighting targets (lights, colours, exposure) that match the Cycles mood renders.
- `kitchen_import.py`: builds the level from those files.
- `FOLDERS.md`, `gitattributes.txt`, `gitignore.txt`: project structure and Git LFS setup.

## Steps
1. New project: Games > Blank, Blueprint, target Desktop, quality Maximum, no starter content. Name it LineKitchen.
2. Edit > Plugins: turn on "Python Editor Script Plugin". Restart.
3. Project Settings > Rendering: Dynamic Global Illumination = Lumen, Reflections = Lumen, Generate Mesh Distance Fields on.
4. New level (Empty Open World off, Basic): save as Content/LineKitchen/Maps/MAP_LineKitchen.
5. Copy this handoff folder somewhere local. Tools > Execute Python Script > kitchen_import.py. To try another mood, set the
   KITCHEN_MOOD environment variable to night or showroom before starting the editor, or edit MOOD at the top of the script.
6. Check scale: the counters should read 91 cm tall in the Details panel. If the greybox came in 100 times too small or
   rotated, re-import with Import Uniform Scale 100 or Convert Scene on, and note which in RESULT.md.
7. First light: pilot each camera (right-click CAM_A, B, C > Pilot). Tune the rect light intensities and the post-process
   exposure until each view matches the mood render from the same camera.
8. Version control: copy gitattributes.txt to .gitattributes and gitignore.txt to .gitignore, then `git init`, `git lfs install`,
   first commit. Creating a GitHub repo for it is yours to do.
9. Send back: three in-engine screenshots (one per camera, High Resolution Screenshot at 1920x1080), one Content Browser
   screenshot showing the folder structure. They go on the portfolio page as the finished Dec 12 piece.
