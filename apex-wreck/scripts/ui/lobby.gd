class_name Lobby
extends Control
## Local lobby. Up to four players join by pressing their device's button:
## Keyboard (WASD) Space · Keyboard (arrows) / · each controller A.
## Left/right picks a car, the button again readies up, B / Esc leaves.
## Up/down on any device changes the number of AI rivals. When everyone who
## joined is ready the race starts.
## Online: H hosts, J joins by IP, N disconnects. Players on other PCs join
## their own lobby the same way and show up in the list; the host's PC
## starts the race for everyone.

signal start_pressed(cfg: Dictionary)

const CLASS_ORDER := ["viper", "brawler", "juggernaut"]
const SLOT_COLOURS := [Color("f5b700"), Color("c8102e"), Color("0f8f8c"), Color("2fa8ff")]
const GRID_COLOURS := ["f5b700", "c8102e", "0f8f8c", "2fa8ff", "ff5fa2", "39d98a", "f28c18", "7a3fb8"]

var net: Net
var _ip: LineEdit
var _net_label: Label
var _net_status := "Offline.  H: host a game   ·   J: join a game"

var joined: Array[Dictionary] = []   ## {dev, input, cls, ready}
var ai_count := 5
var laps := 3
var _cards: Array[Control] = []
var _info: Label
var _go_t := -1.0

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var bg := ColorRect.new(); bg.color = Color(0.04, 0.05, 0.09); bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(bg)
	var title := Label.new(); title.text = "APEX WRECK"
	title.add_theme_font_size_override("font_size", 84)
	title.add_theme_color_override("font_color", Color("ffb000"))
	title.position = Vector2(80, 50)
	add_child(title)
	var sub := Label.new(); sub.text = "Harbour Run  ·  combat racing"
	sub.add_theme_font_size_override("font_size", 24)
	sub.add_theme_color_override("font_color", Color(1, 1, 1, 0.6))
	sub.position = Vector2(86, 160)
	add_child(sub)
	for i in 4:
		var card := Control.new()
		card.position = Vector2(80 + i * 365, 230)
		card.size = Vector2(345, 470)
		card.draw.connect(_draw_card.bind(i))
		add_child(card)
		_cards.append(card)
	_info = Label.new()
	_info.position = Vector2(80, 730)
	_info.add_theme_font_size_override("font_size", 22)
	_info.add_theme_color_override("font_color", Color(1, 1, 1, 0.75))
	add_child(_info)
	_net_label = Label.new()
	_net_label.position = Vector2(80, 800)
	_net_label.add_theme_font_size_override("font_size", 20)
	_net_label.add_theme_color_override("font_color", Color("2fa8ff"))
	add_child(_net_label)
	_ip = LineEdit.new()
	_ip.placeholder_text = "Host IP address, then Enter"
	_ip.position = Vector2(1100, 795); _ip.size = Vector2(400, 40)
	_ip.visible = false
	_ip.text_submitted.connect(func(t: String):
		_ip.visible = false
		_ip.release_focus()
		if t.strip_edges() != "":
			net.join(t.strip_edges()))
	add_child(_ip)
	if net:
		net.status.connect(func(t: String): _net_status = t; _refresh())
		net.roster_changed.connect(func(): _send_roster(); _refresh())
	_refresh()

func _send_roster() -> void:
	if net == null or net.mode == "offline":
		return
	var list := []
	for i in joined.size():
		list.append({"name": "P%d" % (i + 1), "cls": joined[i].cls, "lo": joined[i].lo})
	net.send_local_players(list)

func _dev_of(e: InputEvent) -> String:
	if e is InputEventJoypadButton or e is InputEventJoypadMotion:
		return "joy%d" % e.device
	if e is InputEventKey:
		var k: int = (e as InputEventKey).physical_keycode
		if k in [KEY_W, KEY_A, KEY_S, KEY_D, KEY_SPACE, KEY_ESCAPE, KEY_ENTER, KEY_TAB, KEY_F, KEY_G, KEY_R]:
			return "kb0"
		if k in [KEY_UP, KEY_DOWN, KEY_LEFT, KEY_RIGHT, KEY_SLASH, KEY_BACKSPACE, KEY_KP_ENTER, KEY_K, KEY_L, KEY_O]:
			return "kb1"
	return ""

## Turns an input event into one of: join, back, left, right, up, down.
func _action(e: InputEvent) -> String:
	if e is InputEventKey and e.pressed and not e.echo:
		match (e as InputEventKey).physical_keycode:
			KEY_SPACE, KEY_ENTER, KEY_SLASH, KEY_KP_ENTER: return "join"
			KEY_F, KEY_K: return "w1"
			KEY_G, KEY_L: return "w2"
			KEY_R, KEY_O: return "def"
			KEY_ESCAPE, KEY_BACKSPACE: return "back"
			KEY_A, KEY_LEFT: return "left"
			KEY_D, KEY_RIGHT: return "right"
			KEY_W, KEY_UP: return "up"
			KEY_S, KEY_DOWN: return "down"
	elif e is InputEventJoypadButton and e.pressed:
		match (e as InputEventJoypadButton).button_index:
			JOY_BUTTON_A, JOY_BUTTON_START: return "join"
			JOY_BUTTON_RIGHT_SHOULDER: return "w1"
			JOY_BUTTON_LEFT_SHOULDER: return "w2"
			JOY_BUTTON_Y: return "def"
			JOY_BUTTON_B: return "back"
			JOY_BUTTON_DPAD_LEFT: return "left"
			JOY_BUTTON_DPAD_RIGHT: return "right"
			JOY_BUTTON_DPAD_UP: return "up"
			JOY_BUTTON_DPAD_DOWN: return "down"
	return ""

func _input(e: InputEvent) -> void:
	if _ip.has_focus():
		if e is InputEventKey and e.pressed and e.physical_keycode == KEY_ESCAPE:
			_ip.visible = false
			_ip.release_focus()
		return
	if e is InputEventKey and e.pressed and not e.echo and net:
		match (e as InputEventKey).physical_keycode:
			KEY_H:
				if net.mode == "offline" and net.host() == OK:
					_send_roster()
				return
			KEY_J:
				if net.mode == "offline":
					_ip.visible = true
					_ip.grab_focus()
					get_viewport().set_input_as_handled()
				return
			KEY_N:
				if net.mode != "offline":
					net.leave()
					_net_status = "Offline.  H: host a game   ·   J: join a game"
				return
	var dev := _dev_of(e)
	var act := _action(e)
	if dev == "" or act == "":
		return
	var idx := -1
	for i in joined.size():
		if joined[i].dev == dev:
			idx = i
	match act:
		"join":
			if idx < 0 and joined.size() < 4:
				var input := PlayerInput.pad(int(dev.substr(3))) if dev.begins_with("joy") else PlayerInput.keyboard(int(dev.substr(2)))
				var cls: String = CLASS_ORDER[joined.size() % 3]
				joined.append({"dev": dev, "input": input, "cls": cls, "lo": (CarDefs.DEFAULT_LOADOUT[cls] as Array).duplicate(), "ready": false})
			elif idx >= 0:
				joined[idx].ready = not bool(joined[idx].ready)
		"back":
			if idx >= 0:
				if bool(joined[idx].ready):
					joined[idx].ready = false
				else:
					joined.remove_at(idx)
		"left", "right":
			if idx >= 0 and not bool(joined[idx].ready):
				var c := CLASS_ORDER.find(joined[idx].cls)
				c = (c + (1 if act == "right" else -1) + 3) % 3
				joined[idx].cls = CLASS_ORDER[c]
				joined[idx].lo = (CarDefs.DEFAULT_LOADOUT[CLASS_ORDER[c]] as Array).duplicate()
		"w1", "w2", "def":
			if idx >= 0 and not bool(joined[idx].ready):
				joined[idx].lo = cycle_loadout(joined[idx].lo, ["w1", "w2", "def"].find(act))
		"up":
			ai_count = mini(ai_count + 1, 11)
		"down":
			ai_count = maxi(ai_count - 1, 0)
	_send_roster()
	_refresh()

func _process(dt: float) -> void:
	var all_ready := not joined.is_empty()
	for j in joined:
		if not bool(j.ready):
			all_ready = false
	if net and net.mode == "client":
		all_ready = false   # the host starts the race
	if all_ready:
		if _go_t < 0.0:
			_go_t = 1.5
		_go_t -= dt
		if _go_t <= 0.0:
			_start()
	else:
		_go_t = -1.0
	_refresh_info()

const WEAPON_CHOICES := ["chaingun", "missiles", "mines"]
const DEFENCE_CHOICES := ["shield", "flares"]

## Next choice for one slot of a loadout; the two weapon slots never match.
static func cycle_loadout(lo: Array, slot: int) -> Array:
	var out := lo.duplicate()
	if slot == 2:
		out[2] = DEFENCE_CHOICES[(DEFENCE_CHOICES.find(out[2]) + 1) % DEFENCE_CHOICES.size()]
		return out
	var i := WEAPON_CHOICES.find(out[slot])
	for k in WEAPON_CHOICES.size():
		i = (i + 1) % WEAPON_CHOICES.size()
		if WEAPON_CHOICES[i] != out[1 - slot]:
			break
	out[slot] = WEAPON_CHOICES[i]
	return out

func _start() -> void:
	set_process(false)
	set_process_input(false)
	var players := []
	var me := net.my_id() if net else 1
	for i in joined.size():
		players.append({"name": "P%d" % (i + 1), "cls": joined[i].cls, "loadout": joined[i].lo, "peer": me, "local_index": i})
	if net and net.mode == "host":
		for id in net.roster:
			if int(id) == me:
				continue
			var list: Array = net.roster[id]
			for i in list.size():
				players.append({"name": "%s·%d" % [String(list[i].name), int(id) % 1000], "cls": String(list[i].cls), "loadout": list[i].get("lo", CarDefs.DEFAULT_LOADOUT[String(list[i].cls)]), "peer": int(id), "local_index": i})
	for i in players.size():
		players[i].color = Color(GRID_COLOURS[i % GRID_COLOURS.size()])
	var cfg := {"players": players, "ai": mini(ai_count, maxi(0, 12 - players.size())), "laps": laps}
	if net and net.mode == "host":
		net.host_start(cfg)   # everyone (us included) starts from this
	else:
		start_pressed.emit(cfg)

## The inputs for this PC's players, in the order they joined.
func local_inputs() -> Array:
	var out := []
	for j in joined:
		out.append(j.input)
	return out

func _refresh() -> void:
	for c in _cards:
		c.queue_redraw()
	_refresh_info()

func _refresh_info() -> void:
	var t := "AI rivals: %d   (up / down to change)      Laps: %d" % [ai_count, laps]
	if _go_t >= 0.0:
		t += "      Starting…"
	elif joined.is_empty():
		t += "\nPress  Space (WASD keyboard)  ·  / (arrow keys)  ·  A on a controller  to join"
	else:
		t += "\nLeft / right: pick a car   ·   weapon / defence buttons change the loadout   ·   your join button again when ready   ·   B / Esc to leave"
	_info.text = t
	if _net_label:
		var n := _net_status
		if net and net.mode != "offline":
			n += "\nOnline players on other PCs: %d" % net.remote_player_count()
			if net.mode == "client":
				n += "   ·   waiting for the host to start   ·   N: leave"
			else:
				n += "   ·   N: stop hosting"
		_net_label.text = n

func _draw_card(i: int) -> void:
	var card := _cards[i]
	var f := ThemeDB.fallback_font
	var r := Rect2(Vector2.ZERO, card.size)
	if i >= joined.size():
		card.draw_rect(r, Color(1, 1, 1, 0.04))
		card.draw_rect(r, Color(1, 1, 1, 0.15), false, 2.0)
		card.draw_string(f, Vector2(0, r.size.y / 2), "P%d  —  press to join" % (i + 1), HORIZONTAL_ALIGNMENT_CENTER, r.size.x, 22, Color(1, 1, 1, 0.4))
		return
	var j: Dictionary = joined[i]
	var d: Dictionary = CarDefs.CLASSES[j.cls]
	var col: Color = SLOT_COLOURS[i]
	card.draw_rect(r, Color(col, 0.12))
	card.draw_rect(r, col, false, 3.0)
	card.draw_string(f, Vector2(20, 44), "P%d" % (i + 1), HORIZONTAL_ALIGNMENT_LEFT, -1, 34, col)
	card.draw_string(f, Vector2(20, 76), (j.input as PlayerInput).describe(), HORIZONTAL_ALIGNMENT_LEFT, -1, 18, Color(1, 1, 1, 0.6))
	card.draw_string(f, Vector2(0, 150), "◀   %s   ▶" % String(d.name).to_upper(), HORIZONTAL_ALIGNMENT_CENTER, r.size.x, 34, Color.WHITE)
	card.draw_string(f, Vector2(0, 182), String(d.role), HORIZONTAL_ALIGNMENT_CENTER, r.size.x, 18, Color(1, 1, 1, 0.6))
	var stats := [["SPEED", (float(d.top_speed) - 55.0) / 22.0], ["ARMOUR", float(d.armour) / 230.0], ["GRIP", (float(d.grip) - 1.0) / 0.4], ["RAM", float(d.ram) / 1.7]]
	var y := 220.0
	for s in stats:
		card.draw_string(f, Vector2(20, y + 14), String(s[0]), HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Color(1, 1, 1, 0.6))
		card.draw_rect(Rect2(110, y, 210, 14), Color(1, 1, 1, 0.1))
		card.draw_rect(Rect2(110, y, 210 * clampf(float(s[1]), 0.05, 1.0), 14), col)
		y += 30.0
	var lo: Array = j.lo
	y += 14.0
	for k in lo.size():
		card.draw_string(f, Vector2(20, y), ("DEFENCE  " if k == 2 else "WEAPON %d  " % (k + 1)) + String(CarDefs.WEAPONS[lo[k]].name), HORIZONTAL_ALIGNMENT_LEFT, -1, 17, Color.WHITE)
		y += 28.0
	if bool(j.ready):
		card.draw_rect(Rect2(0, r.size.y - 56, r.size.x, 56), col)
		card.draw_string(f, Vector2(0, r.size.y - 18), "READY", HORIZONTAL_ALIGNMENT_CENTER, r.size.x, 30, Color.BLACK)
