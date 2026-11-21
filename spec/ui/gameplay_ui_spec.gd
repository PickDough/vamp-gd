extends SceneSpec

const POPUP_TIME_SCALE := 0.2
const OVERRIDE_TIME_SCALE := 0.5
const FADE_WAIT := 1.2
const RUN_TIMEOUT := 2.0
const MENU_TIMEOUT := 2.0


func spec() -> void:
	describe(
		"Gameplay UI",
		func() -> void:
			it(
				"slows the game to the slowest open popup, reports opened and closed, and restores speed after",
				func() -> void:
					var run := await start_run("A")
					var ui := run.gameplay_ui

					var first := ui.open_popup(Label.new())
					expect(Engine.time_scale).to(be_close_to(POPUP_TIME_SCALE, 0.001))
					var second := ui.open_popup(Label.new(), OVERRIDE_TIME_SCALE)
					expect(Engine.time_scale).to(be_close_to(POPUP_TIME_SCALE, 0.001))

					await first.opened
					first.close()
					await first.closed
					expect(Engine.time_scale).to(be_close_to(OVERRIDE_TIME_SCALE, 0.001))
					second.close()
					await second.closed
					await tree.process_frame
					expect(Engine.time_scale).to(be_close_to(1.0, 0.001)),
			)

			it(
				"pauses on ui_cancel, opens settings from the pause menu, resumes, and quits to the main menu",
				func() -> void:
					await start_scene(MAIN_SCENE)
					await click(find(Button, "Play") as Button)
					var run_started := func() -> bool:
						return find(Run) != null
					if not await wait_until(run_started, "a run replaces the main menu", RUN_TIMEOUT):
						return

					_send_cancel()
					await tree.process_frame
					expect(tree.paused).to(be_true())
					await wait_seconds(FADE_WAIT)
					await click(find(Button, "Settings") as Button)
					expect(find(SettingsMenu)).not_to(be_null())

					_send_cancel()
					await wait_seconds(FADE_WAIT)
					expect(find(SettingsMenu)).to(be_null())
					expect(tree.paused).to(be_true())

					await click(find(Button, "Continue") as Button)
					expect(tree.paused).to(be_false())
					await wait_seconds(FADE_WAIT)
					expect(find(PauseMenu)).to(be_null())

					_send_cancel()
					await wait_seconds(FADE_WAIT)
					await click(find(Button, "Quit") as Button)
					var back_at_menu := func() -> bool:
						return find(MainMenu) != null and find(Run) == null
					if not await wait_until(back_at_menu, "the main menu replaces the run", MENU_TIMEOUT):
						return
					expect(tree.paused).to(be_false())
					expect(Engine.time_scale).to(be_close_to(1.0, 0.001)),
			),
	)


func _send_cancel() -> void:
	var event := InputEventAction.new()
	event.action = &"ui_cancel"
	event.pressed = true
	Input.parse_input_event(event)
