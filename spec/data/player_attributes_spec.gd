extends GSpec

## Level curve: reaching level 2 takes experience_per_level experience, and every next level costs
## experience_multiplier times the previous one (100, 150, 225, ... with the defaults: totals 100, 250, 475).


func spec() -> void:
	describe(
		"Player attributes",
		func() -> void:
			it(
				"starts at level 1 with no experience",
				func() -> void:
					var attributes := PlayerAttributes.new()
					expect(attributes.experience_points).to(eq(0))
					expect(attributes.level).to(eq(1)),
			)

			it(
				"reaches each level exactly at its experience total, each level costing more than the last",
				func() -> void:
					var levels: Dictionary[int, int] = { }
					for experience: int in [99, 100, 249, 250, 474, 475]:
						levels[experience] = _level_at(experience)
					expect(levels).to(eq({ 99: 1, 100: 2, 249: 2, 250: 3, 474: 3, 475: 4 })),
			)

			it(
				"never goes past max_level",
				func() -> void:
					var attributes := PlayerAttributes.new()
					attributes.max_level = 5
					attributes.experience_points = 1_000_000_000
					expect(attributes.level).to(eq(5))
					expect(attributes.level_progress).to(eq(1.0)),
			),
	)


func _level_at(experience: int) -> int:
	var attributes := PlayerAttributes.new()
	attributes.experience_points = experience
	return attributes.level
