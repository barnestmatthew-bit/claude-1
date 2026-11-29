class_name TouchControls
extends Control
## On-screen controls for phones, multi-touch:
##  · left side: drag left/right anywhere to steer (a slider appears under your thumb)
##  · right side: GAS and BRAKE pedals (gas can be automatic), DRIFT and BOOST
##  · upper right: weapon 1, weapon 2 and defence, showing ammo and cooldown
##  · top middle: camera
## The car reads the fields below through PlayerInput.touch().

var steer := 0.0
var gas := false
var brake := false
var drift := false
var boost := false
var fire1 := false
var fire2 := false
var defend := false
var camera := false
var auto_gas := true
var car: Car

var _touches := {}          ## touch index -> {role, start, pos}
var _btn := {}              ## role -> Rect2
var _font: Font

const BTN_BG := Color(0.05, 0.06, 0.1, 0.45)
const BTN_ON := Color(1.0, 0.69, 0.0, 0.75)
const INK := Color(1, 1, 1, 0.92)
const SHORT := {"chaingun": "GUNS", "missiles": "MISSILE", "mines": "MINES", "shield": "SHIELD", "flares": "FLARES"}

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_font = ThemeDB.fallback_font
	resized.connect(_layout)
	_layout()

func _u() -> float:
	return clampf(size.y / 420.0, 0.6, 2.2)

func _layout() -> void:
	var u := _u()
	var w := size.x
	var h := size.y
	var m := 14.0 * u
	var big := 86.0 * u
	var mid := 62.0 * u
	_btn.clear()
	_btn.gas = Rect2(w - m - big, h - m - big * 1.25, big, big * 1.25)
	_btn.brake = Rect2(w - m * 2 - big * 2, h - m - big, big, big)
	_btn.drift = Rect2(w - m * 2 - big * 2, h - m * 2 - big - mid, mid * 1.2, mid)
	_btn.boost = Rect2(w - m - big, h - m * 2 - big * 1.25 - mid, big, mid)
	_btn.camera = Rect2(w - m - mid, m, mid, mid * 0.55)
	_btn.defend = Rect2(w - m - mid * 1.5, m * 2 + mid * 0.55, mid * 1.5, mid * 0.8)
	_btn.fire1 = Rect2(w - m - mid * 1.5, _btn.defend.end.y + m, mid * 1.5, mid)
	_btn.fire2 = Rect2(w - m * 2 - mid * 3.0, _btn.defend.end.y + m, mid * 1.5, mid)

func _input(e: InputEvent) -> void:
	if not visible:
		return
	if e is InputEventScreenTouch:
		var t := e as InputEventScreenTouch
		if t.pressed:
			_touches[t.index] = {"role": _role_at(t.position), "start": t.position, "pos": t.position}
		else:
			_touches.erase(t.index)
		_update()
		get_viewport().set_input_as_handled()
	elif e is InputEventScreenDrag:
		var d := e as InputEventScreenDrag
		if _touches.has(d.index):
			var tt: Dictionary = _touches[d.index]
			tt.pos = d.position
			# Sliding a finger between pedals / buttons switches them.
			if tt.role != "steer":
				var r := _role_at(d.position)
				if r != "steer":
					tt.role = r
		_update()
		get_viewport().set_input_as_handled()

func _role_at(p: Vector2) -> String:
	for role in _btn:
		if (_btn[role] as Rect2).grow(6.0 * _u()).has_point(p):
			return role
	if p.x < size.x * 0.5:
		return "steer"
	return ""

func _update() -> void:
	var held := {}
	steer = 0.0
	for i in _touches:
		var t: Dictionary = _touches[i]
		held[t.role] = true
		if t.role == "steer":
			var dx: float = (t.pos as Vector2).x - (t.start as Vector2).x
			steer = clampf(dx / (70.0 * _u()), -1.0, 1.0)
	gas = held.has("gas")
	brake = held.has("brake")
	drift = held.has("drift")
	boost = held.has("boost")
	fire1 = held.has("fire1")
	fire2 = held.has("fire2")
	defend = held.has("defend")
	camera = held.has("camera")

func _process(_dt: float) -> void:
	queue_redraw()

func _draw() -> void:
	var u := _u()
	_pedal("gas", "AUTO" if auto_gas and not brake else "GAS", gas or (auto_gas and not brake))
	_pedal("brake", "BRAKE", brake)
	_pedal("drift", "DRIFT", drift)
	_pedal("boost", "BOOST", boost, car.boost_energy if car else 1.0)
	_pedal("camera", "CAM", camera)
	var w := car.weapons as Weapons if car else null
	var roles := ["fire1", "fire2", "defend"]
	for i in 3:
		var label: String = ["W1", "W2", "DEF"][i]
		var ready := 1.0
		var extra := ""
		if w and i < w.slots.size():
			var st := w.slot_status(i)
			label = SHORT.get(String(st.id), String(st.id).to_upper())
			ready = float(st.ready)
			extra = String(st.text)
		_pedal(roles[i], label, bool(get(roles[i])), ready, extra)
	# Steering slider under the thumb.
	for i in _touches:
		var t: Dictionary = _touches[i]
		if t.role == "steer":
			var c: Vector2 = t.start
			var r := 70.0 * u
			draw_line(c - Vector2(r, 0), c + Vector2(r, 0), Color(1, 1, 1, 0.35), 6.0 * u, true)
			draw_circle(c, 5.0 * u, Color(1, 1, 1, 0.5))
			draw_circle(c + Vector2(steer * r, 0), 22.0 * u, Color(1, 1, 1, 0.55))
	if not _touches.values().any(func(t): return t.role == "steer"):
		var hint := Vector2(size.x * 0.2, size.y - 40.0 * u)
		draw_string(_font, hint - Vector2(120, 0) * u, "<   drag to steer   >", HORIZONTAL_ALIGNMENT_CENTER, 240 * u, int(18 * u), Color(1, 1, 1, 0.45))

func _pedal(role: String, label: String, on: bool, fill := 1.0, extra := "") -> void:
	var r: Rect2 = _btn[role]
	var u := _u()
	draw_rect(r, BTN_ON if on else BTN_BG)
	if fill < 1.0:
		draw_rect(Rect2(r.position.x, r.end.y - 5 * u, r.size.x * clampf(fill, 0.0, 1.0), 5 * u), Color(1, 1, 1, 0.7))
	else:
		draw_rect(Rect2(r.position.x, r.end.y - 5 * u, r.size.x, 5 * u), Color(1.0, 0.69, 0.0, 0.9))
	draw_rect(r, Color(1, 1, 1, 0.35), false, 2.0 * u)
	var px := int(clampf(r.size.x / 5.0, 11 * u, 20 * u))
	var y := r.position.y + r.size.y * (0.45 if extra != "" else 0.58)
	draw_string(_font, Vector2(r.position.x, y), label, HORIZONTAL_ALIGNMENT_CENTER, r.size.x, px, INK)
	if extra != "":
		draw_string(_font, Vector2(r.position.x, y + px * 1.2), extra, HORIZONTAL_ALIGNMENT_CENTER, r.size.x, px, Color(1.0, 0.75, 0.2))
