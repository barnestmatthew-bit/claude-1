class_name AIDriver
extends RefCounted
## Drives a car round the track and fights. It steers toward a point ahead
## on the racing line, slows for bends it can see coming (speed from the
## curvature: v = sqrt(grip / k)), picks lanes to pass, backs out when stuck,
## and uses its loadout: missiles on a lock, chaingun when someone is in
## front, mines when someone is close behind, shield or flares against
## incoming missiles. `skill` (0..1) scales pace and aggression.

var skill := 0.8
var lane := 0.0
var _lane_goal := 0.0
var _lane_t := 0.0
var _stuck_t := 0.0
var _reverse_t := 0.0
var _think_t := 0.0
var _fire := [false, false, false]

func _init(s := 0.8) -> void:
	skill = s

## Steering (-1..1) that follows the track at sideways offset `lane`, looking
## further ahead the faster the car goes. Also used as phone steering help.
static func line_steer(car: Car, track: Track, d: float, lane_: float) -> float:
	var v := car.linear_velocity.dot(car.forward())
	var look := 9.0 + absf(v) * 0.55
	var aim := track.xf_at(d + look, lane_).origin
	var local := car.global_transform.affine_inverse() * aim
	var ang := atan2(local.x, -local.z)
	var max_steer := lerpf(car.def.steer_low, car.def.steer_high, clampf(absf(v) / 55.0, 0.0, 1.0))
	return clampf(ang / maxf(max_steer, 0.12) * 1.1, -1.0, 1.0)

## The fastest speed (m/s) that still makes the bends in sight, braking at 11 m/s².
static func corner_speed(car: Car, track: Track, d: float, grip: float) -> float:
	var target := float(car.def.top_speed)
	var s := 10.0
	while s < 140.0:
		var k := absf(track.curv_at(d + s))
		if k > 0.0005:
			var vk := sqrt(grip / k)
			target = minf(target, sqrt(vk * vk + 2.0 * 11.0 * (s - 8.0)))
		s += 6.0
	return target

func apply(car: Car, track: Track, combat: Combat, dt: float) -> void:
	var d := car.track_d if car.track_d >= 0.0 else track.offset_of(car.global_position)
	var v := car.linear_velocity.dot(car.forward())
	# Lane: wander a little, dodge the car directly ahead.
	_lane_t -= dt
	if _lane_t <= 0.0:
		_lane_t = randf_range(2.0, 5.0)
		_lane_goal = randf_range(-3.5, 3.5)
	for c in combat.cars:
		if c == car or c.wrecked_t > 0.0:
			continue
		var to := c.global_position - car.global_position
		var ahead := to.dot(car.forward())
		if ahead > 2.0 and ahead < 22.0:
			var side := to.dot(car.global_transform.basis.x)
			if absf(side) < 2.6:
				_lane_goal = clampf(lane + (-3.5 if side > 0.0 else 3.5), -4.5, 4.5)
	lane = move_toward(lane, _lane_goal, dt * 2.5)
	# Steering toward a point further ahead the faster we go.
	var look := 9.0 + absf(v) * 0.55
	var aim := track.xf_at(d + look, lane).origin
	var local := car.global_transform.affine_inverse() * aim
	var ang := atan2(local.x, -local.z)
	var max_steer := lerpf(car.def.steer_low, car.def.steer_high, clampf(absf(v) / 55.0, 0.0, 1.0))
	var steer := clampf(ang / maxf(max_steer, 0.12) * 1.1, -1.0, 1.0)
	# Speed: the slowest a bend in sight allows, with distance to brake for it.
	var grip := 13.0 * (0.8 + skill * 0.25)
	var target := float(car.def.top_speed)
	var s := 10.0
	while s < 140.0:
		var k := absf(track.curv_at(d + s))
		if k > 0.0005:
			var vk := sqrt(grip / k)
			var reach := sqrt(vk * vk + 2.0 * 11.0 * (s - 8.0))  # can still brake 11 m/s² down to vk
			target = minf(target, reach)
		s += 6.0
	var throttle := 0.0
	var brake := 0.0
	if v < target - 1.0:
		throttle = 1.0
	elif v > target + 2.5:
		brake = clampf((v - target) / 8.0, 0.3, 1.0)
	else:
		throttle = 0.35
	# Stuck against something: reverse out the other way.
	if _reverse_t > 0.0:
		_reverse_t -= dt
		car.steer_in = -signf(steer) if steer != 0.0 else 1.0
		car.throttle_in = 0.0
		car.brake_in = 1.0
		car.handbrake_in = false
		car.boost_in = false
		return
	if absf(v) < 2.0 and car.wrecked_t <= 0.0:
		_stuck_t += dt
		if _stuck_t > 1.6:
			_stuck_t = 0.0
			_reverse_t = 1.2
	else:
		_stuck_t = 0.0
	car.steer_in = steer
	car.throttle_in = throttle
	car.brake_in = brake
	car.handbrake_in = absf(ang) > 0.7 and v > 15.0
	car.boost_in = absf(track.curv_at(d + 30.0)) < 0.004 and absf(track.curv_at(d + 70.0)) < 0.006 and car.boost_energy > 0.3 and skill > 0.5
	_weapons(car, combat, dt)

func _weapons(car: Car, combat: Combat, dt: float) -> void:
	var w := car.weapons as Weapons
	if w == null or not combat.weapons_live:
		car.fire1_in = false; car.fire2_in = false; car.defend_in = false
		return
	_think_t -= dt
	if _think_t > 0.0:
		# Release one-shot buttons between thoughts so presses register.
		for i in 3:
			if w.slots[i] != "chaingun":
				_fire[i] = false
		_apply_fire(car)
		return
	_think_t = randf_range(0.15, 0.35) / maxf(skill, 0.3)
	for i in 3:
		var id := w.slots[i]
		var want := false
		match id:
			"chaingun":
				want = combat.find_target(car, 60.0, 0.1) != null and w.heat < 0.7 and randf() < 0.4 + skill * 0.4
			"missiles":
				want = w.lock_t >= 1.0 and randf() < 0.25 * skill + 0.1
			"mines":
				want = _someone_behind(car, combat, 18.0) and randf() < 0.15
			"shield", "flares":
				want = combat.incoming(car, 35.0) or (id == "shield" and _someone_ramming(car, combat))
		_fire[i] = want
	_apply_fire(car)

func _apply_fire(car: Car) -> void:
	car.fire1_in = _fire[0]
	car.fire2_in = _fire[1]
	car.defend_in = _fire[2]

func _someone_behind(car: Car, combat: Combat, within: float) -> bool:
	for c in combat.cars:
		if c == car or c.wrecked_t > 0.0:
			continue
		var to := c.global_position - car.global_position
		if to.dot(car.forward()) < -4.0 and to.length() < within:
			return true
	return false

func _someone_ramming(car: Car, combat: Combat) -> bool:
	for c in combat.cars:
		if c == car or c.wrecked_t > 0.0:
			continue
		var to := car.global_position - c.global_position
		if to.length() < 12.0 and (c.linear_velocity - car.linear_velocity).dot(to.normalized()) > 15.0:
			return true
	return false
