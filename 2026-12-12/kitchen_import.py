"""Unreal Engine 5 editor script: builds the Line Kitchen blockout from the Dec 11 greybox.

Run inside the editor (Python Editor Script Plugin on): Tools > Execute Python Script > kitchen_import.py,
with this file's folder holding Kitchen_Greybox.fbx, ARM1_LOD0.fbx, layout.json and moods.json.
Untested: written in the cloud with no Unreal to run it in. It only uses documented `unreal` module calls.

What it does:
1. Makes the folders in FOLDERS (studio naming: SM_, M_, MI_, T_, BP_, MAP_).
2. Imports the greybox and ARM-1 as static meshes (combine off, so each block stays its own mesh).
3. Places them in the current level at the origin, plus ARM-1 at its Dec 11 spot.
4. Adds the three cameras A, B, C as CineCameraActors from layout.json (metres -> centimetres, Y flipped).
5. Adds a PostProcessVolume (unbound, Lumen GI and reflections) and the lights for the mood in MOOD.
"""
import json
import math
import os

import unreal

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = "/Game/LineKitchen"
FOLDERS = ["Blockout", "Meshes/Kit", "Meshes/Props", "Meshes/Robot", "Materials", "Textures",
           "Blueprints", "Maps", "Cinematics"]
MOOD = os.environ.get("KITCHEN_MOOD", "morning")   # morning, night or showroom

EAL = unreal.EditorAssetLibrary
ELL = unreal.EditorLevelLibrary


def to_ue(p):
    """Blender metres, Z up, right-handed -> Unreal centimetres, Z up, left-handed (flip Y)."""
    return unreal.Vector(p[0] * 100.0, -p[1] * 100.0, p[2] * 100.0)


def make_folders():
    for f in FOLDERS:
        path = f"{ROOT}/{f}"
        if not EAL.does_directory_exist(path):
            EAL.make_directory(path)


def import_fbx(filename, dest, prefix):
    task = unreal.AssetImportTask()
    task.filename = os.path.join(HERE, filename)
    task.destination_path = dest
    task.automated = True
    task.replace_existing = True
    task.save = True
    opts = unreal.FbxImportUI()
    opts.import_mesh = True
    opts.import_materials = True
    opts.import_textures = False
    opts.import_as_skeletal = False
    opts.static_mesh_import_data.combine_meshes = False
    opts.static_mesh_import_data.generate_lightmap_u_vs = False   # Lumen needs no lightmaps
    opts.static_mesh_import_data.auto_generate_collision = True
    opts.static_mesh_import_data.import_uniform_scale = 1.0
    task.options = opts
    unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    paths = list(task.imported_object_paths)
    # Rename to studio convention: SM_<Prefix>_<Name>
    out = []
    for p in paths:
        asset = EAL.load_asset(p)
        if isinstance(asset, unreal.StaticMesh) and not asset.get_name().startswith("SM_"):
            clean = asset.get_name().replace(" ", "").replace(".", "_")
            new = f"{dest}/SM_{prefix}_{clean}"
            if EAL.rename_asset(p, new):
                p = new
        out.append(p)
    return out


def place_meshes(paths, loc=(0, 0, 0), yaw=0.0, scale=1.0):
    actors = []
    for p in paths:
        asset = EAL.load_asset(p)
        if not isinstance(asset, unreal.StaticMesh):
            continue
        a = ELL.spawn_actor_from_object(asset, to_ue(loc), unreal.Rotator(0, 0, yaw))
        a.set_actor_scale3d(unreal.Vector(scale, scale, scale))
        a.set_folder_path("Blockout")
        actors.append(a)
    return actors


def look_rotation(src, dst):
    s, d = to_ue(src), to_ue(dst)
    return unreal.MathLibrary.find_look_at_rotation(s, d)


def add_cameras(layout):
    for key, c in layout["cameras"].items():
        cam = ELL.spawn_actor_from_class(unreal.CineCameraActor, to_ue(c["loc"]), look_rotation(c["loc"], c["aim"]))
        cam.set_actor_label(f"CAM_{key}_{c['label'].replace(' ', '')}")
        comp = cam.get_cine_camera_component()
        comp.current_focal_length = float(c["lens"])
        fb = comp.filmback
        fb.sensor_width = 36.0
        fb.sensor_height = 20.25          # 16:9, matches the Blender renders
        comp.filmback = fb
        cam.set_folder_path("Cameras")


def add_lighting(moods):
    ppv = ELL.spawn_actor_from_class(unreal.PostProcessVolume, unreal.Vector(500, -350, 160))
    ppv.unbound = True
    st = ppv.settings
    st.override_dynamic_global_illumination_method = True
    st.dynamic_global_illumination_method = unreal.DynamicGlobalIlluminationMethod.LUMEN
    st.override_reflection_method = True
    st.reflection_method = unreal.ReflectionMethod.LUMEN
    m = moods["moods"][MOOD]
    st.override_auto_exposure_method = True
    st.auto_exposure_method = unreal.AutoExposureMethod.AEM_MANUAL
    st.override_auto_exposure_bias = True
    st.auto_exposure_bias = 10.0 + float(m["exposure"])   # starting point; tune by eye against the target
    ppv.settings = st
    ppv.set_actor_label(f"PPV_Mood_{MOOD}")
    for L in m["lights"]:
        if L["name"].startswith("Sun"):
            a = ELL.spawn_actor_from_class(unreal.DirectionalLight, to_ue(L["loc"]))
            rx, ry, rz = L["rot_deg"]
            a.set_actor_rotation(unreal.Rotator(0, -(90 - rx), -rz + 90), False)
            a.light_component.set_intensity(float(L["watts"]))          # lux, rough match
        else:
            a = ELL.spawn_actor_from_class(unreal.RectLight, to_ue(L["loc"]))
            rx, ry, rz = L["rot_deg"]
            a.set_actor_rotation(unreal.Rotator(-90 + rx, 0, 90), False)  # face down, tilt toward the room
            comp = a.rect_light_component
            comp.set_editor_property("source_width", L["size"][0] * 100.0)
            comp.set_editor_property("source_height", max(L["size"][1], 0.05) * 100.0)
            comp.set_intensity(float(L["watts"]) / 10.0)                 # starting point in candela
        r, g, b = L["colour"]
        a.set_folder_path("Lighting")
        a.set_actor_label(f"LGT_{L['name'].replace(' ', '')}")
        lc = a.get_component_by_class(unreal.LightComponent)
        lc.set_light_color(unreal.LinearColor(r, g, b, 1.0))


def main():
    layout = json.load(open(os.path.join(HERE, "layout.json")))
    moods = json.load(open(os.path.join(HERE, "moods.json")))
    make_folders()
    kit = import_fbx("Kitchen_Greybox.fbx", f"{ROOT}/Blockout", "GB")
    arm = import_fbx("ARM1_LOD0.fbx", f"{ROOT}/Meshes/Robot", "ARM1")
    place_meshes(kit)
    ax, ay = layout["arm"]["xy"]
    place_meshes(arm, loc=(ax, ay, 0.30), yaw=-200.0, scale=layout["arm"]["scale"])
    add_cameras(layout)
    add_lighting(moods)
    unreal.log(f"Line Kitchen blockout built: {len(kit)} greybox meshes, ARM-1, 3 cameras, mood '{MOOD}'.")


main()
