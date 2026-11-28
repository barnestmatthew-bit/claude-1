extends SceneTree
## Screenshot of the lobby with two local players joined.
func _init() -> void:
	var main: Node = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	for i in 5: await process_frame
	var lobby: Lobby = main.lobby
	for k in [KEY_SPACE, KEY_D, KEY_SLASH, KEY_SPACE]:
		var e := InputEventKey.new(); e.physical_keycode = k; e.pressed = true
		lobby._input(e)
	for i in 5: await process_frame
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png("/tmp/aw/lobby.png")
	quit()
