class_name SlideAbility
extends RefCounted

## Redirects horizontal momentum at slide start and ends the slide at walking speed.

const SPEED_EPSILON := 0.01

var is_active: bool = false


func start(motion: PlayerMotion, velocity: Vector3, direction: Vector3, peak: float) -> void:
	is_active = true
	var horizontal := Vector3(velocity.x, 0.0, velocity.z)
	motion.add_impulse(direction * maxf(peak, horizontal.length()) - horizontal)


func finish_step(velocity: Vector3, threshold: float) -> void:
	if Vector2(velocity.x, velocity.z).length() <= threshold + SPEED_EPSILON:
		is_active = false
