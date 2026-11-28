"""Apex GT nature assets: turns Poly Haven's photo-scanned plants and rocks
(CC0, https://polyhaven.com) into game-ready models.

Each source model has millions of triangles. For every model this makes two
levels of detail in one GLB (nodes "LOD0" near, "LOD1" far):
  - solid parts (trunks, rocks) are simplified by edge collapse;
  - foliage (leaf / twig / frond / grass cards) is thinned by keeping a random
    share of the cards and enlarging each one, so the plant stays as full;
  - textures are shrunk to 512 px.
Run headless:  python make_nature.py -- <source.gltf> <out.glb> <lod0 tris> <lod1 tris>
"""
import bpy, sys, os, math

args = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT, T0, T1 = args[0], args[1], int(args[2]), int(args[3])
FOLIAGE = ('leaves', 'leaf', 'twig', 'branches', 'fern', 'grass', 'shrub', 'bush', 'needle', 'frond')

def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)

def is_foliage(o):
    names = [s.material.name.lower() for s in o.material_slots if s.material]
    solid_hint = any(n.endswith('_trunk') or 'boulder' in n or 'rock' in n or 'stump' in n for n in names)
    return not solid_hint and any(any(k in n for k in FOLIAGE) for n in names)

def thin(o, keep, scale, seed):
    """Keep a random share of the leaf cards (mesh islands), enlarged about their centres."""
    ng = bpy.data.node_groups.new('thin', 'GeometryNodeTree')
    ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    N = ng.nodes
    gi, go = N.new('NodeGroupInput'), N.new('NodeGroupOutput')
    island = N.new('GeometryNodeInputMeshIsland')
    rnd = N.new('FunctionNodeRandomValue'); rnd.data_type = 'BOOLEAN'
    rnd.inputs['Probability'].default_value = keep
    rnd.inputs['Seed'].default_value = seed
    nott = N.new('FunctionNodeBooleanMath'); nott.operation = 'NOT'
    dele = N.new('GeometryNodeDeleteGeometry'); dele.domain = 'FACE'
    sc = N.new('GeometryNodeScaleElements'); sc.domain = 'FACE'
    sc.inputs['Scale'].default_value = scale
    L = ng.links
    L.new(island.outputs['Island Index'], rnd.inputs['ID'])
    out_b = next((x for x in rnd.outputs if x.type == 'BOOLEAN' and x.enabled), rnd.outputs[0])
    L.new(out_b, nott.inputs[0])
    L.new(gi.outputs[0], dele.inputs['Geometry'])
    L.new(nott.outputs[0], dele.inputs['Selection'])
    L.new(dele.outputs[0], sc.inputs['Geometry'])
    L.new(sc.outputs[0], go.inputs[0])
    mod = o.modifiers.new('thin', 'NODES'); mod.node_group = ng
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier='thin')

def decimate(o, target):
    # A few passes: collapse can stall on scans with loose bits.
    bpy.context.view_layer.objects.active = o
    for _ in range(4):
        t = tris(o)
        if t <= target * 1.1: return
        mod = o.modifiers.new('dec', 'DECIMATE'); mod.ratio = max(0.002, target / t); mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier='dec')
        if tris(o) >= t * 0.98:  # stuck: weld seams first, then try again
            bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.002); bpy.ops.object.mode_set(mode='OBJECT')

def build_lod(objs, budget, seed):
    """Copies of the source parts reduced to about `budget` triangles in all, joined into one object."""
    parts = []
    total = sum(tris(o) for o in objs) or 1
    for o in objs:
        c = o.copy(); c.data = o.data.copy(); bpy.context.collection.objects.link(c)
        share = max(150, int(budget * tris(o) / total))
        if is_foliage(c):
            keep = min(1.0, max(share, 300) / max(1, tris(c)))
            if keep < 1:
                try: thin(c, keep, min(3.2, 1 / math.sqrt(keep)) if keep < 0.9 else 1.0, seed)
                except RuntimeError:  # thinned away entirely: keep a few cards
                    c.modifiers.clear(); thin(c, min(1, 4 * keep), min(2.6, 1 / math.sqrt(4 * keep)), seed + 7)
            if tris(c) > share * 1.6: decimate(c, share)  # cards that are one big connected sheet
        else:
            decimate(c, share)
        parts.append(c)
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts: p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1: bpy.ops.object.join()
    return parts[0]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
# Bake transforms, then split by material so trunk and leaves are handled differently.
bpy.ops.object.select_all(action='DESELECT')
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
if len(meshes) > 1: bpy.ops.object.join()
src = bpy.context.view_layer.objects.active
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='MATERIAL'); bpy.ops.object.mode_set(mode='OBJECT')
parts = [o for o in bpy.data.objects if o.type == 'MESH']
# Base at the origin (trees stand on their roots).
minz = min(min((o.matrix_world @ v.co).z for v in o.data.vertices) for o in parts)
xs = [(o.matrix_world @ o.data.vertices[k].co) for o in parts for k in range(0, len(o.data.vertices), 50)]
cx = sum(v.x for v in xs) / len(xs); cy = sum(v.y for v in xs) / len(xs)
for o in parts: o.location.x -= cx; o.location.y -= cy; o.location.z -= minz
print('source', {o.name: tris(o) for o in parts}, 'foliage', [o.name for o in parts if is_foliage(o)])
lod0 = build_lod(parts, T0, 1); lod0.name = 'LOD0'
lod1 = build_lod(parts, T1, 2); lod1.name = 'LOD1'
for o in parts: bpy.data.objects.remove(o)
# Shrink textures.
for img in bpy.data.images:
    if img.size[0] > 512: img.scale(512, 512)
print('lod0', tris(lod0), 'lod1', tris(lod1), 'height', round(max((lod0.matrix_world @ v.co).z for v in lod0.data.vertices), 2))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_image_format='AUTO', export_yup=True)
