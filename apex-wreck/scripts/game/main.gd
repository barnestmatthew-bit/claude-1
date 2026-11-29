extends Node
## Boot: the lobby where local players join (each keyboard half or pad
## presses its button), pick a car, and the race starts once everyone is
## ready. Command-line options run the game unattended for tests and
## screenshots:  -- --players=2 --ai=6 --autodrive --shot=out.png --shot-at=8 --quit-at=10
## Online test:   -- --host --autodrive        and   -- --join=127.0.0.1 --autodrive

var race: Race
var lobby: Lobby
var net: Net
var _local_inputs := []
var args := {}
var _shot_done := false
var _t := 0.0

func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		var kv := a.trim_prefix("--").split("=", true, 1)
		args[kv[0]] = kv[1] if kv.size() > 1 else "1"
	# Master bus: a little headroom and a limiter so pile-ups don't clip.
	AudioServer.set_bus_volume_db(0, -4.0)
	var lim := AudioEffectHardLimiter.new()
	lim.ceiling_db = -0.5
	AudioServer.add_bus_effect(0, lim)
	if args.has("record"):
		var rec := AudioEffectRecord.new()
		AudioServer.add_bus_effect(0, rec)
		rec.set_recording_active(true)
		get_tree().create_timer(float(args.get("record-for", "12"))).timeout.connect(func():
			rec.set_recording_active(false)
			rec.get_recording().save_to_wav(String(args.record))
			print("recorded ", args.record))
	net = Net.new()
	net.name = "Net"
	add_child(net)
	net.start_received.connect(_on_net_start)
	net.status.connect(func(t): print("[net] ", t))
	if args.has("host") or args.has("join"):
		_net_test()
		return
	if args.has("players") or args.has("autodrive"):
		var n := int(args.get("players", "1"))
		var players := []
		var classes := ["viper", "brawler", "juggernaut", "brawler"]
		for i in n:
			var input: PlayerInput = null
			if args.has("phone"):
				input = PlayerInput.touch(TouchControls.new())
			elif not args.has("autodrive"):
				input = PlayerInput.keyboard(i) if i < 2 else PlayerInput.pad(i - 2)
			players.append({"name": "P%d" % (i + 1), "cls": String(args.get("cls", classes[i])), "input": input})
		start_race({"players": players, "ai": int(args.get("ai", "5")), "laps": int(args.get("laps", "3")), "phone": args.has("phone")})
	else:
		show_lobby()

## Phones (and anything with a touch screen, or --phone): the touch start screen.
func is_phone() -> bool:
	return args.has("phone") or OS.has_feature("web_android") or OS.has_feature("web_ios") \
		or OS.has_feature("android") or OS.has_feature("ios") \
		or (OS.has_feature("web") and DisplayServer.is_touchscreen_available())

func show_lobby() -> void:
	if race:
		race.queue_free()
		race = null
	if is_phone():
		var pm := PhoneMenu.new()
		add_child(pm)
		pm.start_pressed.connect(func(cfg: Dictionary):
			pm.queue_free()
			start_race(cfg))
		return
	lobby = Lobby.new()
	lobby.net = net
	add_child(lobby)
	lobby.start_pressed.connect(func(cfg: Dictionary):
		lobby.queue_free()
		lobby = null
		start_race(cfg))

## Online: the host sent the grid. Hook our own players up to their controls.
func _on_net_start(cfg: Dictionary) -> void:
	var inputs: Array = lobby.local_inputs() if lobby else _local_inputs
	if lobby:
		lobby.queue_free()
		lobby = null
	for p in cfg.players:
		if int(p.peer) == net.my_id():
			var i := int(p.local_index)
			p.input = inputs[i] if i < inputs.size() else null
	start_race(cfg)

## Unattended online test: one AI-driven player per PC; the host starts once someone joins.
func _net_test() -> void:
	_local_inputs = [null]
	var me := [{"name": "Host" if args.has("host") else "Guest", "cls": "brawler" if args.has("host") else "viper"}]
	if args.has("host"):
		net.host()
		net.send_local_players(me)
		net.roster_changed.connect(func():
			if race == null and net.roster.size() >= 2:
				var players := []
				for id in net.roster:
					var list: Array = net.roster[id]
					for i in list.size():
						players.append({"name": list[i].name, "cls": list[i].cls, "peer": int(id), "local_index": i, "color": Color.from_hsv(randf(), 0.8, 0.9)})
				net.host_start({"players": players, "ai": int(args.get("ai", "2")), "laps": 3}))
	else:
		net.roster_changed.connect(func(): if race == null: net.send_local_players(me))
		net.join(String(args.join))

func start_race(cfg: Dictionary) -> void:
	race = Race.new()
	race.name = "Race"
	if net.mode != "offline":
		race.net = net
		net.race = race
	add_child(race)
	race.start(cfg)
	race.finished.connect(func(_res):
		if args.has("players") or args.has("autodrive") or args.has("host") or args.has("join"):
			return
		race._results_ui.closed.connect(show_lobby))

var _dbg_t := 0.0

func _process(dt: float) -> void:
	_t += dt
	if args.has("netdebug") and race:
		_dbg_t += dt
		if _dbg_t > 2.0:
			_dbg_t = 0.0
			var s := "[%s t%.0f]" % [net.mode, race.race_time]
			for c in race.cars:
				s += " %s(%.0f,%.0f v%.0f lap%d)" % [c.driver_name, c.global_position.x, c.global_position.z, c.linear_velocity.length(), int(race.info[c].lap)]
			for c in race.remote_inputs: print("   remote ", c.driver_name, " in ", race.remote_inputs[c], " freeze ", c.freeze, " wr ", c.wrecked_t, " grounded ", c.grounded, " up ", c.global_transform.basis.y)
			if race.own_cars.size(): print("   own thr ", race.own_cars[0].throttle_in, " steer ", race.own_cars[0].steer_in, " brake ", race.own_cars[0].brake_in, " freeze ", race.own_cars[0].freeze)
			print(s)
	if args.has("debug") and race and race.locals.size() > 0:
		_dbg_t += dt
		if _dbg_t > 1.0:
			_dbg_t = 0.0
			var c: Car = race.locals[0].car
			var cam: Camera3D = race.locals[0].cam
			var q := PhysicsRayQueryParameters3D.create(c.global_position + Vector3.UP * 10, c.global_position + Vector3.DOWN * 10, 1)
			var res := c.get_world_3d().direct_space_state.intersect_ray(q)
			print("probe ", res.get("position"), " ", res.get("collider"))
			print("t%.1f car %s up %.2f v %.1f hp %.0f grounded %d | cam %s" % [_t, c.global_position, c.global_transform.basis.y.y, c.linear_velocity.length(), c.health, c.grounded, cam.global_position])
	if args.has("shot") and not _shot_done and _t >= float(args.get("shot-at", "6")):
		_shot_done = true
		await RenderingServer.frame_post_draw
		get_viewport().get_texture().get_image().save_png(String(args.shot))
		print("saved ", args.shot)
	if args.has("quit-at") and _t >= float(args["quit-at"]):
		if race:
			for r in race.results():
				print("%d %-8s %-10s lap-progress %.0f kos %d wrecks %d" % [int(r.place), r.name, r.cls, float(race.info[_car_named(String(r.name))].progress), int(r.kos), int(r.wrecks)])
		get_tree().quit()

func _car_named(n: String) -> Car:
	for c in race.cars:
		if c.driver_name == n:
			return c
	return null
