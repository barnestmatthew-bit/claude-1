# ARM-1 texturing: Substance Painter session, then Unreal (about 2 hours)

Made in the cloud on Dec 10 from Blender. Nothing here has been opened in Substance Painter or Unreal yet.

## Files
- `ARM1_low.fbx`: Dec 9's LOD0 (12,552 triangles), one UV set, six material slots (shell, joint, base, metal, rubber, LED).
- `ARM1_high.fbx`: the same arm with three times the bevel segments (48,952 triangles), the bake source.
- `textures/ARM1_ID.png`: material ID map, 2048, one flat colour per slot (red shell, green joint, cyan base,
  yellow metal, blue rubber, magenta LED).
- `textures/ARM1_normal.png`: a test normal bake from Blender. Painter's own bake (step 3) replaces it.

## Steps
1. Painter: File > New, template "PBR - Metallic Roughness", mesh `ARM1_low.fbx`, document resolution 2048,
   normal map format OpenGL, uncheck "Create texture set per UDIM tile". Merge the six slots into one texture
   set if Painter splits them (Edit > Project configuration).
2. Bake Mesh Maps: High Definition Meshes = `ARM1_high.fbx`, match "By Mesh Name" (_low / _high), output 2048,
   bake Normal, World Space Normal, ID (Colour source: Material colour, or import ARM1_ID.png), AO, Curvature,
   Position, Thickness.
3. Layers, one folder per colour-plan row, masked by ID colour (Add mask with colour selection):
   shell satin ivory, joint terracotta enamel, base taupe powder coat, steel, walnut rubber, LED emissive.
4. Wear to the level picked (new, lightly used or worn): edge chips to steel on painted parts (curvature-driven
   generator, hand-painted touch-ups at the joints), grime in crevices (AO-driven), none on the LED.
5. Add the ARM-1 plate decal on the shoulder column.
6. Export: preset "Unreal Engine 4 (Packed)" (BaseColor, Normal, OcclusionRoughnessMetallic), 2048, PNG.
7. Unreal 5: import `ARM1_low.fbx` and the three textures, make one material, place the arm on a turntable
   with Lumen, take three hero shots and a 10-second turntable (Movie Render Queue).
8. Send back: the hero shots, the turntable, one Painter layer-stack screenshot. They go on the portfolio page.
