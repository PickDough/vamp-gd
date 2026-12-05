class_name Health
extends Node

## Hit points of its owner. Only reports damage and death; the owner decides what they mean. After each hit that
## doesn't kill, it ignores hits for invulnerability_duration seconds (0, the default, for none).

signal damaged(hit: HitInfo)
signal died(hit: HitInfo)

@export var max_health: float = 10.0
@export var invulnerability_duration: float = 0.0

var current: float = 0.0
var is_invulnerable: bool:
	get:
		return _invulnerable_time_left > 0.0

var _invulnerable_time_left: float = 0.0

var _is_dead: bool:
	get:
		return current <= 0.0


func _ready() -> void:
	current = max_health
	set_physics_process(false)


func _physics_process(delta: float) -> void:
	_invulnerable_time_left = maxf(0.0, _invulnerable_time_left - delta)
	if not is_invulnerable:
		set_physics_process(false)


func apply(hit: HitInfo) -> void:
	if _is_dead or is_invulnerable:
		return

	current -= hit.amount
	if _is_dead:
		died.emit(hit)
		return

	_invulnerable_time_left = invulnerability_duration
	set_physics_process(is_invulnerable)
	damaged.emit(hit)
