"""Environment mockup: Harbour Run — a dockside circuit at golden hour.
Road along the quay with curbs and barriers, stacked shipping containers,
gantry cranes, warehouses, light towers, the jump ramp over the water, and the
three sports cars racing through it (a missile in flight).
Run: python make_env_mockup.py -- <out dir>
"""
import bpy, math, os, random, sys
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/tmp/mock'
os.makedirs(OUT, exist_ok=True)
NS = {'__name__': 'sport', '__file__': os.path.join(HERE, 'make_sport_mockups.py')}
src = open(os.path.join(HERE, 'make_sport_mockups.py')).read()
exec(src.rsplit('\nCARS = [', 1)[0].replace("OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/tmp/mock'", "OUT = '/tmp'"), NS)
Mk, sports_car = NS['Mk'], NS['sports_car']
mat, box, cyl, srgb = Mk['mat'], Mk['box'], Mk['cyl'], Mk['srgb']
random.seed(11)

def golden_sky():
    w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.use_nodes = True
    nt = w.node_tree; bg = nt.nodes['Background']
    st = nt.nodes.new('ShaderNodeTexSky')
    for t in ('NISHITA', 'SINGLE_SCATTERING', 'MULTIPLE_SCATTERING', 'HOSEK_WILKIE'):
        try: st.sky_type = t; break
        except Exception: pass
    try: st.sun_elevation = math.radians(9); st.sun_rotation = math.radians(250)
    except Exception: pass
    nt.links.new(st.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.3
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.2; sun.data.color = (1.0, 0.78, 0.55); sun.data.angle = 0.05
    sun.rotation_euler = (math.radians(81), 0, math.radians(250 - 90)); bpy.context.collection.objects.link(sun)
    bpy.context.scene.view_settings.exposure = -0.6

bpy.ops.wm.read_factory_settings(use_empty=True)
golden_sky(); Mk['outlines'](1.0)

# ---- ground: quay concrete, the road, the water ----
concrete = mat('quay', '#8d8a84', rough=0.85)
asphalt = mat('asphalt', '#2f3137', rough=0.75)
water = mat('water', '#1d4f6e', metal=0.0, rough=0.04)
water.node_tree.nodes['Principled BSDF'].inputs['Transmission Weight'].default_value = 0.0
bpy.ops.mesh.primitive_plane_add(size=1, location=(40, 30, 0)); q = bpy.context.active_object; q.scale = (260, 110, 1); q.data.materials.append(concrete)
bpy.ops.mesh.primitive_plane_add(size=1, location=(40, -80, -1.6)); wtr = bpy.context.active_object; wtr.scale = (600, 220, 1); wtr.data.materials.append(water)
box('quayedge', (260, 2.0, 1.8), (40, -26, -0.9), mat('edge', '#6f6c66', rough=0.9), bevel=0.05)
# The road: straight along the quay, then a ramp off the end over the water.
bpy.ops.mesh.primitive_plane_add(size=1, location=(30, -12, 0.02)); r = bpy.context.active_object; r.scale = (170, 13, 1); r.data.materials.append(asphalt)
white = mat('line', '#f2f2f2', rough=0.5); red = mat('red', '#d22b2b', rough=0.5)
for s in (1, -1):
    box('edgeline', (170, 0.25, 0.02), (30, -12 + s * 6.2, 0.04), white, bevel=0)
    for k in range(85):
        box('curb', (2.0, 1.0, 0.1), (-55 + k * 2.0, -12 + s * 7.0, 0.05), red if k % 2 else white, bevel=0.01)
for k in range(28): box('dash', (2.5, 0.18, 0.02), (-50 + k * 6, -12, 0.04), white, bevel=0)
# Concrete barriers with sponsor-free stripes along the quay side.
bar = mat('barrier', '#d9d6cf', rough=0.8); stripe = mat('stripe', '#1f6fe0', rough=0.5)
for k in range(40):
    box('jersey', (3.9, 0.6, 1.0), (-52 + k * 4.0, -20.2, 0.5), bar, bevel=0.08)
    if k % 2: box('band', (3.9, 0.62, 0.22), (-52 + k * 4.0, -20.2, 0.7), stripe, bevel=0.02)
# Jump ramp at the end of the quay, striped.
ramp = box('ramp', (14, 11, 0.6), (118, -12, 1.2), mat('rampm', '#33363d', rough=0.7), rot=(0, -0.18, 0), bevel=0.05)
for k in range(6): box('chev', (1.4, 11.2, 0.05), (113 + k * 2.2, -12, 0.6 + k * 0.42), mat('yel', '#ffcf1f', rough=0.4) if k % 2 else mat('blk', '#121216'), rot=(0, -0.18, 0), bevel=0)

# ---- stacked shipping containers ----
cols = ['#c8102e', '#1f6fe0', '#f28c18', '#2c9c5a', '#e6e6e6', '#7a3fb8', '#c9a227', '#1d8a8a']
def container(x, y, z, yaw, col):
    c = box('cont', (6.1, 2.44, 2.6), (x, y, z + 1.3), mat(f'c{col}', col, metal=0.3, rough=0.55), rot=(0, 0, yaw), bevel=0.04)
    for k in range(5):
        box('rib', (0.1, 2.5, 2.4), (x - 2.4 + k * 1.2, y, z + 1.3), mat(f'c{col}', col, metal=0.3, rough=0.55), rot=(0, 0, yaw), bevel=0.0)
for row in range(4):
    for col_ in range(9):
        h = random.choice([1, 2, 2, 3, 3, 4])
        for lvl in range(h):
            container(-20 + col_ * 6.6, 12 + row * 3.1, lvl * 2.6, 0, random.choice(cols))
for col_ in range(6):
    for lvl in range(random.choice([2, 3, 4])):
        container(60 + col_ * 6.6, 18, lvl * 2.6, 0, random.choice(cols))

# ---- gantry cranes over the quay edge ----
crane_m = mat('crane', '#e7a51a', metal=0.3, rough=0.5)
def crane(x):
    for dy in (-6, 6):
        for dx in (-5, 5):
            box('leg', (0.9, 0.9, 30), (x + dx, -30 + dy, 15), crane_m, bevel=0.05)
    box('beam', (2.0, 70, 2.2), (x - 5, -40, 31), crane_m, bevel=0.08)
    box('beam2', (2.0, 70, 2.2), (x + 5, -40, 31), crane_m, bevel=0.08)
    for k in range(9): box('cross', (11, 0.5, 0.5), (x, -70 + k * 7.5, 31), crane_m, bevel=0.02)
    box('cab', (4, 4, 3), (x, -45, 28.5), mat('cab', '#f2f2f2', rough=0.4), bevel=0.1)
    cyl('cable', 0.06, 10, (x, -45, 22), mat('cablem', '#222222'), parent=None)
    box('spreader', (6.5, 2.6, 0.5), (x, -45, 16.8), crane_m, bevel=0.05)
    container(x, -45, 14.0, 0, '#1f6fe0')
for x in (20, 70):
    crane(x)

# ---- warehouses and light towers in the back ----
wall = mat('wall', '#b5b0a6', rough=0.85); roofm = mat('roof', '#5d6470', metal=0.5, rough=0.5)
for k, x in enumerate((-60, -15, 35, 95)):
    box('shed', (36, 22, 12), (x, 62, 6), wall, bevel=0.1)
    box('roof', (37, 23, 1.0), (x, 62, 12.4), roofm, rot=(0.06, 0, 0), bevel=0.1)
    for d in range(4): box('door', (5.5, 0.3, 7), (x - 12 + d * 8, 50.8, 3.5), mat('door', '#4a5260', metal=0.4, rough=0.5), bevel=0.03)
lamp = mat('lamp', '#fff2d6', emit='#ffe2b0', strength=20)
for x in (-40, 0, 40, 80):
    cyl('pole', 0.3, 22, (x, 6, 11), mat('pole', '#5b5f68', metal=0.6, rough=0.4))
    box('lamps', (3.5, 0.6, 1.0), (x, 6, 22.3), lamp, bevel=0.05)
# Distant city skyline across the water.
sky_m = mat('skyline', '#5c6577', rough=0.9)
for k in range(30):
    h = random.uniform(15, 70)
    box('tower', (random.uniform(8, 18), random.uniform(8, 18), h), (-150 + k * 14, -260, h / 2 - 1.6), sky_m, bevel=0.1)

# ---- the race: three cars, a missile and its trail ----
sports_car('gt', '#c8102e', '#f2f2f2', at=(6, -10.5, 0), yaw=0.02, weapons='missiles')
sports_car('super', '#f5b700', '#15161b', at=(22, -14.2, 0), yaw=-0.03, weapons='guns')
sports_car('touring', '#0f8f8c', '#2b2f3a', at=(38, -9.5, 0), yaw=0.0, weapons='heavy')
mis = cyl('missile', 0.1, 0.8, (15.5, -12.2, 1.35), mat('mis', '#e8e8ee', metal=0.5, rough=0.3), rot=(0, math.pi / 2, -0.22))
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.2, location=(15.05, -12.1, 1.35)); bpy.context.active_object.data.materials.append(mat('flame', '#ffb347', emit='#ff8a1f', strength=40))
smoke = mat('smoke', '#ececf0', rough=1.0)
for k in range(18):
    t = k / 17
    bpy.ops.mesh.primitive_ico_sphere_add(radius=0.07 + t * 0.3, subdivisions=2, location=(14.8 - k * 0.42, -12.05 + k * 0.09 + random.uniform(-.05, .05), 1.35 + random.uniform(-.05, .05)))
    bpy.context.active_object.data.materials.append(smoke)
tracer = mat('tracer', '#fff2a8', emit='#ffd23f', strength=30)
for k in range(5): box('tracer', (1.1, 0.04, 0.04), (25 + k * 2.6, -13.6 + k * 0.3, 0.85), tracer, rot=(0, 0, 0.11), bevel=0)

Mk['camera']((-16, -27, 6.5), (28, -6, 7.0), lens=24)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = 80; sc.cycles.use_denoising = True
sc.render.resolution_x, sc.render.resolution_y = 1600, 900
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
sc.render.filepath = f'{OUT}/env-harbour.png'
bpy.ops.render.render(write_still=True)
print('rendered harbour')
