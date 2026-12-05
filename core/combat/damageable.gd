trait_name Damageable
extends Node

## Something attacks can hurt: take_hit() goes to the Health that `_health` points at, which decides whether the hit
## lands (see Health.invulnerability_duration).

@export var _health: Health


func take_hit(hit: HitInfo) -> void:
	_health.apply(hit)
