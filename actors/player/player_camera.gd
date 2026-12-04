class_name PlayerCamera
extends Node3D

## Follows its target from a fixed isometric angle and keeps that angle as the target moves. Configure it on
## this scene: distance is how far the camera sits from the point focus_height above the target, pitch_degrees
## is the downward tilt (the default is the isometric angle), and yaw_degrees swings the view around the
## target. A yaw of 0 sits behind the target so screen directions match the world; 45 looks in from a corner.
## field_of_view is the lens and damping is how quickly the follow catches up.

const ISOMETRIC_PITCH_DEGREES := rad_to_deg(atan(1.0 / sqrt(2.0)))
const MINIMUM_DISTANCE := 0.05

@export var target_path: NodePath = ^"..":
	set(value):
		target_path = value
		_apply_framing()

@export var distance: float = 11.0:
	set(value):
		distance = value
		_apply_framing()

@export var pitch_degrees: float = ISOMETRIC_PITCH_DEGREES:
	set(value):
		pitch_degrees = value
		_apply_framing()

@export var yaw_degrees: float = 0.0:
	set(value):
		yaw_degrees = value
		_apply_framing()

@export var focus_height: float = 1.0:
	set(value):
		focus_height = value
		_apply_framing()

@export var field_of_view: float = 62.0:
	set(value):
		field_of_view = value
		_apply_framing()

@export var damping: float = 0.5:
	set(value):
		damping = value
		_apply_framing()

var _has_snapped: bool = false

@onready var _camera: Camera3D = $Camera3D
@onready var _phantom: PhantomCamera3D = $PhantomCamera3D


func _ready() -> void:
	_apply_framing()
	_phantom.follow_damping = false


func _process(_delta: float) -> void:
	if not _has_snapped:
		_phantom.follow_damping = false
		_has_snapped = true
		return
	_phantom.follow_damping = damping > 0.0
	set_process(false)


func _apply_framing() -> void:
	if not is_node_ready():
		return
	var target := get_node_or_null(target_path) as Node3D
	if target == null:
		return
	_frame(target)


func _frame(target: Node3D) -> void:
	var offset := _follow_offset()
	_phantom.follow_mode = PhantomCamera3D.FollowMode.SIMPLE
	_phantom.look_at_mode = PhantomCamera3D.LookAtMode.NONE
	_phantom.tween_on_load = false
	_phantom.follow_target = target
	_phantom.follow_offset = offset
	_phantom.follow_damping_value = Vector3.ONE * damping
	_phantom.follow_damping = _has_snapped and damping > 0.0
	_phantom.basis = _look_basis()
	_phantom.keep_aspect = Camera3D.KEEP_WIDTH
	_phantom.fov = field_of_view
	_place(offset)


func _place(offset: Vector3) -> void:
	if _phantom.top_level:
		return
	var look := _look_basis()
	_phantom.position = offset
	_phantom.basis = look
	_camera.position = offset
	_camera.basis = look
	_camera.fov = field_of_view
	_camera.keep_aspect = Camera3D.KEEP_WIDTH


func _follow_offset() -> Vector3:
	return _offset_from_focus() + Vector3.UP * focus_height


func _offset_from_focus() -> Vector3:
	var span := maxf(distance, MINIMUM_DISTANCE)
	var pitch := deg_to_rad(pitch_degrees)
	var yaw := deg_to_rad(yaw_degrees)
	var horizontal := span * cos(pitch)
	return Vector3(horizontal * sin(yaw), span * sin(pitch), horizontal * cos(yaw))


func _look_basis() -> Basis:
	return Basis.looking_at(-_offset_from_focus(), Vector3.UP)
