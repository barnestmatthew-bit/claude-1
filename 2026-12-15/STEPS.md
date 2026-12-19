# Dec 15 hand-off: bake and texture the range and hood

Needs Substance Painter and Unreal (rented GPU machine or the Mac, once set up). About 2 hours.

1. Open props_high_low.blend. SM_Range_high / SM_Hood_high are the bake sources; SM_Range_low / SM_Hood_low are the game meshes (also as FBX here).
2. UV the low meshes (Smart UV Project at 0.02 margin is fine to start), 2048 per prop, matching the 512 px/m density from Dec 13.
3. Export low and high with matching names (_low / _high) so Painter bakes by mesh name.
4. In Painter: bake Normal, AO, Curvature, Thickness, ID. Cage on (about 1 cm) for the grates and the filter bank.
5. Texture with the Dec 14 targets: brushed steel body (roughness 0.25 to 0.45), cast-iron grates, black knobs. Wear at the lightly-used level unless Atlas picks otherwise; grime collecting low on the range legs and kick plate, grease on the hood baffles.
6. Export for Unreal (BaseColor, Normal, ORM) and plug into M_Kitchen_Master instances.
7. Finished means: in-engine close-ups of both props, a bake breakdown (high, low, normal, final) and the texture set.
