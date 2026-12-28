class_name PlayerMoveMode
extends RefCounted

## Modes own contact rules and select steering and overspeed decay after forces have been integrated.

const DIRECTION_EPSILON := 0.001

var config: PlayerMovementConfig
var attributes: PlayerAttributes


func _init(settings: PlayerMovementConfig, stats: PlayerAttributes) -> void:
	config = settings
	attributes = stats


func enter(_body: CharacterBody3D) -> void:
	pass


func exit(_body: CharacterBody3D) -> void:
	pass


func collect(_body: CharacterBody3D, _motion: PlayerMotion, _delta: float) -> void:
	pass


func constrain(next: Vector3, _direction: Vector3, _delta: float) -> Vector3:
	return next


func _drive(next: Vector3, direction: Vector3, steering: float, friction: float, delta: float) -> Vector3:
	var horizontal := Vector3(next.x, 0.0, next.z)
	horizontal = _apply_friction(horizontal, friction * config.deceleration * attributes.speed * delta)
	horizontal = _apply_steering(horizontal, direction, maxf(steering, DIRECTION_EPSILON), delta)
	return Vector3(horizontal.x, next.y, horizontal.z)


func _apply_friction(horizontal: Vector3, amount: float) -> Vector3:
	var speed := horizontal.length()
	if speed <= attributes.speed:
		return horizontal

	return horizontal.limit_length(maxf(attributes.speed, speed - amount))


func _apply_steering(horizontal: Vector3, direction: Vector3, steering: float, delta: float) -> Vector3:
	var walking_speed := attributes.speed
	var speed_change := config.acceleration * walking_speed / steering * delta
	var speed := horizontal.length()
	if direction.length() < DIRECTION_EPSILON:
		return horizontal if speed > walking_speed else horizontal.move_toward(Vector3.ZERO, speed_change)
	if speed < DIRECTION_EPSILON:
		return direction * minf(walking_speed, speed_change)

	var turned := _turn(horizontal, direction, config.turn_speed / steering * delta)
	var turned_speed := turned.length()
	if turned_speed >= walking_speed:
		return turned
	var heading := turned / turned_speed if turned_speed > DIRECTION_EPSILON else direction
	return heading * minf(walking_speed, turned_speed + speed_change)


func _turn(horizontal: Vector3, direction: Vector3, max_angle: float) -> Vector3:
	var angle := clampf(horizontal.signed_angle_to(direction, Vector3.UP), -max_angle, max_angle)
	var kept := maxf(0.0, 1.0 - config.turn_speed_loss * absf(angle) / (PI / 2.0))
	return horizontal.rotated(Vector3.UP, angle) * kept
