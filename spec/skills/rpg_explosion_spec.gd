extends SceneSpec

## A rocket's explosion leaves an RpgExplosion where it blew up, sized to the skill's area, and the explosion frees
## itself once its fireball and shock wave ring have played.

const RPG_SKILL_SCENE := "res://skills/rpg/rpg_skill.tscn"
const ENEMY_DISTANCE := 6.0
const IMPACT_TOLERANCE := 1.5
const FLIGHT_TIMEOUT := 10.0


func spec() -> void:
	describe(
		"RPG explosion",
		func() -> void:
			it(
				"appears where a rocket hits, sized to the skill's area, and frees itself once it has played",
				func() -> void:
					var run := await start_run("A")
					var player: PlayerBody = run.player
					if player == null:
						return
					clear_enemies(run)
					var region: RID = run.map.navigation_region.get_rid()
					var ground := NavigationServer3D.region_get_closest_point(
						region,
						player.global_position + Vector3.RIGHT * ENEMY_DISTANCE,
					)
					var enemy := spawn_enemy(ground)
					var target := enemy.global_position
					var skill := give_skill(player, RPG_SKILL_SCENE) as RpgSkill

					var exploded := func() -> bool:
						return find(RpgExplosion) != null
					if not await wait_until(exploded, "a rocket explodes", FLIGHT_TIMEOUT):
						return
					var explosion := find(RpgExplosion) as RpgExplosion
					expect(explosion.global_position.distance_to(target)).to(be_less_than(IMPACT_TOLERANCE))
					expect(explosion._radius).to(eq(skill.stats.area))

					var explosion_id := explosion.get_instance_id()
					var gone := func() -> bool:
						return not is_instance_id_valid(explosion_id)
					expect(await wait_until(gone, "the explosion frees itself", explosion._duration() * 2.0)).to(
						be_true()
					),
			),
	)
