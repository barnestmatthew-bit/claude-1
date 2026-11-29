class_name Car
extends RigidBody3D
## A sports car driven by physics: one ray per wheel for spring/damper
## suspension, a tyre grip curve per wheel (grip rises with slip angle, peaks,
## then eases off so the car can slide), rear-wheel drive, ABS-style brakes, a
## handbrake that lets the rear step out for drifts, boost, air control and
## self-righting. Inputs are plain fields set each tick by whoever drives it
## (a local player, the AI, or the network).

signal wrecked(car: Car)
signal respawned(car: Car)
signal damaged(car: Car, amount: float, by: Car)

var class_id := "brawler"
var def: Dictionary
var driver_name := "Driver"
var paint := Color.RED
var local_slot := -1          ## split-screen slot of the local player driving it (-1: AI / remote)
var is_ai := false
var net_id := 0               ## stable id across the network
var track_d := -1.0           ## distance round the lap, updated by the race each tick
var authority := true         ## false on an online client: the host decides damage
var puppet := false           ## driven by snapshots from the host, not by physics here
var _net_xf := Transform3D()
var _net_lv := Vector3.ZERO
var _net_av := Vector3.ZERO
var _net_age := 0.0

# Controls (-1..1 / 0..1 / on-off), written every physics tick.
var steer_in := 0.0
var throttle_in := 0.0
var brake_in := 0.0
var handbrake_in := false
var boost_in := false
var fire1_in := false
var fire2_in := false
var defend_in := false

# State.
var health := 100.0
var boost_energy := 1.0
var wrecked_t := 0.0
var ghost_t := 0.0
var shield_t := 0.0
var upside_t := 0.0
var steer_angle := 0.0
var grounded := 0
var drifting := false
var speed_kmh := 0.0
var last_hit_by: Car = null
var respawn_xf := Transform3D()

var wheels: Array[Dictionary] = []
var _engine: AudioStreamPlayer3D
var _tyres: AudioStreamPlayer3D
var _wind: AudioStreamPlayer3D
var _rpm := 0.0
const GEARS := [0.0, 14.0, 24.0, 34.0, 45.0, 57.0, 90.0]   ## m/s where each gear ends
var body_visual: Node3D
var weapons: Node        ## Weapons (set up by the race)

const UP := Vector3.UP

func setup(cls: String, name_: String, col: Color) -> void:
	class_id = cls
	def = CarDefs.CLASSES[cls]
	driver_name = name_
	paint = col
	mass = def.mass
	health = def.armour
	center_of_mass_mode = RigidBody3D.CENTER_OF_MASS_MODE_CUSTOM
	center_of_mass = Vector3(0, 0.28, 0.1)
	angular_damp = 0.6
	linear_damp = 0.0
	continuous_cd = true
	contact_monitor = true
	max_contacts_reported = 6
	can_sleep = false
	collision_layer = 2
	collision_mask = 1 | 2 | 4
	_build_collision()
	_build_wheels()
	_build_visual()
	body_entered.connect(_on_body_entered)
	_engine = Sfx.loop(self, "engine", 9.0)
	_tyres = Sfx.loop(self, "tyres", 7.0)
	_wind = Sfx.loop(self, "wind", 6.0)

func _build_collision() -> void:
	var size: Vector3 = def.size
	# A lower main box and a smaller cabin box: slides along walls nicely.
	var main := CollisionShape3D.new()
	var b := BoxShape3D.new(); b.size = Vector3(size.x, size.y * 0.5, size.z)
	main.shape = b; main.position = Vector3(0, 0.42 + size.y * 0.25, 0)
	add_child(main)
	var cab := CollisionShape3D.new()
	var c := BoxShape3D.new(); c.size = Vector3(size.x * 0.8, size.y * 0.45, size.z * 0.45)
	cab.shape = c; cab.position = Vector3(0, 0.42 + size.y * 0.72, 0.15)
	add_child(cab)

func _build_wheels() -> void:
	var wb: float = def.wheelbase
	var tr: float = def.track
	for i in 4:
		var front := i < 2
		var side := -1.0 if i % 2 == 0 else 1.0
		var mount := Vector3(side * tr, def.mount_y, -wb if front else wb)  # -Z is forward
		var ray := RayCast3D.new()
		ray.position = mount
		ray.target_position = Vector3(0, -(def.rest + def.wheel_r + def.travel), 0)
		ray.collision_mask = 1
		ray.enabled = true
		ray.add_exception(self)
		add_child(ray)
		var w := {"ray": ray, "mount": mount, "front": front, "side": side, "comp": 0.0, "spin": 0.0, "load": 0.0, "slip": 0.0, "mesh": null, "contact": false}
		wheels.append(w)

func _build_visual() -> void:
	body_visual = Node3D.new()
	add_child(body_visual)
	var scene: PackedScene = load(def.model) if ResourceLoader.exists(def.model) else null
	if scene:
		# One mesh per material for the whole body (shared by every car of this
		# class), instead of 14-22 separate parts: far fewer draw calls.
		var merged := _merged_model(class_id, scene)
		var mi := MeshInstance3D.new()
		mi.mesh = merged.mesh
		body_visual.add_child(mi)
		# The model's origin is on the ground between the axles; ours is at the wheel mounts.
		mi.position = Vector3(0, def.mount_y - def.rest - def.wheel_r + 0.08, 0)
		for s in merged.paint:
			var nm := (mi.mesh.surface_get_material(s) as StandardMaterial3D).duplicate() as StandardMaterial3D
			nm.albedo_color = paint
			mi.set_surface_override_material(s, nm)
	else:
		# Stand-in body until the model is imported.
		var m := MeshInstance3D.new()
		var bm := BoxMesh.new(); bm.size = Vector3(def.size.x, def.size.y * 0.55, def.size.z)
		m.mesh = bm; m.position = Vector3(0, 0.55, 0)
		var mat := StandardMaterial3D.new(); mat.albedo_color = paint; mat.metallic = 0.4; mat.roughness = 0.3
		m.material_override = mat
		body_visual.add_child(m)
	# Wheels: tyre, rim and spoke in one mesh (one draw each), no shadow
	# (the body's shadow covers them).
	var wheel_mesh := _wheel_mesh(float(def.wheel_r))
	var wmat := StandardMaterial3D.new(); wmat.vertex_color_use_as_albedo = true; wmat.roughness = 0.5; wmat.metallic = 0.5
	for w in wheels:
		var pivot := Node3D.new()
		pivot.position = w.mount
		add_child(pivot)
		var spin := MeshInstance3D.new()
		spin.mesh = wheel_mesh
		spin.material_override = wmat
		spin.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		pivot.add_child(spin)
		w.mesh = pivot
		w.spin_node = spin

static var _wheel_cache := {}

## One wheel as a single vertex-coloured mesh: tyre, alloy rim and a spoke.
static func _wheel_mesh(r: float) -> ArrayMesh:
	if _wheel_cache.has(r):
		return _wheel_cache[r]
	var st := SurfaceTool.new(); st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var parts := []
	var tyre := CylinderMesh.new(); tyre.top_radius = r; tyre.bottom_radius = r; tyre.height = 0.27; tyre.radial_segments = 20; tyre.rings = 1
	var rim := CylinderMesh.new(); rim.top_radius = r * 0.66; rim.bottom_radius = r * 0.66; rim.height = 0.285; rim.radial_segments = 14; rim.rings = 1
	var spoke := BoxMesh.new(); spoke.size = Vector3(0.29, r * 1.3, 0.07)
	var side := Transform3D(Basis(Vector3(0, 0, 1), PI / 2.0), Vector3.ZERO)
	for part in [[tyre, side, Color(0.09, 0.09, 0.1)], [rim, side, Color(0.78, 0.8, 0.84)], [spoke, Transform3D(), Color(0.78, 0.8, 0.84)]]:
		var m: PrimitiveMesh = part[0]
		var arrays := m.get_mesh_arrays()
		var verts: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
		var norms: PackedVector3Array = arrays[Mesh.ARRAY_NORMAL]
		var idx: PackedInt32Array = arrays[Mesh.ARRAY_INDEX]
		var xf: Transform3D = part[1]
		for k in idx:
			st.set_color(part[2])
			st.set_normal((xf.basis * norms[k]).normalized())
			st.add_vertex(xf * verts[k])
	var mesh := st.commit()
	_wheel_cache[r] = mesh
	return mesh

static var _merged_cache := {}

## The imported model flattened into one ArrayMesh with a surface per material.
static func _merged_model(cls: String, scene: PackedScene) -> Dictionary:
	if _merged_cache.has(cls):
		return _merged_cache[cls]
	var inst := scene.instantiate()
	var groups := {}    # material -> SurfaceTool
	var order: Array = []
	var stack: Array = [[inst, Transform3D()]]
	while not stack.is_empty():
		var item: Array = stack.pop_back()
		var n: Node = item[0]
		var xf: Transform3D = item[1]
		if n is Node3D:
			xf = xf * (n as Node3D).transform
		if n is MeshInstance3D and (n as MeshInstance3D).mesh:
			var mi := n as MeshInstance3D
			for s in mi.mesh.get_surface_count():
				var mat := mi.get_active_material(s)
				if not groups.has(mat):
					var st := SurfaceTool.new()
					st.begin(Mesh.PRIMITIVE_TRIANGLES)
					groups[mat] = st
					order.append(mat)
				(groups[mat] as SurfaceTool).append_from(mi.mesh, s, xf)
		for c in n.get_children():
			stack.append([c, xf])
	var mesh := ArrayMesh.new()
	var paint_idx: Array = []
	for mat in order:
		(groups[mat] as SurfaceTool).commit(mesh)
		var idx := mesh.get_surface_count() - 1
		mesh.surface_set_material(idx, mat)
		if mat and String(mat.resource_name).begins_with("Paint"):
			paint_idx.append(idx)
	inst.free()
	var out := {"mesh": mesh, "paint": paint_idx}
	_merged_cache[cls] = out
	return out

## Recolour the imported model: any material called "Paint" takes the car colour.
func _paint(n: Node) -> void:
	if n is MeshInstance3D:
		var mi := n as MeshInstance3D
		for s in mi.mesh.get_surface_count():
			var m := mi.mesh.surface_get_material(s)
			if m and m.resource_name.begins_with("Paint"):
				var nm := (m as StandardMaterial3D).duplicate() as StandardMaterial3D
				nm.albedo_color = paint
				mi.set_surface_override_material(s, nm)
	for c in n.get_children():
		_paint(c)

func forward() -> Vector3:
	return -global_transform.basis.z

## Online: the latest snapshot of a car simulated on another PC.
func net_target(xf: Transform3D, lv: Vector3, av: Vector3, steer: float) -> void:
	if not freeze:
		freeze_mode = RigidBody3D.FREEZE_MODE_KINEMATIC
		freeze = true
	_net_xf = xf
	_net_lv = lv
	_net_av = av
	_net_age = 0.0
	steer_angle = steer

func _puppet_step(dt: float) -> void:
	# Extrapolate by velocity since the snapshot, then glide there.
	_net_age += dt
	var target := _net_xf.origin + _net_lv * minf(_net_age, 0.25)
	var k := 1.0 - exp(-dt * 14.0)
	var xf := global_transform
	if xf.origin.distance_to(target) > 8.0:
		k = 1.0
	var q := xf.basis.get_rotation_quaternion().slerp(_net_xf.basis.get_rotation_quaternion(), k)
	global_transform = Transform3D(Basis(q), xf.origin.lerp(target, k))
	linear_velocity = _net_lv
	speed_kmh = absf(_net_lv.dot(forward())) * 3.6
	grounded = 0
	for w in wheels:
		var ray: RayCast3D = w.ray
		ray.force_raycast_update()
		w.contact = ray.is_colliding()
		grounded += int(w.contact)
		w.comp = clampf(def.rest + def.wheel_r - ray.global_position.distance_to(ray.get_collision_point()), 0.0, def.travel) if w.contact else 0.0
	_animate_wheels(dt)

func _physics_process(dt: float) -> void:
	if puppet:
		if authority:
			ghost_t = maxf(0.0, ghost_t - dt)
			shield_t = maxf(0.0, shield_t - dt)
			if wrecked_t > 0.0:
				wrecked_t -= dt
				if wrecked_t <= 0.0:
					_respawn()
				return
		if wrecked_t <= 0.0:
			_puppet_step(dt)
		return
	if wrecked_t > 0.0:
		wrecked_t -= dt
		if wrecked_t <= 0.0:
			_respawn()
		return
	ghost_t = maxf(0.0, ghost_t - dt)
	# Just respawned: pass through other cars until clear.
	collision_layer = 8 if ghost_t > 0.0 else 2
	collision_mask = (1 | 4) if ghost_t > 0.0 else (1 | 2 | 4)
	shield_t = maxf(0.0, shield_t - dt)
	_drive(dt)
	_animate_wheels(dt)
	# Stuck upside down or on its side for a while: put it back on the road.
	if global_transform.basis.y.dot(UP) < 0.35 and linear_velocity.length() < 4.0:
		upside_t += dt
		if upside_t > 2.0:
			_respawn()
	else:
		upside_t = 0.0
	if global_position.y < -6.0:  # fell in the water
		wreck(null)

func _drive(dt: float) -> void:
	var xf := global_transform
	var up := xf.basis.y
	var fwd := -xf.basis.z
	var v := linear_velocity
	var speed_fwd := v.dot(fwd)
	speed_kmh = absf(speed_fwd) * 3.6
	# Steering: big lock when slow, a lot less at speed (so a full stick is still usable at 250 km/h).
	var t := clampf(absf(speed_fwd) / 55.0, 0.0, 1.0)
	var max_steer := lerpf(def.steer_low, def.steer_high, t)
	var target := -steer_in * max_steer
	steer_angle = move_toward(steer_angle, target, 5.0 * dt)
	var throttle := throttle_in
	var brake := brake_in
	# Brake when slow and nearly stopped = reverse.
	var reversing := brake > 0.5 and speed_fwd < 1.5 and throttle < 0.1
	grounded = 0
	drifting = handbrake_in and absf(speed_fwd) > 8.0
	var top: float = def.top_speed * (1.18 if boost_in and boost_energy > 0.0 else 1.0)
	for w in wheels:
		var ray: RayCast3D = w.ray
		ray.force_raycast_update()
		w.contact = ray.is_colliding()
		if not w.contact:
			w.comp = 0.0
			w.load = 0.0
			continue
		grounded += 1
		var hit := ray.get_collision_point()
		var origin := ray.global_position
		var length: float = def.rest + def.wheel_r
		var comp := clampf(length - origin.distance_to(hit), 0.0, def.travel)
		var comp_v: float = (comp - w.comp) / dt
		w.comp = comp
		var spring: float = def.spring * comp + def.damper * comp_v
		spring = maxf(spring, 0.0)
		if comp >= def.travel * 0.98:
			spring += 4.0 * def.spring * def.travel  # bump stop
		w.load = spring
		var r := hit - global_position
		apply_force(up * spring, r)

		# Tyre: wheel heading (fronts steer), velocity of the contact patch.
		var wf := fwd.rotated(up, steer_angle) if w.front else fwd
		var wr := wf.cross(up)
		var pv := v + angular_velocity.cross(r)
		var lat := pv.dot(wr)
		var lon := pv.dot(wf)
		var mu: float = def.grip
		if not w.front and drifting:
			mu *= 0.42  # handbrake: the rears let go
		var fz := maxf(spring, mass * 9.8 * 0.05)
		var cap := mu * fz
		# Grip curve: rises with slip angle, peaks at ~7°, then eases off to 80%.
		var slip := atan2(lat, absf(lon) + 2.0)
		var a := absf(slip) / 0.12
		var shape := a * 1.15 if a < 1.0 else maxf(0.8, 1.15 - (a - 1.0) * 0.12)
		shape = minf(shape, 1.15)
		var f_lat := -signf(slip) * cap * minf(shape, 1.0)
		# Slow speeds: plain damping of sideways motion (keeps parked cars still).
		var low := clampf(1.0 - absf(lon) / 4.0, 0.0, 1.0)
		f_lat = lerpf(f_lat, clampf(-lat * mass * 0.25 / dt * 0.1, -cap, cap), low)
		w.slip = absf(slip) * clampf(absf(lon) / 10.0, 0.0, 1.0)
		# Drive (rear wheels) and brakes (all four).
		var f_lon := 0.0
		if not w.front:
			if reversing:
				f_lon = -def.engine * 0.35 * brake * 0.5 * clampf(1.0 + speed_fwd / 8.0, 0.0, 1.0)
			elif throttle > 0.0 and speed_fwd < top:
				var p := clampf(speed_fwd / top, 0.0, 1.0)
				var boost := 1.6 if boost_in and boost_energy > 0.0 else 1.0
				f_lon = def.engine * 0.5 * throttle * (1.0 - p * p * 0.85) * boost
		if brake > 0.0 and not reversing:
			f_lon -= signf(lon) * def.brake * 0.25 * brake * clampf(absf(lon), 0.0, 1.0)
		if not w.front and handbrake_in:
			f_lon -= signf(lon) * cap * 0.5
		# Share the grip between cornering and accelerating/braking.
		var total := sqrt(f_lat * f_lat + f_lon * f_lon)
		if total > cap * 1.05:
			var k := cap * 1.05 / total
			f_lat *= k
			f_lon *= k
		apply_force(wr * f_lat + wf * f_lon, r)
	# Air: drag, a little downforce, and rolling resistance.
	apply_central_force(-v * v.length() * 0.42)
	if grounded > 0:
		apply_central_force(-up * v.length_squared() * 0.9)
		apply_central_force(-fwd * signf(speed_fwd) * mass * 0.12)
	# Boost energy drains while used, refills slowly.
	if boost_in and boost_energy > 0.0 and throttle > 0.1:
		boost_energy = maxf(0.0, boost_energy - dt * 0.28)
	else:
		boost_energy = minf(1.0, boost_energy + dt * 0.06)
	# In the air: steer and pitch a little, and keep the nose level-ish.
	if grounded == 0:
		var right := xf.basis.x
		apply_torque((up * -steer_in * 0.8 + right * (throttle - brake) * 0.4) * mass * 1.6)
		var level := up.cross(UP)
		apply_torque(level * mass * 6.0)
	else:
		# Anti-roll: the suspension keeps the body fairly flat in bends and after hits.
		var right := xf.basis.x
		apply_torque(fwd * right.dot(UP) * mass * 9.0 - fwd * angular_velocity.dot(fwd) * mass * 0.8)
		# Stability: damp yaw when not drifting, so the car doesn't spin out on its own.
		if not drifting:
			var yaw := angular_velocity.dot(up)
			var want: float = steer_angle * speed_fwd / (2.0 * def.wheelbase)
			apply_torque(up * (want - yaw) * mass * 1.4 * clampf(absf(speed_fwd) / 20.0, 0.0, 1.0))

## Engine note from a pretend gearbox, tyre squeal from slip, wind from speed.
func _update_audio(dt: float) -> void:
	if _engine == null:
		return
	if not _engine.playing and _engine.is_inside_tree():
		_engine.play(); _tyres.play(); _wind.play()
	var v := absf(linear_velocity.dot(forward()))
	var g := 1
	while g < GEARS.size() - 1 and v > GEARS[g]:
		g += 1
	var lo: float = GEARS[g - 1]
	var hi: float = GEARS[g]
	var want := clampf((v - lo) / (hi - lo), 0.0, 1.0) * 0.75 + 0.25 if g > 1 else clampf(v / hi, 0.0, 1.0)
	if grounded == 0 or drifting:
		want = maxf(want, throttle_in)   # revs flare when the wheels are free
	_rpm = lerpf(_rpm, want, clampf(dt * 10.0, 0.0, 1.0))
	_engine.pitch_scale = 0.55 + _rpm * 1.25 + (0.1 if boost_in and boost_energy > 0.0 else 0.0)
	_engine.volume_db = linear_to_db(0.35 + 0.65 * maxf(throttle_in, 0.3) * (0.6 + _rpm * 0.4)) + (-5.0 if local_slot >= 0 else -11.0)
	var slip := 0.0
	for w in wheels:
		slip = maxf(slip, float(w.slip))
	var squeal := clampf((slip - 0.08) * 5.0, 0.0, 1.0) * clampf(v / 8.0, 0.0, 1.0) if grounded > 0 else 0.0
	_tyres.volume_db = linear_to_db(maxf(squeal, 0.0001)) - 6.0
	_tyres.pitch_scale = 0.9 + squeal * 0.2
	_wind.volume_db = linear_to_db(maxf(clampf((v - 10.0) / 60.0, 0.0, 1.0), 0.0001)) - 8.0
	_wind.pitch_scale = 0.8 + v / 120.0

func _process(dt: float) -> void:
	if wrecked_t > 0.0:
		if _engine and _engine.playing:
			_engine.stop(); _tyres.stop(); _wind.stop()
		return
	_update_audio(dt)

func _animate_wheels(dt: float) -> void:
	var fwd := forward()
	var speed_fwd := linear_velocity.dot(fwd)
	for w in wheels:
		var pivot: Node3D = w.mesh
		var hub_y: float = def.mount_y - (def.rest - w.comp) if w.contact else def.mount_y - def.rest - def.travel * 0.6
		pivot.position = Vector3(w.mount.x, hub_y, w.mount.z)
		pivot.rotation = Vector3(0, steer_angle if w.front else 0.0, 0)
		var spin_node: Node3D = w.spin_node
		w.spin = fmod(w.spin + speed_fwd / def.wheel_r * dt, TAU)
		spin_node.rotation = Vector3(-w.spin, 0, 0)

## Bumping into things: ram damage scales with how fast you hit and how heavy you are.
func _on_body_entered(other: Node) -> void:
	if wrecked_t > 0.0 or ghost_t > 0.0:
		return
	if other is Car:
		var o := other as Car
		if o.ghost_t > 0.0 or o.wrecked_t > 0.0:
			return
		var rel := (linear_velocity - o.linear_velocity)
		var dir := (o.global_position - global_position).normalized()
		var closing := rel.dot(dir)
		if closing > 6.0:
			var dmg := (closing - 6.0) * 1.1 * float(def.ram) / float(o.def.ram) * 0.8
			o.take_damage(dmg, self)
			Sfx.at(self, "hit", (global_position + o.global_position) / 2.0, clampf(-14.0 + closing * 0.4, -14.0, 2.0), 0.7)
	else:
		# Walls: only hard hits hurt.
		var hit := absf(linear_velocity.dot(forward()))
		if hit > 30.0 and absf(angular_velocity.y) < 2.0:
			pass

func take_damage(amount: float, by: Car = null) -> void:
	if not authority:
		return
	if wrecked_t > 0.0 or ghost_t > 0.0 or amount <= 0.0:
		return
	if shield_t > 0.0:
		return
	health -= amount
	if by:
		last_hit_by = by
	damaged.emit(self, amount, by)
	if health <= 0.0:
		wreck(by)

func wreck(by: Car) -> void:
	if wrecked_t > 0.0:
		return
	health = 0.0
	wrecked_t = 3.0
	last_hit_by = by
	freeze = true
	visible = false
	collision_layer = 0
	wrecked.emit(self)

func _respawn() -> void:
	wrecked_t = 0.0
	upside_t = 0.0
	freeze = puppet
	visible = true
	health = def.armour
	global_transform = respawn_xf
	_net_xf = respawn_xf
	_net_lv = -respawn_xf.basis.z * 12.0
	linear_velocity = -respawn_xf.basis.z * 12.0
	angular_velocity = Vector3.ZERO
	ghost_t = 2.0
	respawned.emit(self)

func place(xf: Transform3D) -> void:
	# Before the car joins the scene, set the plain transform (the world sits
	# at the origin); some platforms reset a body placed right after adding it.
	if is_inside_tree():
		global_transform = xf
	else:
		transform = xf
	respawn_xf = xf
	linear_velocity = Vector3.ZERO
	angular_velocity = Vector3.ZERO
