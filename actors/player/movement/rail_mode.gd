class_name RailMode
extends PlayerMoveMode

## Owns the rail contact and collision mask. Each step carries signed speed from the previous tangent onto the
## new one. Entry boosts speed once. The grade in the travel direction adjusts the target instead of applying gravity.

const RAIL_LAYER := 7

var track: RailTrack?
var facing: Vector3
var cooldown: float = 0.0

var _direction: float
var _had_collision: bool
var _towards_point: Vector3
var _tangent: Vector3


func detect(probe: ShapeCast3D, delta: float) -> RailTrack?:
	cooldown -= delta
	if cooldown >= 0.0 or not probe.enabled:
		return null
	if is_instance_valid(track) and track.is_inside_tree():
		var offset := track.closest_offset(probe.global_position)
		var radius := (probe.shape as CylinderShape3D).radius
		if probe.global_position.distance_to(track.point_at(offset)) <= radius:
			return track
	if not probe.is_colliding():
		return null
	var collider := probe.get_collider(0) as Node
	return collider.get_parent() as RailTrack if collider != null else null


func enter(body: CharacterBody3D) -> void:
	_had_collision = body.get_collision_mask_value(RAIL_LAYER)
	body.set_collision_mask_value(RAIL_LAYER, false)
	var offset := track.closest_offset(body.global_position)
	_direction = -1.0 if track.direction_at(offset).dot(facing) < 0.0 else 1.0
	_tangent = Vector3.ZERO


func exit(body: CharacterBody3D) -> void:
	body.set_collision_mask_value(RAIL_LAYER, _had_collision)
	track = null


func collect(body: CharacterBody3D, motion: PlayerMotion, delta: float) -> void:
	var speed := body.velocity.dot(_tangent)
	if _tangent == Vector3.ZERO:
		var incoming := Vector2(body.velocity.x, body.velocity.z).length()
		speed = maxf(incoming, attributes.speed) + attributes.speed * config.rail_entry_boost_multiplier

	var offset := track.closest_offset(body.global_position)
	_towards_point = track.point_at(offset) - body.global_position
	_tangent = _direction * track.direction_at(offset)
	var travel := -_tangent if speed < 0.0 else _tangent
	var driven_speed := _approach_speed(absf(speed), travel, delta)
	motion.add_impulse(travel * driven_speed - body.velocity)


func constrain(next: Vector3, _direction_input: Vector3, _delta: float) -> Vector3:
	var right := _tangent.cross(Vector3.UP).normalized()
	var up := right.cross(_tangent).normalized()
	var correction := (_towards_point + up * 0.1).slide(_tangent)
	return next.project(_tangent) + correction * attributes.speed / 2.0


func _approach_speed(speed: float, travel: Vector3, delta: float) -> float:
	var slope := Vector3.DOWN.dot(travel)
	var multiplier := config.rail_speed_multiplier + slope * config.rail_slope_influence
	var target := maxf(0.0, attributes.speed * multiplier)
	var rate := config.rail_acceleration if speed < target else config.rail_deceleration
	return move_toward(speed, target, maxf(rate, 0.0) * delta)
