extends SceneSpec


func spec() -> void:
	describe(
		"Player experience",
		func() -> void:
			it(
				"adds experience and announces every level it reaches, in order",
				func() -> void:
					var player := await _idle_player()
					if player == null:
						return
					var reached: Array[int] = []
					player.experience.level_up.connect(reached.append)

					player.experience.add_experience(99)
					expect(reached).to(be_empty())
					player.experience.add_experience(1)
					expect(reached).to(eq([2]))
					player.experience.add_experience(375)
					expect(player.player_attributes.experience_points).to(eq(475))
					expect(player.player_attributes.level).to(eq(4))
					expect(reached).to(eq([2, 3, 4])),
			)

			it(
				"stops announcing levels at max_level",
				func() -> void:
					var player := await _idle_player()
					if player == null:
						return
					player.player_attributes.max_level = 3
					var reached: Array[int] = []
					player.experience.level_up.connect(reached.append)

					player.experience.add_experience(1_000_000)
					expect(player.player_attributes.level).to(eq(3))
					expect(reached).to(eq([2, 3])),
			)

			it(
				"starts every run at level 1 with no experience, whatever the previous run gained",
				func() -> void:
					var first := await _idle_player()
					if first == null:
						return
					first.experience.add_experience(500)
					tree.current_scene.free()

					var second := await _idle_player()
					if second == null:
						return
					expect(second.player_attributes.experience_points).to(eq(0))
					expect(second.player_attributes.level).to(eq(1))
					expect(second.player_attributes.max_level).to(eq(99)),
			),
	)


func _idle_player() -> PlayerBody:
	var run := await start_run("A")
	var player := run.player
	if player == null:
		return null
	clear_enemies(run)
	return player
