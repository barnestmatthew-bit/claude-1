"""Dec 16 first render: a Blender stand-in for the Unreal PCG shelf-dressing graph and the Houdini wire-rack HDA.

Run: SAMPLES=48 /home/user/bpyenv/bin/python -I dressing.py
wire_rack() takes the same settings as the planned HDA (rules.json "hda"). dress() follows the PCG steps in
rules.json: sample each tier, pick props by the rack's type, group into rows, keep rows by density, jitter,
then drop anything that doesn't fit under the tier above. Same seed for both moods, so only the rules change.
Writes renders/racks_tidy.png, racks_busy.png, rack_variants.png, renders/counts.json, dressing.blend.
"""
import json
import math
import os
import random
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, "/mnt/project-files/portfolio/studio")
import atlas_studio as st  # noqa: E402

S = int(os.environ.get("SAMPLES", 48))
RULES = json.load(open(os.path.join(HERE, "rules.json")))
M = {}


def mat(key, hexc, rough=0.5, metal=0.0):
    if key not in M:
        M[key] = st.color_mat("Dress " + key, hexc, roughness=rough, metallic=metal)
    return M[key]


def finish(o, m, objs):
    o.data.materials.append(m)
    objs.append(o)
    return o


# ---------------- the HDA stand-in ----------------
def wire_rack(x, width=1.22, depth=0.46, height=1.83, tiers=4, spacing=0.025, post=0.025, finish_="chrome", casters=False):
    objs = []
    fm = {"chrome": ("chrome", "#C9C7C2", 0.18, 1.0), "black": ("black", "#2B2826", 0.45, 0.0),
          "green": ("green", "#4F6B57", 0.4, 0.0)}[finish_]
    m = mat(*fm)
    base = 0.12 if casters else 0.03
    zs = [base + 0.08 + i * (height - base - 0.16) / (tiers - 1) for i in range(tiers)]
    for z in zs:
        bpy.ops.mesh.primitive_grid_add(x_subdivisions=max(2, int(width / spacing)), y_subdivisions=3,
                                        size=1, location=(x, 0, z))
        g = bpy.context.active_object
        g.scale = (width - post, depth - post, 1)
        bpy.ops.object.transform_apply(scale=True)
        w = g.modifiers.new("Wire", "WIREFRAME")
        w.thickness, w.use_even_offset = 0.004, False
        finish(g, m, objs)
        bpy.ops.mesh.primitive_plane_add(size=1, location=(x, 0, z))
        r = bpy.context.active_object
        r.scale = (width - post, depth - post, 1)
        bpy.ops.object.transform_apply(scale=True)
        rw = r.modifiers.new("Rim", "WIREFRAME")
        rw.thickness = 0.012
        finish(r, m, objs)
    for sx in (-1, 1):
        for sy in (-1, 1):
            bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=post / 2, depth=height - base,
                                                location=(x + sx * (width - post) / 2, sy * (depth - post) / 2, base + (height - base) / 2))
            finish(bpy.context.active_object, m, objs)
            if casters:
                bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.05, depth=0.03, rotation=(math.pi / 2, 0, 0),
                                                    location=(x + sx * (width - post) / 2, sy * (depth - post) / 2, 0.05))
                finish(bpy.context.active_object, mat("rubber", "#2E2B28", 0.7), objs)
    return objs, zs


# ---------------- props: name -> (footprint x, footprint y, height, builder) ----------------
def p_box(loc, size, m, bev=0.01):
    bpy.ops.mesh.primitive_cube_add(location=(loc[0], loc[1], loc[2] + size[2] / 2))
    o = bpy.context.active_object
    o.scale = (size[0] / 2, size[1] / 2, size[2] / 2)
    bpy.ops.object.transform_apply(scale=True)
    if bev:
        b = o.modifiers.new("B", "BEVEL")
        b.width, b.segments = bev, 2
    o.data.materials.append(m)
    return [o]


def p_cyl(loc, r, h, m, verts=24, r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=(loc[0], loc[1], loc[2] + h / 2))
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=h, location=(loc[0], loc[1], loc[2] + h / 2))
    o = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    o.data.materials.append(m)
    return [o]


PALETTE = ["#B8553A", "#D9A441", "#5C7A64", "#3F5A73", "#E9DFCF"]


def prop(name, loc, rng):
    if name == "flour sack":
        return p_box(loc, (0.34, 0.22, 0.13), mat("sack", "#E4D8C3", 0.9), 0.05)
    if name == "rice bag":
        return p_box(loc, (0.28, 0.17, 0.1), mat("ricebag", "#EFE8DC", 0.8), 0.035)
    if name == "cereal box":
        return p_box(loc, (0.07, 0.19, 0.27), mat("box" + str(rng.randrange(4)), rng.choice(PALETTE[:4]), 0.6), 0.004)
    if name == "deli tub":
        return p_cyl(loc, 0.06, 0.1, mat("tub", "#F1ECE3", 0.3))
    if name == "#10 can":
        out = p_cyl(loc, 0.078, 0.178, mat("tin", "#B9B6AF", 0.25, 1.0))
        out += p_cyl((loc[0], loc[1], loc[2] + 0.03), 0.0795, 0.12, mat("label" + str(rng.randrange(3)), rng.choice(PALETTE[:3]), 0.6))
        return out
    if name == "sauce jar":
        out = p_cyl(loc, 0.045, 0.13, mat("sauce", "#8C2F1E", 0.15))
        out += p_cyl((loc[0], loc[1], loc[2] + 0.13), 0.04, 0.02, mat("lid", "#D9A441", 0.3, 1.0))
        return out
    if name == "oil tin":
        return p_box(loc, (0.16, 0.16, 0.3), mat("oiltin", "#5C7A64", 0.35, 0.5), 0.006)
    if name == "hotel pan stack":
        n = rng.randint(3, 6)
        return p_box(loc, (0.32, 0.26, 0.035 * n), mat("pans", "#C9C7C2", 0.25, 1.0), 0.008)
    if name == "mixing bowl":
        return p_cyl(loc, 0.08, 0.09, mat("bowl", "#C9C7C2", 0.2, 1.0), 32, r2=0.15)
    if name == "squeeze bottles":
        return p_cyl(loc, 0.03, 0.2, mat("bottle" + str(rng.randrange(2)), rng.choice(["#B8553A", "#D9A441"]), 0.4))
    if name == "sheet tray":
        return p_box(loc, (0.45, 0.33, 0.025), mat("tray", "#B9B6AF", 0.3, 1.0), 0.004)


FOOT = {"flour sack": (0.36, 0.24, 0.13), "rice bag": (0.3, 0.19, 0.1), "cereal box": (0.08, 0.2, 0.27),
        "deli tub": (0.13, 0.13, 0.1), "#10 can": (0.165, 0.165, 0.178), "sauce jar": (0.1, 0.1, 0.15),
        "oil tin": (0.17, 0.17, 0.3), "hotel pan stack": (0.34, 0.28, 0.21), "mixing bowl": (0.31, 0.31, 0.09),
        "squeeze bottles": (0.07, 0.07, 0.2), "sheet tray": (0.47, 0.35, 0.025)}


def dress(rack_x, zs, kind, mood, seed, width=1.22, depth=0.46, post=0.025):
    rng = random.Random(seed)
    mrule = RULES["moods"][mood]
    names, weights = zip(*RULES["props"][kind])
    placed, objs, dropped = 0, [], 0
    for ti, z in enumerate(zs):
        gap = (zs[ti + 1] - z) if ti + 1 < len(zs) else 0.45
        x = rack_x - width / 2 + post + 0.03
        right = rack_x + width / 2 - post - 0.03
        while x < right - 0.06:
            name = rng.choices(names, weights)[0]
            fx, fy, h = FOOT[name]
            n = rng.randint(2, 5) if fx < 0.2 else rng.randint(1, 2)
            keep = rng.random() < mrule["density"]
            if x + fx > right:
                break
            if not keep:
                x += fx + 0.02
                continue
            for i in range(n):
                if x + fx > right:
                    break
                if keep:
                    if h > gap - 0.03:
                        dropped += 1
                    else:
                        cols = max(1, min(3, int((depth - 0.06) // fy)))
                        for c in range(cols):
                            cy = -((cols - 1) * fy) / 2 + c * fy
                            sh = mrule["shift_cm"] / 100
                            loc = (x + fx / 2 + rng.uniform(-sh, sh) * 0.5, cy + rng.uniform(-sh, sh), z + 0.004)
                            parts = prop(name, loc, rng)
                            rot = math.radians(rng.uniform(-mrule["rot_deg"], mrule["rot_deg"]))
                            for p in parts:
                                p.rotation_euler.z = rot
                            objs += parts
                            placed += 1
                            if h < 0.15 and 2 * h < gap - 0.03 and rng.random() < mrule["stack"]:
                                up = prop(name, (loc[0] + rng.uniform(-0.01, 0.01), loc[1], loc[2] + h), rng)
                                for p in up:
                                    p.rotation_euler.z = rot + math.radians(rng.uniform(-10, 10))
                                objs += up
                                placed += 1
                x += fx + (0.004 if mood == "tidy" else rng.uniform(-0.01, 0.01))
            x += 0.03 if mood == "tidy" else 0.008
    return objs, placed, dropped


def main():
    st.new_scene(sweep=True)
    bpy.context.scene.view_settings.exposure = -0.5
    kinds = ["dry goods", "cans", "smallwares"]
    racks, tiers = [], []
    for i, k in enumerate(kinds):
        o, zs = wire_rack(i * 1.4 - 1.4)
        racks += o
        tiers.append(zs)
    counts = {}
    groups = {}
    for mood in ("tidy", "busy"):
        g = []
        counts[mood] = {}
        for i, k in enumerate(kinds):
            objs, n, dropped = dress(i * 1.4 - 1.4, tiers[i], k, mood, seed=1600 + i)
            g += objs
            counts[mood][k] = {"props": n, "dropped_for_height": dropped}
        groups[mood] = g
    for mood in ("tidy", "busy", "tidy"):
        for m2, g in groups.items():
            for o in g:
                o.hide_render = m2 != mood
        bpy.context.view_layer.update()
        st.frame(racks, yaw=-14, pitch=6, lens=50, margin=0.8, fstop=11)
        st.render(os.path.join(HERE, "renders", f"racks_{mood}.png"), samples=S, w=1800, h=1100)
    for o in racks + groups["tidy"] + groups["busy"]:
        o.hide_render = True
    # three settings of the same rack tool
    var = []
    for x, kw in ((-1.5, dict(width=0.61, height=0.86, tiers=2, finish_="green", casters=True)),
                  (0.0, dict(width=1.22, height=2.13, tiers=6, finish_="chrome")),
                  (1.75, dict(width=1.53, depth=0.61, height=1.37, tiers=3, finish_="black", casters=True))):
        o, _ = wire_rack(x, **kw)
        var += o
    bpy.context.view_layer.update()
    st.frame(var, yaw=-14, pitch=6, lens=50, margin=0.74, fstop=11)
    st.render(os.path.join(HERE, "renders", "rack_variants.png"), samples=S, w=1800, h=1100)
    json.dump(counts, open(os.path.join(HERE, "renders", "counts.json"), "w"), indent=1)
    print("COUNTS", counts)
    st.save_blend(os.path.join(HERE, "dressing.blend"))


if __name__ == "__main__":
    main()
