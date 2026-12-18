extends SceneSpec


func spec() -> void:
	describe(
		"Player stamina",
		func() -> void:
			it(
				"spends one pip on a jump and refuses another jump once the bar is empty",
				func() -> void:
					var run := await start_run("A")
					var player: PlayerBody = run.player
					if player == null:
						return
					var stamina := player.player_attributes.stamina
					expect(player.current_stamina).to(eq(stamina))

					var floor_y := player.global_position.y
					await tap(&"ui_accept")
					var airborne := func() -> bool:
						return player.global_position.y > floor_y + 0.5
					if not await wait_until(airborne, "the player jumps", 1.0):
						return
					expect(player.current_stamina).to(eq(stamina - 1))
					expect(player.current_stamina_percent).to(be_less_than(100.0))

					var landed := func() -> bool:
						return player.is_on_floor()
					if not await wait_until(landed, "the player lands after the jump", 3.0):
						return
					floor_y = player.global_position.y
					player.current_stamina_percent = 0.0
					var denied: Array[bool] = [false]
					player.not_enough_stamina.connect(
						func() -> void:
							denied[0] = true,
					)
					await tap(&"ui_accept")
					await wait_seconds(0.1)
					expect(denied[0]).to(be_true())
					expect(player.global_position.y).to(be_close_to(floor_y, 0.05))
					expect(player.current_stamina).to(eq(0)),
			),
	)
