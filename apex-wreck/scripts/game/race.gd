class_name Race
extends Node
## One race: builds the world (sky, sun, track, cars), gives each local player
## their own camera, viewport and HUD (split screen), fills the grid with AI,
## runs the countdown and the laps, keeps positions and knockouts, and shows
## results at the end.

signal finished(results: Array)

const AI_NAMES := ["Vex", "Rook", "Nova", "Diesel", "Kestrel", "Jinx", "Talon", "Mako", "Blitz", "Onyx", "Saber", "Fang"]
const AI_COLOURS := ["e8e8e8", "1f6fe0", "f28c18", "7a3fb8", "2c9c5a", "111318", "ff5fa2", "c9a227"]

var config := {}
var laps := 3
var track: Track
var combat: Combat
var cars: Array[Car] = []
var info := {}                 ## car -> race progress
var locals: Array[Dictionary] = []   ## {input, car, cam, hud, vp}
var ai := {}                   ## car -> AIDriver
var state := "countdown"
var countdown := 3.5
var race_time := 0.0
var feed: Array[Dictionary] = []
var world: Node3D
var _finish_wait := -1.0
var _results_ui: Control
var net: Net                   ## set for online races
var remote_cars := {}          ## host: "peer:index" -> car
var remote_inputs := {}        ## host: car -> PackedFloat32Array of controls
var own_cars: Array[Car] = []  ## cars driven on this PC

## The sharpen-and-grade "lens" over each view (Settings, or --lens=0/1 to compare).
func use_lens() -> bool:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--lens="):
			return a.ends_with("1")
	return bool(Settings.get_value("lens"))

func is_client() -> bool:
	return net != null and net.mode == "client"

func my_peer() -> int:
	return net.my_id() if net else 1

var phone := false   ## lighter graphics for phones / the web build

func start(cfg: Dictionary) -> void:
	config = cfg
	phone = bool(cfg.get("phone", false))
	# Phones run physics 60 times a second (PC: 120); half the CPU work per second.
	var hz := 60 if phone else 120
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--phys="):
			hz = int(a.split("=")[1])
	Engine.physics_ticks_per_second = hz
	Engine.max_physics_steps_per_frame = 4 if hz <= 60 else 8
	laps = int(cfg.get("laps", 3))
	world = Node3D.new()
	world.name = "World"
	add_child(world)
	_build_environment()
	track = Track.new()
	world.add_child(track)
	track.build()
	if OS.get_cmdline_user_args().has("--debug"):
		print("track length %.1f samples %d curve points %d baked %d grid0 %s" % [track.length, track.samples.size(), track.curve.point_count, track.curve.get_baked_points().size(), track.grid_xf(0).origin])
	combat = Combat.new()
	combat.cosmetic = is_client()
	world.add_child(combat)
	combat.hit.connect(_on_hit)
	_spawn_cars()
	_place_crates()
	_build_views()

# ---------- world ----------
func _build_environment() -> void:
	var env := Environment.new()
	# A photographed sky (Poly Haven HDRI): lights the scene and fills the reflections.
	var sky := Sky.new()
	var pano := PanoramaSkyMaterial.new()
	pano.panorama = load("res://assets/sky/sky.jpg")
	pano.energy_multiplier = 1.0
	sky.sky_material = pano
	sky.radiance_size = Sky.RADIANCE_SIZE_128 if phone else Sky.RADIANCE_SIZE_256
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = 0.75
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 0.9
	env.tonemap_white = 6.0
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--tonemap="):   # tests: compare tone mappers
			env.tonemap_mode = int(a.split("=")[1])
	env.glow_enabled = true
	env.glow_intensity = 0.55
	env.glow_bloom = 0.05
	env.glow_hdr_threshold = 1.1
	env.fog_enabled = true
	env.fog_light_color = Color(0.72, 0.78, 0.86)
	env.fog_density = 0.0006
	env.fog_sky_affect = 0.0
	env.adjustment_enabled = true
	env.adjustment_saturation = 1.12
	env.adjustment_contrast = 1.08
	var we := WorldEnvironment.new()
	we.environment = env
	world.add_child(we)
	var sun := DirectionalLight3D.new()
	sun.light_color = Color(1.0, 0.95, 0.88)
	sun.light_energy = 2.1
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 90.0 if phone else 220.0
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS if phone else DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	world.add_child(sun)
	# Point the sun where it is in the photo (u, v of its brightest pixel).
	sun.look_at_from_position(Vector3.ZERO, -sun_dir(SKY_SUN_UV))

const SKY_SUN_UV := Vector2(1218.0 / 2048.0, 239.0 / 1024.0)

## Direction toward a point of the panorama sky at texture coords `uv`.
static func sun_dir(uv: Vector2) -> Vector3:
	var phi := (uv.x - 0.5) * TAU
	var el := (0.5 - uv.y) * PI
	return Vector3(-sin(phi) * cos(el), sin(el), cos(phi) * cos(el)).normalized()

func _spawn_cars() -> void:
	var slot := 0
	var players: Array = config.get("players", [])
	for i in players.size():
		var p: Dictionary = players[i]
		var cls := String(p.get("cls", "brawler"))
		var col: Color = p.get("color", CarDefs.CLASSES[cls].color)
		var car := _make_car(cls, String(p.get("name", "P%d" % (i + 1))), col, slot, p.get("loadout", []))
		var peer := int(p.get("peer", my_peer()))
		if peer == my_peer():
			car.local_slot = locals.size()
			var input = p.get("input")
			if input == null:
				ai[car] = AIDriver.new(0.85)
			locals.append({"input": input, "car": car})
			own_cars.append(car)
		else:
			car.local_slot = -2   # a person on another PC: their PC moves the car
			remote_cars["%d:%d" % [peer, int(p.get("local_index", 0))]] = car
			car.puppet = true
		slot += 1
	var n_ai := int(config.get("ai", 5))
	var classes := ["viper", "brawler", "juggernaut"]
	for i in n_ai:
		var cls: String = classes[(i + 1) % 3]
		# AI loadouts vary by grid slot (the same on every PC online).
		var lo := ["chaingun" if i % 2 == 0 else "missiles", "shield" if (i / 2) % 2 == 0 else "flares"]
		var car := _make_car(cls, AI_NAMES[i % AI_NAMES.size()], Color(AI_COLOURS[i % AI_COLOURS.size()]), slot, lo)
		car.is_ai = true
		if is_client():
			car.puppet = true
		else:
			ai[car] = AIDriver.new(randf_range(0.6, 0.95))
		slot += 1

func _make_car(cls: String, nm: String, col: Color, slot: int, loadout: Array = []) -> Car:
	var car := Car.new()
	car.authority = not is_client()
	car.setup(cls, nm, col)
	car.net_id = slot
	car.place(track.grid_xf(slot))
	world.add_child(car)
	var w := Weapons.new()
	if loadout.size() != 2:
		loadout = CarDefs.DEFAULT_LOADOUT[cls]
	w.setup(car, combat, loadout)
	car.add_child(w)
	car.weapons = w
	cars.append(car)
	combat.cars.append(car)
	var off := track.offset_of(car.global_position)
	info[car] = {"lap": -1 if off > track.length / 2.0 else 0, "off": off, "half": true, "progress": 0.0,
		"finished": false, "time": 0.0, "place": slot + 1, "kos": 0, "wrecks": 0, "best": 0.0, "lap_start": 0.0, "off_t": 0.0}
	car.wrecked.connect(_on_wrecked)
	return car

func _place_crates() -> void:
	# Ammo crates in rows across the road at a few spots round the lap.
	for f in [0.18, 0.43, 0.68, 0.9]:
		for lat in [-4.0, 0.0, 4.0]:
			combat.add_crate(track.xf_at(track.length * f, lat).origin - Vector3.UP * 0.6)

# ---------- split screen ----------
func _build_views() -> void:
	var n := locals.size()
	var grid := GridContainer.new()
	grid.columns = 1 if n == 1 else 2
	grid.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	grid.add_theme_constant_override("h_separation", 4)
	grid.add_theme_constant_override("v_separation", 4)
	var ui := CanvasLayer.new()
	add_child(ui)
	var bg := ColorRect.new(); bg.color = Color.BLACK; bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	ui.add_child(bg)
	ui.add_child(grid)
	for i in n:
		var lp: Dictionary = locals[i]
		var cont := SubViewportContainer.new()
		cont.stretch = true
		cont.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		cont.size_flags_vertical = Control.SIZE_EXPAND_FILL
		# Two players: one above the other, full width.
		if n == 2:
			grid.columns = 1
		grid.add_child(cont)
		var vp := SubViewport.new()
		vp.msaa_3d = Viewport.MSAA_2X
		vp.audio_listener_enable_3d = i == 0
		vp.world_3d = world.get_world_3d()
		cont.add_child(vp)
		var cam := ChaseCamera.new()
		cam.far = 1500.0
		vp.add_child(cam)
		cam.current = true
		cam.follow(lp.car)
		var hud := Hud.new()
		cont.add_child(hud)
		hud.setup(self, lp.car, cam)
		if lp.input and (lp.input as PlayerInput).kind == "touch":
			hud.compact = true
			var tc: TouchControls = (lp.input as PlayerInput).touch_ui
			tc.car = lp.car
			tc.track = track
			(lp.car.weapons as Weapons).auto_defend = true   # one less button on a phone
			cont.add_child(tc)
		if phone:
			cam.near = 0.25   # more depth precision on phones: no shimmering where surfaces meet
			# Phone GPUs do MSAA cheaply; draw the 3D at about 720 lines and the UI at full sharpness.
			vp.msaa_3d = Viewport.MSAA_4X
			var screen_h := get_viewport().get_visible_rect().size.y
			vp.scaling_3d_scale = clampf(720.0 / maxf(screen_h, 1.0), 0.4, 1.0)
			lp.max_scale = clampf(800.0 / maxf(screen_h, 1.0), 0.4, 1.0)   # may climb a little if there's headroom
			for a in OS.get_cmdline_user_args():
				if a.begins_with("--scale3d="):   # tests: pretend to be a high-density phone
					vp.scaling_3d_scale = float(a.split("=")[1])
			cam.far = 900.0
		if use_lens():
			var lens := ShaderMaterial.new()
			lens.shader = load("res://shaders/lens.gdshader")
			lens.set_shader_parameter("render_scale", vp.scaling_3d_scale)
			lens.set_shader_parameter("sharpness", 0.6 if phone else 0.4)
			cont.material = lens
		lp.cam = cam
		if not lp.has("max_scale"):
			lp.max_scale = vp.scaling_3d_scale
		lp.hud = hud
		lp.vp = vp
	if n == 3:
		# Fourth quarter shows the whole track from above.
		var cont := SubViewportContainer.new(); cont.stretch = true
		cont.size_flags_horizontal = Control.SIZE_EXPAND_FILL; cont.size_flags_vertical = Control.SIZE_EXPAND_FILL
		grid.add_child(cont)
		var vp := SubViewport.new(); vp.world_3d = world.get_world_3d(); cont.add_child(vp)
		var cam := Camera3D.new(); cam.far = 2000.0; vp.add_child(cam); cam.current = true
		cam.position = Vector3(0, 420, 260); cam.look_at(Vector3(0, 0, 0))

# ---------- tick ----------
func _physics_process(dt: float) -> void:
	# Where every car is on the lap, once per tick (AI, steering help and laps all use it).
	for c in cars:
		if c.wrecked_t <= 0.0:
			c.track_d = track.locate(c.global_position, c.track_d)
		else:
			c.track_d = -1.0
	for lp in locals:
		var input = lp.input
		var car: Car = lp.car
		if input:
			(input as PlayerInput).apply(car, dt)
			if (input as PlayerInput).camera_pressed:
				(lp.cam as ChaseCamera).cycle()
	for car in ai:
		(ai[car] as AIDriver).apply(car, track, combat, dt)
	for car in remote_inputs:
		_apply_controls(car, remote_inputs[car])
	if is_client():
		if state == "countdown":
			for c in own_cars:
				c.throttle_in = 0.0; c.brake_in = 0.0; c.handbrake_in = true; c.boost_in = false
				c.fire1_in = false; c.fire2_in = false; c.defend_in = false
		return
	if state == "countdown":
		countdown -= dt
		for c in cars:
			c.throttle_in = 0.0; c.brake_in = 0.0; c.handbrake_in = true; c.boost_in = false
			c.fire1_in = false; c.fire2_in = false; c.defend_in = false
		if countdown <= 0.0:
			state = "race"
	elif state == "race":
		race_time += dt
		# Weapons go hot a few seconds in, once the pack has spread out.
		if not combat.weapons_live and race_time > 4.0:
			combat.weapons_live = true
			for lp in locals:
				(lp.hud as Hud).message("WEAPONS HOT", 1.5)
		_track_progress(dt)
	elif state == "done":
		_track_progress(dt)

var _beep := 99
var _fps_t := 0.0
var _fps_frames := 0
var _fps_good := 0
var fps := 0.0

## Phones: measure frames per second and adjust the 3D resolution to hold ~60.
func _adapt_resolution(dt: float) -> void:
	_fps_t += dt
	_fps_frames += 1
	if _fps_t < 1.0:
		return
	fps = _fps_frames / _fps_t
	_fps_t = 0.0
	_fps_frames = 0
	if not phone or state == "countdown":
		return
	for lp in locals:
		var vp: SubViewport = lp.vp
		var s := vp.scaling_3d_scale
		if fps < 52.0 and s > 0.45:
			s = maxf(0.45, s - 0.06)
			_fps_good = 0
		elif fps >= 58.5:
			_fps_good += 1
			if _fps_good >= 3 and s < lp.max_scale:
				s = minf(lp.max_scale, s + 0.04)
				_fps_good = 0
		if s != vp.scaling_3d_scale:
			vp.scaling_3d_scale = s
			var cont := vp.get_parent() as SubViewportContainer
			if cont.material:
				(cont.material as ShaderMaterial).set_shader_parameter("render_scale", s)

func _process(dt: float) -> void:
	_adapt_resolution(dt)
	if state == "countdown" and countdown > 0.0 and countdown <= 3.0 and ceili(countdown) < _beep:
		_beep = ceili(countdown)
		Sfx.ui(self, "beep", -6.0)
	elif state == "race" and _beep > 0:
		_beep = 0
		Sfx.ui(self, "go", -4.0)
	for i in range(feed.size() - 1, -1, -1):
		feed[i].t = float(feed[i].t) - dt * 0.25
		if float(feed[i].t) <= 0.0:
			feed.remove_at(i)
	if _finish_wait > 0.0:
		_finish_wait -= dt
		if _finish_wait <= 0.0:
			_end_race()

func _track_progress(dt: float) -> void:
	var L := track.length
	for car in cars:
		var it: Dictionary = info[car]
		if car.wrecked_t > 0.0:
			continue
		var off := car.track_d if car.track_d >= 0.0 else track.offset_of(car.global_position)
		var prev: float = it.off
		var delta := off - prev
		if off > L * 0.4 and off < L * 0.6:
			it.half = true
		if delta < -L / 2.0 and bool(it.half):
			it.lap = int(it.lap) + 1
			it.half = false
			if int(it.lap) >= 1:
				var lt := race_time - float(it.lap_start)
				if float(it.best) == 0.0 or lt < float(it.best):
					it.best = lt
			it.lap_start = race_time
			if int(it.lap) >= laps and not bool(it.finished):
				_finish(car)
			elif car.local_slot >= 0 and int(it.lap) == laps - 1:
				_hud_of(car).message("FINAL LAP", 2.0)
		elif delta > L / 2.0:
			it.lap = int(it.lap) - 1   # went backwards over the line
		it.off = off
		it.progress = float(it.lap) * L + off
		# Stuck (wedged on a barrier, beached): put it back on the road. AI after
		# 5 s, people after 8 s (they can usually reverse out themselves).
		it.slow_t = float(it.get("slow_t", 0.0)) + dt if car.linear_velocity.length() < 3.0 and not car.puppet else 0.0
		if float(it.slow_t) > (5.0 if ai.has(car) else 8.0) and not bool(it.finished):
			it.slow_t = 0.0
			if OS.get_cmdline_user_args().has("--debug"):
				print("STUCK %s at %s lat %.1f t%.0f" % [car.driver_name, car.global_position, track.lateral_of(car.global_position, off), race_time])
			car._respawn()
		# Respawn point follows the car while it's on the road and upright.
		var lat := track.lateral_of(car.global_position, off)
		if absf(lat) < Track.WIDTH / 2.0 + 1.0 and car.grounded >= 3:
			car.respawn_xf = track.xf_at(off - 6.0, clampf(lat, -3.0, 3.0))
		# Off the course (over a barrier or into the yards): bring it back.
		if absf(lat) > Track.WIDTH / 2.0 + Track.RUNOFF + 2.0:
			it.off_t = float(it.off_t) + dt
			if float(it.off_t) > 2.5:
				it.off_t = 0.0
				car.wreck(null)
		else:
			it.off_t = 0.0
	# Positions: finishers by time, the rest by distance covered.
	var order := cars.duplicate()
	order.sort_custom(func(a, b):
		var ia: Dictionary = info[a]; var ib: Dictionary = info[b]
		if bool(ia.finished) != bool(ib.finished): return bool(ia.finished)
		if bool(ia.finished): return float(ia.time) < float(ib.time)
		return float(ia.progress) > float(ib.progress))
	for i in order.size():
		info[order[i]].place = i + 1

func _finish(car: Car) -> void:
	var it: Dictionary = info[car]
	it.finished = true
	it.time = race_time
	ai[car] = ai.get(car, AIDriver.new(0.5))  # cruise on after the flag
	if _finish_wait < 0.0:
		_finish_wait = 30.0
	var humans_done := true
	for c in cars:
		if c.local_slot != -1 and not bool(info[c].finished):
			humans_done = false
	if humans_done:
		_finish_wait = minf(_finish_wait, 4.0)

func _hud_of(car: Car) -> Hud:
	for lp in locals:
		if lp.car == car:
			return lp.hud
	return null

func info_of(car: Car) -> Dictionary:
	return info[car]

func uses_pad(car: Car) -> bool:
	for lp in locals:
		if lp.car == car and lp.input:
			return (lp.input as PlayerInput).kind == "joy"
	return false

func key_layout(car: Car) -> int:
	for lp in locals:
		if lp.car == car and lp.input:
			return (lp.input as PlayerInput).scheme
	return 0

# ---------- events ----------
func _on_hit(victim: Car, by: Car, amount: float, weapon: String) -> void:
	if OS.get_cmdline_user_args().has("--debug"):
		print("%.1f hit %s by %s %.0f %s" % [race_time, victim.driver_name, by.driver_name if by else "-", amount, weapon])

func add_feed(text: String) -> void:
	feed.push_front({"text": text, "t": 4.0})
	if feed.size() > 5:
		feed.pop_back()

func _on_wrecked(car: Car) -> void:
	if is_client():
		combat._boom(car.global_position + Vector3.UP * 0.6, 1.8)
		return
	var it: Dictionary = info[car]
	it.wrecks = int(it.wrecks) + 1
	combat._boom(car.global_position + Vector3.UP * 0.6, 1.8)
	var by := car.last_hit_by
	var text := "%s wrecked" % car.driver_name
	if by and by != car:
		info[by].kos = int(info[by].kos) + 1
		text = "%s  >  %s" % [by.driver_name, car.driver_name]
		var h := _hud_of(by)
		if h:
			h.message("KNOCKOUT", 1.2)
	add_feed(text)
	if net:
		net.send_feed(text)

func results() -> Array:
	var out := []
	var order := cars.duplicate()
	order.sort_custom(func(a, b): return int(info[a].place) < int(info[b].place))
	for c in order:
		var it: Dictionary = info[c]
		out.append({"name": c.driver_name, "cls": c.class_id, "place": it.place, "time": it.time if it.finished else -1.0,
			"best": it.best, "kos": it.kos, "wrecks": it.wrecks, "human": c.local_slot != -1})
	return out

func _end_race() -> void:
	state = "done"
	var res := results()
	_results_ui = Results.new()
	var layer := CanvasLayer.new(); layer.layer = 5
	add_child(layer)
	layer.add_child(_results_ui)
	_results_ui.show_results(res)
	finished.emit(res)
	if net:
		net.send_results(res)

# ---------- online ----------
const STATES := ["countdown", "race", "done"]

func _apply_controls(car: Car, d: PackedFloat32Array) -> void:
	if d.size() < 8:
		return
	car.steer_in = d[0]; car.throttle_in = d[1]; car.brake_in = d[2]
	car.handbrake_in = d[3] > 0.5; car.boost_in = d[4] > 0.5
	car.fire1_in = d[5] > 0.5; car.fire2_in = d[6] > 0.5; car.defend_in = d[7] > 0.5

const IN_FLOATS := 22

## Client: each of this PC's cars: its controls (8) and where it is (14), in local order.
## Clients move their own cars (no input lag); the host decides damage, wrecks and laps.
func net_local_inputs() -> PackedFloat32Array:
	var out := PackedFloat32Array()
	for c in own_cars:
		var q := c.global_transform.basis.get_rotation_quaternion()
		var p := c.global_position
		out.append_array([c.steer_in, c.throttle_in, c.brake_in, float(c.handbrake_in), float(c.boost_in), float(c.fire1_in), float(c.fire2_in), float(c.defend_in),
			p.x, p.y, p.z, q.x, q.y, q.z, q.w, c.linear_velocity.x, c.linear_velocity.y, c.linear_velocity.z,
			c.angular_velocity.x, c.angular_velocity.y, c.angular_velocity.z, c.steer_angle])
	return out

## Host: a client's cars.
func net_apply_inputs(peer: int, data: PackedFloat32Array) -> void:
	for i in data.size() / IN_FLOATS:
		var car: Car = remote_cars.get("%d:%d" % [peer, i])
		if car == null:
			continue
		var o := i * IN_FLOATS
		remote_inputs[car] = data.slice(o, o + 8)
		# Ignore positions while wrecked and just after a respawn (old packets still in flight).
		if car.wrecked_t > 0.0 or car.ghost_t > 1.5:
			continue
		var xf := Transform3D(Basis(Quaternion(data[o + 11], data[o + 12], data[o + 13], data[o + 14])), Vector3(data[o + 8], data[o + 9], data[o + 10]))
		car.net_target(xf, Vector3(data[o + 15], data[o + 16], data[o + 17]), Vector3(data[o + 18], data[o + 19], data[o + 20]), data[o + 21])

func net_peer_left(peer: int) -> void:
	for key in remote_cars.keys():
		if String(key).begins_with("%d:" % peer):
			var car: Car = remote_cars[key]
			remote_inputs.erase(car)
			if not is_client():
				ai[car] = AIDriver.new(0.7)   # an AI takes over the car
				car.driver_name += " (AI)"

## Host: every car's state in one packet.
func net_snapshot() -> PackedFloat32Array:
	var d := PackedFloat32Array([race_time, float(STATES.find(state)), countdown, float(combat.weapons_live)])
	for c in cars:
		var it: Dictionary = info[c]
		var q := c.global_transform.basis.get_rotation_quaternion()
		var p := c.global_position
		var flags := int(c.fire1_in) | int(c.fire2_in) << 1 | int(c.defend_in) << 2 | int(c.boost_in) << 3 | int(bool(it.finished)) << 4
		d.append_array([p.x, p.y, p.z, q.x, q.y, q.z, q.w,
			c.linear_velocity.x, c.linear_velocity.y, c.linear_velocity.z,
			c.angular_velocity.x, c.angular_velocity.y, c.angular_velocity.z,
			c.health, c.wrecked_t, c.ghost_t, c.shield_t,
			float(it.lap), float(it.place), float(it.kos), c.steer_angle, float(flags)])
	return d

## Client: take the host's view of the race.
func net_apply_snapshot(d: PackedFloat32Array) -> void:
	if d.size() < 4 + cars.size() * Net.FLOATS:
		return
	race_time = d[0]
	state = STATES[clampi(int(d[1]), 0, 2)]
	countdown = d[2]
	combat.weapons_live = d[3] > 0.5
	for i in cars.size():
		var o := 4 + i * Net.FLOATS
		var c := cars[i]
		var it: Dictionary = info[c]
		it.lap = int(d[o + 17]); it.place = int(d[o + 18]); it.kos = int(d[o + 19])
		var flags := int(d[o + 21])
		it.finished = flags & 16 != 0
		var pos := Vector3(d[o], d[o + 1], d[o + 2])
		var rot := Quaternion(d[o + 3], d[o + 4], d[o + 5], d[o + 6])
		var lv := Vector3(d[o + 7], d[o + 8], d[o + 9])
		var av := Vector3(d[o + 10], d[o + 11], d[o + 12])
		var wrecked := d[o + 14] > 0.0
		c.health = d[o + 13]
		c.ghost_t = d[o + 15]
		c.shield_t = d[o + 16]
		if wrecked and c.wrecked_t <= 0.0:
			c.last_hit_by = null
			c.wreck(null)
		elif not wrecked and c.wrecked_t > 0.0:
			c.respawn_xf = Transform3D(Basis(rot), pos)
			c._respawn()
		c.wrecked_t = d[o + 14] if wrecked else 0.0
		if c.puppet and not own_cars.has(c):
			c.net_target(Transform3D(Basis(rot), pos), lv, av, d[o + 20])
			c.fire1_in = flags & 1 != 0; c.fire2_in = flags & 2 != 0; c.defend_in = flags & 4 != 0; c.boost_in = flags & 8 != 0


func net_results(res: Array) -> void:
	state = "done"
	_results_ui = Results.new()
	var layer := CanvasLayer.new(); layer.layer = 5
	add_child(layer)
	layer.add_child(_results_ui)
	_results_ui.show_results(res)
	finished.emit(res)
