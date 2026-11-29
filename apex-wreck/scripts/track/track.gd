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
	_props = SurfaceTool.new(); _props.begin(Mesh.PRIMITIVE_TRIANGLES)
	_glow = SurfaceTool.new(); _glow.begin(Mesh.PRIMITIVE_TRIANGLES)
	_make_curve(points)
	_sample()
	_build_surface()
	_build_barriers()
	_build_start()
	_build_harbour()
	_props_commit()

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

## Distance round the lap for `pos`, starting from where the car was last
## tick (`hint`): checks ~20 nearby samples instead of the whole curve.
## Falls back to the full search after a teleport (respawn) or without a hint.
func locate(pos: Vector3, hint: float) -> float:
	var n := samples.size()
	if hint < 0.0:
		return offset_of(pos)
	var i0 := int(fposmod(hint, length) / length * n)
	var best := INF
	var bi := i0
	for k in range(-6, 15):
		var i := (i0 + k + n) % n
		var p: Vector3 = samples[i].p
		var dd := Vector2(p.x - pos.x, p.z - pos.z).length_squared()
		if dd < best:
			best = dd
			bi = i
	if best > 900.0:
		return offset_of(pos)
	var s: Dictionary = samples[bi]
	var along := (to_local(pos) - (s.p as Vector3)).dot(s.t as Vector3)
	return fposmod(float(s.d) + along, length)

## Distance round the lap of the point nearest to `pos` (full search).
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
	var runoff := Color(0.42, 0.41, 0.39)
	var red := Color(0.55, 0.015, 0.03)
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
	mi.material_override = ground_mat("res://assets/tex/asphalt-albedo.jpg", Color(1.35, 1.35, 1.35), 0.22, true, 0.8)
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
			var shade := 0.84 if (k / 2) % 2 == 0 else 0.77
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
	var mat := ShaderMaterial.new()
	mat.shader = load("res://shaders/barrier.gdshader")
	mat.set_shader_parameter("albedo_tex", load("res://assets/tex/concrete-albedo.jpg"))
	mat.set_shader_parameter("noise_tex", noise_tex(31, 0.04, 4))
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
	xf.origin.y -= 0.6
	for row in 2:
		for c in 10:
			var col := Color(0.05, 0.05, 0.05) if (row + c) % 2 else Color(0.95, 0.95, 0.95)
			_prop(Vector3(-WIDTH / 2.0 + (c + 0.5) * WIDTH / 10.0, 0.055, (row - 0.5) * WIDTH / 10.0), Vector3(WIDTH / 10.0, 0.01, WIDTH / 10.0), col, xf)
	for s: float in [-1.0, 1.0]:
		_prop(Vector3(s * (WIDTH / 2.0 + 2.5), 4.0, 0), Vector3(0.6, 8.0, 0.6), Color(0.18, 0.19, 0.22), xf)
	_prop(Vector3(0, 8.0, 0), Vector3(WIDTH + 6.0, 1.4, 1.0), Color(0.96, 0.75, 0.05), xf)

## Grid slots behind the line, two by two.
func grid_xf(slot: int) -> Transform3D:
	var back := 10.0 + float(slot / 2) * 9.0 + (slot % 2) * 3.0
	var lat := (-3.2 if slot % 2 == 0 else 3.2)
	return xf_at(-back, lat)

## Distance (m, flat) from a point to the track centre line.
func _track_dist(p: Vector3) -> float:
	var best := INF
	for s in samples:
		best = minf(best, Vector2((s.p as Vector3).x - p.x, (s.p as Vector3).z - p.z).length_squared())
	return sqrt(best)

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
	quay.mesh = qm; quay.position = Vector3(10, -1.12, 0); var quay_mat := ground_mat("res://assets/tex/concrete-albedo.jpg", Color(0.62, 0.6, 0.57), 0.12, false, 0.9)
	quay_mat.set_shader_parameter("stain_strength", 0.1)
	quay.material_override = quay_mat
	add_child(quay)
	var qb := StaticBody3D.new(); var qs := CollisionShape3D.new(); var qbox := BoxShape3D.new(); qbox.size = qm.size
	qs.shape = qbox; qb.add_child(qs); qb.position = quay.position; add_child(qb)
	var sea := MeshInstance3D.new(); var sm := PlaneMesh.new(); sm.size = Vector2(4000, 4000)
	sea.mesh = sm; sea.position = Vector3(0, -2.2, -2200 + -210 + 2000)
	var sea_mat := ShaderMaterial.new()
	sea_mat.shader = load("res://shaders/water.gdshader")
	sea.material_override = sea_mat
	add_child(sea)
	# Shipping containers in yards between the track sections: one detailed
	# container mesh (frame, corner posts, ribbed sides, door bars), one draw
	# for all of them, each tinted by its instance colour.
	var colours := [Color("c8102e"), Color("1f6fe0"), Color("f28c18"), Color("2c9c5a"), Color("dcdcdc"), Color("7a3fb8"), Color("c9a227"), Color("1d8a8a"), Color("8a2a1a"), Color("2a3a5a")]
	var boxes: Array = []
	var far_boxes: Array = []
	var yards := [Rect2(-120, -95, 220, 50), Rect2(-60, -20, 200, 70), Rect2(140, -60, 90, 80), Rect2(-230, 10, 50, 60)]
	for y in yards:
		var r: Rect2 = y
		var x := r.position.x
		while x < r.end.x:
			var z := r.position.y
			while z < r.end.y:
				var p := Vector3(x, 0, z)
				var dist := _track_dist(p) - (WIDTH / 2.0 + RUNOFF)
				if dist > 6.0:
					var h := rng.randi_range(1, 4)
					for lvl in h:
						var xf := Transform3D(Basis.IDENTITY.rotated(Vector3.UP, (rng.randf() - 0.5) * 0.03), Vector3(x + rng.randf_range(-0.15, 0.15), lvl * 2.6, z))
						var col: Color = colours[rng.randi() % colours.size()]
						# Close to the track: the detailed container. Further back: a plain box (same shader).
						(boxes if dist < 30.0 else far_boxes).append([xf, col.darkened(rng.randf_range(0.0, 0.25))])
				z += 3.0
			x += 6.6
		_yard_lines(r)
	var cm := ShaderMaterial.new()
	cm.shader = load("res://shaders/container.gdshader")
	cm.set_shader_parameter("rib_normal", _rib_normal())
	cm.set_shader_parameter("streak_noise", noise_tex(21, 0.05, 4))
	var plain := SurfaceTool.new(); plain.begin(Mesh.PRIMITIVE_TRIANGLES)
	_st_box(plain, Vector3(0, 1.295, 0), Vector3(6.06, 2.59, 2.44), Color.WHITE)
	for group in [[boxes, _container_mesh(), true], [far_boxes, plain.commit(), false]]:
		var list: Array = group[0]
		var mm := MultiMesh.new(); mm.transform_format = MultiMesh.TRANSFORM_3D; mm.use_colors = true
		mm.mesh = group[1]; mm.instance_count = list.size()
		for k in list.size():
			mm.set_instance_transform(k, list[k][0])
			mm.set_instance_color(k, list[k][1])
		var mmi := MultiMeshInstance3D.new(); mmi.multimesh = mm
		mmi.material_override = cm
		if not group[2]:
			mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF   # far stacks: no shadow pass
		add_child(mmi)
	# Ship-to-shore gantry cranes along the quay edge (one mesh, four copies).
	var crane := _crane_mesh()
	var cmm := MultiMesh.new(); cmm.transform_format = MultiMesh.TRANSFORM_3D; cmm.mesh = crane
	var xs := [-150.0, -30.0, 90.0, 210.0]
	cmm.instance_count = xs.size()
	for i in xs.size():
		cmm.set_instance_transform(i, Transform3D(Basis(), Vector3(xs[i], 0, -195)))
	var cmi := MultiMeshInstance3D.new(); cmi.multimesh = cmm
	var crm := StandardMaterial3D.new(); crm.vertex_color_use_as_albedo = true; crm.roughness = 0.5; crm.metallic = 0.35
	cmi.material_override = crm
	add_child(cmi)
	_build_grandstand()
	_build_banners()
	_build_skids()
	_build_ship()
	_build_skyline()
	# Quay edge: bollards and a yellow safety line along the water.
	_prop(Vector3(10, -0.1, -208.5), Vector3(760, 0.04, 0.4), Color(0.95, 0.75, 0.1))
	var bx := -360.0
	while bx < 380.0:
		_prop(Vector3(bx, 0.28, -207.5), Vector3(0.6, 0.8, 0.6), Color(0.12, 0.12, 0.13))
		bx += 18.0
	# Warehouses inland, with roller doors and a blue stripe.
	for wx in [-200.0, -110.0, 0.0, 100.0, 200.0]:
		var pos := Vector3(wx, 0, 162)
		_prop(pos + Vector3(0, 7, 0), Vector3(60, 14, 34), Color(0.86, 0.82, 0.74))
		_prop(pos + Vector3(0, 14.6, 0), Vector3(62, 1.2, 36), Color(0.35, 0.39, 0.45))
		for dxi in 5:
			_prop(pos + Vector3(-22 + dxi * 11.0, 3.0, -17.1), Vector3(6.5, 6.0, 0.2), Color(0.32, 0.34, 0.37))
		_prop(pos + Vector3(0, 9.5, -17.1), Vector3(60.4, 0.8, 0.3), Color(0.1, 0.38, 0.85))
	# Floodlight towers (lamp heads glow).
	var i := 0
	for s in samples:
		i += 1
		if i % 45 != 0: continue
		var p: Vector3 = s.p + s.r * (WIDTH / 2.0 + RUNOFF + 4.0) * (1.0 if (i / 45) % 2 == 0 else -1.0)
		_prop(Vector3(p.x, 10, p.z), Vector3(0.5, 20, 0.5), Color(0.35, 0.37, 0.42))
		_st_box(_glow, Vector3(p.x, 20.2, p.z), Vector3(3.2, 0.8, 1.2), Color(1, 0.95, 0.85))

## Static scenery is collected into two meshes (plain and glowing) so it
## costs two draws instead of hundreds.
var _props: SurfaceTool
var _glow: SurfaceTool

func _prop(centre: Vector3, size: Vector3, col: Color, xf := Transform3D()) -> void:
	_st_box(_props, xf * centre, size, col, xf.basis)

func _props_commit() -> void:
	var mi := MeshInstance3D.new()
	mi.mesh = _props.commit()
	var m := StandardMaterial3D.new(); m.vertex_color_use_as_albedo = true; m.roughness = 0.75; m.metallic_specular = 0.25
	mi.material_override = m
	add_child(mi)
	var gi := MeshInstance3D.new()
	gi.mesh = _glow.commit()
	var gm := StandardMaterial3D.new(); gm.vertex_color_use_as_albedo = true
	gm.emission_enabled = true; gm.emission = Color(1.0, 0.9, 0.7); gm.emission_energy_multiplier = 3.0
	gi.material_override = gm
	gi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(gi)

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

## Tileable noise made on the device when the race loads: detail with no download.
static var _noise_cache := {}
static func noise_tex(seed_: int, freq: float, octaves := 4, size := 256) -> ImageTexture:
	var key := "%d_%f_%d" % [seed_, freq, octaves]
	if _noise_cache.has(key):
		return _noise_cache[key]
	var n := FastNoiseLite.new()
	n.seed = seed_
	n.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	n.frequency = freq
	n.fractal_octaves = octaves
	var img := n.get_seamless_image(size, size, false, false, 0.2, true)
	img.convert(Image.FORMAT_L8)
	img.generate_mipmaps()
	var t := ImageTexture.create_from_image(img)
	_noise_cache[key] = t
	return t

## The ground shader (two-scale texture, generated stains and patches).
func ground_mat(tex: String, tint: Color, tile: float, vertex_colour: bool, rough := 0.85) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = load("res://shaders/ground.gdshader")
	m.set_shader_parameter("albedo_tex", load(tex))
	m.set_shader_parameter("normal_tex", load(tex.replace("-albedo", "-normal")))
	m.set_shader_parameter("macro_noise", noise_tex(3, 0.012, 3))
	m.set_shader_parameter("stain_noise", noise_tex(9, 0.02, 5))
	m.set_shader_parameter("tint", tint)
	m.set_shader_parameter("tile", tile)
	m.set_shader_parameter("use_vertex_colour", vertex_colour)
	m.set_shader_parameter("roughness_base", rough)
	return m

static var _ribs: ImageTexture
## Normal map of corrugated steel ribs (container walls, roller doors).
static func _rib_normal() -> ImageTexture:
	if _ribs:
		return _ribs
	var img := Image.create_empty(64, 4, true, Image.FORMAT_RGB8)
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

# ---------- mesh helpers (flat-shaded, vertex coloured) ----------
static func _st_box(st: SurfaceTool, c: Vector3, sz: Vector3, col: Color, basis := Basis()) -> void:
	var h := sz / 2.0
	var faces := [
		[Vector3(1, 0, 0), Vector3(0, 1, 0), Vector3(0, 0, 1)], [Vector3(-1, 0, 0), Vector3(0, 1, 0), Vector3(0, 0, -1)],
		[Vector3(0, 1, 0), Vector3(0, 0, 1), Vector3(1, 0, 0)], [Vector3(0, -1, 0), Vector3(0, 0, -1), Vector3(1, 0, 0)],
		[Vector3(0, 0, 1), Vector3(1, 0, 0), Vector3(0, 1, 0)], [Vector3(0, 0, -1), Vector3(-1, 0, 0), Vector3(0, 1, 0)],
	]
	for f in faces:
		var n: Vector3 = f[0]; var u: Vector3 = f[1]; var v: Vector3 = f[2]
		var o := n * h
		var du := u * h; var dv := v * h
		var q := [o - du - dv, o + du - dv, o + du + dv, o - du + dv]
		var nn := (basis * n).normalized()
		for k in [0, 2, 1, 0, 3, 2]:
			st.set_color(col)
			st.set_normal(nn)
			st.add_vertex(c + basis * (q[k] as Vector3))

## A beam (square section `t`) from a to b.
static func _st_beam(st: SurfaceTool, a: Vector3, b: Vector3, t: float, col: Color) -> void:
	var d := b - a
	var len := d.length()
	if len < 0.01:
		return
	var y := d / len
	var x := y.cross(Vector3.FORWARD if absf(y.dot(Vector3.FORWARD)) < 0.9 else Vector3.RIGHT).normalized()
	var z := x.cross(y)
	_st_box(st, (a + b) / 2.0, Vector3(t, len, t), col, Basis(x, y, z))

func _container_mesh() -> ArrayMesh:
	var st := SurfaceTool.new(); st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var body := Color(1, 1, 1)
	var frame := Color(0.42, 0.42, 0.42)
	var L := 6.06; var H := 2.59; var W := 2.44
	_st_box(st, Vector3(0, H / 2.0, 0), Vector3(L - 0.16, H - 0.16, W - 0.12), body)
	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			_st_box(st, Vector3(sx * (L / 2.0 - 0.08), H / 2.0, sz * (W / 2.0 - 0.08)), Vector3(0.16, H, 0.16), frame)   # corner posts
		_st_box(st, Vector3(sx * (L / 2.0 - 0.08), 0.08, 0), Vector3(0.16, 0.16, W), frame)   # end rails
		_st_box(st, Vector3(sx * (L / 2.0 - 0.08), H - 0.08, 0), Vector3(0.16, 0.16, W), frame)
	for sz in [-1.0, 1.0]:
		_st_box(st, Vector3(0, 0.08, sz * (W / 2.0 - 0.08)), Vector3(L, 0.16, 0.16), frame)   # side rails
		_st_box(st, Vector3(0, H - 0.08, sz * (W / 2.0 - 0.08)), Vector3(L, 0.16, 0.16), frame)
	# Door end: locking bars and a seam.
	for bz in [-0.85, -0.35, 0.35, 0.85]:
		_st_box(st, Vector3(L / 2.0 - 0.04, H / 2.0, bz), Vector3(0.06, H - 0.4, 0.05), Color(0.75, 0.75, 0.75))
	_st_box(st, Vector3(L / 2.0 - 0.05, H / 2.0, 0), Vector3(0.05, H - 0.2, 0.03), frame)
	return st.commit()

func _crane_mesh() -> ArrayMesh:
	var st := SurfaceTool.new(); st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var yel := Color("e7a51a")
	var red := Color("c8102e")
	var white := Color(0.92, 0.92, 0.9)
	var leg_h := 34.0
	for dx in [-9.0, 9.0]:
		for dz in [-7.0, 7.0]:
			_st_beam(st, Vector3(dx, 0, dz), Vector3(dx, leg_h, dz), 1.1, yel)
		# Side bracing (X) and portal ties.
		for lvl in [[2.0, 16.0], [16.0, 32.0]]:
			_st_beam(st, Vector3(dx, lvl[0], -7), Vector3(dx, lvl[1], 7), 0.45, yel)
			_st_beam(st, Vector3(dx, lvl[0], 7), Vector3(dx, lvl[1], -7), 0.45, yel)
		_st_beam(st, Vector3(dx, 16, -7), Vector3(dx, 16, 7), 0.7, yel)
		_st_box(st, Vector3(dx, 0.6, 0), Vector3(2.2, 1.2, 17), Color(0.25, 0.25, 0.27))   # wheel bogies
	for dz in [-7.0, 7.0]:
		_st_beam(st, Vector3(-9, leg_h, dz), Vector3(9, leg_h, dz), 1.2, yel)
		_st_beam(st, Vector3(-9, 12, dz), Vector3(9, 12, dz), 0.9, yel)
	# Boom: two chords with a zig-zag truss, out over the water (-z) and back over the quay.
	var z0 := 22.0; var z1 := -62.0
	for dx in [-2.2, 2.2]:
		_st_beam(st, Vector3(dx, leg_h + 1.0, z0), Vector3(dx, leg_h + 1.0, z1), 0.9, yel)
		_st_beam(st, Vector3(dx, leg_h + 4.0, z0 - 4), Vector3(dx, leg_h + 4.0, z1 + 6), 0.6, yel)
		var z := z0 - 4
		var up := true
		while z > z1 + 6:
			_st_beam(st, Vector3(dx, leg_h + (1.0 if up else 4.0), z), Vector3(dx, leg_h + (4.0 if up else 1.0), z - 6.0), 0.35, yel)
			z -= 6.0
			up = not up
	var zz := z0 - 4
	while zz > z1 + 6:
		_st_beam(st, Vector3(-2.2, leg_h + 1.0, zz), Vector3(2.2, leg_h + 1.0, zz), 0.35, yel)
		zz -= 12.0
	# A-frame on top and stays to the boom tip and tail.
	for dx in [-2.2, 2.2]:
		_st_beam(st, Vector3(dx * 3.0, leg_h, -7), Vector3(dx * 0.6, leg_h + 18, 0), 0.8, yel)
		_st_beam(st, Vector3(dx * 3.0, leg_h, 7), Vector3(dx * 0.6, leg_h + 18, 0), 0.8, yel)
		_st_beam(st, Vector3(dx * 0.6, leg_h + 18, 0), Vector3(dx, leg_h + 4.0, z1 + 8), 0.25, white)
		_st_beam(st, Vector3(dx * 0.6, leg_h + 18, 0), Vector3(dx, leg_h + 4.0, z0 - 6), 0.25, white)
	_st_box(st, Vector3(0, leg_h + 5.5, 14), Vector3(8, 5, 9), white)          # machinery house
	_st_box(st, Vector3(0, leg_h + 3.5, 14), Vector3(8.1, 0.6, 9.1), red)
	_st_box(st, Vector3(0, leg_h - 1.5, -20), Vector3(3.6, 2.6, 3.0), white)   # trolley and cab
	_st_box(st, Vector3(0, leg_h - 3.4, -20), Vector3(2.6, 1.4, 2.4), Color(0.2, 0.3, 0.4))
	_st_beam(st, Vector3(-0.6, leg_h - 2.8, -20), Vector3(-0.6, 8, -20), 0.08, Color(0.15, 0.15, 0.15))  # hoist ropes
	_st_beam(st, Vector3(0.6, leg_h - 2.8, -20), Vector3(0.6, 8, -20), 0.08, Color(0.15, 0.15, 0.15))
	_st_box(st, Vector3(0, 7.6, -20), Vector3(3.2, 0.8, 12.5), yel)              # spreader
	return st.commit()

## Painted yellow bay lines around a container yard.
func _yard_lines(r: Rect2) -> void:
	for e in [[r.position, Vector2(r.end.x, r.position.y)], [Vector2(r.position.x, r.end.y), r.end]]:
		var a: Vector2 = e[0]; var b: Vector2 = e[1]
		_prop(Vector3((a.x + b.x) / 2.0, -0.1, a.y - 1.6), Vector3(b.x - a.x + 6, 0.02, 0.25), Color(0.9, 0.72, 0.1))

## Grandstand beside the start straight: stepped tiers with a crowd of
## coloured seats, a roof on posts.
func _build_grandstand() -> void:
	var st := SurfaceTool.new(); st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var rng := RandomNumberGenerator.new(); rng.seed = 11
	var length := 70.0
	var concrete := Color(0.7, 0.68, 0.64)
	var crowd := [Color("e8e8e8"), Color("c8102e"), Color("1f6fe0"), Color("f5b700"), Color("2c9c5a"), Color("222222"), Color("f28c18")]
	for tier in 6:
		var y := 0.6 + tier * 0.8
		var z := 1.0 + tier * 1.2
		_st_box(st, Vector3(0, y / 2.0, z), Vector3(length, y, 1.2), concrete)
		var x := -length / 2.0 + 0.4
		while x < length / 2.0:
			if rng.randf() < 0.82:
				_st_box(st, Vector3(x, y + 0.35, z - 0.1), Vector3(0.45, 0.7, 0.4), crowd[rng.randi() % crowd.size()])
			x += 0.6
	for px in [-length / 2.0, -length / 6.0, length / 6.0, length / 2.0]:
		_st_beam(st, Vector3(px, 0, 8.6), Vector3(px, 9.5, 8.6), 0.4, Color(0.3, 0.3, 0.33))
	_st_box(st, Vector3(0, 9.6, 4.5), Vector3(length + 2, 0.4, 10), Color(0.92, 0.92, 0.9), Basis(Vector3.RIGHT, -0.12))
	_st_box(st, Vector3(0, 0.3, 9.2), Vector3(length, 6.0, 0.4), concrete)
	var mi := MeshInstance3D.new()
	mi.mesh = st.commit()
	var m := StandardMaterial3D.new(); m.vertex_color_use_as_albedo = true; m.roughness = 0.8
	mi.material_override = m
	add_child(mi)
	# Behind the barrier on the inland side of the start straight, facing the track.
	var xf := xf_at(35.0)
	var side := xf.basis.x  # +x of the track frame is to the right of the driving direction
	var inland := side if (xf.origin + side * 20.0).z > xf.origin.z else -side
	mi.global_transform = Transform3D(Basis.looking_at(-inland, Vector3.UP), xf.origin + inland * (WIDTH / 2.0 + RUNOFF + 2.0) - Vector3.UP * 0.6)

## Sponsor hoardings above the barriers.
func _build_banners() -> void:
	var words := ["APEX WRECK", "HARBOUR RUN", "COUCH CLASH", "FULL THROTTLE", "PORT AUTHORITY"]
	var cols := [Color("c8102e"), Color("111318"), Color("1f6fe0"), Color("f5b700")]
	var n := samples.size()
	var k := 0
	for i in range(10, n, 34):
		var s: Dictionary = samples[i]
		if absf(float(s.k)) > 1.0 / 70.0:
			continue
		var side := 1.0 if (k % 2 == 0) else -1.0
		var pos: Vector3 = (s.p as Vector3) + (s.r as Vector3) * side * (WIDTH / 2.0 + RUNOFF + 0.5)
		var face := -(s.r as Vector3) * side
		var board := Node3D.new()
		add_child(board)
		board.global_transform = Transform3D(Basis.looking_at(-face, Vector3.UP), pos + Vector3.UP * (BARRIER_H + 0.75))
		var col: Color = cols[k % cols.size()]
		_prop(Vector3.ZERO, Vector3(7.5, 1.3, 0.12), col, board.global_transform)
		var label := Label3D.new()
		label.text = words[k % words.size()]
		label.font_size = 96
		label.pixel_size = 0.0075
		label.outline_size = 0
		label.modulate = Color.WHITE if col.get_luminance() < 0.6 else Color(0.08, 0.08, 0.1)
		label.position = Vector3(0, 0, 0.07)
		label.double_sided = false
		board.add_child(label)
		k += 1

## Rubber laid down on the racing line through the bends.
func _build_skids() -> void:
	var st := SurfaceTool.new(); st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var n := samples.size()
	for i in n:
		var a: Dictionary = samples[i]
		var b: Dictionary = samples[(i + 1) % n]
		var k := float(a.k)
		if absf(k) < 1.0 / 120.0:
			continue
		var lat := -signf(k) * clampf(absf(k) * 120.0, 0.0, 3.5)   # toward the inside of the bend
		var alpha := clampf(absf(k) * 40.0, 0.05, 0.35)
		for off in [-0.8, 0.8]:
			var l0: float = lat + off - 0.12
			var l1: float = lat + off + 0.12
			for v in [(a.p as Vector3) + (a.r as Vector3) * l0, (b.p as Vector3) + (b.r as Vector3) * l1, (b.p as Vector3) + (b.r as Vector3) * l0,
					(a.p as Vector3) + (a.r as Vector3) * l0, (a.p as Vector3) + (a.r as Vector3) * l1, (b.p as Vector3) + (b.r as Vector3) * l1]:
				st.set_color(Color(0.02, 0.02, 0.02, alpha))
				st.set_normal(Vector3.UP)
				st.add_vertex((v as Vector3) + Vector3.UP * 0.035)
	var mi := MeshInstance3D.new()
	mi.mesh = st.commit()
	var m := StandardMaterial3D.new()
	m.vertex_color_use_as_albedo = true
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	m.roughness = 0.9
	mi.material_override = m
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)

## A container ship moored along the quay under the cranes: tapered hull,
## bridge tower aft, and bays of containers on deck (simple boxes, one draw).
func _build_ship() -> void:
	var st := SurfaceTool.new(); st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var L := 300.0; var B := 42.0; var x0 := 30.0; var zc := -236.0
	var hull_top := 9.0; var keel := -10.0; var water := -2.2
	var dark := Color(0.08, 0.12, 0.2); var red := Color(0.5, 0.08, 0.06); var white := Color(0.9, 0.9, 0.88)
	# Hull: straight midbody plus a pointed bow and a squarer stern, red below the waterline.
	var stations := [[-L / 2.0, 0.8], [-L / 2.0 + 12, 0.95], [L / 2.0 - 45, 1.0], [L / 2.0 - 15, 0.6], [L / 2.0, 0.08]]
	for i in stations.size() - 1:
		var a: Array = stations[i]; var b: Array = stations[i + 1]
		for band in [[keel, water, red], [water, hull_top, dark]]:
			for side in [-1.0, 1.0]:
				var p0 := Vector3(x0 + a[0], band[0], zc + side * B / 2.0 * a[1])
				var p1 := Vector3(x0 + b[0], band[0], zc + side * B / 2.0 * b[1])
				var p2 := Vector3(x0 + b[0], band[1], zc + side * B / 2.0 * b[1])
				var p3 := Vector3(x0 + a[0], band[1], zc + side * B / 2.0 * a[1])
				var nrm := Vector3(0, 0, side)
				for v in [p0, p1, p2, p0, p2, p3]:
					st.set_color(band[2]); st.set_normal(nrm); st.add_vertex(v)
		# Deck.
		var d := [Vector3(x0 + a[0], hull_top, zc - B / 2.0 * a[1]), Vector3(x0 + b[0], hull_top, zc - B / 2.0 * b[1]),
			Vector3(x0 + b[0], hull_top, zc + B / 2.0 * b[1]), Vector3(x0 + a[0], hull_top, zc + B / 2.0 * a[1])]
		for k in [0, 1, 2, 0, 2, 3]:
			st.set_color(Color(0.35, 0.18, 0.12)); st.set_normal(Vector3.UP); st.add_vertex(d[k])
	_st_box(st, Vector3(x0 - L / 2.0, (keel + hull_top) / 2.0, zc), Vector3(0.5, hull_top - keel, B * 0.8), dark)  # transom
	# Bridge tower aft with windows band and a funnel.
	_st_box(st, Vector3(x0 - L / 2.0 + 25, hull_top + 14, zc), Vector3(16, 28, B * 0.9), white)
	_st_box(st, Vector3(x0 - L / 2.0 + 25, hull_top + 25, zc), Vector3(16.3, 2.2, B * 0.92), Color(0.1, 0.13, 0.18))
	_st_box(st, Vector3(x0 - L / 2.0 + 25, hull_top + 29, zc), Vector3(12, 1, B + 4), white)   # bridge wings
	_st_box(st, Vector3(x0 - L / 2.0 + 10, hull_top + 20, zc), Vector3(7, 16, 8), Color(0.85, 0.1, 0.1))
	var mi := MeshInstance3D.new(); mi.mesh = st.commit()
	var hm := StandardMaterial3D.new(); hm.vertex_color_use_as_albedo = true; hm.roughness = 0.6; hm.metallic = 0.3
	mi.material_override = hm
	add_child(mi)
	var name_tag := Label3D.new(); name_tag.text = "HARBOUR STAR"; name_tag.font_size = 256; name_tag.pixel_size = 0.03
	name_tag.modulate = Color(0.95, 0.95, 0.95); name_tag.outline_size = 0
	name_tag.position = Vector3(x0 + L / 2.0 - 40, hull_top - 3.0, zc + B / 2.0 + 0.1)
	add_child(name_tag)
	# Deck cargo: bays along the ship, rows across, uneven stack heights.
	var rng := RandomNumberGenerator.new(); rng.seed = 42
	var cols := [Color("c8102e"), Color("1f6fe0"), Color("f28c18"), Color("2c9c5a"), Color("dcdcdc"), Color("7a3fb8"), Color("c9a227"), Color("1d8a8a"), Color("8a2a1a"), Color("2a3a5a")]
	var xf_list: Array = []
	var bx := x0 - L / 2.0 + 42.0
	while bx < x0 + L / 2.0 - 30.0:
		var tiers := rng.randi_range(2, 6)
		var rows := 13
		for r in rows:
			var z := zc - (rows - 1) * 2.5 / 2.0 + r * 2.5
			for t in tiers - (1 if rng.randf() < 0.3 else 0):
				xf_list.append([Transform3D(Basis(), Vector3(bx, hull_top + 1.3 + t * 2.6, z)), (cols[rng.randi() % cols.size()] as Color).darkened(rng.randf_range(0.0, 0.25))])
		bx += 6.5
	var box := BoxMesh.new(); box.size = Vector3(6.06, 2.59, 2.44)
	var mm := MultiMesh.new(); mm.transform_format = MultiMesh.TRANSFORM_3D; mm.use_colors = true
	mm.mesh = box; mm.instance_count = xf_list.size()
	for i in xf_list.size():
		mm.set_instance_transform(i, xf_list[i][0]); mm.set_instance_color(i, xf_list[i][1])
	var mmi := MultiMeshInstance3D.new(); mmi.multimesh = mm
	var cm := StandardMaterial3D.new(); cm.vertex_color_use_as_albedo = true; cm.roughness = 0.65; cm.metallic = 0.2
	cm.normal_enabled = true; cm.normal_texture = _rib_normal(); cm.uv1_triplanar = true; cm.uv1_scale = Vector3(1.6, 1.6, 1.6)
	mmi.material_override = cm
	mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mmi)

## Towers across the bay (beyond the warehouses): one box mesh, many
## instances, windows drawn by the building shader. Plus the shore they stand on.
func _build_skyline() -> void:
	var rng := RandomNumberGenerator.new(); rng.seed = 77
	var shore := _box(self, Vector3(1800, 4, 260), Vector3(0, -1.0, 640), _mat(Color(0.34, 0.36, 0.33), 0.95))
	shore.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var tints := [Color(0.62, 0.58, 0.52), Color(0.32, 0.38, 0.46), Color(0.55, 0.36, 0.28), Color(0.25, 0.28, 0.32), Color(0.48, 0.5, 0.52), Color(0.7, 0.66, 0.58)]
	var list: Array = []
	var x := -800.0
	while x < 800.0:
		var depth := rng.randf_range(0.0, 140.0)
		var w := rng.randf_range(18.0, 40.0)
		var d := rng.randf_range(18.0, 40.0)
		var centre := 1.0 - absf(x) / 900.0   # taller downtown in the middle
		var h := rng.randf_range(20.0, 60.0) + centre * rng.randf_range(20.0, 140.0)
		list.append([Transform3D(Basis.from_scale(Vector3(w, h, d)), Vector3(x, h / 2.0 + 1.0, 560.0 + depth)), tints[rng.randi() % tints.size()]])
		x += rng.randf_range(22.0, 48.0)
	var box := BoxMesh.new(); box.size = Vector3.ONE
	var mm := MultiMesh.new(); mm.transform_format = MultiMesh.TRANSFORM_3D; mm.use_colors = true
	mm.mesh = box; mm.instance_count = list.size()
	for i in list.size():
		mm.set_instance_transform(i, list[i][0]); mm.set_instance_color(i, list[i][1])
	var mmi := MultiMeshInstance3D.new(); mmi.multimesh = mm
	var m := ShaderMaterial.new(); m.shader = load("res://shaders/building.gdshader")
	mmi.material_override = m
	mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mmi)

func _box(parent: Node3D, size: Vector3, pos: Vector3, m: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new(); bm.size = size
	mi.mesh = bm; mi.material_override = m; mi.position = pos
	parent.add_child(mi)
	return mi
