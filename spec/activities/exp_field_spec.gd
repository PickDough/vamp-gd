extends SceneSpec

## The ExpField holds the run's experience gems: gems beyond the player's exp_gather_radius lie where they were
## dropped, gems inside it fly to the player, and gems within exp_pickup_radius are collected into the player's
## experience. Every gem lying or flying is drawn by the field's MultiMesh. Headless runs keep no MultiMesh
## transforms (get_instance_transform() returns zero), so the specs check how many gems are drawn, not where.

const GEM_VALUE := 7
const MANY_GEMS := 300
const GROWN_GEMS := 2_500
const COLLECT_TIMEOUT := 5.0


func spec() -> void:
	describe(
		"Exp field",
		func() -> void:
			it(
				"is part of every run and registered with DI",
				func() -> void:
					var run := await start_run("A")
					var field := _field()
					if field == null:
						return
					expect(run.is_ancestor_of(field)).to(be_true()),
			)

			it(
				"leaves gems beyond the gather radius where they were dropped, and draws each one",
				func() -> void:
					var player := await _idle_player()
					if player == null:
						return
					var start := player.player_attributes.experience_points
					var field := _field()
					if field == null:
						return
					var gather_radius := player.player_attributes.exp_gather_radius
					var drops: Array[Vector3] = [
						player.global_position + Vector3.RIGHT * (gather_radius + 3.0),
						player.global_position + Vector3.FORWARD * (gather_radius + 6.0),
					]
					for drop in drops:
						field.add_gem(drop, GEM_VALUE)
					await wait_seconds(1.0)

					expect(player.player_attributes.experience_points - start).to(eq(0))
					expect(_drawn_count(field)).to(eq(drops.size())),
			)

			it(
				"pulls a gem inside the gather radius to the player and collects its value",
				func() -> void:
					var player := await _idle_player()
					if player == null:
						return
					var start := player.player_attributes.experience_points
					var field := _field()
					if field == null:
						return
					var gather_radius := player.player_attributes.exp_gather_radius
					field.add_gem(player.global_position + Vector3.RIGHT * gather_radius * 0.8, GEM_VALUE)

					var collected := func() -> bool:
						return player.player_attributes.experience_points - start == GEM_VALUE
					await wait_until(collected, "the gem reaches the player", COLLECT_TIMEOUT)
					expect(player.player_attributes.experience_points - start).to(eq(GEM_VALUE))
					expect(_drawn_count(field)).to(eq(0)),
			)

			it(
				"collects a gem dropped within the pickup radius right away",
				func() -> void:
					var player := await _idle_player()
					if player == null:
						return
					var start := player.player_attributes.experience_points
					var field := _field()
					if field == null:
						return
					var pickup_radius := player.player_attributes.exp_pickup_radius
					var drop_height := field.target_height - field.gem_height
					field.add_gem(
						player.global_position + Vector3.UP * drop_height + Vector3.RIGHT * pickup_radius * 0.5,
						GEM_VALUE,
					)
					await tree.physics_frame
					await tree.physics_frame

					expect(player.player_attributes.experience_points - start).to(eq(GEM_VALUE)),
			)

			it(
				"collects hundreds of gems at once without losing or double-counting any",
				func() -> void:
					var player := await _idle_player()
					if player == null:
						return
					var start := player.player_attributes.experience_points
					var field := _field()
					if field == null:
						return
					var gather_radius := player.player_attributes.exp_gather_radius
					var rng := RandomNumberGenerator.new()
					rng.seed = 11
					var total := 0
					for index in MANY_GEMS:
						var angle := rng.randf_range(0.0, TAU)
						var distance := rng.randf_range(1.5, gather_radius * 0.9)
						var value := rng.randi_range(1, 3)
						total += value
						field.add_gem(player.global_position + Vector3(cos(angle), 0.0, sin(angle)) * distance, value)

					var collected_all := func() -> bool:
						return player.player_attributes.experience_points - start >= total
					await wait_until(collected_all, "every gem reaches the player", COLLECT_TIMEOUT)
					await wait_seconds(0.5)
					expect(player.player_attributes.experience_points - start).to(eq(total))
					expect(_drawn_count(field)).to(eq(0)),
			)

			it(
				"keeps drawing every gem after outgrowing the MultiMesh's starting capacity",
				func() -> void:
					var player := await _idle_player()
					if player == null:
						return
					var field := _field()
					if field == null:
						return
					var far_away := player.global_position + Vector3.RIGHT * (
						player.player_attributes.exp_gather_radius + 20.0
					)
					for index in GROWN_GEMS:
						field.add_gem(far_away + Vector3.FORWARD * index * 0.01, 1)
					await tree.process_frame

					expect(_drawn_count(field)).to(eq(GROWN_GEMS)),
			)

			it(
				"gets gems from killed enemies, which the player then collects",
				func() -> void:
					var player := await _idle_player()
					if player == null:
						return
					var start := player.player_attributes.experience_points
					var enemy := spawn_enemy(player.global_position + Vector3.RIGHT * 2.0)
					await tree.physics_frame
					var lethal_hit := HitInfo.new()
					lethal_hit.amount = health_of(enemy).current
					enemy.take_hit(lethal_hit)

					var gained := func() -> bool:
						return player.player_attributes.experience_points > start
					await wait_until(gained, "the dead enemy's experience reaches the player", COLLECT_TIMEOUT)
					expect(player.player_attributes.experience_points).to(be_greater_than(start)),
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


func _field() -> ExpField?:
	var field: ExpField? = DI.get_instance(ExpField)
	expect(field).not_to(be_null())
	return field


func _drawn_count(field: ExpField) -> int:
	var renderer := TreeQuery.find_under(field, MultiMeshInstance3D) as MultiMeshInstance3D
	var multimesh := renderer.multimesh
	return multimesh.visible_instance_count if multimesh.visible_instance_count >= 0 else multimesh.instance_count
