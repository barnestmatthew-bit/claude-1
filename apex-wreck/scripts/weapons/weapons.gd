class_name Weapons
extends Node
## One car's kit: a chosen weapon (chainguns or missiles), a chosen defence
## (shield or flares), and an item slot filled from ammo crates (mines). Reads
## the car's fire / item / defend inputs and asks the Combat node to spawn
## shots. Missiles need a lock (hold a target in front of you briefly), which
## the HUD shows, and flares break any lock on you. With auto_defend (phones)
## the defence fires itself when a missile is about to hit.

const ITEM_COUNT := 3

var car: Car
var combat: Combat
var slots: Array[String] = ["", "", ""]   ## [weapon, item ("" = none), defence]
var ammo := {}
var cool := {}
var heat := 0.0
var overheated := false
var flare_t := 0.0
var lock_target: Car = null
var lock_t := 0.0                    ## 0..1, 1 = locked
var auto_defend := false
var _gun_t := 0.0
var _was := [false, false, false]
var _shield_fx: MeshInstance3D

func setup(c: Car, cb: Combat, loadout: Array) -> void:
	car = c
	combat = cb
	slots[0] = String(loadout[0])
	slots[2] = String(loadout[loadout.size() - 1])
	refill()
	_shield_fx = MeshInstance3D.new()
	var sm := SphereMesh.new(); sm.radius = 2.9; sm.height = 3.6
	_shield_fx.mesh = sm
	var m := StandardMaterial3D.new()
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.albedo_color = Color(0.3, 0.75, 1.0, 0.22)
	m.emission_enabled = true; m.emission = Color(0.3, 0.7, 1.0); m.emission_energy_multiplier = 1.5
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	_shield_fx.material_override = m
	_shield_fx.position = Vector3(0, 0.8, 0)
	_shield_fx.visible = false
	car.add_child(_shield_fx)
	car.respawned.connect(func(_c): refill())

func def_of(id: String) -> Dictionary:
	return CarDefs.WEAPONS[id]

func refill() -> void:
	for id in [slots[0], slots[2]]:
		var d := def_of(id)
		if d.has("ammo"):
			ammo[id] = int(d.ammo)
		cool[id] = 0.0
	heat = 0.0
	overheated = false

func has_item() -> bool:
	return slots[1] != ""

## Ammo crates: top up the weapon, knock a few seconds off the defence, and
## hand out mines if the item slot is empty.
func pickup() -> bool:
	var used := false
	var d := def_of(slots[0])
	if d.has("ammo") and int(ammo.get(slots[0], 0)) < int(d.ammo):
		ammo[slots[0]] = int(d.ammo)
		used = true
	if float(cool.get(slots[2], 0.0)) > 0.0:
		cool[slots[2]] = maxf(0.0, float(cool[slots[2]]) - 4.0)
		used = true
	if not has_item():
		slots[1] = "mines"
		ammo["mines"] = ITEM_COUNT
		cool["mines"] = 0.0
		used = true
	return used

func has_weapon(id: String) -> bool:
	return slots.has(id)

func _physics_process(dt: float) -> void:
	flare_t = maxf(0.0, flare_t - dt)
	_shield_fx.visible = car.shield_t > 0.0
	for id in cool.keys():
		cool[id] = maxf(0.0, float(cool[id]) - dt)
	heat = maxf(0.0, heat - dt * float(CarDefs.WEAPONS.chaingun.cool))
	if overheated and heat < 0.35:
		overheated = false
	if car.wrecked_t > 0.0 or not combat.weapons_live:
		lock_target = null; lock_t = 0.0
		_was = [false, false, false]
		return
	if has_weapon("missiles"):
		_update_lock(dt)
	var held := [car.fire1_in, car.fire2_in, car.defend_in]
	if auto_defend:
		held[2] = combat.incoming(car, 28.0)
	for i in 3:
		if slots[i] != "":
			_use(slots[i], held[i], held[i] and not _was[i], dt)
	_was = held

func _update_lock(dt: float) -> void:
	var d := def_of("missiles")
	var best: Car = combat.find_target(car, float(d.lock_range), float(d.lock_cone))
	if best != lock_target:
		lock_target = best
		lock_t = 0.0
	if lock_target:
		lock_t = minf(1.0, lock_t + dt / 0.6)

func _use(id: String, held: bool, pressed: bool, dt: float) -> void:
	var d := def_of(id)
	match id:
		"chaingun":
			_gun_t -= dt
			if held and not overheated and _gun_t <= 0.0:
				_gun_t = 1.0 / float(d.rate)
				combat.fire_bullet(car, d)
				heat += float(d.heat_per_shot)
				if heat >= 1.0:
					heat = 1.0
					overheated = true
		"missiles":
			if pressed and float(cool[id]) <= 0.0 and int(ammo[id]) > 0:
				ammo[id] = int(ammo[id]) - 1
				cool[id] = float(d.cooldown)
				combat.fire_missile(car, lock_target if lock_t >= 1.0 else null, d)
		"mines":
			if pressed and float(cool[id]) <= 0.0 and int(ammo[id]) > 0:
				ammo[id] = int(ammo[id]) - 1
				cool[id] = float(d.cooldown)
				combat.drop_mine(car, d)
				if int(ammo[id]) <= 0:
					slots[1] = ""   # item used up
		"shield":
			if pressed and float(cool[id]) <= 0.0:
				car.shield_t = float(d.duration)
				Sfx.at(car, "shield", car.global_position, -3.0)
				cool[id] = float(d.cooldown)
		"flares":
			if pressed and float(cool[id]) <= 0.0:
				flare_t = float(d.duration)
				Sfx.at(car, "flares", car.global_position, -3.0)
				cool[id] = float(d.cooldown)
				combat.flares(car)

## For the HUD: 0..1 how ready a slot is, plus a short label.
func slot_status(i: int) -> Dictionary:
	var id := slots[i]
	if id == "":
		return {"id": "", "name": "", "ready": 0.0, "text": ""}
	var d := def_of(id)
	var ready := 1.0
	var text := ""
	if id == "chaingun":
		ready = 1.0 - heat
		text = "HOT" if overheated else ""
	elif d.has("ammo"):
		text = "%d" % int(ammo[id])
		if float(d.cooldown) > 0.0:
			ready = 1.0 - float(cool[id]) / float(d.cooldown)
		if int(ammo[id]) == 0:
			ready = 0.0
	else:
		ready = 1.0 - float(cool[id]) / float(d.cooldown)
		if car.shield_t > 0.0 and id == "shield" or flare_t > 0.0 and id == "flares":
			text = "ON"
		elif ready < 1.0:
			text = "%d" % ceili(float(cool[id]))
	return {"id": id, "name": String(d.name), "ready": ready, "text": text}
