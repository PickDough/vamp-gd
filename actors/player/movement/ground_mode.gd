class_name GroundMode
extends PlayerMoveMode

## Ground control switches to slide tuning while the slide ability is active.

var slide := SlideAbility.new()


func constrain(next: Vector3, direction: Vector3, delta: float) -> Vector3:
	if slide.is_active:
		return _drive(next, direction, config.steering_slide, config.friction_slide, delta)
	return _drive(next, direction, config.steering_ground, config.friction_ground, delta)
