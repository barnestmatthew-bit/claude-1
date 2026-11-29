class_name Results
extends Control
## End-of-race standings: place, driver, car, time, best lap, knockouts.

signal closed

func show_results(res: Array) -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var bg := ColorRect.new(); bg.color = Color(0.02, 0.03, 0.06, 0.82); bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(bg)
	var box := VBoxContainer.new()
	box.set_anchors_preset(Control.PRESET_CENTER)
	box.custom_minimum_size = Vector2(900, 0)
	box.position = Vector2(-450, -330)
	box.add_theme_constant_override("separation", 6)
	add_child(box)
	box.add_child(_label("RESULTS", 54, Color("ffb000")))
	box.add_child(_row(["", "DRIVER", "CAR", "TIME", "BEST LAP", "KO"], Color(1, 1, 1, 0.5), 18))
	for r in res:
		var t: float = r.time
		box.add_child(_row([
			"%d" % int(r.place), String(r.name), String(CarDefs.CLASSES[r.cls].name),
			Hud._time(t) if t >= 0.0 else "DNF", Hud._time(float(r.best)) if float(r.best) > 0.0 else "-", "%d" % int(r.kos),
		], Color("ffb000") if bool(r.human) else Color.WHITE, 24))
	box.add_child(_label("Enter / A to continue", 18, Color(1, 1, 1, 0.5)))

func _label(t: String, px: int, col: Color) -> Label:
	var l := Label.new()
	l.text = t
	l.add_theme_font_size_override("font_size", px)
	l.add_theme_color_override("font_color", col)
	return l

func _row(cells: Array, col: Color, px: int) -> HBoxContainer:
	var h := HBoxContainer.new()
	var widths := [60, 240, 180, 160, 160, 60]
	for i in cells.size():
		var l := _label(String(cells[i]), px, col)
		l.custom_minimum_size = Vector2(widths[i], 0)
		h.add_child(l)
	return h

var _shown_at := 0

func _ready() -> void:
	_shown_at = Time.get_ticks_msec()

func _input(e: InputEvent) -> void:
	if Time.get_ticks_msec() - _shown_at < 1500:
		return   # don't let a finger still on the gas skip the results
	if (e is InputEventKey and e.pressed and (e.keycode == KEY_ENTER or e.keycode == KEY_SPACE or e.keycode == KEY_ESCAPE)) \
		or (e is InputEventScreenTouch and e.pressed) or (e is InputEventMouseButton and e.pressed) \
		or (e is InputEventJoypadButton and e.pressed and (e.button_index == JOY_BUTTON_A or e.button_index == JOY_BUTTON_START)):
		closed.emit()
