extends SceneSpec

## The HUD's ExperienceBar shows the player's level as "level/max_level" and fills with the progress through the
## current level: 0 right after reaching it, 100 at max_level. With the default curve, level 2 is reached at 100
## experience and level 3 at 250, so 175 experience is half way through level 2.

const PROGRESS_TOLERANCE := 0.01


func spec() -> void:
	describe(
		"Experience bar",
		func() -> void:
			it(
				"starts a run empty at level 1",
				func() -> void:
					var player := await _idle_player()
					if player == null:
						return
					var bar: ExperienceBar = TreeQuery.must_find_under(tree.current_scene, ExperienceBar)
					expect(bar.level).to(eq(1))
					expect(bar.experience_progress).to(be_close_to(0.0, PROGRESS_TOLERANCE))
					expect(_label_of(bar)).to(eq("1/%d" % player.player_attributes.max_level)),
			)

			it(
				"fills with the progress through the current level",
				func() -> void:
					var player := await _idle_player()
					if player == null:
						return
					var bar: ExperienceBar = TreeQuery.must_find_under(tree.current_scene, ExperienceBar)

					player.add_experience(50)
					await tree.process_frame
					expect(bar.level).to(eq(1))
					expect(bar.experience_progress).to(be_close_to(50.0, PROGRESS_TOLERANCE)),
			)

			it(
				"shows the new level and restarts filling from that level's start",
				func() -> void:
					var player := await _idle_player()
					if player == null:
						return
					var bar: ExperienceBar = TreeQuery.must_find_under(tree.current_scene, ExperienceBar)

					player.add_experience(100)
					await tree.process_frame
					expect(bar.level).to(eq(2))
					expect(bar.experience_progress).to(be_close_to(0.0, PROGRESS_TOLERANCE))

					player.add_experience(75)
					await tree.process_frame
					expect(bar.level).to(eq(2))
					expect(bar.experience_progress).to(be_close_to(50.0, PROGRESS_TOLERANCE))
					expect(_label_of(bar)).to(eq("2/%d" % player.player_attributes.max_level)),
			)

			it(
				"shows a full bar at max_level",
				func() -> void:
					var player := await _idle_player()
					if player == null:
						return
					var bar: ExperienceBar = TreeQuery.must_find_under(tree.current_scene, ExperienceBar)
					var max_level := 5
					player.player_attributes.max_level = max_level

					player.add_experience(1_000_000_000)
					await tree.process_frame
					expect(bar.level).to(eq(max_level))
					expect(bar.experience_progress).to(be_close_to(100.0, PROGRESS_TOLERANCE))
					expect(_label_of(bar)).to(eq("%d/%d" % [max_level, max_level])),
			),
	)


func _idle_player() -> PlayerBody:
	var run := await start_run("A")
	var player := run.player
	if player == null:
		return null
	TreeQuery.find_under(player, SliceSkill).free()
	clear_enemies(run)
	return player


func _label_of(bar: ExperienceBar) -> String:
	return (TreeQuery.find_under(bar, Label) as Label).text
