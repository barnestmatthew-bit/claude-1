# Dec 16 hand-off: Unreal PCG shelf dressing and the Houdini wire-rack HDA

Needs Unreal Engine 5 (PCG plugin on) and Houdini Apprentice, on the rented GPU machine or the Mac once set up. About 2 hours.

## Houdini: atlas::wire_rack::1.0
1. Build from a box: tier planes, a grid for the wires (spacing parameter), Wireframe-style tubes via PolyWire, four posts with grooves (a Copy to Points of a ring every 2.5 cm), optional casters.
2. Promote the eight parameters in rules.json ("hda"), with the ranges listed there.
3. Add a primitive group "Dressable" on each tier's top face, and an LOD1 output that swaps the wires for a textured card.
4. Save as an HDA, load it in Unreal with Houdini Engine (or bake three sizes to FBX if Houdini Engine is unavailable on Apprentice).

## Unreal: PCG_ShelfDressing
1. Make the props as static meshes (or use the Dec 13 kit's leftovers); give each a tag for its rack type.
2. Build the graph in the order in rules.json "steps": Get Actor Data (Dressable faces) → Surface Sampler (8 cm) → Bounds Modifier for the 3 cm margin → Attribute filter by rack tag → Static Mesh Spawner with weights.
3. Expose Density, RotationJitter, OffsetJitter and Stack as graph parameters; set tidy and busy as two parameter presets.
4. Same seed for both presets; screenshot the graph, a before and after, and record a 20-second clip dragging the rack width.
