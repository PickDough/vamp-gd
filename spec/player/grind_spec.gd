extends SceneSpec

const GRIND_MAP := "res://world/test_maps/grind_test_map.tscn"
const RAIL_LAYER := 7


func spec() -> void:
	it(
		"sustains a grind without input across the straight rail and restores collision beyond its end",
		func() -> void:
			var run := await start_run("", load(GRIND_MAP) as PackedScene)
			var player: PlayerBody = run.player
			player.movement_config.rail_acceleration = 0.0
			player.movement_config.rail_deceleration = 0.0
			player.movement_config.rail_entry_boost_multiplier = 0.0
			var rail := run.map.get_node("NavigationRegion3D/Straight/Rail") as GrindRail
			var animation := player.get_node("Mesh/AnimationTree") as AnimationTree
			var clip := animation.get_animation(&"Grind")
			expect(clip.loop_mode).to(eq(Animation.LOOP_LINEAR))
			expect(clip.get_track_count()).to(be_greater_than(0))
			var playback: AnimationNodeStateMachinePlayback = animation.get("parameters/playback")
			player.global_position = rail.point_at(2.0) + Vector3.UP * 0.6
			if not await wait_until(player.movement.is_on_rail, "the player attaches", 1.0):
				return
			var minimum := player.player_attributes.speed
			expect(-player.velocity.z).to(be_close_to(minimum, 0.01))
			var probe := player.movement.rail_probe
			var frames := 0
			while player.movement.is_on_rail() and frames < Engine.physics_ticks_per_second * 9:
				if frames == Engine.physics_ticks_per_second:
					expect(playback.get_current_node()).to(eq(&"Grind"))
					expect(player.get_collision_mask_value(RAIL_LAYER)).to(be_false())
					probe.set_collision_mask_value(RAIL_LAYER, false)
				if frames == Engine.physics_ticks_per_second + 3:
					expect(probe.is_colliding()).to(be_false())
					probe.set_collision_mask_value(RAIL_LAYER, true)
				frames += 1
				await tree.physics_frame
			expect(frames).to(be_greater_than(Engine.physics_ticks_per_second * 7))
			expect(rail.closest_offset(player.global_position)).to(be_close_to(rail.length, 0.1))
			expect(player.movement.is_on_rail()).to(be_false())
			expect(player.get_collision_mask_value(RAIL_LAYER)).to(be_true())
			await wait_seconds(0.3)
			expect(playback.get_current_node() == &"Grind").to(be_false()),
	)

	it(
		"preserves horizontal overspeed without gravity when both rail rates are disabled",
		func() -> void:
			var run := await start_run("", load(GRIND_MAP) as PackedScene)
			var player: PlayerBody = run.player
			player.movement_config.rail_acceleration = 0.0
			player.movement_config.rail_deceleration = 0.0
			player.movement_config.rail_entry_boost_multiplier = 0.0
			player.set_physics_process(false)
			var rail := run.map.get_node("NavigationRegion3D/Downhill/Rail") as GrindRail
			var mode := RailMode.new(player.movement_config, player.player_attributes)
			var motion := PlayerMotion.new()
			var tangent := rail.direction_at(10.0)
			var delta := 0.1
			for sign_value: float in [1.0, -1.0]:
				player.global_position = rail.point_at(10.0)
				player.velocity = Vector3(15.0, -20.0, 0.0)
				mode.track = rail
				mode.facing = Vector3.RIGHT if sign_value > 0.0 else -tangent
				mode.enter(player)
				for tick in 2:
					mode.collect(player, motion, delta)
					var next := motion.integrate(player.velocity, delta)
					player.velocity = mode.constrain(next, Vector3.LEFT, delta)
					var expected := sign_value * 15.0
					expect(player.velocity.dot(tangent)).to(be_close_to(expected, 0.01))
					expect(player.velocity.slide(tangent).length()).to(
						be_close_to(player.player_attributes.speed * 0.05, 0.01)
					)
				mode.exit(player)
				expect(player.get_collision_mask_value(RAIL_LAYER)).to(be_true()),
	)

	it(
		"accelerates down the test slope without steering",
		func() -> void:
			var run := await start_run("", load(GRIND_MAP) as PackedScene)
			var player: PlayerBody = run.player
			var rail := run.map.get_node("NavigationRegion3D/Downhill/Rail") as GrindRail
			player.global_position = rail.point_at(4.0) + Vector3.UP * 0.6
			if not await wait_until(player.movement.is_on_rail, "the player attaches downhill", 1.0):
				return
			var tangent := rail.direction_at(4.0)
			var expected := player.player_attributes.speed * (1.5 - 0.75 * tangent.y)
			await wait_seconds(1.0)
			expect(player.movement.is_on_rail()).to(be_true())
			expect(player.velocity.dot(tangent)).to(be_close_to(expected, 0.01)),
	)

	it(
		"carries a fast slide through both vortex turns and out at the original height",
		func() -> void:
			var run := await start_run("", load(GRIND_MAP) as PackedScene)
			var player: PlayerBody = run.player
			player.movement_config.rail_acceleration = 0.0
			player.movement_config.rail_deceleration = 0.0
			player.movement_config.rail_entry_boost_multiplier = 0.0
			var rail := run.map.get_node("NavigationRegion3D/Vortex/Rail") as GrindRail
			player.movement_config.slide_peak_speed_multiplier = 3.4
			player.global_position = rail.point_at(0.0) + Vector3(0.0, -0.7, 15.0)
			await wait_seconds(0.3)
			press(&"ui_up")
			await tap(&"slide")
			await tree.physics_frame
			await tap(&"ui_accept")
			release(&"ui_up")
			for frame in Engine.physics_ticks_per_second * 2:
				await tree.physics_frame
				if player.movement.is_on_rail():
					break
			expect(player.movement.is_on_rail()).to(be_true())
			var entry := player.velocity.length()
			expect(entry).to(be_greater_than(14.0))
			for frame in Engine.physics_ticks_per_second * 9:
				await tree.physics_frame
				if not player.movement.is_on_rail():
					break
			expect(player.movement.is_on_rail()).to(be_false())
			expect(rail.closest_offset(player.global_position)).to(be_close_to(rail.length, 0.1))
			expect(player.velocity.length()).to(be_close_to(entry, 0.2)),
	)

	it(
		"boosts once and approaches the live target from both sides at different tick rates",
		func() -> void:
			var run := await start_run("", load(GRIND_MAP) as PackedScene)
			var player: PlayerBody = run.player
			player.set_physics_process(false)
			var rail := run.map.get_node("NavigationRegion3D/Straight/Rail") as GrindRail
			player.global_position = rail.point_at(20.0)
			var config := PlayerMovementConfig.new()
			var mode := RailMode.new(config, player.player_attributes)
			for facing: Vector3 in [Vector3.FORWARD, Vector3.BACK]:
				for ticks: int in [30, 60, 120]:
					player.velocity = Vector3.ZERO
					mode.track = rail
					mode.facing = facing
					mode.enter(player)
					for tick in ticks * 2:
						_step_rail(mode, player, 1.0 / ticks)
						if tick == ticks / 5.0 - 1:
							expect(player.velocity.dot(facing)).to(be_close_to(7.45, 0.01))
					expect(player.velocity.dot(facing)).to(be_close_to(7.5, 0.01))
					player.player_attributes.speed = 6.0
					for tick in ticks:
						_step_rail(mode, player, 1.0 / ticks)
					expect(player.velocity.dot(facing)).to(be_close_to(9.0, 0.01))
					player.player_attributes.speed = 5.0
					_step_rail(mode, player, 0.1)
					expect(player.velocity.dot(facing)).to(be_close_to(8.8, 0.01))
					mode.exit(player)
				mode.track = rail
				mode.enter(player)
				player.velocity = facing * 23.0
				_step_rail(mode, player, 0.1)
				expect(player.velocity.dot(facing)).to(be_close_to(24.05, 0.01))
				mode.exit(player),
	)

	it(
		"uses actual travel for slope, changes rates on reversal and clamps negative targets",
		func() -> void:
			var run := await start_run("", load(GRIND_MAP) as PackedScene)
			var player: PlayerBody = run.player
			player.set_physics_process(false)
			var rail := run.map.get_node("NavigationRegion3D/Downhill/Rail") as GrindRail
			var config := PlayerMovementConfig.new()
			var mode := RailMode.new(config, player.player_attributes)
			var tangent := rail.direction_at(10.0)
			player.global_position = rail.point_at(10.0)
			mode.track = rail
			mode.facing = tangent
			mode.enter(player)
			_step_rail(mode, player, 0.1)
			var entry := player.player_attributes.speed * (1.0 + config.rail_entry_boost_multiplier)
			expect(player.velocity.dot(tangent)).to(be_close_to(entry + 0.6, 0.01))
			_step_rail(mode, player, 1.0)
			var downhill := player.player_attributes.speed * (1.5 - tangent.y * 0.75)
			expect(player.velocity.dot(tangent)).to(be_close_to(downhill, 0.01))
			player.velocity = -player.velocity
			_step_rail(mode, player, 0.1)
			expect(player.velocity.dot(-tangent)).to(be_close_to(downhill - 0.2, 0.01))
			player.player_attributes.speed = 6.0
			_step_rail(mode, player, 1.0)
			expect(player.velocity.dot(-tangent)).to(be_close_to(6.0 * (1.5 + tangent.y * 0.75), 0.01))
			config.rail_slope_influence = 10.0
			_step_rail(mode, player, 5.0)
			expect(player.velocity.dot(tangent)).to(be_close_to(0.0, 0.01))
			mode.exit(player),
	)

	it(
		"rides both vortex turns without input and carries speed through the exit",
		func() -> void:
			var run := await start_run("", load(GRIND_MAP) as PackedScene)
			var player: PlayerBody = run.player
			var rail := run.map.get_node("NavigationRegion3D/Vortex/Rail") as GrindRail
			player.global_position = rail.point_at(2.0) + Vector3.UP * 0.6
			if not await wait_until(player.movement.is_on_rail, "the player attaches to the vortex", 1.0):
				return
			for frame in Engine.physics_ticks_per_second * 9:
				await tree.physics_frame
				if not player.movement.is_on_rail():
					break
			expect(player.movement.is_on_rail()).to(be_false())
			expect(rail.closest_offset(player.global_position)).to(be_close_to(rail.length, 0.1))
			expect(-player.velocity.z).to(be_greater_than(player.player_attributes.speed)),
	)

	it(
		"settles at the uphill target and carries momentum into an uphill jump",
		func() -> void:
			var run := await start_run("", load(GRIND_MAP) as PackedScene)
			var player: PlayerBody = run.player
			var rail := run.map.get_node("NavigationRegion3D/Downhill/Rail") as GrindRail
			player.global_position = rail.point_at(rail.length - 1.0) + Vector3.UP * 2.5
			press(&"ui_down")
			for frame in Engine.physics_ticks_per_second * 2:
				await tree.physics_frame
				if player.movement.is_on_rail():
					break
			release(&"ui_down")
			expect(player.movement.is_on_rail()).to(be_true())
			for frame in Engine.physics_ticks_per_second:
				await tree.physics_frame
			var travel := -rail.direction_at(10.0)
			var target := player.player_attributes.speed * (1.5 - travel.y * 0.75)
			var before := player.velocity
			expect(player.movement.is_on_rail()).to(be_true())
			expect(before.dot(travel)).to(be_close_to(target, 0.01))
			await tap(&"ui_accept")
			await tree.physics_frame
			expect(player.movement.is_in_air()).to(be_true())
			expect(player.velocity.z).to(be_close_to(before.z, 0.2))
			expect(player.velocity.y).to(be_greater_than(player.player_attributes.jump_velocity)),
	)


func _step_rail(mode: RailMode, player: PlayerBody, delta: float) -> void:
	var motion := PlayerMotion.new()
	mode.collect(player, motion, delta)
	var next := motion.integrate(player.velocity, delta)
	player.velocity = mode.constrain(next, Vector3.ZERO, delta)
