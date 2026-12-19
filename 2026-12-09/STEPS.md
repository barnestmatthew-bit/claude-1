# ARM-1 game-ready: Maya session (about 1.5 hours)

Everything in this folder was made in the cloud on Dec 9 from Blender. The files open in Maya 2024 or later
(the FBX plug-in ships with Maya). Nothing here has been opened in Maya yet.

## Files
- `ARM1_LOD0.fbx`, `ARM1_LOD1.fbx`, `ARM1_LOD2.fbx`: ARM-1 as seven segments each (Base, Turntable, UpperArm,
  Forearm, Wrist, FingerL, FingerR), parented in that chain, each pivot on its joint. Centimetres, Y up.
- `arm1_pivots.json`: where each pivot should be, the triangle budgets and the texel density target.
- `arm1_maya_check.py`: imports the three LODs, groups them, checks triangles, texel density and pivots,
  and writes `arm1_maya_report.txt`.

## Steps
1. Copy this folder to the machine with Maya (MacBook or the rented PC).
2. Maya: Windows > General Editors > Script Editor, Python tab. Run:
   `import runpy; runpy.run_path(r"<this folder>/arm1_maya_check.py")`
   Expect "RESULT: all checks pass" (LOD0 12,552, LOD1 5,814, LOD2 1,934 triangles; 443 px/m everywhere).
3. Topology pass on LOD0 (the main hand work, about 45 minutes): Mesh Display > Cleanup (non-manifold, lamina,
   zero-area faces); look at the joint caps and the gripper and fix any long thin triangles left by the bevels.
4. Look at LOD1 and LOD2 in the LOD group (Display > Level of Detail) and drag the camera back: the swap should
   not pop at 50% and 20% of screen height. Fix silhouettes by hand where it does.
5. UV Editor: open LOD0, apply the checker (UV Editor > Checker), confirm the squares are the same size everywhere.
   Take a screenshot of the UV layout (UV Editor > Image > UV Snapshot, 2048, PNG) for the portfolio.
6. Rerun step 2, then File > Export All as `ARM1_game_ready.fbx` and save the scene as `ARM1_game_ready.ma`.
7. Send back: the report text, the UV snapshot, and one viewport screenshot with wireframe on shaded
   (Shading > Wireframe on Shaded). Those go on the portfolio page as the in-Maya proof.
