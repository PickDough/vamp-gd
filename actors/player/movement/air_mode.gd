class_name AirMode
extends PlayerMoveMode

## Air control and gravity during free flight.


func collect(body: CharacterBody3D, motion: PlayerMotion, _delta: float) -> void:
	if not body.is_on_floor():
		motion.add_acceleration(body.get_gravity() * config.gravity_scale)


func constrain(next: Vector3, direction: Vector3, delta: float) -> Vector3:
	return _drive(next, direction, config.steering_air, config.friction_air, delta)
