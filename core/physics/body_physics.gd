class_name BodyPhysics
extends RefCounted

## Knockback for a hand-moved body. After apply(), physics_velocity is the impulse's force divided by mass and its
## time, for that time (a new impulse merges with a running one and restarts the clock), then zero. It updates itself
## at the start of each unpaused physics frame while pushed, so a mover only adds physics_velocity to its own.

var mass: float
var physics_velocity := Vector3.ZERO

var _force := Vector3.ZERO
var _duration: float = 0.0
var _time_left: float = 0.0


func _init(body_mass: float = 1.0) -> void:
	mass = body_mass


func apply(impulse: Impulse) -> void:
	_force += impulse.total_force
	_duration += impulse.total_time
	_time_left = _duration
	var tree: SceneTree = Engine.get_main_loop()
	if not tree.physics_frame.is_connected(_update):
		tree.physics_frame.connect(_update)


func _update() -> void:
	var tree: SceneTree = Engine.get_main_loop()
	if tree.paused:
		return

	if _time_left <= 0.0:
		_force = Vector3.ZERO
		_duration = 0.0
		physics_velocity = Vector3.ZERO
		tree.physics_frame.disconnect(_update)
		return

	physics_velocity = _force / (mass * _duration)
	_time_left -= tree.root.get_physics_process_delta_time()
