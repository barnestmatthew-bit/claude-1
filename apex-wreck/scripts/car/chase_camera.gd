class_name ChaseCamera
extends Camera3D
## Follows a car from behind: the camera trails the car's heading a little (so
## you see it rotate in a slide), looks slightly ahead, widens its field of
## view with speed and shakes a touch on hits. Three modes: chase, far, bonnet.

var target: Car
var mode := 0
var _heading := Vector3.FORWARD
var _pos := Vector3.ZERO
var _shake := 0.0
var _ready_once := false

func follow(car: Car) -> void:
	target = car
	_ready_once = false
	car.damaged.connect(func(_c, amount, _by): _shake = minf(1.0, _shake + amount / 40.0))

func cycle() -> void:
	mode = (mode + 1) % 3
	_ready_once = false

func _physics_process(dt: float) -> void:
	if not is_instance_valid(target):
		return
	var xf := target.global_transform
	var fwd := -xf.basis.z
	fwd.y *= 0.3
	if fwd.length() < 0.1:
		fwd = _heading
	fwd = fwd.normalized()
	if not _ready_once:
		_heading = fwd
		_pos = xf.origin
		_ready_once = true
	var speed := target.linear_velocity.length()
	_heading = _heading.slerp(fwd, clampf(dt * (14.0 if mode == 2 else 5.0), 0.0, 1.0)).normalized()
	_pos = _pos.lerp(xf.origin, clampf(dt * 18.0, 0.0, 1.0))
	var shake := Vector3(randf_range(-1, 1), randf_range(-1, 1), 0) * _shake * 0.25
	_shake = maxf(0.0, _shake - dt * 2.5)
	match mode:
		0:
			global_position = _pos - _heading * 7.0 + Vector3.UP * 2.4 + shake
			look_at(_pos + _heading * 4.0 + Vector3.UP * 1.0)
		1:
			global_position = _pos - _heading * 11.0 + Vector3.UP * 4.2 + shake
			look_at(_pos + _heading * 4.0 + Vector3.UP * 0.8)
		2:
			global_position = xf.origin + xf.basis.y * 1.15 - xf.basis.z * 0.6
			look_at(global_position - xf.basis.z * 20.0 + xf.basis.y * -0.4, xf.basis.y)
	# Never dip under the road (e.g. when the car rolls).
	if global_position.y < target.global_position.y + 0.8 and mode != 2:
		global_position.y = target.global_position.y + 0.8
	var want_fov := 68.0 + clampf(speed * 0.22, 0.0, 16.0)
	if target.boost_in and target.boost_energy > 0.0:
		want_fov += 6.0
	fov = lerpf(fov, want_fov, clampf(dt * 3.0, 0.0, 1.0))
