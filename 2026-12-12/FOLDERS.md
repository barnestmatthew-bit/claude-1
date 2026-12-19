# Line Kitchen project structure (Unreal 5)

    LineKitchen/                     <- the Unreal project, one Git repo with Git LFS
      Content/LineKitchen/
        Blockout/                    SM_GB_* greybox meshes (Dec 12), deleted once the kit replaces them
        Meshes/Kit/                  SM_Kit_* modular counters, walls, floor on a 50 cm grid (Dec 13)
        Meshes/Props/                SM_Prop_* pans, tickets, bottles
        Meshes/Robot/                SM_ARM1_* and SK_ARM1 once rigged in Unreal
        Materials/                   M_* masters, MI_* instances (one trim-sheet master for the kit)
        Textures/                    T_*_BC, T_*_N, T_*_ORM (Painter's "Unreal (Packed)" export)
        Blueprints/                  BP_* (BP_ARM1_Cell for the robot cell and its light curtain)
        Maps/                        MAP_LineKitchen (persistent), MAP_LineKitchen_Lighting_<Mood>
        Cinematics/                  LS_* level sequences, MRQ presets for the hero shots
      Config/  Source/(none)  .gitattributes  .gitignore  README.md

Naming: prefix_Area_Name_Variant, PascalCase, no spaces (SM_Kit_Counter_200, MI_Steel_Brushed).
Lights in the outliner live under Lighting/, cameras under Cameras/ (CAM_A_ThroughThePass and so on).
