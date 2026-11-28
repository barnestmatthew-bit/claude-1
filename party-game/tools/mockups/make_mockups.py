"""Combat racer mockups (Blender, rendered on the CPU with Cycles).

Stylised "premium toy" look: chunky proportions, bold paint, soft studio
light, ink outlines. Renders:
  car-<name>.png   each of the three car classes with its weapons fitted
  race.png         an in-race moment: cars, a missile in flight, an explosion
Run: python make_mockups.py -- <out dir>
"""
import bpy, bmesh, math, sys, os, random
from mathutils import Vector, Euler

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/tmp/mock'
os.makedirs(OUT, exist_ok=True)
random.seed(4)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

def mat(name, hexcol, metal=0.0, rough=0.4, coat=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*srgb(hexcol), 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if coat: b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = 0.05
    if emit: b.inputs['Emission Color'].default_value = (*srgb(emit), 1); b.inputs['Emission Strength'].default_value = strength
    return m

def loft(name, stations, ring=12, material=None):
    """Smooth body through cross-sections: (x, halfwidth, z bottom, z top, top halfwidth)."""
    bm = bmesh.new(); rings = []
    for x, hw, z0, z1, thw in stations:
        r = []
        for k in range(ring):
            t = k / ring * 2 * math.pi; s, c = math.sin(t), math.cos(t)
            half = hw + (thw - hw) * max(0, s) ** 2
            z = z0 + (z1 - z0) * (0.5 + 0.5 * math.copysign(abs(s) ** 0.6, s))
            r.append(bm.verts.new((x, half * math.copysign(abs(c) ** 0.4, c), z)))
        rings.append(r)
    for a, b in zip(rings, rings[1:]):
        for k in range(ring): bm.faces.new((a[k], a[(k + 1) % ring], b[(k + 1) % ring], b[k]))
    bm.faces.new(list(reversed(rings[0]))); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    sub = o.modifiers.new('s', 'SUBSURF'); sub.levels = sub.render_levels = 2
    for p in me.polygons: p.use_smooth = True
    if material: me.materials.append(material)
    return o

def box(name, size, loc, material, rot=(0, 0, 0), bevel=0.03, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object; o.name = name; o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    bv = o.modifiers.new('b', 'BEVEL'); bv.width = bevel; bv.segments = 3
    o.data.materials.append(material)
    for p in o.data.polygons: p.use_smooth = True
    if parent: o.parent = parent
    return o

def cyl(name, r, depth, loc, material, rot=(0, 0, 0), verts=24, parent=None):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, location=loc, rotation=rot, vertices=verts)
    o = bpy.context.active_object; o.name = name; o.data.materials.append(material)
    bv = o.modifiers.new('b', 'BEVEL'); bv.width = min(r, depth) * 0.15; bv.segments = 2
    for p in o.data.polygons: p.use_smooth = True
    if parent: o.parent = parent
    return o

def wheel(loc, R, W, M, parent):
    t = cyl('tyre', R, W, loc, M['tyre'], rot=(math.pi / 2, 0, 0), verts=32, parent=parent)
    rim = cyl('rim', R * 0.62, W * 1.02, loc, M['rim'], rot=(math.pi / 2, 0, 0), verts=24, parent=parent)
    side = 1 if loc[1] > 0 else -1
    cyl('hub', R * 0.18, W * 1.1, loc, M['dark'], rot=(math.pi / 2, 0, 0), verts=12, parent=parent)
    for k in range(6):
        a = k / 6 * math.pi * 2
        box('spoke', (R * 0.5, 0.03, 0.06), (loc[0] + math.cos(a) * R * 0.3, loc[1] + side * W * 0.45, loc[2] + math.sin(a) * R * 0.3), M['rim'], rot=(0, -a, 0), bevel=0.01, parent=parent)
    return t

# ---------- the three car classes ----------
def car(kind, paint, accent, at=(0, 0, 0), yaw=0.0):
    M = {
        'paint': mat(f'paint_{kind}', paint, metal=0.25, rough=0.28, coat=1.0),
        'accent': mat(f'accent_{kind}', accent, rough=0.35, coat=0.6),
        'dark': mat('dark', '#1b1d24', metal=0.4, rough=0.45),
        'glass': mat('glass', '#0d1622', metal=0.6, rough=0.05),
        'tyre': mat('tyre', '#202125', rough=0.8),
        'rim': mat('rim', '#c9ced8', metal=1.0, rough=0.2),
        'gun': mat('gun', '#3a3f4b', metal=0.8, rough=0.3),
        'light': mat('light', '#fff3d6', emit='#fff3d6', strength=6),
        'tail': mat('tail', '#ff2a2a', emit='#ff2a2a', strength=5),
        'warn': mat('warn', '#ffd23f', rough=0.4),
    }
    root = bpy.data.objects.new(f'car_{kind}', None); bpy.context.collection.objects.link(root)
    if kind == 'viper':   # light: low and narrow, twin bonnet guns
        body = loft('body', [(2.1, .55, .30, .55, .45), (1.9, .8, .26, .68, .7), (1.2, .86, .25, .74, .74), (.5, .84, .25, .78, .6),
                             (0, .82, .25, 1.12, .55), (-.6, .84, .26, 1.1, .55), (-1.2, .88, .27, .86, .7), (-1.8, .85, .3, .84, .74), (-2.05, .7, .36, .78, .6)], material=M['paint'])
        R, W, wx, track = .36, .32, (1.35, -1.3), .86
    elif kind == 'brawler':  # medium: muscle coupe, roof missile pod
        body = loft('body', [(2.25, .62, .34, .66, .55), (2.05, .9, .3, .8, .8), (1.3, .95, .3, .86, .86), (.6, .94, .3, .9, .74),
                             (.1, .93, .3, 1.32, .66), (-.8, .94, .3, 1.32, .66), (-1.3, .96, .3, .98, .8), (-2.0, .94, .34, .96, .84), (-2.25, .8, .4, .9, .7)], material=M['paint'])
        R, W, wx, track = .42, .38, (1.45, -1.4), .95
    else:  # juggernaut: heavy armoured truck, ram plow, mine dropper
        body = loft('body', [(2.3, .8, .45, 1.0, .75), (2.05, 1.05, .4, 1.15, .98), (1.2, 1.1, .4, 1.2, 1.0), (.55, 1.08, .4, 1.7, .9),
                             (-.5, 1.08, .4, 1.75, .9), (-1.1, 1.1, .42, 1.25, 1.0), (-2.1, 1.08, .45, 1.22, 1.0), (-2.35, .95, .5, 1.15, .9)], material=M['paint'])
        R, W, wx, track = .52, .46, (1.45, -1.45), 1.06
    body.parent = root
    # Glasshouse strip and lights.
    gl = 0.96 if kind == 'viper' else 1.12 if kind == 'brawler' else 1.45
    box('glass', (0.9, 1.25 if kind != 'juggernaut' else 1.6, 0.18), (0.0, 0, gl), M['glass'], rot=(0, 0.25, 0), bevel=0.06, parent=root)
    front = 2.05 if kind == 'viper' else 2.2 if kind == 'brawler' else 2.28
    for s in (1, -1):
        box('lamp', (0.08, 0.32, 0.1), (front, s * 0.5, 0.58 if kind != 'juggernaut' else 0.9), M['light'], bevel=0.03, parent=root)
        box('tail', (0.06, 0.34, 0.08), (-front + 0.02, s * 0.5, 0.74 if kind != 'juggernaut' else 1.05), M['tail'], bevel=0.02, parent=root)
    # Racing stripe / accent panels.
    box('stripe', (3.6, 0.28, 0.02), (0, 0, (0.78 if kind == 'viper' else 0.92 if kind == 'brawler' else 1.23)), M['accent'], bevel=0.01, parent=root)
    for s in (1, -1):
        box('skirt', (2.6, 0.08, 0.16), (0, s * (track + 0.08), 0.38 if kind != 'juggernaut' else 0.55), M['accent'], bevel=0.03, parent=root)
    for x in wx:
        for s in (1, -1): wheel((x, s * track, R), R, W, M, root)
    # Weapons.
    if kind == 'viper':
        for s in (1, -1):
            cyl('gunbody', 0.09, 0.7, (1.2, s * 0.32, 0.86), M['gun'], rot=(0, math.pi / 2, 0), parent=root)
            cyl('barrel', 0.035, 0.6, (1.7, s * 0.32, 0.86), M['dark'], rot=(0, math.pi / 2, 0), parent=root)
        box('wing', (0.35, 1.5, 0.04), (-1.95, 0, 1.15), M['accent'], bevel=0.015, parent=root)
        for s in (1, -1): box('post', (0.1, 0.03, 0.3), (-1.9, s * 0.5, 0.98), M['dark'], bevel=0.01, parent=root)
    elif kind == 'brawler':
        pod = box('pod', (1.0, 0.9, 0.36), (-0.4, 0, 1.5), M['gun'], bevel=0.06, parent=root)
        for i in range(3):
            for j in range(2):
                cyl('tube', 0.1, 0.06, (0.11, (i - 1) * 0.26, 1.44 + j * 0.18), M['dark'], rot=(0, math.pi / 2, 0), parent=root)
                cyl('tip', 0.07, 0.08, (0.15, (i - 1) * 0.26, 1.44 + j * 0.18), M['tail'], rot=(0, math.pi / 2, 0), parent=root)
        box('mount', (0.5, 0.3, 0.2), (-0.4, 0, 1.28), M['dark'], parent=root)
    else:
        plow = box('plow', (0.25, 2.3, 0.55), (2.45, 0, 0.55), M['gun'], rot=(0, 0.35, 0), bevel=0.05, parent=root)
        for k in range(5): box('chev', (0.03, 0.22, 0.4), (2.6, (k - 2) * 0.45, 0.58), M['warn'], rot=(0.4, 0.35, 0), bevel=0.01, parent=root)
        box('dropper', (0.4, 1.0, 0.35), (-2.45, 0, 0.75), M['gun'], bevel=0.05, parent=root)
        for k in range(3): cyl('mine', 0.16, 0.1, (-2.68, (k - 1) * 0.3, 0.75), M['warn'], rot=(0, math.pi / 2, 0), parent=root)
        for s in (1, -1):
            for x in (0.9, -0.3, -1.4): box('armour', (0.9, 0.05, 0.45), (x, s * 1.13, 0.95), M['gun'], bevel=0.03, parent=root)
        box('rack', (1.6, 1.5, 0.08), (-0.25, 0, 1.82), M['dark'], bevel=0.02, parent=root)
        for s in (1, -1): cyl('roofgun', 0.08, 0.6, (0.3, s * 0.45, 1.95), M['gun'], rot=(0, math.pi / 2, 0), parent=root)
    root.location = at; root.rotation_euler = (0, 0, yaw)
    return root

# ---------- lighting, outlines, camera ----------
def studio(world_top='#9ec9ff', world_bottom='#e9eef5', strength=1.0, sky=False):
    w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.use_nodes = True
    nt = w.node_tree; bg = nt.nodes['Background']
    if sky:
        st = nt.nodes.new('ShaderNodeTexSky')
        for t in ('NISHITA', 'SINGLE_SCATTERING', 'MULTIPLE_SCATTERING', 'HOSEK_WILKIE'):
            try: st.sky_type = t; break
            except Exception: pass
        try: st.sun_elevation = math.radians(28); st.sun_rotation = math.radians(200)
        except Exception: pass
        nt.links.new(st.outputs['Color'], bg.inputs['Color'])
        bg.inputs['Strength'].default_value = 0.22
        bpy.context.scene.view_settings.exposure = -0.9
        sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.0; sun.data.angle = 0.1
        sun.rotation_euler = (math.radians(62), 0, math.radians(200 - 90)); bpy.context.collection.objects.link(sun)
        return
    grad = nt.nodes.new('ShaderNodeTexGradient'); grad.gradient_type = 'LINEAR'
    sep = nt.nodes.new('ShaderNodeSeparateXYZ'); coord = nt.nodes.new('ShaderNodeTexCoord')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (*srgb(world_bottom), 1); ramp.color_ramp.elements[1].color = (*srgb(world_top), 1)
    nt.links.new(coord.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = strength
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 4.0; sun.data.angle = 0.2
    sun.rotation_euler = (0.75, 0.15, 0.9); bpy.context.collection.objects.link(sun)
    rim = bpy.data.objects.new('rim', bpy.data.lights.new('rim', 'AREA')); rim.data.energy = 900; rim.data.size = 6
    rim.location = (-6, 4, 5); rim.rotation_euler = Euler((0.9, 0, -2.3)); bpy.context.collection.objects.link(rim)

def outlines(thick=1.8):
    sc = bpy.context.scene; sc.render.use_freestyle = True
    fs = bpy.context.view_layer.freestyle_settings
    ls = fs.linesets[0] if fs.linesets else fs.linesets.new('l')
    if ls.linestyle is None: ls.linestyle = bpy.data.linestyles.new('ink')
    ls.linestyle.thickness = thick; ls.linestyle.color = (0.04, 0.04, 0.06)
    ls.select_by_visibility = True; ls.select_silhouette = True; ls.select_border = True; ls.select_crease = False

def camera(loc, look, lens=50):
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); bpy.context.collection.objects.link(cam)
    cam.location = loc; cam.data.lens = lens
    cam.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = cam
    return cam

def render(path, w, h, samples=48):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
    if os.environ.get('ONLY'): pass
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)

def ground(hexcol='#5d6270', size=60):
    bpy.ops.mesh.primitive_plane_add(size=size)
    g = bpy.context.active_object; g.data.materials.append(mat('ground', hexcol, rough=0.7))
    return g

CARS = [('viper', '#ffcc1a', '#15161b', 'LIGHT · VIPER'), ('brawler', '#e2332f', '#f2f2f2', 'MEDIUM · BRAWLER'), ('juggernaut', '#18a5a3', '#2b2f3a', 'HEAVY · JUGGERNAUT')]

for kind, paint, accent, _ in ([] if os.environ.get('ONLY') == 'race' else CARS):
    reset(); studio(); outlines()
    ground('#d9dde6')
    car(kind, paint, accent, yaw=0.0)
    camera((6.4, -5.2, 2.6), (0, 0, 0.75), lens=45)
    render(f'{OUT}/car-{kind}.png', 1200, 720)
    print('rendered', kind)

# ---------- in-race moment ----------
reset(); studio(sky=True); outlines(1.6)
road = ground('#3d4049', 400)
# A bending road with curbs, grass either side, stylised trees and hills.
grass = mat('grass', '#5fb34a', rough=0.9); curbR = mat('curbR', '#e23a3a', rough=0.5); curbW = mat('curbW', '#f4f4f4', rough=0.5)
for s in (1, -1):
    bpy.ops.mesh.primitive_plane_add(size=1, location=(40, s * 46, 0.01)); g = bpy.context.active_object; g.scale = (300, 80, 1); g.data.materials.append(grass)
    for k in range(60):
        box('curb', (2.0, 0.9, 0.08), (-30 + k * 2.0, s * 6.4, 0.04), curbR if k % 2 else curbW, bevel=0.01)
tree_m = mat('tree', '#2f8f3f', rough=0.8); trunk_m = mat('trunk', '#7a5232', rough=0.9)
for k in range(70):
    x = random.uniform(-20, 120); y = random.choice((1, -1)) * random.uniform(12, 70); s = random.uniform(1.2, 2.6)
    cyl('trunk', 0.25 * s, 1.6 * s, (x, y, 0.8 * s), trunk_m, verts=8)
    bpy.ops.mesh.primitive_cone_add(radius1=1.4 * s, depth=3.6 * s, location=(x, y, 3.0 * s), vertices=10)
    c = bpy.context.active_object; c.data.materials.append(tree_m)
for k in range(8):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=random.uniform(25, 45), location=(random.uniform(60, 200), random.choice((1, -1)) * random.uniform(80, 140), -12))
    h = bpy.context.active_object; h.data.materials.append(mat('hill', '#7cc461', rough=0.95)); h.scale.z = 0.5
car('brawler', '#e2332f', '#f2f2f2', at=(0, 1.6, 0), yaw=0.03)
car('viper', '#ffcc1a', '#15161b', at=(14, -2.2, 0), yaw=-0.04)
car('juggernaut', '#18a5a3', '#2b2f3a', at=(30, 2.5, 0), yaw=0.0)
# A missile streaking from the brawler toward the viper, with a smoke trail.
mis = cyl('missile', 0.12, 0.9, (8.5, -0.6, 1.4), mat('mis', '#e8e8ee', metal=0.5, rough=0.3), rot=(0, math.pi / 2, -0.26))
flame = mat('flame', '#ffb347', emit='#ff8a1f', strength=30)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.22, location=(8.0, -0.47, 1.4)); bpy.context.active_object.data.materials.append(flame)
smoke = mat('smoke', '#e9e9ee', rough=1.0)
smoke.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = 0.55
for k in range(22):
    t = k / 21
    bpy.ops.mesh.primitive_ico_sphere_add(radius=0.08 + t * 0.35, subdivisions=2, location=(7.75 - k * 0.32 + random.uniform(-.05, .05), -0.4 + k * 0.082 + random.uniform(-.08, .08), 1.4 + random.uniform(-.06, .06)))
    bpy.context.active_object.data.materials.append(smoke)
# Explosion beside the juggernaut (a mine going off).
boom = mat('boom', '#ffe08a', emit='#ffb13b', strength=40)
fire = mat('fire', '#ff6a1a', emit='#ff4d0d', strength=14)
dsmoke = mat('dsmoke', '#3b3a3f', rough=1.0)
for k in range(5):
    bpy.ops.mesh.primitive_ico_sphere_add(radius=random.uniform(0.5, 0.9), subdivisions=3, location=(25 + random.uniform(-.6, .6), -3.5 + random.uniform(-.5, .5), 0.8 + random.uniform(0, .8)))
    bpy.context.active_object.data.materials.append(boom)
for k in range(10):
    bpy.ops.mesh.primitive_ico_sphere_add(radius=random.uniform(0.6, 1.1), subdivisions=3, location=(25 + random.uniform(-1.5, 1.5), -3.5 + random.uniform(-1.3, 1.3), 1.0 + random.uniform(0, 1.6)))
    bpy.context.active_object.data.materials.append(fire)
for k in range(12):
    bpy.ops.mesh.primitive_ico_sphere_add(radius=random.uniform(0.8, 1.6), subdivisions=3, location=(25 + random.uniform(-2, 2), -3.5 + random.uniform(-2, 2), 2.4 + random.uniform(0, 2.4)))
    bpy.context.active_object.data.materials.append(dsmoke)
# Debris chunks flying out.
for k in range(14):
    a = random.uniform(0, 6.28)
    box('debris', (0.25, 0.18, 0.12), (25 + math.cos(a) * random.uniform(2, 4), -3.5 + math.sin(a) * random.uniform(2, 4), random.uniform(0.5, 3.5)), mat('gun', '#3a3f4b'), rot=(random.uniform(0, 3), random.uniform(0, 3), 0), bevel=0.02)
light = bpy.data.objects.new('boomlight', bpy.data.lights.new('boomlight', 'POINT')); light.data.energy = 25000; light.data.color = (1, 0.55, 0.2)
light.location = (25, -3.5, 2); bpy.context.collection.objects.link(light)
# Machine-gun tracers from the viper.
tracer = mat('tracer', '#fff2a8', emit='#ffd23f', strength=25)
for k in range(5):
    box('tracer', (1.2, 0.05, 0.05), (17 + k * 2.4, -2.0 + k * 0.33, 0.95), tracer, rot=(0, 0, 0.13), bevel=0.0)
camera((-9.5, -3.5, 3.2), (16, 0.5, 1.0), lens=32)
render(f'{OUT}/race.png', 1600, 900, samples=64)
print('rendered race')
