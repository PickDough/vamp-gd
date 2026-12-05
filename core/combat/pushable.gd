trait_name Pushable
extends Node3D

## Something impulses can push: apply_impulse() goes to `_physics`, whose physics_velocity the adopter (or whatever
## moves it) adds to its own when it moves. `mass` is the BodyPhysics' mass.

@export var mass: float = 1.0:
	set(value):
		mass = value
		_physics.mass = value

var _physics := BodyPhysics.new(mass)


func apply_impulse(impulse: Impulse) -> void:
	_physics.apply(impulse)
