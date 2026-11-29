class_name PhoneMenu
extends Control
## Start screen for phones and the web build: tap a car, tap a loadout slot
## to change it, set the number of rivals and automatic gas, then RACE.
## Asks to turn the phone sideways when it's held upright.

signal start_pressed(cfg: Dictionary)

const CLASS_ORDER := ["viper", "brawler", "juggernaut"]
const ACCENT := Color("ffb000")

var cls := "viper"
var lo: Array = (CarDefs.DEFAULT_LOADOUT["viper"] as Array).duplicate()
var ai_count := 5
var auto_gas := true

var _root: VBoxContainer
var _cards: Array[Button] = []
var _slots: Array[Button] = []
var _ai_label: Label
var _gas_btn: Button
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
	for i in 3:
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
	_ai_label.custom_minimum_size.x = 150
	var plus := Button.new(); plus.text = "  +  "
	plus.pressed.connect(func(): ai_count = mini(9, ai_count + 1); _refresh())
	_gas_btn = Button.new()
	_gas_btn.pressed.connect(func(): auto_gas = not auto_gas; _refresh())
	var go := Button.new(); go.text = "RACE  >"
	go.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	go.add_theme_color_override("font_color", Color.BLACK)
	var sb := StyleBoxFlat.new(); sb.bg_color = ACCENT; sb.set_corner_radius_all(6)
	go.add_theme_stylebox_override("normal", sb)
	go.add_theme_stylebox_override("hover", sb)
	go.add_theme_stylebox_override("pressed", sb)
	go.pressed.connect(_go)
	for n in [minus, _ai_label, plus, _gas_btn, go]:
		row.add_child(n)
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
	var px := int(clampf(size.y / 22.0, 13.0, 30.0))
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
	var names := ["WEAPON 1", "WEAPON 2", "DEFENCE"]
	for i in 3:
		_slots[i].text = "%s: %s" % [names[i], String(CarDefs.WEAPONS[lo[i]].name)]
	_ai_label.text = "Rivals: %d" % ai_count
	_gas_btn.text = "Auto gas: %s" % ("ON" if auto_gas else "OFF")
	_turn.visible = size.y > size.x * 1.05
	_turn.add_theme_font_size_override("font_size", px * 2)

func _go() -> void:
	var tc := TouchControls.new()
	tc.auto_gas = auto_gas
	var player := {"name": "YOU", "cls": cls, "loadout": lo, "input": PlayerInput.touch(tc), "color": CarDefs.CLASSES[cls].color}
	start_pressed.emit({"players": [player], "ai": ai_count, "laps": 3, "phone": true})
