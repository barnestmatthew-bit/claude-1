extends SceneTree
## Explosion close-up at two moments: /tmp/aw/fx_a.png (0.1 s) and fx_b.png (0.5 s).
func _init() -> void:
	var race := Race.new()
	root.add_child(race)
	race.start({"players": [], "ai": 0, "laps": 3})
	var cam := Camera3D.new(); race.world.add_child(cam)
	cam.position = Vector3(-150, 3, -108); cam.look_at(Vector3(-150, 1.5, -122)); cam.current = true
	for c in race.get_children():
		if c is CanvasLayer: c.visible = false
	for i in 5: await process_frame
	race.combat._boom(Vector3(-150, 0.8, -122), 1.8)
	var t := 0.0
	var shots := [[0.12, "/tmp/aw/fx_a.png"], [0.45, "/tmp/aw/fx_b.png"]]
	while not shots.is_empty():
		await process_frame
		t += get_root().get_process_delta_time()
		if t >= shots[0][0]:
			await RenderingServer.frame_post_draw
			root.get_texture().get_image().save_png(shots[0][1])
			shots.pop_front()
	quit()
