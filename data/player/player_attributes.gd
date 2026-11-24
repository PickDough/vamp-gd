class_name PlayerAttributes
extends Resource

## The player's modifiers and currencies for a run: speed and jump velocity multipliers, extra jumps, experience and
## gold.
##
## Levels follow experience_points: reaching level 2 costs experience_per_level, and every next level costs
## experience_multiplier times the one before (100, 150, 225, ... with the defaults, so levels 2, 3 and 4 are reached
## at 100, 250 and 475 total). The level stops at max_level. level_progress is how far the player is from the
## current level to the next one, from 0 to 1, and stays 1 at max_level.

@export var speed: float = 5.0
@export var speed_modifier: float = 1.0

@export var jump_velocity: float = 6.5
@export var jump_velocity_modifier: float = 1.0

@export var extra_jumps_count: int = 0

@export var experience_points: int = 0
@export var gold: int = 0

@export var exp_gather_radius: float = 6.0
@export var exp_pickup_radius: float = 0.5

@export var experience_per_level: int = 100
@export var experience_multiplier: float = 1.5
@export var max_level: int = 99

@export var skill_limit: int = 4

var level: int:
	get:
		var reached := 1
		while reached < max_level and experience_points >= _experience_to_reach(reached + 1):
			reached += 1
		return reached
var level_progress: float:
	get:
		var current := level
		if current >= max_level:
			return 1.0
		var start := _experience_to_reach(current)
		return (experience_points - start) / (_experience_to_reach(current + 1) - start)


func _experience_to_reach(target_level: int) -> float:
	var levels_gained := target_level - 1
	if is_equal_approx(experience_multiplier, 1.0):
		return experience_per_level * levels_gained
	return experience_per_level * (pow(experience_multiplier, levels_gained) - 1.0) / (experience_multiplier - 1.0)
