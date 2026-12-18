extends SceneSpec

const FILL_TIMEOUT := 3.0
const ACTIVATE_TIMEOUT := 15.0
const PARTIAL_PROGRESS := 0.3
const DRAIN_WAIT := 0.2
const AFTER_ACTIVATION_WAIT := 0.5
const AWAY_OFFSET := Vector3(30.0, 0.0, 0.0)
const SLOW_ACTIVATION := 4.0


func spec() -> void:
	describe(
		"Shrine",
		func() -> void:
			it(
				"fills while the player stands inside, drains when they leave, and activates exactly once",
				func() -> void:
					var run := await start_run("A")
					var player := run.player
					if player == null:
						return
					clear_enemies(run)
					var shrine := find(Shrine) as Shrine
					shrine.time_to_activate = SLOW_ACTIVATION
					var progress := func() -> float:
						return shrine._shader.get_shader_parameter("progress")
					var activations: Array[int] = [0]
					shrine.activated.connect(
						func() -> void:
							activations[0] += 1,
					)
					var away := shrine.global_position + AWAY_OFFSET
					expect(progress.call()).to(be_close_to(0.0, 0.001))

					_place(player, shrine.global_position + Vector3.UP)
					var filling := func() -> bool:
						return progress.call() > PARTIAL_PROGRESS
					if not await wait_until(filling, "the ring fills with the player inside", FILL_TIMEOUT):
						return
					expect(activations[0]).to(eq(0))

					_place(player, away)
					var left_at: float = progress.call()
					await wait_seconds(DRAIN_WAIT)
					expect(progress.call()).to(be_less_than(left_at))

					_place(player, shrine.global_position + Vector3.UP)
					var activated := func() -> bool:
						return activations[0] > 0
					if not await wait_until(activated, "the shrine activates", ACTIVATE_TIMEOUT):
						return
					await wait_seconds(AFTER_ACTIVATION_WAIT)
					expect(activations[0]).to(eq(1))
					expect(progress.call()).to(be_close_to(1.0, 0.001)),
			),
	)


func _place(player: PlayerBody, position: Vector3) -> void:
	player.velocity = Vector3.ZERO
	player.global_position = position
