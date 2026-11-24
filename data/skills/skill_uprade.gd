class_name SkillUpgrade
extends Resource

enum SkillAttribute {
	Damage,
	Speed,
	Area,
	Cooldown,
	CriticalChance,
	CriticalMultiplier,
	Count,
	TargetRange,
}

@export var attribute: SkillAttribute
@export var additive_value: float = 0.0
@export var multiplicative_value: float = 0.0
