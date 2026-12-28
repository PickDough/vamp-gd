class_name PlayerMotion
extends RefCounted

## Accumulates changes for one physics step. Impulses are velocity changes and accelerations are per second.
## Integrating consumes both so callers can also queue contributions between steps.

var _impulse := Vector3.ZERO
var _acceleration := Vector3.ZERO


func add_impulse(change: Vector3) -> void:
	_impulse += change


func add_acceleration(rate: Vector3) -> void:
	_acceleration += rate


func integrate(velocity: Vector3, delta: float) -> Vector3:
	var next := velocity + _impulse + _acceleration * delta
	_impulse = Vector3.ZERO
	_acceleration = Vector3.ZERO
	return next
