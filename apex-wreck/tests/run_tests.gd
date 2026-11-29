extends SceneTree
## Unit checks that need no rendering:  godot --headless --path . -s tests/run_tests.gd
var fails := 0

func check(ok: bool, what: String) -> void:
	print(("PASS  " if ok else "FAIL  ") + what)
	if not ok:
		fails += 1

func _init() -> void:
	# Loadout cycling: [weapon, defence], each from its own list, and it wraps round.
	var lo := ["chaingun", "shield"]
	for k in 6:
		lo = Lobby.cycle_loadout(lo, k % 2)
		check(lo.size() == 2 and lo[0] in Lobby.WEAPON_CHOICES and lo[1] in Lobby.DEFENCE_CHOICES, "loadout %s" % [lo])
	check(Lobby.cycle_loadout(Lobby.cycle_loadout(["chaingun", "shield"], 0), 0)[0] == "chaingun", "weapon choice wraps")
	# Every class has a valid default loadout and sane tuning.
	for cls in CarDefs.CLASSES:
		var d: Dictionary = CarDefs.CLASSES[cls]
		var dl: Array = CarDefs.DEFAULT_LOADOUT[cls]
		check(dl.size() == 2 and dl[0] in Lobby.WEAPON_CHOICES and dl[1] in Lobby.DEFENCE_CHOICES, "%s default loadout" % cls)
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
	# Crates hand out mines as an item; using them all empties the slot.
	var car := Car.new()
	car.setup("brawler", "T", Color.RED)
	var cb := Combat.new()
	var w := Weapons.new()
	w.setup(car, cb, ["missiles", "shield"])
	check(not w.has_item() and w.slots[0] == "missiles" and w.slots[2] == "shield", "no item at the start")
	check(w.pickup() and w.has_item() and w.slots[1] == "mines" and int(w.ammo["mines"]) == Weapons.ITEM_COUNT, "a crate gives mines")
	check(not w.pickup(), "a second crate with a full kit does nothing")
	w.ammo["missiles"] = 0
	check(w.pickup() and int(w.ammo["missiles"]) == int(CarDefs.WEAPONS.missiles.ammo), "a crate refills missiles")
	car.free(); cb.free()
	# Local track search agrees with the full search along the lap.
	var worst := 0.0
	var hint := t.offset_of(t.xf_at(0.0).origin)
	var dd := 0.0
	while dd < t.length * 1.02:
		var pos := t.xf_at(dd, sin(dd * 0.05) * 5.0).origin
		hint = t.locate(pos, hint)
		var full := t.offset_of(pos)
		var diff := absf(hint - full)
		worst = maxf(worst, minf(diff, t.length - diff))
		dd += 3.0
	check(worst < 1.5, "local track search matches the full search (worst %.2f m)" % worst)
	# Ordinals for the HUD.
	check(Hud._ord(1) == "ST" and Hud._ord(2) == "ND" and Hud._ord(3) == "RD" and Hud._ord(11) == "TH" and Hud._ord(22) == "ND", "ordinals")
	print("%d failed" % fails)
	quit(1 if fails > 0 else 0)
