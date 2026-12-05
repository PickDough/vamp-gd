class_name CrowdModel
extends Node

## Stands in for the model of an enemy its Hive draws: show_tint() hands the tint to the enemy, which passes it on to
## the hive.

@onready var _enemy: Enemy = $".."


func show_tint(color: Color) -> void:
	_enemy.tint = color
