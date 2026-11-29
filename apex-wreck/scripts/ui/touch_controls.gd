class_name TouchControls
extends Control
## On-screen controls for phones, multi-touch:
##  · left half: a joystick that appears under your thumb. Left/right steers,
##    pull down to brake (and reverse when stopped), push up for gas when
##    automatic gas is off. Let go and the wheel straightens.
##  · right side: FIRE (your weapon), DRIFT, BOOST, CAM, and ITEM only while
##    you're carrying one (mines from crates). The defence fires itself.
## The car reads the fields below through PlayerInput.touch().

var steer := 0.0
var gas := false
var brake := false
var drift := false
var boost := false
var fire1 := false
var fire2 := false
var defend := false      ## automatic on phones; kept for PlayerInput
var camera := false
var auto_gas := true
var car: Car

var _touches := {}          ## touch index -> {role, start, pos}
var _btn := {}              ## role -> Rect2
var _stick := Vector2.ZERO  ## -1..1 each axis (y down = brake)
var _font: Font

const BTN_BG := Color(0.05, 0.06, 0.1, 0.45)
const BTN_ON := Color(1.0, 0.69, 0.0, 0.75)
const INK := Color(1, 1, 1, 0.92)
const SHORT := {"chaingun": "GUNS", "missiles": "MISSILE", "mines": "MINES"}

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_font = ThemeDB.fallback_font
	resized.connect(_layout)
	_layout()

func _u() -> float:
	return clampf(size.y / 420.0, 0.6, 2.2)

func _radius() -> float:
	return 62.0 * _u()

func _layout() -> void:
	var u := _u()
	var w := size.x
	var h := size.y
	var m := 14.0 * u
	var big := 96.0 * u
	var mid := 70.0 * u
	_btn.clear()
	_btn.fire1 = Rect2(w - m - big, h - m - big, big, big)
	_btn.drift = Rect2(w - m * 2 - big - mid, h - m - mid, mid, mid)
	_btn.boost = Rect2(w - m - big, h - m * 2 - big - mid * 0.75, big, mid * 0.75)
	_btn.fire2 = Rect2(w - m * 2 - big - mid, h - m * 2 - mid * 2, mid, mid)
	_btn.camera = Rect2(w - m - mid, m, mid, mid * 0.55)

func _visible_roles() -> Array:
	var r := ["fire1", "drift", "boost", "camera"]
	if car and car.weapons and (car.weapons as Weapons).has_item():
		r.append("fire2")
	return r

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
			if tt.role == "stick":
				# The base follows a thumb that slides past the edge, so you never run out of stick.
				var off: Vector2 = (tt.pos as Vector2) - (tt.start as Vector2)
				if off.length() > _radius():
					tt.start = (tt.pos as Vector2) - off.normalized() * _radius()
			else:
				var r := _role_at(d.position)
				if r != "stick":
					tt.role = r   # sliding between buttons switches them
		_update()
		get_viewport().set_input_as_handled()

func _role_at(p: Vector2) -> String:
	for role in _visible_roles():
		if (_btn[role] as Rect2).grow(8.0 * _u()).has_point(p):
			return role
	if p.x < size.x * 0.5:
		return "stick"
	return ""

func _update() -> void:
	var held := {}
	_stick = Vector2.ZERO
	for i in _touches:
		var t: Dictionary = _touches[i]
		held[t.role] = true
		if t.role == "stick":
			_stick = (((t.pos as Vector2) - (t.start as Vector2)) / _radius()).limit_length(1.0)
	# Dead zone, then full range.
	var x := _stick.x
	steer = 0.0 if absf(x) < 0.08 else signf(x) * (absf(x) - 0.08) / 0.92
	brake = _stick.y > 0.45
	gas = _stick.y < -0.45
	drift = held.has("drift")
	boost = held.has("boost")
	fire1 = held.has("fire1")
	fire2 = held.has("fire2")
	camera = held.has("camera")

func throttle_on() -> bool:
	return gas or (auto_gas and not brake)

func _process(_dt: float) -> void:
	queue_redraw()

func _draw() -> void:
	var u := _u()
	var w := car.weapons as Weapons if car else null
	var st := w.slot_status(0) if w else {"id": "", "ready": 1.0, "text": ""}
	_button("fire1", SHORT.get(String(st.id), "FIRE"), fire1, float(st.ready), String(st.text))
	_button("drift", "DRIFT", drift)
	_button("boost", "BOOST", boost, car.boost_energy if car else 1.0)
	_button("camera", "CAM", camera)
	if w and w.has_item():
		var it := w.slot_status(1)
		_button("fire2", SHORT.get(String(it.id), "ITEM"), fire2, float(it.ready), String(it.text))
	# Joystick: under the thumb while held, a faint hint otherwise.
	var held := false
	for i in _touches:
		var t: Dictionary = _touches[i]
		if t.role == "stick":
			held = true
			var c: Vector2 = t.start
			var r := _radius()
			draw_circle(c, r, Color(1, 1, 1, 0.12))
			draw_arc(c, r, 0, TAU, 40, Color(1, 1, 1, 0.4), 2.0 * u)
			# Brake zone at the bottom of the ring.
			draw_arc(c, r, PI * 0.3, PI * 0.7, 16, Color(1, 0.3, 0.2, 0.8 if brake else 0.35), 5.0 * u)
			draw_circle(c + _stick * r, 26.0 * u, Color(1, 1, 1, 0.6))
	if not held:
		var c := Vector2(size.x * 0.17, size.y * 0.72)
		draw_arc(c, _radius(), 0, TAU, 40, Color(1, 1, 1, 0.18), 2.0 * u)
		draw_string(_font, c + Vector2(-110, 6) * u, "steer here", HORIZONTAL_ALIGNMENT_CENTER, 220 * u, int(16 * u), Color(1, 1, 1, 0.4))
		draw_string(_font, c + Vector2(-110, _radius() / u + 22) * u, "pull down to brake / reverse", HORIZONTAL_ALIGNMENT_CENTER, 220 * u, int(12 * u), Color(1, 1, 1, 0.3))

func _button(role: String, label: String, on: bool, fill := 1.0, extra := "") -> void:
	var r: Rect2 = _btn[role]
	var u := _u()
	draw_rect(r, BTN_ON if on else BTN_BG)
	var bar := Rect2(r.position.x, r.end.y - 5 * u, r.size.x * clampf(fill, 0.0, 1.0), 5 * u)
	draw_rect(bar, Color(1.0, 0.69, 0.0, 0.9) if fill >= 1.0 else Color(1, 1, 1, 0.7))
	draw_rect(r, Color(1, 1, 1, 0.35), false, 2.0 * u)
	var px := int(clampf(r.size.x / 5.0, 11 * u, 20 * u))
	var y := r.position.y + r.size.y * (0.45 if extra != "" else 0.58)
	draw_string(_font, Vector2(r.position.x, y), label, HORIZONTAL_ALIGNMENT_CENTER, r.size.x, px, INK)
	if extra != "":
		draw_string(_font, Vector2(r.position.x, y + px * 1.2), extra, HORIZONTAL_ALIGNMENT_CENTER, r.size.x, px, Color(1.0, 0.75, 0.2))
