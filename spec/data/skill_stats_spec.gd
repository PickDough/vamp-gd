extends GSpec

## SkillStats.apply_upgrade: an upgrade's additive_value is added to its attribute, and its attribute is multiplied
## by its multiplicative_value (1.2 is +20%, 0.9 is -10%).


func spec() -> void:
	describe(
		"Skill stats applying an upgrade",
		func() -> void:
			it(
				"adds an upgrade's additive_value to its attribute",
				func() -> void:
					var stats := SkillStats.new()
					stats.damage = 10.0
					stats.apply_upgrade(_upgrade(SkillStats.SkillAttribute.DAMAGE, 2.0, 1.0))
					expect(stats.damage).to(be_close_to(12.0, 0.001)),
			)

			it(
				"multiplies its attribute by an upgrade's multiplicative_value",
				func() -> void:
					var stats := SkillStats.new()
					stats.area = 1.0
					stats.cooldown = 2.0
					stats.apply_upgrade(_upgrade(SkillStats.SkillAttribute.AREA, 0.0, 1.2))
					stats.apply_upgrade(_upgrade(SkillStats.SkillAttribute.COOLDOWN, 0.0, 0.9))
					expect(stats.area).to(be_close_to(1.2, 0.001))
					expect(stats.cooldown).to(be_close_to(1.8, 0.001)),
			),
	)


func _upgrade(attribute: SkillStats.SkillAttribute, additive: float, multiplicative: float) -> SkillUpgrade:
	var upgrade := SkillUpgrade.new()
	upgrade.attribute = attribute
	upgrade.additive_value = additive
	upgrade.multiplicative_value = multiplicative
	return upgrade
