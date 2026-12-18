extends SceneSpec

const EXPLORER_SCENE := "res://world/test_maps/map_explorer/map_explorer.tscn"


func spec() -> void:
	describe(
		"The map explorer",
		func() -> void:
			it(
				"lists the test maps, plays the picked one and returns to the list on quit",
				func() -> void:
					var explorer := await start_scene(EXPLORER_SCENE) as MapExplorer
					expect(find(Button, "WallTest") != null).to(be_true())
					await click(find(Button, "GrindTest") as Button)

					var player := await wait_for_player(explorer.run)
					if player == null:
						return
					expect(explorer.run.map.scene_file_path).to(eq("res://world/test_maps/grind_test_map.tscn"))

					explorer.run.finished.emit()
					await tree.process_frame
					await tree.process_frame
					expect(explorer.run).to(eq(null))
					expect(is_instance_valid(player)).to(be_false())
					expect((explorer.get_node("Menu") as CanvasLayer).visible).to(be_true()),
			),
	)
