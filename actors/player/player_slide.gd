class_name PlayerSlide
extends Node

## A short dash along the ground for its PlayerBody: try_start() sets a direction and begins the slide unless one is
## running or the cooldown after the last one hasn't passed. steer() turns that direction toward the walking input
## by at most steer_speed radians per second, so the player can curve the slide left and right but not reverse it
## on the spot. cancel() ends it early (the cooldown still follows). While it lasts, speed_multiplier eases from
## peak_speed_multiplier down to 1 (the body's walking speed), so the slide hands over to walking without a jolt.
## The player's AnimationTree plays Slide_Start, loops Slide_Loop while the slide lasts and plays Slide_End after it,
## so duration can be tuned freely.

const DIRECTION_EPSILON := 0.001

@export var peak_speed_multiplier: float = 2.2
@export var duration: float = 0.75
@export var cooldown: float = 0.3
@export var steer_speed: float = 3.0

var direction: Vector3 = Vector3.ZERO
var is_active: bool:
	get:
		return _time_left > 0.0
var speed_multiplier: float:
	get:
		return lerpf(1.0, peak_speed_multiplier, _time_left / duration)

var _time_left: float = 0.0
var _cooldown_left: float = 0.0


func _physics_process(delta: float) -> void:
	if not is_active:
		_cooldown_left = maxf(0.0, _cooldown_left - delta)
		return

	_time_left = maxf(0.0, _time_left - delta)
	if not is_active:
		_cooldown_left = cooldown


func try_start(slide_direction: Vector3) -> void:
	if is_active or _cooldown_left > 0.0 or slide_direction.length() < DIRECTION_EPSILON:
		return

	direction = slide_direction.normalized()
	_time_left = duration


func cancel() -> void:
	if not is_active:
		return

	_time_left = 0.0
	_cooldown_left = cooldown


func steer(input_direction: Vector3, delta: float) -> void:
	if not is_active or input_direction.length() < DIRECTION_EPSILON:
		return

	var angle := direction.signed_angle_to(input_direction, Vector3.UP)
	var max_turn := steer_speed * delta
	direction = direction.rotated(Vector3.UP, clampf(angle, -max_turn, max_turn)).normalized()
