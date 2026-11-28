"""Exports the approved mockup cars (Viper, Brawler, Juggernaut) as GLB for the game.

Uses the same generators as the mockups (party-game/tools/make_cars.py and
tools/mockups/make_sport_mockups.py), drops the wheels (the game draws and
spins its own), faces the car down -Z (Godot's forward) and writes
assets/cars/<class>.glb. Materials named Paint_* are recoloured in game.
Run:  python export_cars.py      (with the bpy module installed)
"""
import bpy, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
MOCK = os.path.join(HERE, '..', '..', 'party-game', 'tools', 'mockups')
OUT = os.path.join(HERE, '..', 'assets', 'cars')
os.makedirs(OUT, exist_ok=True)

src = open(os.path.join(MOCK, 'make_sport_mockups.py')).read().split('\nCARS = [(')[0]
ns = {'__name__': 'export', '__file__': os.path.join(MOCK, 'make_sport_mockups.py')}
sys.argv = ['x']
exec(src, ns)

CARS = [('viper', 'super', '#f5b700', '#15161b', 'guns'),
        ('brawler', 'gt', '#c8102e', '#f2f2f2', 'missiles'),
        ('juggernaut', 'touring', '#0f8f8c', '#2b2f3a', 'heavy')]
for cls, style, paint, accent, weapons in CARS:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    root = ns['sports_car'](style, paint, accent, weapons=weapons)
    # Remove the wheels: they sit on the axles at +-0.84 to the side.
    for o in list(root.children):
        if abs(abs(o.location.y) - 0.84) < 1e-3 and abs(o.location.z - ns['C']['WHEEL_R']) < 1e-3:
            bpy.data.objects.remove(o)
    root.rotation_euler = (0, 0, math.pi / 2)   # +X front -> +Y, which glTF/Godot turn into -Z
    path = os.path.join(OUT, f'{cls}.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_apply=True, export_yup=True)
    print('exported', path, os.path.getsize(path) // 1024, 'KB')
