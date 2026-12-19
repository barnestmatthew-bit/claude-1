# Line Kitchen modular kit: Substance Designer trim sheet, then Unreal (about 2 to 3 hours)

Made in the cloud on Dec 13. Nothing here has been opened in Substance Designer or Unreal yet.

## Files
- `SM_Kit_*.fbx`: 17 kit pieces, metres, pivots at the back-left floor corner, one UV set.
  Counters, cabinets, shelves, rack and hood use the trim sheet; walls and floors use tiling materials.
- `textures/T_Kit_Trim_BC.png`, `_R.png`, `_M.png`: placeholder trim sheet (2048, 512 px/m) with the final band layout.
- `textures/T_Kit_Tile_BC.png`, `T_Kit_FloorTile_BC.png`: placeholder tiling wall and floor textures, 2 m repeat.
- `trim_bands.json`: each band's V range and height in centimetres. The Designer graph must keep these.

## Steps
1. Substance Designer: new graph "Kit_Trim", 2048 x 2048, outputs BaseColor, Normal, Roughness, Metallic, AO.
2. Build one strip per band, top to bottom, at the heights in trim_bands.json: brushed stainless (twice: worktop and front),
   rolled edge, ribbed rubber, satin painted panel with bevelled rims, round tube, maple butcher block, 10 cm glazed tile,
   baffle filter, terracotta safety stripe. Use a Tile Sampler for the tile band and Directional Noise for brushed steel.
3. Bevels and rolled edges come from the normal map (Bevel and Height to Normal), not from geometry: that is the point of a trim sheet.
4. Export 2048 PNGs named T_Kit_Trim_BC, _N, _R, _M, _AO. Screenshot the graph for the portfolio.
5. Unreal: import the FBXs to Content/LineKitchen/Meshes/Kit (combine off, no lightmap UVs), make M_Kit_Trim with the
   five textures, and MI_Kit_Trim_Steel, _Tile and _Wood if a front finish is swapped by material instead of UVs.
6. Turn on grid snapping at 50 cm, rebuild the Dec 11 kitchen from the kit pieces over the greybox, then hide the greybox.
7. Send back: the graph screenshot, two in-engine shots of the rebuilt kitchen, and one of the Content Browser kit folder.
