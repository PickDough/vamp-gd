extends SceneSpec

const WALL_TEST_MAP := "res://world/test_maps/wall_test_map.tscn"
const GRIND_TEST_MAP := "res://world/test_maps/grind_test_map.tscn"
const WORLD_LAYER := 1
const WALLS_LAYER := 6
const RAILS_LAYER := 7
const GRIDS_LAYER := 8
const SPAWN_TOLERANCE := 0.5
const NO_ENEMIES_WAIT := 1.5
const RAIL_SIDE_OFFSET := Vector3(1.0, 0.0, 0.0)
const LAND_TIMEOUT := 3.0


func spec() -> void:
	describe(
		"Movement test maps",
		func() -> void:
			it(
				"spawns the player at PlayerSpawn among walls on the world and walls layers, with no enemies",
				func() -> void:
					var run := await start_run("", load(WALL_TEST_MAP) as PackedScene)
					var player := run.player
					if player == null:
						return
					expect(horizontal_distance(player, run.map.player_spawn)).to(be_less_than(SPAWN_TOLERANCE))

					var walls := find_all(run.map, ParkourWall)
					expect(walls.size()).to(be_greater_than(10))
					var wall := walls[0] as ParkourWall
					expect(wall.get_collision_layer_value(WORLD_LAYER)).to(be_true())
					expect(wall.get_collision_layer_value(WALLS_LAYER)).to(be_true())
					expect(wall.can_wall_slide and wall.can_wall_jump).to(be_true())
					var shape := (wall.get_node("Shape") as CollisionShape3D).shape as BoxShape3D
					expect(shape.size).to(eq(wall.size))

					await wait_seconds(NO_ENEMIES_WAIT)
					expect(run.map.enemy_spawner.hive.count).to(eq(0)),
			)

			it(
				"lets the player stand on a grid and maps world points to offsets along a rail",
				func() -> void:
					var run := await start_run("", load(GRIND_TEST_MAP) as PackedScene)
					var player := run.player
					if player == null:
						return

					var rail := run.map.get_node("NavigationRegion3D/Straight/Rail") as GrindRail
					expect(rail.get_node("Posts").get_child_count()).to(be_greater_than(1))
					var tube := rail.get_node("Tube") as CSGPolygon3D
					expect(tube.get_collision_layer_value(RAILS_LAYER)).to(be_true())
					expect(tube.get_collision_layer_value(WORLD_LAYER)).to(be_false())
					var middle := rail.length / 2.0
					var beside := rail.point_at(middle) + RAIL_SIDE_OFFSET
					expect(rail.closest_offset(beside)).to(be_close_to(middle, 0.1))
					expect(absf(rail.direction_at(middle).z)).to(be_close_to(1.0, 0.001))

					var grid := find(GridSurface) as GridSurface
					expect(grid.get_collision_layer_value(GRIDS_LAYER)).to(be_true())
					player.velocity = Vector3.ZERO
					player.global_position = grid.global_position + Vector3.UP
					await tree.physics_frame
					await tree.physics_frame
					var on_grid := func() -> bool:
						return player.is_on_floor() and player.get_last_slide_collision() != null
					if not await wait_until(on_grid, "the player lands on the grid", LAND_TIMEOUT):
						return
					expect(player.get_last_slide_collision().get_collider() is GridSurface).to(be_true()),
			),
	)
