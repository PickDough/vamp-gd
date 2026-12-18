class_name PlayerAttributes
extends Resource

## The player's modifiers and currencies for a run. Level 2 costs experience_per_level and each next level
## experience_multiplier times the one before (levels 2, 3 and 4 at 100, 250 and 475 total with the defaults), up to
## max_level. level_progress runs from 0 to 1 toward the next level and stays 1 at max_level.

@export var stamina: int = 3
@export var stamina_cooldown: float = 3.0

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

@export_group("Flow", "flow_")
@export var flow_jump_points: float = 100.0
@export var flow_air_jump_points: float = 150.0
@export var flow_slide_points: float = 150.0
@export var flow_air_time_points_per_second: float = 60.0
@export var flow_meter_seconds: float = 2.5
@export var flow_full_speed_multiplier: float = 3.0
@export var flow_min_drain_factor: float = 0.15
@export var flow_drain_doubling_points: float = 5000.0
@export var flow_variety_bonus_per_move: float = 0.25
@export var flow_time_bonus_per_second: float = 0.03
@export var flow_max_time_bonus: float = 1.0
@export var flow_max_speed_bonus: float = 0.5
@export var flow_entry_seconds: float = 2.0
@export var flow_entry_fade_seconds: float = 0.5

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
