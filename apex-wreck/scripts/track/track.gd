class_name Track
extends Node3D
## A circuit built in code from a closed spline: road with a rubbered racing
## line, red/white curbs on the bends, concrete run-off, barriers (all solid),
## plus scenery. Also answers "how far round the lap is this point?" for the
## race, the AI and respawns.

const WIDTH := 14.0          ## road width (m)
const RUNOFF := 6.0          ## concrete beyond the road edge before the barrier
const BARRIER_H := 1.3
const STEP := 2.0            ## distance between samples (m)

var track_name := "Harbour Run"
var curve := Curve3D.new()
var length := 0.0
var samples: Array[Dictionary] = []   ## {p, t, r, k, d}

## Harbour Run, anticlockwise from the quay straight: (x, z, height).
const HARBOUR := [
	Vector3(-200, 0.0, -120), Vector3(0, 0.0, -126), Vector3(200, 0.0, -120), Vector3(262, 0.0, -92),
	Vector3(282, 0.0, -30), Vector3(268, 0.0, 30), Vector3(220, 0.0, 70), Vector3(160, 0.0, 66),
	Vector3(112, 0.0, 40), Vector3(66, 0.0, 50), Vector3(36, 0.0, 88), Vector3(-20, 0.0, 112),
	Vector3(-90, 0.0, 110), Vector3(-140, 0.0, 85), Vector3(-155, 0.0, 40), Vector3(-172, 0.0, 0),
	Vector3(-222, 0.0, -30), Vector3(-264, 0.0, -72), Vector3(-256, 0.0, -110),
]

func build(points: Array = HARBOUR) -> void:
	_make_curve(points)
	_sample()
	_build_surface()
	_build_barriers()
	_build_start()
	_build_harbour()

# ---------- geometry ----------
func _make_curve(points: Array) -> void:
	var n := points.size()
	for i in n + 1:
		var p: Vector3 = points[i % n]
		var prev: Vector3 = points[(i - 1 + n) % n]
		var next: Vector3 = points[(i + 1) % n]
		var h := (next - prev) / 6.0   # Catmull-Rom as Bezier handles
		curve.add_point(Vector3(p.x, p.y, p.z), -h, h)
	curve.bake_interval = 1.0
	length = curve.get_baked_length()

func _sample() -> void:
	var n := int(length / STEP)
	for i in n:
		var d := float(i) / n * length
		var p := curve.sample_baked(d, true)
		var a := curve.sample_baked(fposmod(d - 2.0, length), true)
		var b := curve.sample_baked(fposmod(d + 2.0, length), true)
		var t := (b - a).normalized()
		var flat := Vector3(t.x, 0, t.z).normalized()
		var r := flat.cross(Vector3.UP).normalized()
		samples.append({"p": p, "t": t, "r": r, "k": 0.0, "d": d})
	for i in n:
		var a: Vector3 = samples[(i - 3 + n) % n].t
		var b: Vector3 = samples[(i + 3) % n].t
		var turn := atan2(a.cross(b).y, a.dot(b))
		samples[i].k = turn / (6.0 * STEP)   # + = turning left

func sample_count() -> int:
	return samples.size()

## Curvature (1/m, + = left) at distance `d` round the lap.
func curv_at(d: float) -> float:
	var n := samples.size()
	return float(samples[int(fposmod(d, length) / length * n) % n].k)

## Sideways distance (m, + = right) of `pos` from the centre line at distance `d`.
func lateral_of(pos: Vector3, d: float) -> float:
	var s: Dictionary = samples[int(fposmod(d, length) / length * samples.size()) % samples.size()]
	return (to_local(pos) - (s.p as Vector3)).dot(s.r as Vector3)

## Distance round the lap of the point nearest to `pos`.
func offset_of(pos: Vector3) -> float:
	return curve.get_closest_offset(to_local(pos))

## A transform on the track at distance `d`, `lat` metres to the right, facing along the track.
func xf_at(d: float, lat := 0.0) -> Transform3D:
	d = fposmod(d, length)
	var p := curve.sample_baked(d, true)
	var b := curve.sample_baked(fposmod(d + 2.0, length), true)
	var t := (b - p)
	t.y = 0.0
	t = t.normalized()
	var r := t.cross(Vector3.UP).normalized()
	var basis := Basis(r, Vector3.UP, -t)
	return Transform3D(basis, to_global(p + r * lat + Vector3.UP * 0.6))

func _mat(color: Color, rough := 0.8, metal := 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = rough
	m.metallic = metal
	return m

func _vc_mat(tex_path := "", rough := 0.85) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.vertex_color_use_as_albedo = true
	m.roughness = rough
	if tex_path != "" and ResourceLoader.exists(tex_path):
		m.albedo_texture = load(tex_path)
		var nrm := tex_path.replace("-albedo", "-normal")
		if ResourceLoader.exists(nrm):
			m.normal_enabled = true
			m.normal_texture = load(nrm)
			m.normal_scale = 0.6
		m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	return m

## Road, curbs, lines and run-off in one mesh (one draw), with matching collision.
func _build_surface() -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var n := samples.size()
	var w := WIDTH / 2.0
	var asphalt := Color(0.15, 0.155, 0.17)
	var runoff := Color(0.62, 0.6, 0.56)
	var red := Color(0.8, 0.1, 0.1)
	var white := Color(0.93, 0.93, 0.93)
	var along := 0.0
	for i in n:
		var a: Dictionary = samples[i]
		var b: Dictionary = samples[(i + 1) % n]
		var u0 := along / 6.0
		var u1 := (along + STEP) / 6.0
		along += STEP
		var bend := absf(a.k) > 1.0 / 90.0
		var cw := 1.6 if bend else 0.8   # curbs widen in the bends
		var stripe := red if (i / 2) % 2 == 0 else white
		# Across: run-off | curb | road | curb | run-off
		var cuts := [-w - RUNOFF, -w - cw, -w, w, w + cw, w + RUNOFF]
		for c in cuts.size() - 1:
			var l0: float = cuts[c]
			var l1: float = cuts[c + 1]
			var col := asphalt
			var lift := 0.0
			if c == 0 or c == 4:
				col = runoff
			elif c == 1 or c == 3:
				col = stripe
				lift = 0.03 if bend else 0.0
			_quad(st, a.p + a.r * l0, b.p + b.r * l0, b.p + b.r * l1, a.p + a.r * l1, col, lift, Vector2(u0, (l0 + w) / 6.0), Vector2(u1, (l1 + w) / 6.0))
		# White edge lines and a dashed centre line.
		var lines := [[-w + 0.3, -w + 0.55], [w - 0.55, w - 0.3]]
		if (i / 2) % 3 == 0:
			lines.append([-0.12, 0.12])
		for ln in lines:
			var l0: float = ln[0]
			var l1: float = ln[1]
			_quad(st, a.p + a.r * l0, b.p + b.r * l0, b.p + b.r * l1, a.p + a.r * l1, white, 0.008, Vector2(u0, 0.5), Vector2(u1, 0.52))
	st.generate_normals()
	var mesh := st.commit()
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	var mat := _vc_mat("res://assets/tex/asphalt-albedo.jpg", 0.75)
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	mi.material_override = mat
	add_child(mi)
	var body := StaticBody3D.new()
	body.collision_layer = 1
	var cs := CollisionShape3D.new()
	var shape := ConcavePolygonShape3D.new()
	shape.backface_collision = true
	shape.set_faces(mesh.get_faces())
	cs.shape = shape
	body.add_child(cs)
	add_child(body)

func _quad(st: SurfaceTool, a: Vector3, b: Vector3, c: Vector3, d: Vector3, col: Color, lift: float, uv0: Vector2, uv1: Vector2) -> void:
	var up := Vector3.UP * (0.02 + lift)
	var verts := [a + up, b + up, c + up, a + up, c + up, d + up]
	var uvs := [uv0, Vector2(uv1.x, uv0.y), uv1, uv0, uv1, Vector2(uv0.x, uv1.y)]
	# Winding so the faces point up.
	var order := [0, 2, 1, 3, 5, 4]
	for k in order:
		st.set_color(col)
		st.set_uv(uvs[k])
		st.add_vertex(verts[k])

## Concrete barrier blocks both sides: white with a blue band, dark foot,
## a slight lean back on the road face, flat-shaded. Solid (layer 4: car
## bodies hit them; wheel rays ignore them so cars can't climb them).
func _build_barriers() -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.set_smooth_group(0xFFFFFFFF)
	var n := samples.size()
	var off := WIDTH / 2.0 + RUNOFF
	var foot := Color(0.22, 0.22, 0.24)
	var blue := Color(0.1, 0.38, 0.85)
	# Road face bands: (height from, height to, colour). Shade alternates per block.
	var bands := [[0.0, 0.14, foot], [0.14, 0.56, Color.WHITE], [0.56, 0.74, blue], [0.74, BARRIER_H, Color.WHITE]]
	for side: float in [-1.0, 1.0]:
		var line: Array[Vector3] = []
		var prev_ok := Vector3.INF
		for i in n + 1:
			var s: Dictionary = samples[i % n]
			var q: Vector3 = s.p + s.r * side * off
			# Skip points that fold back on the inside of tight bends.
			if prev_ok != Vector3.INF and (q - prev_ok).dot(s.t) <= 0.05:
				continue
			line.append(q)
			prev_ok = q
		for k in line.size() - 1:
			var a := line[k]
			var b := line[k + 1]
			var dir := (b - a)
			dir.y = 0
			var nrm := dir.normalized().cross(Vector3.UP) * -side  # points toward the road
			var shade := 0.93 if (k / 2) % 2 == 0 else 0.85
			var lean := -nrm * 0.12   # top sits a little back
			for band in bands:
				var h0: float = band[0]
				var h1: float = band[1]
				var col: Color = band[2]
				if col == Color.WHITE:
					col = Color(shade, shade, shade * 0.98)
				var o0 := Vector3.UP * h0 + lean * (h0 / BARRIER_H)
				var o1 := Vector3.UP * h1 + lean * (h1 / BARRIER_H)
				_face(st, a + o0, b + o0, b + o1, a + o1, nrm, col)
			var top := Vector3.UP * BARRIER_H + lean
			var back := -nrm * 0.6
			_face(st, a + top, b + top, b + top + back, a + top + back, Vector3.UP, Color(0.8, 0.8, 0.78))
			_face(st, a + back, b + back, b + top + back, a + top + back, -nrm, Color(0.7, 0.69, 0.66))
	st.generate_normals()
	var mesh := st.commit()
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	var mat := _vc_mat("res://assets/tex/concrete-albedo.jpg", 0.8)
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	mi.material_override = mat
	add_child(mi)
	var body := StaticBody3D.new()
	body.collision_layer = 4
	var cs := CollisionShape3D.new()
	var shape := ConcavePolygonShape3D.new()
	shape.backface_collision = true
	shape.set_faces(mesh.get_faces())
	cs.shape = shape
	body.add_child(cs)
	add_child(body)

## A quad a-b-c-d wound so its front faces `facing`.
func _face(st: SurfaceTool, a: Vector3, b: Vector3, c: Vector3, d: Vector3, facing: Vector3, col: Color) -> void:
	var tri := [a, b, c, a, c, d]
	if (b - a).cross(c - a).dot(facing) > 0.0:
		tri = [a, c, b, a, d, c]   # Godot's front faces are clockwise
	for v in tri:
		st.set_color(col)
		st.set_uv(Vector2((v as Vector3).x + (v as Vector3).z, (v as Vector3).y) / 3.0)
		st.add_vertex(v)

func _build_start() -> void:
	# Chequered line and a gantry over it.
	var xf := xf_at(0.0)
	var root := Node3D.new()
	add_child(root)
	root.global_transform = xf
	root.position.y -= 0.6
	for row in 2:
		for c in 10:
			var tile := MeshInstance3D.new()
			var pm := PlaneMesh.new(); pm.size = Vector2(WIDTH / 10.0, WIDTH / 10.0)
			tile.mesh = pm
			tile.material_override = _mat(Color(0.05, 0.05, 0.05) if (row + c) % 2 else Color(0.95, 0.95, 0.95), 0.6)
			tile.position = Vector3(-WIDTH / 2.0 + (c + 0.5) * WIDTH / 10.0, 0.05, (row - 0.5) * WIDTH / 10.0)
			root.add_child(tile)
	var steel := _mat(Color(0.18, 0.19, 0.22), 0.5, 0.6)
	for s: float in [-1.0, 1.0]:
		var post := MeshInstance3D.new(); var bm := BoxMesh.new(); bm.size = Vector3(0.6, 8.0, 0.6)
		post.mesh = bm; post.material_override = steel; post.position = Vector3(s * (WIDTH / 2.0 + 2.5), 4.0, 0)
		root.add_child(post)
	var beam := MeshInstance3D.new(); var bb := BoxMesh.new(); bb.size = Vector3(WIDTH + 6.0, 1.4, 1.0)
	beam.mesh = bb; beam.material_override = _mat(Color(0.96, 0.75, 0.05), 0.5); beam.position = Vector3(0, 8.0, 0)
	root.add_child(beam)

## Grid slots behind the line, two by two.
func grid_xf(slot: int) -> Transform3D:
	var back := 10.0 + float(slot / 2) * 9.0 + (slot % 2) * 3.0
	var lat := (-3.2 if slot % 2 == 0 else 3.2)
	return xf_at(-back, lat)

## Distance from a point to the nearest sample (cheap scan) — for keeping props clear.
func _clear_of_track(p: Vector3, margin: float) -> bool:
	for s in samples:
		if Vector2(s.p.x - p.x, s.p.z - p.z).length() < WIDTH / 2.0 + RUNOFF + margin:
			return false
	return true

# ---------- the harbour ----------
func _build_harbour() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 7
	# The quay: a big slab of concrete, solid, and the sea beyond its south edge.
	var quay := MeshInstance3D.new(); var qm := BoxMesh.new(); qm.size = Vector3(760, 2.0, 420)
	quay.mesh = qm; quay.position = Vector3(10, -1.12, 0); quay.material_override = _tri_mat("res://assets/tex/concrete-albedo.jpg", Color(0.6, 0.58, 0.55), 0.12)
	add_child(quay)
	var qb := StaticBody3D.new(); var qs := CollisionShape3D.new(); var qbox := BoxShape3D.new(); qbox.size = qm.size
	qs.shape = qbox; qb.add_child(qs); qb.position = quay.position; add_child(qb)
	var sea := MeshInstance3D.new(); var sm := PlaneMesh.new(); sm.size = Vector2(4000, 4000)
	sea.mesh = sm; sea.position = Vector3(0, -2.2, -2200 + -210 + 2000)
	var sea_mat := ShaderMaterial.new()
	sea_mat.shader = load("res://shaders/water.gdshader")
	sea.material_override = sea_mat
	add_child(sea)
	# Shipping containers in yards between the track sections (one draw per colour).
	var colours := [Color("c8102e"), Color("1f6fe0"), Color("f28c18"), Color("2c9c5a"), Color("e6e6e6"), Color("7a3fb8"), Color("c9a227"), Color("1d8a8a")]
	var per_colour: Array = []
	for c in colours.size(): per_colour.append([])
	var yards := [Rect2(-120, -95, 220, 50), Rect2(-60, -20, 200, 70), Rect2(140, -60, 90, 80), Rect2(-230, 10, 50, 60)]
	for y in yards:
		var r: Rect2 = y
		var x := r.position.x
		while x < r.end.x:
			var z := r.position.y
			while z < r.end.y:
				var p := Vector3(x, 0, z)
				if _clear_of_track(p, 6.0):
					var h := rng.randi_range(1, 4)
					for lvl in h:
						var xf := Transform3D(Basis.IDENTITY.rotated(Vector3.UP, (rng.randf() - 0.5) * 0.04), Vector3(x, 1.3 + lvl * 2.6, z))
						per_colour[rng.randi() % colours.size()].append(xf)
				z += 3.0
			x += 6.6
	var cont := BoxMesh.new(); cont.size = Vector3(6.1, 2.6, 2.44)
	for c in colours.size():
		var list: Array = per_colour[c]
		if list.is_empty(): continue
		var mm := MultiMesh.new(); mm.transform_format = MultiMesh.TRANSFORM_3D; mm.mesh = cont; mm.instance_count = list.size()
		for k in list.size(): mm.set_instance_transform(k, list[k])
		var mmi := MultiMeshInstance3D.new(); mmi.multimesh = mm
		var cm := _mat(colours[c], 0.6, 0.25)
		cm.normal_enabled = true
		cm.normal_texture = _rib_normal()
		cm.uv1_triplanar = true
		cm.uv1_scale = Vector3(1.6, 1.6, 1.6)
		mmi.material_override = cm
		add_child(mmi)
	# Gantry cranes along the quay edge.
	var crane_mat := _mat(Color("e7a51a"), 0.5, 0.3)
	for cx in [-150.0, -30.0, 90.0, 210.0]:
		var crane := Node3D.new(); crane.position = Vector3(cx, 0, -195); add_child(crane)
		for dx in [-6.0, 6.0]:
			for dz in [-6.0, 6.0]:
				_box(crane, Vector3(0.9, 32, 0.9), Vector3(dx, 16, dz), crane_mat)
		_box(crane, Vector3(2.0, 2.2, 80), Vector3(-6, 33, -18), crane_mat)
		_box(crane, Vector3(2.0, 2.2, 80), Vector3(6, 33, -18), crane_mat)
		_box(crane, Vector3(14, 0.6, 0.6), Vector3(0, 33, 10), crane_mat)
		_box(crane, Vector3(14, 0.6, 0.6), Vector3(0, 33, -40), crane_mat)
		_box(crane, Vector3(4, 3.5, 4), Vector3(0, 30, -10), _mat(Color(0.95, 0.95, 0.95), 0.4))
	# Warehouses inland.
	var wall := _mat(Color(0.86, 0.82, 0.74), 0.85)
	var door_mat := _mat(Color(0.32, 0.34, 0.37), 0.5, 0.5)
	door_mat.normal_enabled = true; door_mat.normal_texture = _rib_normal(); door_mat.uv1_triplanar = true
	door_mat.uv1_scale = Vector3(4, 4, 4)
	door_mat.uv1_triplanar_sharpness = 4.0
	var stripe_mat := _mat(Color(0.1, 0.38, 0.85), 0.5)
	# Quay edge: bollards and a yellow safety line along the water.
	var bollard := _mat(Color(0.12, 0.12, 0.13), 0.5, 0.6)
	var safety := _mat(Color(0.95, 0.75, 0.1), 0.6)
	_box(self, Vector3(760, 0.04, 0.4), Vector3(10, -0.1, -208.5), safety)
	var bx := -360.0
	while bx < 380.0:
		var b := MeshInstance3D.new(); var cyl := CylinderMesh.new(); cyl.top_radius = 0.3; cyl.bottom_radius = 0.38; cyl.height = 0.8
		b.mesh = cyl; b.material_override = bollard; b.position = Vector3(bx, 0.28, -207.5); add_child(b)
		bx += 18.0
	var roof := _mat(Color(0.35, 0.39, 0.45), 0.5, 0.5)
	for wx in [-200.0, -110.0, 0.0, 100.0, 200.0]:
		var pos := Vector3(wx, 0, 162)
		_box(self, Vector3(60, 14, 34), pos + Vector3(0, 7, 0), wall)
		_box(self, Vector3(62, 1.2, 36), pos + Vector3(0, 14.6, 0), roof)
		for dxi in 5:
			var door := _box(self, Vector3(6.5, 6.0, 0.2), pos + Vector3(-22 + dxi * 11.0, 3.0, -17.1), door_mat)
			door.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_box(self, Vector3(60.4, 0.8, 0.3), pos + Vector3(0, 9.5, -17.1), stripe_mat)
	# Floodlight towers.
	var pole := _mat(Color(0.35, 0.37, 0.42), 0.4, 0.6)
	var lampm := _mat(Color(1, 0.95, 0.85), 0.3)
	lampm.emission_enabled = true; lampm.emission = Color(1.0, 0.9, 0.7); lampm.emission_energy_multiplier = 3.0
	var i := 0
	for s in samples:
		i += 1
		if i % 45 != 0: continue
		var p: Vector3 = s.p + s.r * (WIDTH / 2.0 + RUNOFF + 4.0) * (1.0 if (i / 45) % 2 == 0 else -1.0)
		_box(self, Vector3(0.5, 20, 0.5), Vector3(p.x, 10, p.z), pole)
		_box(self, Vector3(3.2, 0.8, 1.2), Vector3(p.x, 20.2, p.z), lampm)

## Concrete-like material projected from above and the sides (no UVs needed).
func _tri_mat(tex: String, tint: Color, scale: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = tint
	m.roughness = 0.9
	if ResourceLoader.exists(tex):
		m.albedo_texture = load(tex)
		var nrm := tex.replace("-albedo", "-normal")
		if ResourceLoader.exists(nrm):
			m.normal_enabled = true
			m.normal_texture = load(nrm)
	m.uv1_triplanar = true
	m.uv1_scale = Vector3.ONE * scale
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	return m

static var _ribs: ImageTexture
## Normal map of corrugated steel ribs (container walls, roller doors).
static func _rib_normal() -> ImageTexture:
	if _ribs:
		return _ribs
	var img := Image.create(64, 4, true, Image.FORMAT_RGB8)
	for x in 64:
		# Trapezoid ribs: flat, slope up, flat, slope down.
		var ph := float(x) / 64.0
		var slope := 0.0
		if ph < 0.15: slope = 0.7
		elif ph < 0.5: slope = 0.0
		elif ph < 0.65: slope = -0.7
		var n := Vector3(slope, 0.0, 1.0).normalized()
		for y in 4:
			img.set_pixel(x, y, Color(n.x * 0.5 + 0.5, n.y * 0.5 + 0.5, n.z * 0.5 + 0.5))
	img.generate_mipmaps()
	_ribs = ImageTexture.create_from_image(img)
	return _ribs

func _box(parent: Node3D, size: Vector3, pos: Vector3, m: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new(); bm.size = size
	mi.mesh = bm; mi.material_override = m; mi.position = pos
	parent.add_child(mi)
	return mi
