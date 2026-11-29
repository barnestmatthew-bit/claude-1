class_name Hud
extends Control
## One player's heads-up display, drawn over their part of the screen:
## position and lap (top left), a minimap (top right), speed, armour and
## boost (bottom right), the three loadout slots (bottom left), a lock
## marker on the targeted car, and big centre messages.

var race: Race
var car: Car
var cam: Camera3D
var _msg := ""
var _msg_t := 0.0
var _flash := 0.0
var _font: Font
var _map_pts := PackedVector2Array()
var _map_min := Vector2.ZERO
var _map_scale := 1.0
var compact := false   ## phone: speed/armour at the top, loadout shown on the touch buttons

const INK := Color(1, 1, 1)
const DIM := Color(1, 1, 1, 0.55)
const BG := Color(0.03, 0.04, 0.07, 0.6)
const ACCENT := Color("ffb000")
const RED := Color("ff3b30")

func setup(r: Race, c: Car, camera: Camera3D) -> void:
	race = r
	car = c
	cam = camera
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_font = ThemeDB.fallback_font
	car.damaged.connect(func(_c, _a, _b): _flash = 1.0)
	var lo := Vector2(INF, INF)
	var hi := Vector2(-INF, -INF)
	for s in race.track.samples:
		var p: Vector3 = s.p
		lo = lo.min(Vector2(p.x, p.z)); hi = hi.max(Vector2(p.x, p.z))
	_map_min = lo
	_map_scale = 1.0 / maxf(hi.x - lo.x, hi.y - lo.y)
	var i := 0
	for s in race.track.samples:
		if i % 4 == 0:
			var p: Vector3 = s.p
			_map_pts.append(Vector2(p.x, p.z))
		i += 1
	_map_pts.append(_map_pts[0])

func message(text: String, secs := 1.5) -> void:
	_msg = text
	_msg_t = secs

func _process(dt: float) -> void:
	_msg_t = maxf(0.0, _msg_t - dt)
	_flash = maxf(0.0, _flash - dt * 2.5)
	queue_redraw()

func _u() -> float:
	if compact:
		return size.y / 600.0   # phones: scale with the screen, whatever its pixel density
	return clampf(minf(size.x / 1600.0, size.y / 900.0) * 1.5, 0.55, 1.2)

func _text(pos: Vector2, s: String, px: float, col := INK, align := HORIZONTAL_ALIGNMENT_LEFT, width := -1.0) -> void:
	draw_string_outline(_font, pos, s, align, width, int(px), int(maxf(2.0, px / 8.0)), Color(0, 0, 0, 0.75))
	draw_string(_font, pos, s, align, width, int(px), col)

func _draw() -> void:
	if race == null or car == null:
		return
	var u := _u()
	var w := size.x
	var h := size.y
	var pad := 18.0 * u
	var info: Dictionary = race.info_of(car)
	# Hit flash at the edges.
	if _flash > 0.0:
		var a := _flash * 0.35
		var e := 40.0 * u
		draw_rect(Rect2(0, 0, w, e), Color(1, 0, 0, a)); draw_rect(Rect2(0, h - e, w, e), Color(1, 0, 0, a))
		draw_rect(Rect2(0, 0, e, h), Color(1, 0, 0, a)); draw_rect(Rect2(w - e, 0, e, h), Color(1, 0, 0, a))
	# Position and lap.
	var place := int(info.place)
	_text(Vector2(pad, pad + 62 * u), "%d" % place, 76 * u, ACCENT)
	_text(Vector2(pad + (44 if place < 10 else 86) * u, pad + 34 * u), _ord(place), 26 * u, ACCENT)
	_text(Vector2(pad + 4 * u, pad + 64 * u + 26 * u), "OF %d" % race.cars.size(), 20 * u, DIM)
	var lap := clampi(int(info.lap) + 1, 1, race.laps)
	_text(Vector2(pad + 130 * u, pad + 30 * u), "LAP", 18 * u, DIM)
	_text(Vector2(pad + 130 * u, pad + 64 * u), "%d/%d" % [lap, race.laps], 38 * u)
	_text(Vector2(pad + 130 * u, pad + 90 * u), _time(race.race_time), 20 * u, DIM)
	_text(Vector2(pad + 4 * u, pad + 120 * u), "KO %d" % int(info.kos), 20 * u, DIM)
	# Minimap.
	var ms := 170.0 * u
	var mo := Vector2(w - pad - ms, pad)
	if compact:   # phone: the right side is buttons, so the map goes on the left
		ms = 120.0 * u
		mo = Vector2(pad + 8 * u, pad + 140 * u)
	draw_rect(Rect2(mo - Vector2(8, 8) * u, Vector2(ms, ms) + Vector2(16, 16) * u), BG)
	var pts := PackedVector2Array()
	for p in _map_pts:
		pts.append(mo + (p - _map_min) * _map_scale * ms)
	draw_polyline(pts, Color(1, 1, 1, 0.8), 3.0 * u, true)
	for c in race.cars:
		if c.wrecked_t > 0.0:
			continue
		var p := mo + (Vector2(c.global_position.x, c.global_position.z) - _map_min) * _map_scale * ms
		var r := (6.0 if c == car else 4.0) * u
		draw_circle(p, r + 1.5 * u, Color(0, 0, 0, 0.8))
		draw_circle(p, r, c.paint if c != car else Color.WHITE)
	# Speed, armour, boost.
	var bx := w - pad - 280 * u
	var by := h - pad
	if compact:
		bx = w / 2.0 - 140 * u
		by = pad + 96 * u
	_text(Vector2(bx, by - 52 * u), "%d" % int(round(car.speed_kmh)), 64 * u, INK, HORIZONTAL_ALIGNMENT_RIGHT, 200 * u)
	_text(Vector2(bx + 206 * u, by - 52 * u), "KM/H", 18 * u, DIM)
	var armour := clampf(car.health / float(car.def.armour), 0.0, 1.0)
	_bar(Rect2(bx, by - 38 * u, 280 * u, 14 * u), armour, RED if armour < 0.3 else Color("39d98a"), "ARMOUR")
	_bar(Rect2(bx, by - 16 * u, 280 * u, 10 * u), car.boost_energy, Color("2fa8ff"), "BOOST")
	if compact and race.fps > 0.0:
		var vp := cam.get_viewport() as SubViewport
		var pct := int(round((vp.scaling_3d_scale if vp else 1.0) * 100.0))
		_text(Vector2(bx, by + 16 * u), "%d fps · 3D %d%%" % [int(round(race.fps)), pct], 13 * u, Color(1, 1, 1, 0.55), HORIZONTAL_ALIGNMENT_CENTER, 280 * u)
	# Loadout.
	var wpn := car.weapons as Weapons
	if wpn and not compact:
		var keys := ["RB", "LB", "Y"] if race.uses_pad(car) else ["F", "G", "R"] if race.key_layout(car) == 0 else ["K", "L", "O"]
		for i in wpn.slots.size():
			var st := wpn.slot_status(i)
			var r := Rect2(pad + i * 150 * u, h - pad - 70 * u, 140 * u, 70 * u)
			draw_rect(r, BG)
			var ready: float = st.ready
			draw_rect(Rect2(r.position.x, r.end.y - 6 * u, r.size.x * ready, 6 * u), ACCENT if ready >= 1.0 else Color(1, 1, 1, 0.5))
			_text(r.position + Vector2(10, 24) * u, String(st.name).to_upper() if String(st.id) != "" else "NO ITEM", 15 * u, INK if String(st.id) != "" else DIM)
			_text(r.position + Vector2(10, 54) * u, keys[i], 18 * u, DIM)
			_text(r.position + Vector2(60, 56) * u, String(st.text), 30 * u, ACCENT, HORIZONTAL_ALIGNMENT_RIGHT, 70 * u)
	if wpn:
		# Missile lock marker on the target.
		if wpn.lock_target and is_instance_valid(wpn.lock_target) and cam:
			var tp := wpn.lock_target.global_position + Vector3.UP * 1.2
			if not cam.is_position_behind(tp):
				var sp := cam.unproject_position(tp)
				var locked := wpn.lock_t >= 1.0
				var rr := lerpf(48.0, 22.0, wpn.lock_t) * u
				var col := RED if locked else Color(1, 1, 1, 0.8)
				draw_arc(sp, rr, 0, TAU, 32, col, 3.0 * u)
				if locked:
					_text(sp + Vector2(-30, -rr - 8) * u, "LOCK", 18 * u, RED)
	# Name tags over nearby rivals.
	if cam:
		for c in race.cars:
			if c == car or c.wrecked_t > 0.0:
				continue
			var tp := c.global_position + Vector3.UP * 2.2
			var dist := cam.global_position.distance_to(tp)
			if dist > 70.0 or cam.is_position_behind(tp):
				continue
			var sp := cam.unproject_position(tp)
			_text(sp - Vector2(60, 0) * u, c.driver_name, 15 * u, Color(1, 1, 1, 0.8), HORIZONTAL_ALIGNMENT_CENTER, 120 * u)
			var hp := clampf(c.health / float(c.def.armour), 0.0, 1.0)
			draw_rect(Rect2(sp + Vector2(-25, 5) * u, Vector2(50, 5) * u), Color(0, 0, 0, 0.6))
			draw_rect(Rect2(sp + Vector2(-25, 5) * u, Vector2(50 * hp, 5) * u), RED if hp < 0.3 else Color("39d98a"))
	# Centre message.
	var centre := ""
	if race.state == "countdown":
		centre = "%d" % ceili(race.countdown) if race.countdown > 0.0 else ""
	elif car.wrecked_t > 0.0:
		centre = "WRECKED"
	elif _msg_t > 0.0:
		centre = _msg
	if bool(info.finished):
		centre = "FINISHED  %d%s" % [place, _ord(place)]
	if centre != "":
		_text(Vector2(0, h * 0.38), centre, 72 * u, INK, HORIZONTAL_ALIGNMENT_CENTER, w)
	if race.state == "race" and race.race_time < 1.2:
		_text(Vector2(0, h * 0.38), "GO!", 90 * u, ACCENT, HORIZONTAL_ALIGNMENT_CENTER, w)
	# Kill feed.
	var fy := pad + (130 if compact else 160) * u
	var fx := w / 2.0 - 200 * u if compact else w - pad - 400 * u
	var fal := HORIZONTAL_ALIGNMENT_CENTER if compact else HORIZONTAL_ALIGNMENT_RIGHT
	for f in race.feed:
		_text(Vector2(fx, fy), String(f.text), 16 * u, Color(1, 1, 1, clampf(float(f.t), 0.0, 1.0)), fal, 400 * u)
		fy += 22 * u

func _bar(r: Rect2, v: float, col: Color, label: String) -> void:
	draw_rect(r, BG)
	draw_rect(Rect2(r.position, Vector2(r.size.x * v, r.size.y)), col)
	_text(r.position + Vector2(-70 * _u(), r.size.y - 1), label, 13 * _u(), DIM)

static func _ord(n: int) -> String:
	if n % 100 >= 11 and n % 100 <= 13:
		return "TH"
	match n % 10:
		1: return "ST"
		2: return "ND"
		3: return "RD"
	return "TH"

static func _time(t: float) -> String:
	return "%d:%05.2f" % [int(t) / 60, fmod(t, 60.0)]
