class_name SkillUpgrade
extends Resource

## One upgrade a level-up can offer for a skill: SkillStats.apply_upgrade adds additive_value to the stat named by
## attribute, then multiplies it by multiplicative_value (1.0 leaves it as is, 1.2 is +20%).

@export var attribute: SkillStats.SkillAttribute
@export var additive_value: float = 0.0
@export var multiplicative_value: float = 1.0
