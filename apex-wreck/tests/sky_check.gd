extends SceneTree
## Looks straight at where the sun should be: the photo's sun must be in the middle.
func _init() -> void:
	var race := Race.new()
	root.add_child(race)
	race.start({"players": [], "ai": 0, "laps": 3})
	for c in race.get_children():
		if c is CanvasLayer: c.visible = false
	var cam := Camera3D.new(); race.world.add_child(cam)
	cam.position = Vector3(0, 30, 0)
	cam.transform = Transform3D(Basis.looking_at(Race.sun_dir(Race.SKY_SUN_UV)), Vector3(0, 30, 0))
	cam.fov = 40
	cam.current = true
	for i in 8: await process_frame
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png("/tmp/aw/sky_check.png")
	quit()
