# Dec 17 hand-off: light the kitchen in Unreal with Lumen, matched to the colour script

Needs Unreal Engine 5 on the rented GPU machine or the Mac once set up. About 2 hours. Builds on the Dec 12 import (kitchen_import.py, layout.json) and the Dec 14 to Dec 16 materials, props and dressing.

1. Project settings: Lumen for global illumination and reflections, hardware ray tracing on if the GPU has it, Virtual Shadow Maps on.
2. One light sub-level per mood (LV_Kitchen_Morning, _Night, _Showroom), each holding the lights in moods.json: Directional for "Sun", Rect Lights for the panels and strips, sized and coloured as listed. Start Rect Lights at watts × 15 lumens and tune by eye.
3. A Post Process Volume per mood: exposure fixed (manual), matching the EV offsets; white balance and a light grade toward palettes.json; bloom low; morning gets a touch of warm haze (Exponential Height Fog, volumetric on, low density).
4. Hold each Cine Camera (A, B, C from layout.json) against the Dec 17 frames side by side and match value first, then colour.
5. Night: raise floor specular (wet floor) through the master material's RoughnessScale.
6. Finished means: a 3-up mood comparison rendered from Unreal (Movie Render Queue, 1920 × 1080) and a screenshot of each light rig in the outliner and viewport.
