extends GSpec

const CELL_SIZE := 2.0
const POINT_COUNT := 500
const REMOVE_COUNT := 200
const MOVE_COUNT := 150
const QUERY_COUNT := 50
const AREA := 40.0
const QUERY_RADIUS := 5.0


func spec() -> void:
	describe(
		"SpatialHash",
		func() -> void:
			it(
				"finds the same points as a full scan after points are added, moved and swap-removed",
				func() -> void:
					var rng := RandomNumberGenerator.new()
					rng.seed = 7
					var points := SpatialHash.new(CELL_SIZE)
					var ids := PackedInt32Array()
					for id in POINT_COUNT:
						var index := points.add(_random_point(rng))
						ids.resize(points.count)
						ids[index] = id

					for step in MOVE_COUNT:
						points.move(rng.randi_range(0, points.count - 1), _random_point(rng))
					for step in REMOVE_COUNT:
						var index := rng.randi_range(0, points.count - 1)
						var moved := points.remove_at(index)
						ids[index] = ids[moved]
						ids.resize(points.count)

					var mismatches: Array[Vector3] = []
					var found := PackedInt32Array()
					for query in QUERY_COUNT:
						var center := _random_point(rng)
						points.find_within(center, QUERY_RADIUS, found)
						if _sorted_ids(found, ids) != _scan(points, ids, center):
							mismatches.append(center)
					expect(points.count).to(eq(POINT_COUNT - REMOVE_COUNT))
					expect(mismatches).to(be_empty()),
			)
			it(
				"keeps no empty cells after its last point leaves",
				func() -> void:
					var points := SpatialHash.new(CELL_SIZE)
					points.add(Vector3(1.0, 0.0, 1.0))
					points.add(Vector3(-30.0, 0.0, 12.0))
					points.remove_at(0)
					points.remove_at(0)

					var found := PackedInt32Array()
					points.candidates(Vector3.ZERO, AREA, found)
					expect(points.count).to(eq(0))
					expect(found.size()).to(eq(0)),
			),
	)


func _random_point(rng: RandomNumberGenerator) -> Vector3:
	return Vector3(rng.randf_range(-AREA, AREA), rng.randf_range(-1.0, 1.0), rng.randf_range(-AREA, AREA))


func _sorted_ids(indices: PackedInt32Array, ids: PackedInt32Array) -> PackedInt32Array:
	var result := PackedInt32Array()
	for index in indices:
		result.append(ids[index])
	result.sort()
	return result


func _scan(points: SpatialHash, ids: PackedInt32Array, center: Vector3) -> PackedInt32Array:
	var result := PackedInt32Array()
	for index in points.count:
		if points.positions[index].distance_to(center) <= QUERY_RADIUS:
			result.append(ids[index])
	result.sort()
	return result
