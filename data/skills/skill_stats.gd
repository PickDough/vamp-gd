class_name SkillStats
extends Resource

## Tunable numbers for a skill; each skill reads the ones it uses. Speed and area are multipliers, cooldown is in
## seconds, count is targets per cast and target_range is how far away targets can be. Rolls the hits the skill
## deals, including critical ones.
##
## apply_upgrade() adds an upgrade's additive_value to the stat its attribute names and then multiplies the stat by
## its multiplicative_value. Cooldown subtracts the additive value instead, so a cooldown upgrade shortens it.

enum SkillAttribute {
	DAMAGE,
	SPEED,
	AREA,
	COOLDOWN,
	CRITICAL_CHANCE,
	CRITICAL_MULTIPLIER,
	COUNT,
	TARGET_RANGE,
}

const ATTRIBUTE_PROPERTIES: Dictionary[SkillAttribute, StringName] = {
	SkillAttribute.DAMAGE: &"damage",
	SkillAttribute.SPEED: &"speed",
	SkillAttribute.AREA: &"area",
	SkillAttribute.COOLDOWN: &"cooldown",
	SkillAttribute.CRITICAL_CHANCE: &"critical_chance",
	SkillAttribute.CRITICAL_MULTIPLIER: &"critical_multiplier",
	SkillAttribute.COUNT: &"count",
	SkillAttribute.TARGET_RANGE: &"target_range",
}

@export var damage: float = 1.0
@export var speed: float = 1.0
@export var area: float = 1.0
@export var cooldown: float = 1.0
@export_range(0.0, 1.0) var critical_chance: float = 0.0
@export var critical_multiplier: float = 1.0
@export var count: float = 1.0
@export var projectile_time_offset: float = 0.2
@export var target_range: float = 1.0


func apply_upgrade(upgrade: SkillUpgrade) -> void:
	var property := ATTRIBUTE_PROPERTIES[upgrade.attribute]
	var added := upgrade.additive_value
	if upgrade.attribute == SkillAttribute.COOLDOWN:
		added = -added
	var current: float = get(property)
	set(property, (current + added) * upgrade.multiplicative_value)


func roll_hit() -> HitInfo:
	var is_critical := AutoloadGame.rng.randf() < critical_chance
	return HitInfo.new(damage * (critical_multiplier if is_critical else 1.0), is_critical)
