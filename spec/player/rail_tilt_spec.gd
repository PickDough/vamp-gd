extends SceneSpec

const GRIND_MAP := "res://world/test_maps/grind_test_map.tscn"


func spec() -> void:
	it(
		"follows the grade in either direction, then stands upright at rest without moving the feet",
		func() -> void:
			var run := await start_run("", load(GRIND_MAP) as PackedScene)
			var player: PlayerBody = run.player
			player.set_physics_process(false)
			var model := player.get_node("Mesh") as PlayerModel
			var scale := model.scale
			var wavy := run.map.get_node("NavigationRegion3D/Wavy/Rail") as GrindRail
			var straight := run.map.get_node("NavigationRegion3D/Straight/Rail") as GrindRail
			player.global_position = straight.point_at(8.0)
			model.face_travel(Basis.IDENTITY, straight, Vector3.FORWARD, 0.2)
			expect(model.global_basis.y.normalized().dot(Vector3.UP)).to(be_close_to(1.0, 0.001))
			player.global_position = wavy.point_at(9.0)
			var tangent := wavy.direction_at(9.0)
			expect(tangent.y).to(be_greater_than(0.1))
			for direction: Vector3 in [tangent, -tangent]:
				var heading := Basis.looking_at(direction.slide(Vector3.UP))
				model.face_travel(heading, wavy, direction, 0.2)
				expect(-model.global_basis.z.normalized().dot(direction)).to(be_close_to(1.0, 0.001))
				model.face_travel(heading, null, Vector3.ZERO, 0.2)
				expect(model.global_basis.y.normalized().dot(Vector3.UP)).to(be_close_to(1.0, 0.001))
				expect(model.scale.is_equal_approx(scale)).to(be_true())
				expect(model.position).to(eq(Vector3.ZERO)),
	)

	it(
		"banks inward through the coil, limits rotation per step and straightens after jumping",
		func() -> void:
			var run := await start_run("", load(GRIND_MAP) as PackedScene)
			var player: PlayerBody = run.player
			var model := player.get_node("Mesh") as PlayerModel
			var rail := run.map.get_node("NavigationRegion3D/Coil/Rail") as GrindRail
			player.global_position = rail.point_at(2.0) + Vector3.UP * 0.6
			for frame in Engine.physics_ticks_per_second:
				await tree.physics_frame
				if player.movement.is_on_rail():
					break
			var previous := model.global_basis.orthonormalized().get_rotation_quaternion()
			var peak_bank := 0.0
			var peak_step := 0.0
			var peak_pitch := 0.0
			for frame in Engine.physics_ticks_per_second * 6:
				if not player.movement.is_on_rail():
					break
				var basis := model.global_basis.orthonormalized()
				var rotation := basis.get_rotation_quaternion()
				peak_step = maxf(peak_step, previous.angle_to(rotation))
				previous = rotation
				var offset := rail.closest_offset(player.global_position)
				if offset > 36.0:
					peak_pitch = maxf(peak_pitch, absf(basis.z.y))
					var inward := rail.direction_at(offset + 0.6) - rail.direction_at(offset - 0.6)
					var lateral := basis.z.cross(Vector3.UP).normalized()
					peak_bank = maxf(peak_bank, basis.y.dot(lateral) * signf(inward.dot(lateral)))
				if offset > 46.0:
					break
				await tree.physics_frame
			expect(peak_pitch).to(be_greater_than(0.9))
			expect(peak_bank).to(be_greater_than(0.15))
			expect(peak_step).to(be_less_than(0.45))
			expect(model.scale.is_equal_approx(Vector3.ONE * 0.75)).to(be_true())
			await tap(&"ui_accept")
			await wait_seconds(0.3)
			expect(player.movement.is_on_rail()).to(be_false())
			expect(model.global_basis.y.normalized().dot(Vector3.UP)).to(be_close_to(1.0, 0.001)),
	)

	it(
		"turns smoothly when travel reverses on the wavy rail",
		func() -> void:
			var run := await start_run("", load(GRIND_MAP) as PackedScene)
			var player: PlayerBody = run.player
			var model := player.get_node("Mesh") as PlayerModel
			var rail := run.map.get_node("NavigationRegion3D/Wavy/Rail") as GrindRail
			player.global_position = rail.point_at(9.0) + Vector3.UP * 0.6
			for frame in Engine.physics_ticks_per_second:
				await tree.physics_frame
				if player.movement.is_on_rail():
					break
			for frame in 4:
				await tree.physics_frame
			expect(-model.global_basis.z.normalized().y).to(be_greater_than(0.1))
			player.velocity = -player.velocity
			var previous := model.global_basis.orthonormalized().get_rotation_quaternion()
			var peak_step := 0.0
			for frame in roundi(Engine.physics_ticks_per_second * 0.5):
				await tree.physics_frame
				var rotation := model.global_basis.orthonormalized().get_rotation_quaternion()
				peak_step = maxf(peak_step, previous.angle_to(rotation))
				previous = rotation
			expect(peak_step).to(be_less_than(0.35))
			expect(player.movement.is_on_rail()).to(be_true())
			var offset := rail.closest_offset(player.global_position)
			expect(model.global_basis.z.normalized().dot(rail.direction_at(offset))).to(be_greater_than(0.98)),
	)
