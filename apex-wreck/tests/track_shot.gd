extends SceneTree
## Renders the track with no cars from a given camera position: -- x y z lookx looky lookz out.png
func _init() -> void:
	var a := OS.get_cmdline_user_args()
	var race := Race.new()
	root.add_child(race)
	race.start({"players": [], "ai": 0, "laps": 3})
	var cam := Camera3D.new(); cam.far = 3000.0
	race.world.add_child(cam)
	var from := Vector3(float(a[0]), float(a[1]), float(a[2]))
	var to := Vector3(float(a[3]), float(a[4]), float(a[5]))
	cam.transform = Transform3D(Basis.looking_at(to - from), from)
	cam.current = true
	for c in race.get_children():
		if c is CanvasLayer: c.visible = false
	if a.size() > 7 and a[7] == "noquay":
		for c in race.track.get_children():
			if c is MeshInstance3D and c.mesh is BoxMesh and (c.mesh as BoxMesh).size.x > 700: c.visible = false
			if c is MeshInstance3D and c.mesh is PlaneMesh: c.visible = false
	var n := 0
	for c in race.track.get_children():
		if c is MeshInstance3D and c.mesh is ArrayMesh: print("arraymesh ", c.mesh.get_surface_count(), " faces ", c.mesh.get_faces().size() / 3, " aabb ", c.get_aabb())
	for i in 10: await process_frame
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(a[6])
	quit()
