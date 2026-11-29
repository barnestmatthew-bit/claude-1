class_name PlayerInput
extends RefCounted
## Reads one local player's controls into their car each physics tick.
## A device is either a game controller (by joypad id) or one of two keyboard
## layouts, so two people can share a keyboard and more can plug in pads.
##
## Controller (Xbox names):  left stick steer · RT gas · LT brake · A drift ·
##   X boost · RB weapon 1 · LB weapon 2 · Y defence · Back camera
## Keyboard A:  WASD · Space drift · Shift boost · F / G weapons · R defence · C camera
## Keyboard B:  arrows · / drift · . boost · K / L weapons · O defence · P camera

var kind := "keyboard"   ## "keyboard" or "joy"
var scheme := 0          ## keyboard layout 0/1
var joy := 0             ## joypad device id
var camera_pressed := false
var _cam_was := false
var _steer := 0.0

static func keyboard(layout: int) -> PlayerInput:
	var p := PlayerInput.new(); p.kind = "keyboard"; p.scheme = layout
	return p

var touch_ui: TouchControls

static func touch(tc: TouchControls) -> PlayerInput:
	var p := PlayerInput.new(); p.kind = "touch"; p.touch_ui = tc
	return p

static func pad(id: int) -> PlayerInput:
	var p := PlayerInput.new(); p.kind = "joy"; p.joy = id
	return p

func describe() -> String:
	if kind == "touch":
		return "Touch"
	return "Keyboard (WASD)" if kind == "keyboard" and scheme == 0 else "Keyboard (arrows)" if kind == "keyboard" else "Controller %d" % (joy + 1)

func apply(car: Car, dt: float) -> void:
	var cam := false
	if kind == "touch":
		var t := touch_ui
		t.car = car
		# Straight from the stick (the car eases the wheels itself); fine near centre.
		car.steer_in = signf(t.steer) * pow(absf(t.steer), 1.4)
		car.brake_in = 1.0 if t.brake else 0.0
		car.throttle_in = 1.0 if t.throttle_on() else 0.0
		car.handbrake_in = t.drift
		car.boost_in = t.boost
		car.fire1_in = t.fire1
		car.fire2_in = t.fire2
		car.defend_in = t.defend
		cam = t.camera
	elif kind == "joy":
		var x := Input.get_joy_axis(joy, JOY_AXIS_LEFT_X)
		x = 0.0 if absf(x) < 0.12 else signf(x) * (absf(x) - 0.12) / 0.88
		car.steer_in = signf(x) * pow(absf(x), 1.4)  # fine control near the middle
		car.throttle_in = maxf(Input.get_joy_axis(joy, JOY_AXIS_TRIGGER_RIGHT), 1.0 if Input.is_joy_button_pressed(joy, JOY_BUTTON_DPAD_UP) else 0.0)
		car.brake_in = maxf(Input.get_joy_axis(joy, JOY_AXIS_TRIGGER_LEFT), 1.0 if Input.is_joy_button_pressed(joy, JOY_BUTTON_DPAD_DOWN) else 0.0)
		car.handbrake_in = Input.is_joy_button_pressed(joy, JOY_BUTTON_A)
		car.boost_in = Input.is_joy_button_pressed(joy, JOY_BUTTON_X)
		car.fire1_in = Input.is_joy_button_pressed(joy, JOY_BUTTON_RIGHT_SHOULDER)
		car.fire2_in = Input.is_joy_button_pressed(joy, JOY_BUTTON_LEFT_SHOULDER)
		car.defend_in = Input.is_joy_button_pressed(joy, JOY_BUTTON_Y)
		cam = Input.is_joy_button_pressed(joy, JOY_BUTTON_BACK)
	else:
		var k := func(code: Key) -> bool: return Input.is_physical_key_pressed(code)
		var left: bool; var right: bool; var up: bool; var down: bool
		if scheme == 0:
			left = k.call(KEY_A); right = k.call(KEY_D); up = k.call(KEY_W); down = k.call(KEY_S)
			car.handbrake_in = k.call(KEY_SPACE); car.boost_in = k.call(KEY_SHIFT)
			car.fire1_in = k.call(KEY_F); car.fire2_in = k.call(KEY_G); car.defend_in = k.call(KEY_R)
			cam = k.call(KEY_C)
		else:
			left = k.call(KEY_LEFT); right = k.call(KEY_RIGHT); up = k.call(KEY_UP); down = k.call(KEY_DOWN)
			car.handbrake_in = k.call(KEY_SLASH); car.boost_in = k.call(KEY_PERIOD)
			car.fire1_in = k.call(KEY_K); car.fire2_in = k.call(KEY_L); car.defend_in = k.call(KEY_O)
			cam = k.call(KEY_P)
		# Keys are on/off: ease the steering in and out like a real wheel.
		var want := (1.0 if right else 0.0) - (1.0 if left else 0.0)
		var rate := 4.0 if want != 0.0 and signf(want) == signf(_steer) else 7.0
		_steer = move_toward(_steer, want, rate * dt)
		car.steer_in = _steer
		car.throttle_in = 1.0 if up else 0.0
		car.brake_in = 1.0 if down else 0.0
	camera_pressed = cam and not _cam_was
	_cam_was = cam
