"""Combat racer mockups, sports-car edition.

Bodies come from tools/make_cars.py (lofted, subdivided sports-car shells with
proper glass, lights, splitter, diffuser and detailed wheels); weapons are
fitted on top; rendered with the studio light and ink outlines from
make_mockups.py. Run: python make_sport_mockups.py -- <out dir>
"""
import bpy, math, os, sys
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/tmp/mock'
os.makedirs(OUT, exist_ok=True)

# Load the two scripts' functions without running their main parts.
CARS_NS, MOCK_NS = {'__name__': 'cars'}, {'__name__': 'mock'}
src = open(os.path.join(HERE, '..', 'make_cars.py')).read()
exec(src.split("for style in ['gt'")[0].replace("OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/tmp/gtwork/out'", "OUT = '/tmp'"), CARS_NS)
src = open(os.path.join(HERE, 'make_mockups.py')).read()
exec(src.split("CARS = [")[0].replace("OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/tmp/mock'", "OUT = '/tmp'"), MOCK_NS)
C, Mk = CARS_NS, MOCK_NS

def sports_car(style, paint, accent, at=(0, 0, 0), yaw=0.0, weapons='none'):
    M = C['materials']()
    M['Paint'] = M['Paint'].copy(); M['Paint'].name = f'Paint_{style}'  # each car its own paint
    # Paint: deep metallic with clearcoat.
    b = M['Paint'].node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*Mk['srgb'](paint), 1)
    b.inputs['Metallic'].default_value = 0.45; b.inputs['Roughness'].default_value = 0.3
    body = C['build_body'](style, M)
    body = C['details'](style, M, body)
    root = bpy.data.objects.new(f'car_{style}', None); bpy.context.collection.objects.link(root)
    body.parent = root
    # Wheels from the generator (detailed tyre, rim, disc, caliper).
    wheel = C['build_wheel'](M)
    fx, rx = C['WHEELS'][style]
    for wx in (fx, rx):
        for s in (1, -1):
            w = wheel.copy(); w.data = wheel.data; bpy.context.collection.objects.link(w)
            w.location = (wx, s * 0.84, C['WHEEL_R']); w.rotation_euler = (0, 0, 0 if s < 0 else math.pi); w.parent = root
    bpy.data.objects.remove(wheel)
    acc = Mk['mat'](f'acc_{style}', accent, rough=0.35, coat=0.6)
    gun = Mk['mat']('gun', '#30343e', metal=0.85, rough=0.28)
    dark = Mk['mat']('dark', '#15161b', metal=0.4, rough=0.45)
    glow = Mk['mat']('tipglow', '#ff3b2a', emit='#ff3b2a', strength=4)
    warn = Mk['mat']('warn', '#ffd23f', rough=0.4)
    box, cyl = Mk['box'], Mk['cyl']
    st = C['STYLES'][style]
    if weapons == 'guns':      # twin chainguns flush in the bonnet
        for s in (1, -1):
            cyl('gunbody', 0.075, 0.6, (1.25, s * 0.36, 0.83), gun, rot=(0, math.pi / 2, 0), parent=root)
            cyl('barrel', 0.03, 0.55, (1.72, s * 0.36, 0.83), dark, rot=(0, math.pi / 2, 0), parent=root)
            box('fairing', (0.6, 0.16, 0.08), (1.2, s * 0.36, 0.77), acc, bevel=0.03, parent=root)
    elif weapons == 'missiles':  # low missile pod on the roof
        roof = max(s_[3] for s_ in st)
        box('pod', (0.85, 0.72, 0.22), (-0.55, 0, roof + 0.16), gun, bevel=0.06, parent=root)
        for i in range(3):
            for j in range(2):
                cyl('tube', 0.075, 0.05, (-0.12, (i - 1) * 0.21, roof + 0.1 + j * 0.13), dark, rot=(0, math.pi / 2, 0), parent=root)
                cyl('tip', 0.05, 0.06, (-0.09, (i - 1) * 0.21, roof + 0.1 + j * 0.13), glow, rot=(0, math.pi / 2, 0), parent=root)
        box('mount', (0.4, 0.25, 0.08), (-0.55, 0, roof + 0.03), dark, parent=root)
    elif weapons == 'heavy':   # ram bar, rear mine dropper, side armour
        box('ram', (0.14, 1.9, 0.18), (st[0][0] + 0.12, 0, 0.32), gun, bevel=0.04, parent=root)
        for k in range(4): box('chev', (0.02, 0.2, 0.12), (st[0][0] + 0.2, (k - 1.5) * 0.42, 0.32), warn, rot=(0.5, 0, 0), bevel=0.005, parent=root)
        box('dropper', (0.3, 0.9, 0.22), (st[-1][0] - 0.12, 0, 0.42), gun, bevel=0.04, parent=root)
        for k in range(3): cyl('mine', 0.11, 0.08, (st[-1][0] - 0.28, (k - 1) * 0.26, 0.42), warn, rot=(0, math.pi / 2, 0), parent=root)
        for s in (1, -1):
            for x in (0.6, -0.5): box('armour', (0.8, 0.04, 0.22), (x, s * 1.0, 0.5), gun, bevel=0.02, parent=root)
    root.location = at; root.rotation_euler = (0, 0, yaw)
    return root

CARS = [('super', '#f5b700', '#15161b', 'guns', 'VIPER'), ('gt', '#c8102e', '#f2f2f2', 'missiles', 'BRAWLER'), ('touring', '#0f8f8c', '#2b2f3a', 'heavy', 'JUGGERNAUT')]
for style, paint, accent, weapons, name in CARS:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    Mk['studio'](); Mk['outlines'](1.0)
    Mk['ground']('#d9dde6')
    sports_car(style, paint, accent, weapons=weapons)
    Mk['camera']((6.0, -5.0, 2.2), (0, 0, 0.6), lens=45)
    Mk['render'](f'{OUT}/car-{name.lower()}.png', 1200, 720, samples=64)
    print('rendered', name)
