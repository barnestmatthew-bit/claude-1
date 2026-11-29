class_name Sfx
## Sound effects: cached streams and fire-and-forget players. 3D sounds are
## heard through the first split-screen view's camera.

static var _cache := {}
const LOOPS := ["engine", "tyres", "wind"]

static func stream(name: String) -> AudioStreamWAV:
	if _cache.has(name):
		return _cache[name]
	var path := "res://assets/sfx/%s.wav" % name
	var s: AudioStreamWAV = load(path) if ResourceLoader.exists(path) else null
	if s and name in LOOPS:
		s = s.duplicate() as AudioStreamWAV
		s.loop_mode = AudioStreamWAV.LOOP_FORWARD
		s.loop_begin = 0
		s.loop_end = s.data.size() / 2   # 16-bit mono: frames = bytes / 2
	_cache[name] = s
	return s

## A one-shot at a point in the world.
static func at(parent: Node, name: String, pos: Vector3, db := 0.0, pitch := 1.0) -> void:
	var s := stream(name)
	if s == null or parent == null or not parent.is_inside_tree():
		return
	var p := AudioStreamPlayer3D.new()
	p.stream = s
	p.volume_db = db
	p.pitch_scale = pitch * randf_range(0.95, 1.05)
	p.unit_size = 12.0
	p.max_distance = 260.0
	parent.add_child(p)
	p.global_position = pos
	p.finished.connect(p.queue_free)
	p.play()

## A one-shot with no position (UI, countdown).
static func ui(parent: Node, name: String, db := 0.0) -> void:
	var s := stream(name)
	if s == null or parent == null:
		return
	var p := AudioStreamPlayer.new()
	p.stream = s
	p.volume_db = db
	parent.add_child(p)
	p.finished.connect(p.queue_free)
	p.play()

## A looping sound attached to a node; the caller sets pitch and volume each frame.
static func loop(parent: Node3D, name: String, unit := 10.0) -> AudioStreamPlayer3D:
	var p := AudioStreamPlayer3D.new()
	p.stream = stream(name)
	p.unit_size = unit
	p.max_distance = 220.0
	p.volume_db = -80.0
	parent.add_child(p)
	p.autoplay = true
	if p.is_inside_tree():
		p.play()
	return p
