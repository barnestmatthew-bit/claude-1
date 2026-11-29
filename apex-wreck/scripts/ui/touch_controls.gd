class_name TouchControls
extends Control
## On-screen controls for phones. Steering is on the left thumb, pedals and
## actions on the right (the usual mobile-racer layout). Three steering modes:
##  · stick   — a horizontal stick appears under your thumb anywhere on the
##              left half; 12% dead zone, smooth response, let go = straight
##  · buttons — big ◀ ▶ pads; the wheel eases in and out
##  · tilt    — turn the phone like a wheel (calibrated when the race starts)
## Steering help (optional) keeps the car following the road while you're not
## steering hard. Right side: BRAKE (reverse when stopped), FIRE, DRIFT,
## BOOST, CAM, and ITEM only while carrying one. The defence is automatic.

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
var mode := "stick"
var assist := true
var sensitivity := 1.0
var car: Car
var track: Track

var _touches := {}          ## touch index -> {role, start, pos}
var _btn := {}              ## role -> Rect2
var _font: Font
var _tilt_zero := 0.0
var _tilt_ready := false
var _btn_steer := 0.0

const BTN_BG := Color(0.05, 0.06, 0.1, 0.42)
const BTN_ON := Color(1.0, 0.69, 0.0, 0.75)
const INK := Color(1, 1, 1, 0.92)
const SHORT := {"chaingun": "GUNS", "missiles": "MISSILE", "mines": "MINES"}

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_font = ThemeDB.fallback_font
	mode = String(Settings.get_value("steering"))
	assist = bool(Settings.get_value("assist"))
	auto_gas = bool(Settings.get_value("auto_gas"))
	sensitivity = float(Settings.get_value("sensitivity"))
	resized.connect(_layout)
	_layout()

func _u() -> float:
	return clampf(size.y / 420.0, 0.6, 4.0)

func _radius() -> float:
	return 70.0 * _u() / sensitivity

func _layout() -> void:
	var u := _u()
	var w := size.x
	var h := size.y
	var m := 12.0 * u
	var big := 92.0 * u
	var mid := 68.0 * u
	_btn.clear()
	_btn.brake = Rect2(w - m - big * 1.15, h - m - big * 0.9, big * 1.15, big * 0.9)
	_btn.fire1 = Rect2(w - m - big * 1.15, h - m * 2 - big * 0.9 - big, big * 1.15, big)
	_btn.drift = Rect2(w - m * 2 - big * 1.15 - mid * 1.1, h - m - big * 0.9, mid * 1.1, big * 0.9)
	_btn.boost = Rect2(w - m * 2 - big * 1.15 - mid * 1.1, h - m * 2 - big * 0.9 - mid, mid * 1.1, mid)
	_btn.fire2 = Rect2(w - m * 2 - big * 1.15 - mid * 1.1, h - m * 3 - big * 0.9 - mid * 2, mid * 1.1, mid)
	_btn.camera = Rect2(w - m - mid, m, mid, mid * 0.55)
	if mode == "buttons":
		var bw := minf(w * 0.17, 150.0 * u)
		_btn.left = Rect2(m, h - m - big * 1.3, bw, big * 1.3)
		_btn.right = Rect2(m * 2 + bw, h - m - big * 1.3, bw, big * 1.3)

func _visible_roles() -> Array:
	var r := ["brake", "fire1", "drift", "boost", "camera"]
	if mode == "buttons":
		r += ["left", "right"]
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
		get_viewport().set_input_as_handled()
	elif e is InputEventScreenDrag:
		var d := e as InputEventScreenDrag
		if _touches.has(d.index):
			var tt: Dictionary = _touches[d.index]
			tt.pos = d.position
			if tt.role == "stick":
				# The base follows a thumb that slides past the end, so there's always room to come back.
				var dx: float = (tt.pos as Vector2).x - (tt.start as Vector2).x
				if absf(dx) > _radius():
					tt.start = Vector2((tt.pos as Vector2).x - signf(dx) * _radius(), (tt.start as Vector2).y)
			elif tt.role != "":
				var r := _role_at(d.position)
				if r != "stick" and r != "":
					tt.role = r   # sliding between pads/buttons switches them
		get_viewport().set_input_as_handled()

func _role_at(p: Vector2) -> String:
	for role in _visible_roles():
		if (_btn[role] as Rect2).grow(10.0 * _u()).has_point(p):
			return role
	if mode == "stick" and p.x < size.x * 0.45:
		return "stick"
	return ""

## Called every physics tick by PlayerInput.
func read(dt: float) -> void:
	var held := {}
	var stick := 0.0
	for i in _touches:
		var t: Dictionary = _touches[i]
		held[t.role] = true
		if t.role == "stick":
			stick = clampf(((t.pos as Vector2).x - (t.start as Vector2).x) / _radius(), -1.0, 1.0)
	match mode:
		"stick":
			# 12% dead zone, then a gentle curve: fine control near the middle, full lock at the end.
			var a := absf(stick)
			steer = 0.0 if a < 0.12 else signf(stick) * pow((a - 0.12) / 0.88, 1.5)
		"buttons":
			var want := (1.0 if held.has("right") else 0.0) - (1.0 if held.has("left") else 0.0)
			var rate := 3.5 * sensitivity if want != 0.0 else 8.0
			_btn_steer = move_toward(_btn_steer, want, rate * dt)
			steer = _btn_steer
		"tilt":
			var deg := _tilt_degrees()
			if not _tilt_ready:
				_tilt_zero = deg
				_tilt_ready = true
			var x := deg - _tilt_zero
			steer = 0.0 if absf(x) < 2.0 else clampf(signf(x) * (absf(x) - 2.0) / (22.0 / sensitivity), -1.0, 1.0)
	brake = held.has("brake")
	gas = false
	drift = held.has("drift")
	boost = held.has("boost")
	fire1 = held.has("fire1")
	fire2 = held.has("fire2")
	camera = held.has("camera")

## Phone tilt in degrees around the long axis (landscape), from the page's
## deviceorientation listener (see the export's head include).
func _tilt_degrees() -> float:
	if not OS.has_feature("web"):
		return Input.get_accelerometer().y * 9.0
	var v = JavaScriptBridge.eval("window.apexTilt || 0", true)
	return float(v) if v != null else 0.0

func recalibrate() -> void:
	_tilt_ready = false

func throttle_on() -> bool:
	return gas or (auto_gas and not brake)

func _process(_dt: float) -> void:
	queue_redraw()

func _draw() -> void:
	var u := _u()
	var w := car.weapons as Weapons if car else null
	var st := w.slot_status(0) if w else {"id": "", "ready": 1.0, "text": ""}
	_button("brake", "BRAKE", brake)
	_button("fire1", SHORT.get(String(st.id), "FIRE"), fire1, float(st.ready), String(st.text))
	_button("drift", "DRIFT", drift)
	_button("boost", "BOOST", boost, car.boost_energy if car else 1.0)
	_button("camera", "CAM", camera)
	if w and w.has_item():
		var it := w.slot_status(1)
		_button("fire2", SHORT.get(String(it.id), "ITEM"), fire2, float(it.ready), String(it.text))
	match mode:
		"buttons":
			_button("left", "<", _held("left"))
			_button("right", ">", _held("right"))
		"stick":
			var held := false
			for i in _touches:
				var t: Dictionary = _touches[i]
				if t.role == "stick":
					held = true
					_draw_stick(t.start, u, 0.55)
			if not held:
				_draw_stick(Vector2(size.x * 0.2, size.y * 0.78), u, 0.22)
				draw_string(_font, Vector2(size.x * 0.2 - 120 * u, size.y * 0.78 - 46 * u), "hold & slide to steer", HORIZONTAL_ALIGNMENT_CENTER, 240 * u, int(15 * u), Color(1, 1, 1, 0.45))
		"tilt":
			var c := Vector2(size.x * 0.2, size.y * 0.8)
			draw_arc(c, 50 * u, PI * 1.15, PI * 1.85, 24, Color(1, 1, 1, 0.3), 4 * u)
			var a := PI * 1.5 + steer * PI * 0.35
			draw_line(c, c + Vector2(cos(a), sin(a)) * 50 * u, Color(1, 1, 1, 0.7), 4 * u)
			draw_string(_font, c + Vector2(-110, 30) * u, "tilt to steer", HORIZONTAL_ALIGNMENT_CENTER, 220 * u, int(15 * u), Color(1, 1, 1, 0.45))
	if assist:
		draw_string(_font, Vector2(12 * u, size.y - 8 * u), "steering help on", HORIZONTAL_ALIGNMENT_LEFT, -1, int(11 * u), Color(1, 1, 1, 0.3))

func _held(role: String) -> bool:
	for i in _touches:
		if _touches[i].role == role:
			return true
	return false

func _draw_stick(c: Vector2, u: float, alpha: float) -> void:
	var r := _radius()
	var track := Rect2(c.x - r - 20 * u, c.y - 22 * u, (r + 20 * u) * 2.0, 44 * u)
	draw_rect(track, Color(1, 1, 1, alpha * 0.25))
	draw_rect(track, Color(1, 1, 1, alpha * 0.6), false, 2.0 * u)
	draw_rect(Rect2(c.x - r * 0.12, track.position.y, r * 0.24, track.size.y), Color(1, 1, 1, alpha * 0.15))  # dead zone
	draw_circle(c + Vector2(steer_visual() * r, 0), 30 * u, Color(1, 1, 1, alpha + 0.15))

func steer_visual() -> float:
	return signf(steer) * (0.12 + 0.88 * pow(absf(steer), 1.0 / 1.5)) if steer != 0.0 else 0.0

func _button(role: String, label: String, on: bool, fill := 1.0, extra := "") -> void:
	var r: Rect2 = _btn[role]
	var u := _u()
	draw_rect(r, BTN_ON if on else BTN_BG)
	var bar := Rect2(r.position.x, r.end.y - 5 * u, r.size.x * clampf(fill, 0.0, 1.0), 5 * u)
	draw_rect(bar, Color(1.0, 0.69, 0.0, 0.9) if fill >= 1.0 else Color(1, 1, 1, 0.7))
	draw_rect(r, Color(1, 1, 1, 0.35), false, 2.0 * u)
	var px := int(clampf(r.size.x / 5.0, 11 * u, 22 * u))
	if role in ["left", "right"]:
		px = int(40 * u)
	var y := r.position.y + r.size.y * (0.45 if extra != "" else 0.58)
	draw_string(_font, Vector2(r.position.x, y), label, HORIZONTAL_ALIGNMENT_CENTER, r.size.x, px, INK)
	if extra != "":
		draw_string(_font, Vector2(r.position.x, y + px * 1.2), extra, HORIZONTAL_ALIGNMENT_CENTER, r.size.x, px, Color(1.0, 0.75, 0.2))
