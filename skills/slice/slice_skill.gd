class_name SliceSkill
extends Node3D
uses Skill

## Every cooldown, sends slices out to the nearest enemies in range. A slice travels at base_travel_speed times
## stats.speed, then swings with its back to the skill, wherever the player has moved by then. Each instance
## works on its own copy of its stats, and picks up new cooldowns when an upgrade changes them. It finds targets through
## the TargetFinder it takes from DI.

@export var base_travel_speed: float = 15.0

var _target_finder: TargetFinder

@onready var _cooldown: Timer = $Cooldown


func _enter_tree() -> void:
	_target_finder = DI.get_instance(TargetFinder)


func _ready() -> void:
	stats = stats.duplicate()
	_cooldown.wait_time = stats.cooldown
	stats_changed.connect(_on_stats_changed)
	_cooldown.timeout.connect(_cast)
	_cooldown.start()


func _cast() -> void:
	for target in _target_finder.find_nearest(global_position, stats.target_range, int(stats.count)):
		_send_slice_to(target)


func _send_slice_to(target: Node3D) -> void:
	var travel_time := global_position.distance_to(target.global_position) / (base_travel_speed * stats.speed)
	var slice := SliceAction.create(stats, travel_time, self)
	slice.top_level = true
	add_child(slice)
	slice.global_position = target.global_position


func _on_stats_changed() -> void:
	_cooldown.wait_time = stats.cooldown
