# Dec 14 hand-off: materials in Substance Designer and Unreal

Needs a machine with Substance Designer and Unreal Engine 5 (the rented GPU machine or the Mac, once one is set up). About 2 to 3 hours.

## Substance Designer (one graph per material)
1. New graph per material, 2048 × 2048, tileable. Match the colour targets and roughness on the Dec 14 sheet (plan.json, renders/swatches.json).
2. Glazed tile: Tile Generator → Bevel for the tile edge → grout as height; glaze roughness about 0.08 with faint ripples.
3. Brushed steel: Directional Noise for the brush, a scratch layer on top; metal 1, roughness 0.25 to 0.45.
4. Butcher block: wood fibres warped along 4 cm strips, glue lines between strips; oiled roughness about 0.45.
5. Sealed concrete: Clouds plus spots and pores; sealer keeps roughness near 0.35.
6. Export each as T_<Name>_BC, T_<Name>_N, T_<Name>_ORM (R AO, G roughness, B metal) and T_<Name>_H.
7. Screenshot each graph for the portfolio.

## Unreal
1. Import the textures into /Game/Kitchen/Materials/Textures. Set ORM and H to linear (sRGB off), N as a normal map.
2. Build M_Kitchen_Master with the parameters in plan.json: IsMetal, UseWorldAlignedUVs, UseWearMask switches; Wear, Grime, GrimeHeight, TileScale, RoughnessScale, NormalStrength scalars; BaseTint, WearColour, GrimeColour colours.
3. Grime: world Z height mask (fades out at GrimeHeight) times a noise texture times Grime; lerp base colour toward GrimeColour and raise roughness.
4. Wear: curvature mask (or a noise threshold when UseWearMask is off) driven by Wear; lerp to WearColour.
5. Make MI_Tile_Glazed, MI_Steel_Brushed, MI_Wood_ButcherBlock, MI_Concrete_Sealed.
6. Put four material balls in a lit level, render a clean row and a worn row, and screenshot one instance's parameter panel.
