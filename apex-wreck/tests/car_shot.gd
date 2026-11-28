extends SceneTree
## Renders each car class parked, from the side and three-quarter front.
func _init() -> void:
	var w := Node3D.new(); root.add_child(w)
	var floor := StaticBody3D.new(); var cs := CollisionShape3D.new(); var b := BoxShape3D.new(); b.size = Vector3(100, 1, 100)
	cs.shape = b; floor.add_child(cs); floor.position.y = -0.5; w.add_child(floor)
	var fm := MeshInstance3D.new(); var pm := PlaneMesh.new(); pm.size = Vector2(100, 100); fm.mesh = pm; w.add_child(fm)
	var sun := DirectionalLight3D.new(); sun.rotation_degrees = Vector3(-50, 30, 0); sun.shadow_enabled = true; w.add_child(sun)
	var env := WorldEnvironment.new(); env.environment = Environment.new(); env.environment.background_mode = Environment.BG_COLOR
	env.environment.background_color = Color(0.6, 0.7, 0.8); env.environment.ambient_light_color = Color(0.6, 0.6, 0.6); env.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	w.add_child(env)
	var x := -6.0
	for cls in ["viper", "brawler", "juggernaut"]:
		var car := Car.new(); car.setup(cls, cls, CarDefs.CLASSES[cls].color); w.add_child(car)
		car.place(Transform3D(Basis(), Vector3(x, 0.6, 0))); x += 6.0
	var cam := Camera3D.new(); w.add_child(cam); cam.position = Vector3(0, 1.2, 11); cam.look_at(Vector3(0, 0.5, 0)); cam.current = true
	for i in 240: await physics_frame
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png("/tmp/aw/cars_side.png")
	cam.position = Vector3(9, 2.5, -9); cam.look_at(Vector3(0, 0.5, 0))
	for i in 3: await process_frame
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png("/tmp/aw/cars_front.png")
	quit()
