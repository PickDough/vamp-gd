class_name PlayerMovement
extends RefCounted

## Resolves a single mode before applying movement for the frame. The body carries momentum across modes.
## Knockback belongs to BodyPhysics and is borrowed only for the collision step.

signal move_started(move: PlayerFlow.Move)

var motion := PlayerMotion.new()
var rail_probe: ShapeCast3D

var _body: CharacterBody3D
var _config: PlayerMovementConfig
var _attributes: PlayerAttributes
var _spend_stamina: Callable
var _ground: GroundMode
var _air: AirMode
var _rail: RailMode
var _mode: PlayerMoveMode
var _jump := JumpAbility.new()


func _init(body: CharacterBody3D, config: PlayerMovementConfig, attributes: PlayerAttributes, spend: Callable) -> void:
	_body = body
	_config = config
	_attributes = attributes
	_spend_stamina = spend
	_ground = GroundMode.new(config, attributes)
	_air = AirMode.new(config, attributes)
	_rail = RailMode.new(config, attributes)
	_mode = _ground
	_mode.enter(body)


func is_on_rail() -> bool:
	return _mode == _rail


func active_rail() -> RailTrack?:
	return _rail.track if is_on_rail() else null


func is_in_air() -> bool:
	return _mode == _air


func is_sliding() -> bool:
	return _ground.slide.is_active


func step(intent: PlayerIntent, delta: float, facing: Vector3, push: Vector3) -> void:
	var track := _rail.detect(rail_probe, delta)
	var grounded := _body.is_on_floor()
	if grounded:
		_jump.remaining = _attributes.extra_jumps_count
	var jumped := _try_jump(intent, grounded or is_on_rail())
	_transition(track, facing, grounded, jumped)
	if intent.slide and not intent.jump and _mode == _ground:
		_try_slide(intent.direction)
	_mode.collect(_body, motion, delta)
	var next := motion.integrate(_body.velocity, delta)
	_body.velocity = _mode.constrain(next, intent.direction, delta) + push
	_body.move_and_slide()
	_body.velocity -= push
	rail_probe.enabled = not is_in_air() or _body.velocity.y <= 0.0
	_ground.slide.finish_step(_body.velocity, _attributes.speed * _config.slide_end_speed_multiplier)


func _transition(track: RailTrack?, facing: Vector3, grounded: bool, jumped: bool) -> void:
	var target: PlayerMoveMode = _ground
	if jumped or (not grounded and track == null):
		target = _air
	elif track != null:
		target = _rail
	if target == _mode and (target != _rail or track == _rail.track):
		return
	_mode.exit(_body)
	_mode = target
	if is_on_rail():
		_rail.track = track
		_rail.facing = facing
	_mode.enter(_body)


func _try_jump(intent: PlayerIntent, supported: bool) -> bool:
	if not intent.jump or (not supported and _jump.remaining <= 0) or not _spend_stamina.call():
		return false
	if is_on_rail():
		_rail.cooldown = _config.rail_inbetween_cooldown
	if supported:
		_ground.slide.is_active = false
	else:
		var target := intent.direction * _attributes.speed + Vector3.UP * _attributes.jump_velocity
		_jump.redirect(motion, _body.velocity, target, 1.0 - _config.friction_air)
	_jump.launch(motion, _body.velocity, _attributes.jump_velocity)
	move_started.emit(PlayerFlow.Move.JUMP if supported else PlayerFlow.Move.AIR_JUMP)
	return true


func _try_slide(direction: Vector3) -> void:
	if is_sliding() or direction.length() < PlayerMoveMode.DIRECTION_EPSILON or not _spend_stamina.call():
		return
	var peak := _attributes.speed * _config.slide_peak_speed_multiplier
	_ground.slide.start(motion, _body.velocity, direction, peak)
	move_started.emit(PlayerFlow.Move.SLIDE)
