extends SceneSpec

## Levelling up opens a LevelUpChoice; picking an option applies it to the skill and the HUD shows it on the skill's
## icon. With Slice as the only skill, every option is a distinct Slice upgrade.

const FADE_WAIT := 1.2
const CHOICE_TIMEOUT := 1.0
const LEVEL_2_EXPERIENCE := 100
const LEVEL_3_EXPERIENCE := 250
const SLICE_SKILL_SCENE := "res://skills/slice/slice_skill.tscn"


func spec() -> void:
	describe(
		"Level up",
		func() -> void:
			it(
				"offers distinct upgrades of the player's only skill, and applies the one picked",
				func() -> void:
					var run := await _idle_run()
					var slice := TreeQuery.find_under(run.player, SliceSkill) as SliceSkill

					run.player.experience.add_experience(LEVEL_2_EXPERIENCE)
					if not await _wait_for_choice():
						return
					var choice := find(LevelUpChoice) as LevelUpChoice
					var upgrades: Array[SkillUpgrade] = []
					for reward in choice._options:
						expect(reward.skill == slice).to(be_true())
						expect(reward.upgrade).not_to(be_null())
						expect(upgrades.has(reward.upgrade)).to(be_false())
						upgrades.append(reward.upgrade)
					expect(upgrades.size()).to(eq(run._level_up_rewarder.options))

					await wait_seconds(FADE_WAIT)
					await click(find_all(choice, Button)[0] as Button)
					expect(slice._upgrades).to(eq([choice._options[0].upgrade]))
					await wait_seconds(FADE_WAIT)
					expect(find(LevelUpChoice)).to(be_null())
					expect(Engine.time_scale).to(be_close_to(1.0, 0.001)),
			)

			it(
				"offers one choice per level reached, one after another",
				func() -> void:
					var run := await _idle_run()
					var slice := TreeQuery.find_under(run.player, SliceSkill) as SliceSkill

					run.player.experience.add_experience(LEVEL_3_EXPERIENCE)
					if not await _wait_for_choice():
						return
					expect(find_all(run, LevelUpChoice).size()).to(eq(1))
					expect(run._level_up_rewarder._rewards_to_choose).to(eq(2))

					await wait_seconds(FADE_WAIT)
					await click(find_all(find(LevelUpChoice), Button)[0] as Button)
					await wait_seconds(FADE_WAIT)
					var second := find(LevelUpChoice)
					expect(second).not_to(be_null())
					await click(find_all(second, Button)[0] as Button)
					await wait_seconds(FADE_WAIT)
					expect(find(LevelUpChoice)).to(be_null())
					expect(slice._upgrades.size()).to(eq(2)),
			)

			it(
				"keeps the player still while the choice is open, so menu keys don't jump or walk",
				func() -> void:
					var run := await _idle_run()
					var start := run.player.global_position
					run.player.experience.add_experience(LEVEL_2_EXPERIENCE)
					await hold(&"ui_accept", 0.3)
					await hold(&"ui_right", 0.3)
					expect(run.player.is_on_floor()).to(be_true())
					expect(_horizontal_distance_to(run.player, start)).to(be_close_to(0.0, 0.05))

					await click(find_all(find(LevelUpChoice), Button)[0] as Button)
					await wait_seconds(FADE_WAIT)
					expect(run.player.accepts_input).to(be_true()),
			)

			it(
				"shows the player's skills on the HUD with a badge per upgraded attribute",
				func() -> void:
					var run := await _idle_run()
					var slice := TreeQuery.find_under(run.player, SliceSkill) as SliceSkill
					var icons := find_all(run, SkillIcon)
					expect(icons.size()).to(eq(1))
					expect((icons[0] as SkillIcon).skill == slice).to(be_true())

					slice.add_upgrade(slice.upgrade_pool[0])
					slice.add_upgrade(slice.upgrade_pool[0])
					expect(slice.upgrade_count(slice.upgrade_pool[0].attribute)).to(eq(2)),
			),
	)


func _horizontal_distance_to(body: Node3D, point: Vector3) -> float:
	var offset := body.global_position - point
	return Vector2(offset.x, offset.z).length()


func _idle_run() -> Run:
	var run := await start_run("A")
	if run.player != null:
		give_skill(run.player, SLICE_SKILL_SCENE)
	clear_enemies(run)
	return run


func _wait_for_choice() -> bool:
	var shown := func() -> bool:
		return find(LevelUpChoice) != null
	return await wait_until(shown, "the level-up choice opens", CHOICE_TIMEOUT)
