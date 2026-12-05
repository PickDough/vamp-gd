extends SceneSpec

const SLIDE_TIMEOUT := 15.0
const SPEED_MARGIN := 0.02


func spec() -> void:
	describe(
		"Player on the map",
		func() -> void:
			it(
				"walks, turns to face where it goes, stops, and jumps back onto the floor",
				func() -> void:
					var run := await start_run("A")
					var player: PlayerBody = run.player
					if player == null:
						return
					var start := player.global_position

					await hold(&"ui_right", 0.35)
					expect(player.global_position.x - start.x).to(be_greater_than(1.0))
					expect(absf(player.global_position.z - start.z)).to(be_less_than(0.1))
					expect(_facing_of(player).dot(Vector3.RIGHT)).to(be_greater_than(0.9))

					var stopped_at := player.global_position
					await wait_seconds(0.25)
					expect(player.global_position.distance_to(stopped_at)).to(be_less_than(0.05))

					await hold(&"ui_left", 0.35)
					expect(player.global_position.x).to(be_close_to(start.x, 0.5))
					expect(_facing_of(player).dot(Vector3.LEFT)).to(be_greater_than(0.9))

					var floor_y := player.global_position.y
					await tap(&"ui_accept")
					var airborne := func() -> bool:
						return player.global_position.y > floor_y + 0.5
					if not await wait_until(airborne, "the player rises off the floor", 1.0):
						return
					var landed := func() -> bool:
						return player.is_on_floor()
					if not await wait_until(landed, "the player lands back on the floor", 3.0):
						return
					expect(player.global_position.y).to(be_close_to(floor_y, 0.05)),
			)

			for directions: Array in [[&"ui_up"], [&"ui_up", &"ui_left"], [&"ui_down", &"ui_right"]]:
				it(
					"ends a slide held toward %s once it is back to walking speed" % " and ".join(directions),
					func() -> void:
						var run := await start_run("A")
						var player: PlayerBody = run.player
						if player == null:
							return
						var landed := func() -> bool:
							return player.is_on_floor()
						if not await wait_until(landed, "the player stands on the floor", 3.0):
							return
						for action: StringName in directions:
							press(action)
						await wait_seconds(0.1)
						await tap(&"slide")
						var sliding := func() -> bool:
							return player.is_sliding
						if not await wait_until(sliding, "the slide starts", 1.0):
							return
						var stopped_sliding := func() -> bool:
							return not player.is_sliding
						await wait_until(stopped_sliding, "the slide ends", SLIDE_TIMEOUT)
						for action: StringName in directions:
							release(action),
				)

			it(
				"turns a slide steered sideways, losing only turn_speed_loss of its speed for the quarter turn",
				func() -> void:
					var run := await start_run("A")
					var player: PlayerBody = run.player
					if player == null:
						return
					player.steering_slide = 1.0
					player.friction_slide = 0.0
					var landed := func() -> bool:
						return player.is_on_floor()
					if not await wait_until(landed, "the player stands on the floor", 3.0):
						return
					press(&"ui_up")
					await wait_seconds(0.1)
					await tap(&"slide")
					var sliding := func() -> bool:
						return player.is_sliding
					if not await wait_until(sliding, "the slide starts", 1.0):
						return
					var before := _horizontal_velocity(player).length()
					release(&"ui_up")
					press(&"ui_left")
					var heading_left := func() -> bool:
						return _horizontal_velocity(player).normalized().dot(Vector3.LEFT) > 0.99
					if not await wait_until(heading_left, "the slide turns left", 1.0):
						return
					var kept := _horizontal_velocity(player).length() / before
					release(&"ui_left")
					expect(kept).to(be_greater_than(1.0 - player.turn_speed_loss - SPEED_MARGIN))
					expect(player.is_sliding).to(be_true()),
			),
	)


func _horizontal_velocity(player: PlayerBody) -> Vector3:
	return Vector3(player.velocity.x, 0.0, player.velocity.z)


func _facing_of(player: PlayerBody) -> Vector3:
	return -(TreeQuery.find_under(player, PlayerModel) as PlayerModel).global_basis.z
