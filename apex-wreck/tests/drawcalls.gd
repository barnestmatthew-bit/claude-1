extends SceneTree
## Draw calls and objects for a frame looking down the start straight.
func _init() -> void:
	var race := Race.new()
	root.add_child(race)
	race.start({"players": [], "ai": 7, "laps": 3, "phone": OS.get_cmdline_user_args().has("--phone")})
	for c in race.get_children():
		if c is CanvasLayer: c.visible = false
	var cam := Camera3D.new(); race.world.add_child(cam); cam.current = true; cam.far = 1500
	cam.transform = Transform3D(Basis.looking_at(Vector3(1, -0.1, 0.05)), Vector3(-230, 3, -121))
	for i in 10: await process_frame
	print("draw calls ", RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME),
		"  objects ", RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_OBJECTS_IN_FRAME),
		"  primitives ", RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME))
	quit()
