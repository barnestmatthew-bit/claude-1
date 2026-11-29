class_name Combat
extends Node3D
## Everything that flies or sits on the track and hurts: bullets (instant
## ray hits with a tracer), homing missiles, mines, plus explosions and ammo
## crates. One node for the whole race keeps it cheap and easy to network.

signal hit(victim: Car, by: Car, amount: float, weapon: String)

var cars: Array[Car] = []
var weapons_live := false
var cosmetic := false          ## online client: show shots, the host applies the damage
var missiles: Array[Dictionary] = []
var mines: Array[Dictionary] = []
var fx: Array[Dictionary] = []
var crates: Array[Dictionary] = []
var _tracers: Array[Dictionary] = []
var _tracer_mesh := ImmediateMesh.new()
var _missile_mesh: Mesh
var _mine_mesh: Mesh
var _mat_missile: StandardMaterial3D
var _mat_flame: StandardMaterial3D
var _mat_mine: StandardMaterial3D
var _mat_mine_light: StandardMaterial3D
var _mat_boom: StandardMaterial3D
var _mat_crate: StandardMaterial3D

func _ready() -> void:
	var tr := MeshInstance3D.new()
	tr.mesh = _tracer_mesh
	var tm := StandardMaterial3D.new()
	tm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	tm.albedo_color = Color(1.0, 0.85, 0.4)
	tm.cull_mode = BaseMaterial3D.CULL_DISABLED
	tm.vertex_color_use_as_albedo = true
	tr.material_override = tm
	tr.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(tr)
	var cm := CylinderMesh.new(); cm.top_radius = 0.09; cm.bottom_radius = 0.13; cm.height = 1.1
	_missile_mesh = cm
	var mm := CylinderMesh.new(); mm.top_radius = 0.35; mm.bottom_radius = 0.55; mm.height = 0.25
	_mine_mesh = mm
	_mat_missile = _unlit(Color(0.85, 0.86, 0.9), false)
	_mat_flame = _unlit(Color(1.0, 0.6, 0.15), true)
	_mat_mine = StandardMaterial3D.new(); _mat_mine.albedo_color = Color(0.12, 0.12, 0.13); _mat_mine.metallic = 0.6; _mat_mine.roughness = 0.4
	_mat_mine_light = _unlit(Color(1.0, 0.1, 0.05), true)
	_mat_boom = _unlit(Color(1.0, 0.55, 0.15), true)
	_mat_boom.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_mat_crate = StandardMaterial3D.new(); _mat_crate.albedo_color = Color(0.2, 0.85, 0.35)
	_mat_crate.emission_enabled = true; _mat_crate.emission = Color(0.1, 0.9, 0.3); _mat_crate.emission_energy_multiplier = 0.8

func _unlit(c: Color, glow: bool) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	if glow:
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		m.emission_enabled = true; m.emission = c; m.emission_energy_multiplier = 3.0
	else:
		m.metallic = 0.7; m.roughness = 0.3
	return m

# ---------- targeting ----------
## The best car in front of `from` within range and a cone (radians), preferring centre and near.
func find_target(from: Car, rng: float, cone: float) -> Car:
	var best: Car = null
	var best_score := INF
	var fwd := from.forward()
	for c in cars:
		if c == from or c.wrecked_t > 0.0 or c.ghost_t > 0.0:
			continue
		var to := c.global_position - from.global_position
		var dist := to.length()
		if dist > rng or dist < 3.0:
			continue
		var ang := fwd.angle_to(to)
		if ang > cone:
			continue
		var score := dist * (1.0 + ang * 3.0)
		if score < best_score:
			best_score = score
			best = c
	return best

# ---------- chaingun ----------
var _shot_n := 0

func fire_bullet(car: Car, d: Dictionary) -> void:
	_shot_n += 1
	if _shot_n % 2 == 0:
		Sfx.at(self, "gun", car.global_position, -6.0)
	var muzzle := car.global_transform * Vector3(0, 0.85, -2.4)
	var dir := car.forward()
	# Light aim assist: nudge toward a car close to the crosshair.
	var t := find_target(car, float(d.range), 0.09)
	if t:
		dir = (t.global_position + Vector3.UP * 0.5 - muzzle).normalized()
	var s := float(d.spread)
	dir = (dir + Vector3(randf_range(-s, s), randf_range(-s, s) * 0.5, randf_range(-s, s))).normalized()
	var to := muzzle + dir * float(d.range)
	var q := PhysicsRayQueryParameters3D.create(muzzle, to, 1 | 2 | 4, [car.get_rid()])
	var res := get_world_3d().direct_space_state.intersect_ray(q)
	var end := to
	if res:
		end = res.position
		if res.collider is Car:
			_damage(res.collider as Car, car, float(d.damage), "chaingun")
			if _shot_n % 3 == 0:
				Sfx.at(self, "hit", end, -10.0, 1.3)
		_spark(end)
	_tracers.append({"a": muzzle, "b": end, "t": 0.05})

# ---------- missiles ----------
func fire_missile(car: Car, target: Car, d: Dictionary) -> void:
	var n := Node3D.new()
	var body := MeshInstance3D.new(); body.mesh = _missile_mesh; body.material_override = _mat_missile
	body.rotation = Vector3(-PI / 2, 0, 0)
	n.add_child(body)
	var flame := MeshInstance3D.new(); var fm := SphereMesh.new(); fm.radius = 0.22; fm.height = 0.7
	flame.mesh = fm; flame.material_override = _mat_flame; flame.position = Vector3(0, 0, 0.75)
	n.add_child(flame)
	var light := OmniLight3D.new(); light.light_color = Color(1, 0.6, 0.2); light.omni_range = 6.0; light.light_energy = 2.0
	n.add_child(light)
	# Smoke trail left hanging in the air behind it.
	var trail := _burst(40, 1.2, Vector2(0.2, 0.8), Color(0.85, 0.83, 0.8, 0.6), Color(0.6, 0.6, 0.6, 0.0), 0.9, 0.0, 0.6)
	trail.one_shot = false
	trail.explosiveness = 0.0
	trail.emission_sphere_radius = 0.1
	trail.local_coords = false
	trail.position = Vector3(0, 0, 0.8)
	n.add_child(trail)
	add_child(n)
	var pos := car.global_transform * Vector3(0, 1.3, -1.0)
	var vel := car.forward() * (car.linear_velocity.dot(car.forward()) + float(d.speed) * 0.6)
	n.global_position = pos
	Sfx.at(self, "missile", pos, -2.0)
	missiles.append({"node": n, "pos": pos, "vel": vel, "owner": car, "target": target, "life": 4.0, "d": d})

func flares(car: Car) -> void:
	for m in missiles:
		if m.target == car:
			m.target = null

# ---------- mines ----------
func drop_mine(car: Car, d: Dictionary) -> void:
	var n := Node3D.new()
	var body := MeshInstance3D.new(); body.mesh = _mine_mesh; body.material_override = _mat_mine
	n.add_child(body)
	var lamp := MeshInstance3D.new(); var lm := SphereMesh.new(); lm.radius = 0.12; lm.height = 0.24
	lamp.mesh = lm; lamp.material_override = _mat_mine_light; lamp.position = Vector3(0, 0.18, 0)
	n.add_child(lamp)
	add_child(n)
	var pos := car.global_transform * Vector3(0, 0.3, 3.0)
	var q := PhysicsRayQueryParameters3D.create(pos + Vector3.UP, pos + Vector3.DOWN * 4.0, 1)
	var res := get_world_3d().direct_space_state.intersect_ray(q)
	if res:
		pos = res.position + Vector3.UP * 0.12
	n.global_position = pos
	Sfx.at(self, "mine", pos, -4.0)
	mines.append({"node": n, "lamp": lamp, "pos": pos, "owner": car, "arm": 0.5, "owner_safe": 2.5, "life": 60.0, "d": d})

# ---------- crates ----------
func add_crate(pos: Vector3) -> void:
	var n := MeshInstance3D.new()
	var bm := BoxMesh.new(); bm.size = Vector3(1.1, 1.1, 1.1)
	n.mesh = bm; n.material_override = _mat_crate
	add_child(n)
	n.global_position = pos + Vector3.UP * 1.0
	crates.append({"node": n, "pos": pos, "down": 0.0})

# ---------- damage ----------
func _damage(victim: Car, by: Car, amount: float, weapon: String) -> void:
	if victim.wrecked_t > 0.0 or victim.ghost_t > 0.0:
		return
	if victim.shield_t > 0.0:
		_spark(victim.global_position + Vector3.UP)
		return
	victim.take_damage(amount, by)
	hit.emit(victim, by, amount, weapon)

func _explode(pos: Vector3, by: Car, d: Dictionary, direct: Car, weapon: String) -> void:
	var dmg := float(d.damage)
	var knock := float(d.get("knock", 8000.0))
	for c in cars:
		if c.wrecked_t > 0.0 or (c == by and c != direct):
			continue
		var dist := c.global_position.distance_to(pos)
		var f := 1.0 if c == direct else clampf(1.0 - dist / 7.0, 0.0, 1.0) * 0.5
		if f <= 0.0:
			continue
		if c.shield_t <= 0.0 and c.ghost_t <= 0.0 and not cosmetic:
			var dir := (c.global_position - pos + Vector3.UP * 1.5).normalized()
			c.apply_central_impulse(dir * knock * f)
			c.apply_torque_impulse(Vector3(randf_range(-1, 1), randf_range(-0.5, 0.5), randf_range(-1, 1)) * knock * 0.2 * f)
		_damage(c, by, dmg * f, weapon)
	_boom(pos, 1.0)

func _boom(pos: Vector3, size: float) -> void:
	Sfx.at(self, "explosion", pos, 2.0 if size > 1.2 else 0.0, 1.0 / sqrt(size))
	var root := Node3D.new()
	add_child(root)
	root.global_position = pos
	# Quick bright core.
	var core := MeshInstance3D.new(); var sm := SphereMesh.new(); sm.radius = 1.0; sm.height = 2.0
	sm.radial_segments = 16; sm.rings = 8
	core.mesh = sm
	var m := _mat_boom.duplicate() as StandardMaterial3D
	m.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	core.material_override = m
	core.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(core)
	var l := OmniLight3D.new(); l.light_color = Color(1, 0.55, 0.2); l.omni_range = 16.0 * size; l.light_energy = 8.0
	root.add_child(l)
	root.add_child(_burst(int(26 * size), 0.6, Vector2(2.5, 6) * size, Color(1.0, 0.55, 0.1), Color(0.6, 0.1, 0.0), 2.6 * size, 0.0, 1.0))   # fireball
	root.add_child(_burst(int(16 * size), 2.0, Vector2(1.0, 3) * size, Color(0.16, 0.15, 0.15, 0.85), Color(0.3, 0.3, 0.3, 0.0), 3.2 * size, 0.0, 1.5))  # smoke
	root.add_child(_burst(int(30 * size), 0.5, Vector2(12, 24), Color(1.0, 0.85, 0.5), Color(1.0, 0.4, 0.1), 0.12, 4.0, -9.0))  # sparks
	fx.append({"node": root, "core": core, "mat": m, "light": l, "t": 0.0, "life": 2.0, "size": size * 1.6})

## A one-shot burst of camera-facing particles.
func _burst(count: int, life: float, speed: Vector2, c0: Color, c1: Color, scale: float, glow: float, gravity: float) -> CPUParticles3D:
	var p := CPUParticles3D.new()
	p.amount = maxi(count, 4)
	p.lifetime = life
	p.one_shot = true
	p.explosiveness = 0.95
	p.emission_shape = CPUParticles3D.EMISSION_SHAPE_SPHERE
	p.emission_sphere_radius = 0.6
	p.direction = Vector3.UP
	p.spread = 180.0
	p.initial_velocity_min = speed.x
	p.initial_velocity_max = speed.y
	p.gravity = Vector3(0, gravity, 0)
	p.damping_min = 2.0; p.damping_max = 4.0
	p.scale_amount_min = scale * 0.6; p.scale_amount_max = scale * 1.2
	var curve := Curve.new(); curve.add_point(Vector2(0, 0.5)); curve.add_point(Vector2(0.3, 1.0)); curve.add_point(Vector2(1, 0.2))
	p.scale_amount_curve = curve
	var grad := Gradient.new(); grad.set_color(0, c0); grad.set_color(1, Color(c1, 0.0))
	grad.add_point(0.35, Color(c0.lerp(c1, 0.5), c0.a))
	p.color_ramp = grad
	var q := QuadMesh.new(); q.size = Vector2.ONE
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	mat.billboard_keep_scale = true
	mat.vertex_color_use_as_albedo = true
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	if glow > 0.0:
		mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	mat.albedo_texture = _soft_dot()
	q.material = mat
	p.mesh = q
	p.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	p.emitting = true
	return p

static var _dot: GradientTexture2D
static func _soft_dot() -> GradientTexture2D:
	if _dot == null:
		_dot = GradientTexture2D.new()
		_dot.fill = GradientTexture2D.FILL_RADIAL
		_dot.fill_from = Vector2(0.5, 0.5); _dot.fill_to = Vector2(1.0, 0.5)
		var g := Gradient.new(); g.set_color(0, Color.WHITE); g.set_color(1, Color(1, 1, 1, 0))
		_dot.gradient = g
		_dot.width = 64; _dot.height = 64
	return _dot

func _spark(pos: Vector3) -> void:
	_tracers.append({"a": pos, "b": pos + Vector3(randf_range(-0.4, 0.4), 0.5, randf_range(-0.4, 0.4)), "t": 0.06})

# ---------- tick ----------
func _physics_process(dt: float) -> void:
	_step_missiles(dt)
	_step_mines(dt)
	_step_crates(dt)

func _process(dt: float) -> void:
	for i in range(fx.size() - 1, -1, -1):
		var f: Dictionary = fx[i]
		f.t += dt
		var k: float = clampf(float(f.t) / 0.25, 0.0, 1.0)   # the core and light are over in a quarter second
		var core: MeshInstance3D = f.core
		core.scale = Vector3.ONE * (0.4 + k) * float(f.size)
		(f.mat as StandardMaterial3D).albedo_color.a = 1.0 - k
		core.visible = k < 1.0
		(f.light as OmniLight3D).light_energy = 8.0 * (1.0 - clampf(float(f.t) / 0.4, 0.0, 1.0))
		if float(f.t) >= float(f.life):
			(f.node as Node3D).queue_free()
			fx.remove_at(i)
	# Tracers: crossed ribbons, redrawn every frame.
	_tracer_mesh.clear_surfaces()
	if _tracers.is_empty():
		return
	_tracer_mesh.surface_begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in range(_tracers.size() - 1, -1, -1):
		var t: Dictionary = _tracers[i]
		var a: Vector3 = t.a
		var b: Vector3 = t.b
		var dir := (b - a).normalized()
		var side := dir.cross(Vector3.UP).normalized() * 0.05
		if side.length() < 0.01:
			side = Vector3(0.05, 0, 0)
		var up := dir.cross(side).normalized() * 0.05
		for o in [side, up]:
			var off: Vector3 = o
			for v in [a - off, b - off, b + off, a - off, b + off, a + off]:
				_tracer_mesh.surface_set_color(Color(1.0, 0.85, 0.4))
				_tracer_mesh.surface_add_vertex(v)
		t.t -= dt
		if t.t <= 0.0:
			_tracers.remove_at(i)
	_tracer_mesh.surface_end()

func _step_missiles(dt: float) -> void:
	var space := get_world_3d().direct_space_state
	for i in range(missiles.size() - 1, -1, -1):
		var m: Dictionary = missiles[i]
		var d: Dictionary = m.d
		var pos: Vector3 = m.pos
		var vel: Vector3 = m.vel
		var speed := minf(vel.length() + 80.0 * dt, float(d.speed))
		var dir := vel.normalized()
		var target: Car = m.target
		if target and (not is_instance_valid(target) or target.wrecked_t > 0.0):
			target = null
			m.target = null
		if target:
			# Lead the target a little, turn at a limited rate.
			var aim := target.global_position + Vector3.UP * 0.5 + target.linear_velocity * clampf(pos.distance_to(target.global_position) / speed, 0.0, 0.6)
			var want := (aim - pos).normalized()
			var ang := dir.angle_to(want)
			var turn := float(d.turn) * dt
			if ang > 0.001:
				dir = dir.slerp(want, minf(1.0, turn / ang)).normalized()
		else:
			dir.y = lerpf(dir.y, 0.0, dt * 2.0)
			dir = dir.normalized()
		vel = dir * speed
		var nxt := pos + vel * dt
		var q := PhysicsRayQueryParameters3D.create(pos, nxt, 1 | 2 | 4, [(m.owner as Car).get_rid()])
		var res := space.intersect_ray(q)
		m.life = float(m.life) - dt
		var direct: Car = null
		var boom := false
		if res:
			nxt = res.position
			boom = true
			if res.collider is Car:
				direct = res.collider as Car
		elif target and nxt.distance_to(target.global_position + Vector3.UP * 0.5) < 2.2:
			boom = true
			direct = target
		if boom or float(m.life) <= 0.0:
			_explode(nxt, m.owner, d, direct, "missiles")
			(m.node as Node3D).queue_free()
			missiles.remove_at(i)
			continue
		m.pos = nxt
		m.vel = vel
		var node: Node3D = m.node
		node.global_position = nxt
		if vel.length() > 0.1:
			node.look_at(nxt + vel, Vector3.UP if absf(dir.y) < 0.95 else Vector3.RIGHT)

func _step_mines(dt: float) -> void:
	for i in range(mines.size() - 1, -1, -1):
		var m: Dictionary = mines[i]
		m.arm = maxf(0.0, float(m.arm) - dt)
		m.owner_safe = maxf(0.0, float(m.owner_safe) - dt)
		m.life = float(m.life) - dt
		(m.lamp as Node3D).visible = fmod(float(m.life), 0.6) < 0.3
		var pos: Vector3 = m.pos
		var trig: Car = null
		if float(m.arm) <= 0.0:
			for c in cars:
				if c.wrecked_t > 0.0 or c.ghost_t > 0.0:
					continue
				if c == m.owner and float(m.owner_safe) > 0.0:
					continue
				if c.global_position.distance_to(pos) < float(m.d.radius):
					trig = c
					break
		if trig or float(m.life) <= 0.0:
			if trig:
				_explode(pos, m.owner, m.d, trig, "mines")
			(m.node as Node3D).queue_free()
			mines.remove_at(i)

func _step_crates(dt: float) -> void:
	for c in crates:
		var node: Node3D = c.node
		if float(c.down) > 0.0:
			c.down = float(c.down) - dt
			node.visible = float(c.down) <= 0.0
			continue
		node.rotate_y(dt * 1.5)
		var pos: Vector3 = c.pos
		for car in cars:
			if car.wrecked_t > 0.0 or car.weapons == null:
				continue
			if car.global_position.distance_to(pos) < 3.2:
				if (car.weapons as Weapons).pickup():
					c.down = 8.0
					Sfx.at(self, "pickup", pos, -2.0)
					node.visible = false
					break

## Missiles in flight aimed at this car (AI uses it to decide when to defend).
func incoming(car: Car, within: float) -> bool:
	for m in missiles:
		if m.target == car and (m.pos as Vector3).distance_to(car.global_position) < within:
			return true
	return false
