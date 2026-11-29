extends SceneTree
## Phone start screen screenshot: -- out.png
func _init() -> void:
	var m := PhoneMenu.new()
	root.add_child(m)
	for i in 6: await process_frame
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(OS.get_cmdline_user_args()[0])
	quit()
