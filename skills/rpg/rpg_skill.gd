class_name RpgSkill
extends Node3D
uses Skill

## Every cooldown, fires a rocket at each of the nearest enemies in range. A rocket launches upwards from the skill
## and steers onto the spot its target stood on at launch, flying at base_flying_speed times stats.speed. Each
## instance works on its own copy of its stats, and picks up new cooldowns when an upgrade changes them. It finds
## targets through the TargetFinder it takes from DI, and skips one that died while earlier rockets were launching.

@export var base_flying_speed: float = 20.0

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
		if not is_instance_valid(target):
			continue
		_send_rocket_to(target)
		await get_tree().create_timer(stats.projectile_time_offset).timeout


func _send_rocket_to(target: Node3D) -> void:
	var rocket := RpgRocket.create(stats, target.global_position, base_flying_speed * stats.speed)
	rocket.top_level = true
	add_child(rocket)
	rocket.global_position = global_position


func _on_stats_changed() -> void:
	_cooldown.wait_time = stats.cooldown
