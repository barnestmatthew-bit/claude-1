"""Far-away trees as "impostors": the full-detail Poly Haven tree rendered from
the front and the side (transparent background) into one 512x512 picture, two
views side by side. In the game each far tree is just two crossed cards with
this picture on them. Run: python make_impostors.py -- <source.gltf> <out.png>
"""
import bpy, sys
from mathutils import Vector
src, out = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
objs = [o for o in bpy.data.objects if o.type == 'MESH']
pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
ctr = (lo + hi) / 2
height = hi.z - lo.z
# Width from where most of the tree is (scans can have a stray far-off bit).
import math
rs = sorted(math.hypot((o.matrix_world @ v.co).x - ctr.x, (o.matrix_world @ v.co).y - ctr.y) for o in objs for v in list(o.data.vertices)[::7])
half = max(rs[int(len(rs) * 0.995)], height / 4) * 1.04
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; sc.cycles.use_denoising = True
sc.render.film_transparent = True
sc.render.resolution_x, sc.render.resolution_y = 256, 512
sc.view_settings.view_transform = 'Standard'
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.75, 0.82, 0.95, 1)
w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.9
sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 3.2
sun.rotation_euler = (0.6, 0.0, 0.5); sc.collection.objects.link(sun)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(height * 1.02, 4 * half)
images = []
for k, d in enumerate([Vector((0, -1, 0)), Vector((1, 0, 0))]):
    cam.location = Vector((ctr.x, ctr.y, lo.z + cam.data.ortho_scale / 2)) - d * 50
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f'/tmp/imp_{k}.png'
    bpy.ops.render.render(write_still=True)
    images.append(f'/tmp/imp_{k}.png')
from PIL import Image
atlas = Image.new('RGBA', (512, 512))
for k, f in enumerate(images): atlas.paste(Image.open(f), (k * 256, 0))
atlas.save(out)
# Aspect: width of the view / height, so the cards are the right shape in the game.
print('impostor', out, 'ortho', round(cam.data.ortho_scale, 2), 'height', round(height, 2))
