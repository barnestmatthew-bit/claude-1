class_name PhoneMenu
extends Control
## Start screen for phones and the web build: tap a car, tap a loadout slot
## to change it, pick the steering (stick / buttons / tilt) and steering
## help, set the number of rivals, then RACE. Choices are remembered.
## Asks to turn the phone sideways when it's held upright.

signal start_pressed(cfg: Dictionary)

const CLASS_ORDER := ["viper", "brawler", "juggernaut"]
const ACCENT := Color("ffb000")

var cls := String(Settings.get_value("cls"))
var lo: Array = (Settings.get_value("loadout") as Array).duplicate()
var ai_count := int(Settings.get_value("ai"))

var _root: VBoxContainer
var _cards: Array[Button] = []
var _slots: Array[Button] = []
var _ai_label: Label
var _steer_btn: Button
var _help_btn: Button
var _lens_btn: Button
var _build: Label
var _turn: Label

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var bg := ColorRect.new(); bg.color = Color(0.04, 0.05, 0.09); bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(bg)
	var margin := MarginContainer.new()
	margin.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	for side in ["left", "right", "top", "bottom"]:
		margin.add_theme_constant_override("margin_" + side, 16)
	add_child(margin)
	_root = VBoxContainer.new()
	_root.add_theme_constant_override("separation", 8)
	margin.add_child(_root)
	var title := Label.new(); title.text = "APEX WRECK"
	title.add_theme_color_override("font_color", ACCENT)
	_root.add_child(title)
	var cars := HBoxContainer.new(); cars.add_theme_constant_override("separation", 8)
	cars.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_root.add_child(cars)
	for c in CLASS_ORDER:
		var b := Button.new()
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.toggle_mode = true
		b.pressed.connect(_pick.bind(c))
		var icon_path := "res://assets/ui/car-%s.jpg" % c
		if ResourceLoader.exists(icon_path):
			b.icon = load(icon_path)
			b.expand_icon = true
			b.vertical_icon_alignment = VERTICAL_ALIGNMENT_TOP
			b.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
		cars.add_child(b)
		_cards.append(b)
	var slots := HBoxContainer.new(); slots.add_theme_constant_override("separation", 8)
	_root.add_child(slots)
	for i in 2:
		var b := Button.new()
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.pressed.connect(func(): lo = Lobby.cycle_loadout(lo, i); _refresh())
		slots.add_child(b)
		_slots.append(b)
	var row := HBoxContainer.new(); row.add_theme_constant_override("separation", 8)
	_root.add_child(row)
	var minus := Button.new(); minus.text = "  −  "
	minus.pressed.connect(func(): ai_count = maxi(0, ai_count - 1); _refresh())
	_ai_label = Label.new(); _ai_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_ai_label.custom_minimum_size.x = 110
	var plus := Button.new(); plus.text = "  +  "
	plus.pressed.connect(func(): ai_count = mini(9, ai_count + 1); _refresh())
	_steer_btn = Button.new()
	_steer_btn.pressed.connect(func():
		var i := Settings.STEERING.find(Settings.get_value("steering"))
		var m: String = Settings.STEERING[(i + 1) % Settings.STEERING.size()]
		Settings.set_value("steering", m)
		if m == "tilt" and OS.has_feature("web"):
			JavaScriptBridge.eval("window.apexWantTilt = true", true)   # asks for motion access on the next tap
		_refresh())
	_lens_btn = Button.new()
	_lens_btn.pressed.connect(func(): Settings.set_value("lens", not bool(Settings.get_value("lens"))); _refresh())
	_help_btn = Button.new()
	_help_btn.pressed.connect(func(): Settings.set_value("assist", not bool(Settings.get_value("assist"))); _refresh())
	var go := Button.new(); go.text = "RACE  >"
	go.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	go.add_theme_color_override("font_color", Color.BLACK)
	var sb := StyleBoxFlat.new(); sb.bg_color = ACCENT; sb.set_corner_radius_all(6)
	go.add_theme_stylebox_override("normal", sb)
	go.add_theme_stylebox_override("hover", sb)
	go.add_theme_stylebox_override("pressed", sb)
	go.pressed.connect(_go)
	for n in [minus, _ai_label, plus, _steer_btn, _help_btn, _lens_btn, go]:
		row.add_child(n)
	_build = Label.new()
	_build.text = "build " + BuildInfo.BUILD
	_build.add_theme_color_override("font_color", Color(1, 1, 1, 0.35))
	_build.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT)
	_build.position.x -= 160
	add_child(_build)
	_turn = Label.new()
	_turn.text = "Turn your phone sideways"
	_turn.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_turn.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_turn.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	var tbg := ColorRect.new(); tbg.color = Color(0.04, 0.05, 0.09); tbg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_turn.add_child(tbg); tbg.show_behind_parent = true
	add_child(_turn)
	resized.connect(_refresh)
	_refresh()

func _pick(c: String) -> void:
	cls = c
	lo = (CarDefs.DEFAULT_LOADOUT[c] as Array).duplicate()
	_refresh()

func _refresh() -> void:
	if _root == null:
		return
	# Text scales with the screen so it's readable on any phone.
	var px := int(maxf(size.y / 22.0, 13.0))
	var theme_ := Theme.new()
	theme_.default_font_size = px
	theme = theme_
	(_root.get_child(0) as Label).add_theme_font_size_override("font_size", px * 2)
	for i in CLASS_ORDER.size():
		var c: String = CLASS_ORDER[i]
		var d: Dictionary = CarDefs.CLASSES[c]
		var b := _cards[i]
		b.button_pressed = c == cls
		b.text = "%s\nArmour %d · %d km/h" % [String(d.name).to_upper(), int(d.armour), int(float(d.top_speed) * 3.6)]
		var st := StyleBoxFlat.new()
		st.bg_color = Color(d.color, 0.35 if c == cls else 0.1)
		st.border_color = d.color if c == cls else Color(1, 1, 1, 0.2)
		st.set_border_width_all(4 if c == cls else 1)
		st.set_corner_radius_all(8)
		for s in ["normal", "hover", "pressed", "hover_pressed", "focus"]:
			b.add_theme_stylebox_override(s, st)
	var names := ["WEAPON", "DEFENCE (automatic)"]
	for i in 2:
		_slots[i].text = "%s: %s" % [names[i], String(CarDefs.WEAPONS[lo[i]].name)]
	_ai_label.text = "Rivals: %d" % ai_count
	_steer_btn.text = "Steering: %s" % String(Settings.get_value("steering")).capitalize()
	_help_btn.text = "Help: %s" % ("ON" if bool(Settings.get_value("assist")) else "OFF")
	_lens_btn.text = "Lens: %s" % ("ON" if bool(Settings.get_value("lens")) else "OFF")
	_build.add_theme_font_size_override("font_size", int(px * 0.6))
	_turn.visible = size.y > size.x * 1.05
	_turn.add_theme_font_size_override("font_size", px * 2)

func _go() -> void:
	Settings.set_value("cls", cls)
	Settings.set_value("loadout", lo)
	Settings.set_value("ai", ai_count)
	var tc := TouchControls.new()
	var player := {"name": "YOU", "cls": cls, "loadout": lo, "input": PlayerInput.touch(tc), "color": CarDefs.CLASSES[cls].color}
	start_pressed.emit({"players": [player], "ai": ai_count, "laps": 3, "phone": true})
