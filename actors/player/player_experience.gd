class_name PlayerExperience
extends RefCounted

## The player's experience for a run: add_experience() adds to its PlayerAttributes and emits experience_gained,
## then level_up for each level reached, in order.

signal level_up(level: int)
signal experience_gained(experience: int)

var _player_attributes: PlayerAttributes


func _init(player_attributes: PlayerAttributes) -> void:
	_player_attributes = player_attributes


func add_experience(experience: int) -> void:
	var previous_level := _player_attributes.level
	_player_attributes.experience_points += experience
	experience_gained.emit(experience)
	for reached in range(previous_level + 1, _player_attributes.level + 1):
		level_up.emit(reached)
