extends SceneTree
## Unit checks that need no rendering:  godot --headless --path . -s tests/run_tests.gd
var fails := 0

func check(ok: bool, what: String) -> void:
	print(("PASS  " if ok else "FAIL  ") + what)
	if not ok:
		fails += 1

func _init() -> void:
	# Loadout cycling never gives two identical weapons and stays in its slot's list.
	var lo := ["chaingun", "missiles", "shield"]
	for k in 12:
		lo = Lobby.cycle_loadout(lo, k % 3)
		check(lo[0] != lo[1] and lo[0] in Lobby.WEAPON_CHOICES and lo[1] in Lobby.WEAPON_CHOICES and lo[2] in Lobby.DEFENCE_CHOICES, "loadout %s" % [lo])
	# Every class has a valid default loadout and sane tuning.
	for cls in CarDefs.CLASSES:
		var d: Dictionary = CarDefs.CLASSES[cls]
		var dl: Array = CarDefs.DEFAULT_LOADOUT[cls]
		check(dl.size() == 3 and CarDefs.WEAPONS.has(dl[0]) and CarDefs.WEAPONS.has(dl[2]), "%s default loadout" % cls)
		check(float(d.armour) > 0.0 and float(d.top_speed) > 40.0, "%s tuning" % cls)
	# Track: closed loop of the right length, grid slots on the road, behind the line.
	var t := Track.new()
	root.add_child(t)
	t.build()
	check(absf(t.length - 1374.0) < 40.0, "Harbour Run length %.0f m" % t.length)
	for slot in 12:
		var xf := t.grid_xf(slot)
		var off := t.offset_of(xf.origin)
		check(absf(t.lateral_of(xf.origin, off)) < Track.WIDTH / 2.0 and off > t.length / 2.0, "grid slot %d on the road behind the line" % slot)
	# Ordinals for the HUD.
	check(Hud._ord(1) == "ST" and Hud._ord(2) == "ND" and Hud._ord(3) == "RD" and Hud._ord(11) == "TH" and Hud._ord(22) == "ND", "ordinals")
	print("%d failed" % fails)
	quit(1 if fails > 0 else 0)
