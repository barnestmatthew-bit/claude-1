"""Apex GT car generator (Blender, run headless via the bpy module).

Builds each car body by lofting cross-sections along the car, smooths it
with subdivision surfaces, cuts the wheel arches, assigns materials by
region (glass, lights, grille, lower trim), adds details (mirrors, wing,
splitter, diffuser, exhausts), and builds a detailed wheel (tyre profile,
multi-spoke rim, brake disc and caliper). Exports one GLB per body style
plus a shared wheel GLB, and optionally a preview render.

Coordinates while modelling: x forward, z up, y to the left. The glTF
exporter turns this into three.js's y-up.
"""
import bpy, bmesh, math, sys, os
from mathutils import Vector

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/tmp/gtwork/out'
RENDER = '--render' in sys.argv
HDRI = os.environ.get('HDRI', '')
os.makedirs(OUT, exist_ok=True)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def mat(name, color, metal=0.0, rough=0.5, emit=None, emit_strength=0.0, coat=0.0, alpha=1.0, transmission=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if coat:
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.03
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = emit_strength
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
    return m

def srgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

def materials():
    return {
        'Paint': mat('Paint', srgb('#c8102e'), metal=0.35, rough=0.32, coat=1.0),
        'Glass': mat('Glass', srgb('#0b1016'), metal=0.2, rough=0.04),
        'Trim': mat('Trim', srgb('#141518'), metal=0.1, rough=0.55),
        'Carbon': mat('Carbon', srgb('#1a1b1f'), metal=0.3, rough=0.3, coat=0.8),
        'Chrome': mat('Chrome', srgb('#d9dde3'), metal=1.0, rough=0.12),
        'HeadLight': mat('HeadLight', srgb('#c9d2dc'), metal=0.8, rough=0.05, emit=srgb('#fff6e8'), emit_strength=0.6),
        'TailLight': mat('TailLight', srgb('#7a0508'), metal=0.2, rough=0.15, emit=srgb('#ff1a1a'), emit_strength=1.2),
        'Grille': mat('Grille', srgb('#08090b'), metal=0.4, rough=0.45),
    }

# ---------- body ----------
# A station: x, bottom z, belt z, top z, bottom half-width, belt half-width, top half-width.
STYLES = {
    # Front-engined grand tourer: long bonnet, cabin set back, fastback.
    'gt': [
        (2.30, 0.24, 0.50, 0.56, 0.52, 0.64, 0.50),
        (2.18, 0.19, 0.58, 0.64, 0.80, 0.90, 0.74),
        (1.92, 0.17, 0.66, 0.72, 0.90, 0.98, 0.84),
        (1.45, 0.17, 0.71, 0.77, 0.93, 1.00, 0.86),
        (0.98, 0.17, 0.71, 0.78, 0.91, 0.97, 0.84),
        (0.70, 0.17, 0.72, 0.82, 0.90, 0.96, 0.78),
        (0.32, 0.17, 0.73, 1.06, 0.90, 0.96, 0.70),
        (-0.05, 0.17, 0.74, 1.23, 0.90, 0.96, 0.63),
        (-0.62, 0.17, 0.76, 1.24, 0.91, 0.98, 0.61),
        (-1.08, 0.18, 0.79, 1.10, 0.93, 1.01, 0.64),
        (-1.48, 0.18, 0.81, 0.93, 0.94, 1.02, 0.74),
        (-1.86, 0.20, 0.83, 0.90, 0.92, 1.00, 0.80),
        (-2.14, 0.25, 0.81, 0.87, 0.86, 0.93, 0.78),
        (-2.30, 0.33, 0.75, 0.79, 0.70, 0.78, 0.64),
    ],
    # Mid-engined supercar: very low, cab-forward, long rear deck.
    'super': [
        (2.32, 0.20, 0.40, 0.44, 0.50, 0.62, 0.48),
        (2.18, 0.15, 0.48, 0.53, 0.82, 0.92, 0.76),
        (1.90, 0.14, 0.64, 0.68, 0.92, 1.00, 0.86),
        (1.45, 0.14, 0.75, 0.78, 0.94, 1.01, 0.84),   # fender humps over the front wheels
        (1.05, 0.14, 0.66, 0.71, 0.92, 0.98, 0.80),
        (0.75, 0.14, 0.64, 0.86, 0.91, 0.97, 0.72),
        (0.40, 0.14, 0.65, 1.06, 0.90, 0.96, 0.64),
        (0.00, 0.14, 0.67, 1.13, 0.91, 0.97, 0.60),
        (-0.45, 0.15, 0.71, 1.10, 0.94, 1.02, 0.60),
        (-0.95, 0.15, 0.76, 0.98, 0.97, 1.05, 0.66),
        (-1.45, 0.16, 0.79, 0.88, 0.98, 1.06, 0.80),
        (-1.90, 0.18, 0.80, 0.85, 0.96, 1.03, 0.84),
        (-2.18, 0.24, 0.76, 0.80, 0.88, 0.95, 0.80),
        (-2.32, 0.30, 0.68, 0.72, 0.72, 0.80, 0.66),
    ],
    # Touring car: taller, upright glasshouse, notchback boot.
    'touring': [
        (2.30, 0.24, 0.56, 0.62, 0.55, 0.66, 0.54),
        (2.18, 0.19, 0.64, 0.70, 0.82, 0.90, 0.76),
        (1.92, 0.18, 0.72, 0.78, 0.90, 0.97, 0.84),
        (1.45, 0.18, 0.76, 0.82, 0.92, 0.99, 0.86),
        (1.00, 0.18, 0.77, 0.84, 0.91, 0.97, 0.84),
        (0.80, 0.18, 0.78, 0.88, 0.91, 0.97, 0.80),
        (0.40, 0.18, 0.80, 1.22, 0.91, 0.97, 0.72),
        (0.05, 0.18, 0.81, 1.38, 0.91, 0.97, 0.68),
        (-0.85, 0.18, 0.82, 1.38, 0.92, 0.98, 0.68),
        (-1.25, 0.19, 0.84, 1.16, 0.93, 0.99, 0.72),
        (-1.50, 0.19, 0.86, 0.98, 0.93, 0.99, 0.80),
        (-1.95, 0.21, 0.88, 0.96, 0.92, 0.98, 0.84),
        (-2.18, 0.26, 0.86, 0.93, 0.86, 0.93, 0.80),
        (-2.30, 0.34, 0.80, 0.85, 0.72, 0.80, 0.66),
    ],
}
# Where the glass is (x range of the glasshouse) and the wheel centres, per style.
GLASS = {'gt': (0.74, -1.50), 'super': (0.78, -0.98), 'touring': (0.82, -1.52)}
WHEELS = {'gt': (1.45, -1.42), 'super': (1.45, -1.45), 'touring': (1.45, -1.40)}
WHEEL_R = 0.33

def ring(st):
    x, zb, zbelt, ztop, wb, wbelt, wtop = st
    half = [
        (0.0, zb),
        (wb * 0.92, zb),
        (wb, zb + 0.06),
        (wbelt * 0.985, zb + (zbelt - zb) * 0.45),
        (wbelt, zbelt - 0.06),
        (wbelt * 0.98, zbelt),
        (wtop + (wbelt - wtop) * 0.45, zbelt + (ztop - zbelt) * 0.22),
        (wtop * 1.02, zbelt + (ztop - zbelt) * 0.78),
        (wtop * 0.75, ztop - 0.012),
        (0.0, ztop),
    ]
    # around: top centre -> right side down -> bottom centre -> left side up
    pts = [(x, -w, z) for (w, z) in reversed(half)]           # right (y negative)
    pts += [(x, w, z) for (w, z) in half[1:-1]]                # left, bottom to top (skip duplicate centres)
    return pts

# What each stretch between stations is, for where the glass goes.
ROLES = {
    'gt':      ['nose', 'front', 'front', 'front', 'hood', 'ws', 'ws2', 'roof', 'rw', 'rw2', 'deck', 'deck', 'tail'],
    'super':   ['nose', 'front', 'front', 'front', 'hood', 'ws', 'ws2', 'roof', 'rw', 'deck', 'deck', 'deck', 'tail'],
    'touring': ['nose', 'front', 'front', 'front', 'hood', 'ws', 'ws2', 'roof', 'rw', 'rw2', 'deck', 'deck', 'tail'],
}
REGION = ['Paint', 'Glass', 'Trim']

def region_for(role, hs):
    # hs: which band of the cross-section (0 = underside ... 8 = roof centre).
    if hs <= 1: return 2
    if role in ('ws',): return 1 if hs >= 7 else 0          # windscreen (the pillar is band 6 here)
    if role == 'ws2': return 1 if hs >= 6 else 0            # wraps round into the side windows, like a canopy
    if role == 'roof': return 1 if hs == 6 else 0           # side windows under the roof rail
    if role == 'rw': return 1 if hs >= 6 else 0             # rear screen and quarter window
    if role == 'rw2': return 1 if hs >= 7 else 0
    return 0

def build_body(style, M):
    stations = STYLES[style]
    roles = ROLES[style]
    me = bpy.data.meshes.new(f'Body_{style}')
    bm = bmesh.new()
    reg = bm.faces.layers.int.new('region')
    crease = bm.edges.layers.float.new('crease_edge')
    rings = [[bm.verts.new(p) for p in ring(s)] for s in stations]
    n = len(rings[0])
    def h_of(r):  # ring index -> band height index (0 bottom centre .. 9 top centre)
        return 9 - r if r <= 9 else r - 9
    for si, (a, b) in enumerate(zip(rings, rings[1:])):
        for k in range(n):
            f = bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
            hs = min(h_of(k), h_of((k + 1) % n))
            f[reg] = region_for(roles[si], hs)
    for cap in (list(reversed(rings[0])), rings[-1]):
        f = bm.faces.new(cap); f[reg] = 0
    bm.edges.ensure_lookup_table()
    # Crisp character lines: the shoulder/belt, the sills and the roof rails.
    for a, b in zip(rings, rings[1:]):
        for k in range(n):
            h = h_of(k)
            e = bm.edges.get((a[k], b[k]))
            if e is not None and h in (2, 5, 8): e[crease] = {5: 0.75, 2: 0.5, 8: 0.35}[h]
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(f'Body_{style}', me)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    sub = ob.modifiers.new('sub', 'SUBSURF')
    sub.levels = sub.render_levels = 2
    bpy.ops.object.modifier_apply(modifier='sub')
    # Wheel arches: cut a cylinder at each wheel, from the side of the car inwards.
    fx, rx = WHEELS[style]
    for wx in (fx, rx):
        for side in (1, -1):
            bpy.ops.mesh.primitive_cylinder_add(radius=WHEEL_R + 0.06, depth=0.7, vertices=48, location=(wx, side * 0.98, WHEEL_R), rotation=(math.pi / 2, 0, 0))
            cut = bpy.context.active_object
            bo = ob.modifiers.new('arch', 'BOOLEAN')
            bo.object = cut; bo.operation = 'DIFFERENCE'; bo.solver = 'EXACT'
            bpy.context.view_layer.objects.active = ob
            bpy.ops.object.modifier_apply(modifier='arch')
            bpy.data.objects.remove(cut)
    ob.data.materials.clear()
    for nm in REGION: ob.data.materials.append(M[nm])
    attr = ob.data.attributes['region'].data
    for f in ob.data.polygons:
        f.material_index = max(0, min(2, attr[f.index].value))
        f.use_smooth = True
    return ob

def box(name, size, loc, mat_, rot=(0, 0, 0), bevel=0.01, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        bv = o.modifiers.new('bv', 'BEVEL'); bv.width = bevel; bv.segments = 2
        bpy.ops.object.modifier_apply(modifier='bv')
    o.data.materials.append(mat_)
    for f in o.data.polygons: f.use_smooth = True
    return o

def details(style, M, body):
    st = STYLES[style]
    parts = []
    front, rear = st[0][0], st[-1][0]
    gfront = GLASS[style][0]
    # Mirrors on stalks at the base of the A-pillar.
    for s in (1, -1):
        zb = [x for x in st if x[0] <= gfront + 0.05][0][2]
        m = box('mirror', (0.16, 0.12, 0.09), (gfront - 0.12, s * 1.03, zb + 0.13), M['Paint'], bevel=0.03)
        parts.append(m)
        parts.append(box('mirrorglass', (0.01, 0.10, 0.07), (gfront - 0.205, s * 1.03, zb + 0.13), M['Chrome'], bevel=0))
    # Headlights: smooth lenses set into the front corners.
    zbF = st[1][2]
    for s_ in (1, -1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=1, location=(front - 0.2, s_ * 0.6, zbF - 0.07))
        o = bpy.context.active_object
        o.scale = (0.25, 0.19, 0.045); o.rotation_euler = (0, 0.18, s_ * 0.45)
        bpy.ops.object.transform_apply(scale=True, rotation=True)
        o.data.materials.append(M['HeadLight']); parts.append(o)
    # Grille and side intakes in the nose.
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=12, radius=1, location=(front - 0.1, 0, st[0][1] + 0.13))
    o = bpy.context.active_object; o.scale = (0.12, 0.5, 0.1)
    bpy.ops.object.transform_apply(scale=True); o.data.materials.append(M['Grille']); parts.append(o)
    for s_ in (1, -1):
        parts.append(box('intake', (0.1, 0.26, 0.12), (front - 0.16, s_ * 0.66, st[1][1] + 0.12), M['Grille'], rot=(0, 0, s_ * 0.5), bevel=0.03))
    # Tail lights: a slim bar across the back with bigger units at the corners.
    zbR = st[-2][2]
    parts.append(box('lightbar', (0.04, 1.2, 0.035), (rear + 0.12, 0, zbR - 0.02), M['TailLight'], bevel=0.01))
    for s_ in (1, -1):
        parts.append(box('tail', (0.08, 0.34, 0.07), (rear + 0.14, s_ * 0.6, zbR - 0.03), M['TailLight'], rot=(0, 0, -s_ * 0.35), bevel=0.02))
    # Wheel-well liners so you can't see into the body through the arches.
    for wx in WHEELS[style]:
        for s_ in (1, -1):
            bpy.ops.mesh.primitive_cylinder_add(radius=WHEEL_R + 0.065, depth=0.36, vertices=40, location=(wx, s_ * 0.8, WHEEL_R), rotation=(math.pi / 2, 0, 0), end_fill_type='NOTHING')
            o = bpy.context.active_object
            bm = bmesh.new(); bm.from_mesh(o.data)
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if (o.matrix_world @ v.co).z < WHEEL_R + 0.02], context='VERTS')
            bm.to_mesh(o.data); bm.free()
            o.data.materials.append(M['Trim']); parts.append(o)
    # Front splitter and rear diffuser with fins.
    parts.append(box('splitter', (0.35, 1.7, 0.03), (front - 0.15, 0, st[0][1] - 0.04), M['Carbon'], bevel=0.008))
    parts.append(box('diffuser', (0.45, 1.5, 0.05), (rear + 0.25, 0, st[-1][1] - 0.06), M['Carbon'], bevel=0.008))
    for k in range(-3, 4):
        parts.append(box('fin', (0.4, 0.015, 0.12), (rear + 0.25, k * 0.2, st[-1][1]), M['Carbon'], bevel=0))
    # Exhaust tips.
    for s in (1, -1):
        bpy.ops.mesh.primitive_cylinder_add(radius=0.055, depth=0.18, vertices=24, location=(rear + 0.04, s * 0.45, st[-1][1] + 0.02), rotation=(0, math.pi / 2, 0))
        e = bpy.context.active_object; e.data.materials.append(M['Chrome']); parts.append(e)
    # Rear wing (not on the touring car): an aerofoil on two posts.
    if style != 'touring':
        deck = [x for x in st if x[0] <= -1.85][0][3]
        prof = [(0.0, 0.0), (0.09, 0.035), (0.22, 0.04), (0.34, 0.02), (0.36, 0.0), (0.2, -0.008)]
        me = bpy.data.meshes.new('wing'); bm = bmesh.new()
        L, R = [], []
        for (px, pz) in prof:
            L.append(bm.verts.new((rear + 0.42 - px, 0.82, deck + 0.24 + pz - px * 0.12)))
            R.append(bm.verts.new((rear + 0.42 - px, -0.82, deck + 0.24 + pz - px * 0.12)))
        for i in range(len(prof)):
            j = (i + 1) % len(prof)
            bm.faces.new((L[i], L[j], R[j], R[i]))
        bm.faces.new(L); bm.faces.new(list(reversed(R)))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me); bm.free()
        w = bpy.data.objects.new('wing', me); bpy.context.collection.objects.link(w)
        w.data.materials.append(M['Carbon']); parts.append(w)
        for s in (1, -1):
            parts.append(box('post', (0.12, 0.025, 0.24), (rear + 0.30, s * 0.5, deck + 0.12), M['Carbon'], bevel=0.005))
            parts.append(box('endplate', (0.42, 0.012, 0.16), (rear + 0.25, s * 0.83, deck + 0.24), M['Carbon'], bevel=0.004))
    # Join everything into the body.
    for p in parts: p.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    return body

def build_wheel(M):
    # Tyre: a lathe of the tyre's cross-section around the axle (y axis).
    R, W = WHEEL_R, 0.255
    prof = [(0.235, -W / 2), (0.30, -W / 2 - 0.004), (R - 0.012, -W / 2 + 0.01), (R, -W / 2 + 0.035), (R, W / 2 - 0.035), (R - 0.012, W / 2 - 0.01), (0.30, W / 2 + 0.004), (0.235, W / 2)]
    me = bpy.data.meshes.new('tyre'); bm = bmesh.new()
    seg = 40
    rings = []
    for k in range(seg):
        a = 2 * math.pi * k / seg
        rings.append([bm.verts.new((r * math.cos(a), y, r * math.sin(a))) for (r, y) in prof])
    for k in range(seg):
        a, b = rings[k], rings[(k + 1) % seg]
        for i in range(len(prof) - 1):
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    tyre = bpy.data.objects.new('Wheel', me); bpy.context.collection.objects.link(tyre)
    rubber = mat('Rubber', srgb('#1b1b1e'), rough=0.85)
    rim_m = mat('Rim', srgb('#b8bec8'), metal=1.0, rough=0.22)
    disc_m = mat('Disc', srgb('#6c6f76'), metal=0.9, rough=0.45)
    cal_m = mat('Caliper', srgb('#d4202a'), metal=0.2, rough=0.35, coat=0.6)
    tyre.data.materials.append(rubber)
    for f in tyre.data.polygons: f.use_smooth = True
    parts = []
    # Rim barrel and lip.
    bpy.ops.mesh.primitive_cylinder_add(radius=0.238, depth=0.24, vertices=40, location=(0, 0, 0), rotation=(math.pi / 2, 0, 0), end_fill_type='NOTHING')
    o = bpy.context.active_object; o.data.materials.append(rim_m); parts.append(o)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.236, minor_radius=0.012, location=(0, -0.12, 0), rotation=(math.pi / 2, 0, 0), major_segments=40, minor_segments=8)
    o = bpy.context.active_object; o.data.materials.append(rim_m); parts.append(o)
    # Ten spokes in five pairs, slightly dished.
    for k in range(10):
        a = 2 * math.pi * (k // 2) / 5 + (0.12 if k % 2 else -0.12)
        o = box('spoke', (0.19, 0.03, 0.034), (math.cos(a) * 0.125, -0.095, math.sin(a) * 0.125), rim_m, rot=(0, -a, 0), bevel=0.008)
        parts.append(o)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.06, depth=0.06, vertices=24, location=(0, -0.1, 0), rotation=(math.pi / 2, 0, 0))
    o = bpy.context.active_object; o.data.materials.append(rim_m); parts.append(o)
    # Brake disc and caliper behind the spokes.
    bpy.ops.mesh.primitive_cylinder_add(radius=0.19, depth=0.03, vertices=40, location=(0, 0.02, 0), rotation=(math.pi / 2, 0, 0))
    o = bpy.context.active_object; o.data.materials.append(disc_m); parts.append(o)
    parts.append(box('caliper', (0.11, 0.07, 0.16), (0.12, -0.02, 0.1), cal_m, rot=(0, -0.6, 0), bevel=0.02))
    for p in parts:
        for f in p.data.polygons: f.use_smooth = True
        p.select_set(True)
    tyre.select_set(True)
    bpy.context.view_layer.objects.active = tyre
    bpy.ops.object.join()
    return tyre

def export(objs, path):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True)

def preview(body, wheel, style, path):
    # Four wheels, a ground plane, a camera, and the sky for light; a quick Cycles render.
    fx, rx = WHEELS[style]
    ws = []
    for wx in (fx, rx):
        for s in (1, -1):
            w = wheel.copy(); w.data = wheel.data
            bpy.context.collection.objects.link(w)
            w.location = (wx, s * 0.84, WHEEL_R)
            w.rotation_euler = (0, 0, 0 if s < 0 else math.pi)
            ws.append(w)
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
    gnd = bpy.context.active_object
    gnd.data.materials.append(mat('Ground', srgb('#3a3c42'), rough=0.7))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    bpy.context.collection.objects.link(cam)
    cam.location = (5.4, -4.4, 1.6)
    d = Vector((0.2, 0, 0.55)) - cam.location
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = 50
    bpy.context.scene.camera = cam
    world = bpy.data.worlds.new('w'); bpy.context.scene.world = world; world.use_nodes = True
    if HDRI:
        env = world.node_tree.nodes.new('ShaderNodeTexEnvironment')
        env.image = bpy.data.images.load(HDRI)
        world.node_tree.links.new(env.outputs['Color'], world.node_tree.nodes['Background'].inputs['Color'])
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.5; sun.rotation_euler = (0.7, 0.2, 0.9)
    bpy.context.collection.objects.link(sun)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 960, 540
    sc.render.filepath = path
    sc.view_settings.view_transform = 'AgX'
    bpy.ops.render.render(write_still=True)
    for o in ws + [gnd, cam, sun]: bpy.data.objects.remove(o)

for style in ['gt', 'super', 'touring']:
    reset()
    M = materials()
    body = build_body(style, M)
    body = details(style, M, body)
    body.name = 'Body'
    export([body], f'{OUT}/car-{style}.glb')
    if style == 'gt':
        wheel = build_wheel(M)
        export([wheel], f'{OUT}/wheel.glb')
    if RENDER:
        wheel = build_wheel(M)
        preview(body, wheel, style, f'{OUT}/preview-{style}.png')
    print('built', style, len(body.data.polygons), 'faces')
