@tool
class_name StaminaBar
extends Node3D

## The player's stamina ring above the body. Spending stamina flashes the emptied stretch, and trying to jump or
## slide with none left shakes the ring. Runs in the editor so the inspector previews it.

const TAKEN_FLASH_DURATION := 0.2
const EMPTY_DIM := 0.15
const SHAKE_OFFSET := 0.2
const SHAKE_STEP := 0.05

@export var taken_color: Color = Color(1.0, 0.36, 0.29, 1.0)
@export var stamina: int = 3:
	set(value):
		stamina = value
		_update()
@export var size: float = 1.0:
	set(value):
		size = value
		_update()

@export_range(0.0, 100.0, 0.01) var progress: float = 100.0:
	set(value):
		if value < progress:
			_taken_progress = maxf(_taken_progress, progress)
			_flash_taken()
		progress = value
		_update()

var _taken_progress: float = 0.0
var _taken_tween: Tween? = null
var _deny_tween: Tween? = null

@onready var _mesh_instance: MeshInstance3D = $MeshInstance3D
@onready var _player_body: PlayerBody = $"../"


func _ready() -> void:
	if Engine.is_editor_hint():
		return
	stamina = _player_body.player_attributes.stamina
	_player_body.not_enough_stamina.connect(_shake_denied)


func _process(_delta: float) -> void:
	if Engine.is_editor_hint():
		return
	progress = _player_body.current_stamina_percent


func _flash_taken() -> void:
	if not is_node_ready():
		return
	if _taken_tween != null and _taken_tween.is_running():
		_taken_tween.kill()

	var material := _material()
	if material == null:
		return
	var base_color: Color = material.get_shader_parameter("color")
	var empty_color := base_color * EMPTY_DIM
	_taken_tween = create_tween()
	_taken_tween.tween_method(_set_taken_color, taken_color, empty_color, TAKEN_FLASH_DURATION)
	_taken_tween.tween_callback(_clear_taken)


func _set_taken_color(color: Color) -> void:
	var material := _material()
	if material == null:
		return
	material.set_shader_parameter("taken_color", color)


func _clear_taken() -> void:
	_taken_progress = 0.0
	_update()


func _shake_denied() -> void:
	if _deny_tween != null and _deny_tween.is_running():
		return

	_deny_tween = create_tween()
	_deny_tween.tween_property(_mesh_instance, "position:x", SHAKE_OFFSET, SHAKE_STEP)
	_deny_tween.tween_property(_mesh_instance, "position:x", -SHAKE_OFFSET, SHAKE_STEP)
	_deny_tween.tween_property(_mesh_instance, "position:x", SHAKE_OFFSET, SHAKE_STEP)
	_deny_tween.tween_property(_mesh_instance, "position:x", 0.0, SHAKE_STEP)


func _update() -> void:
	if not _mesh_instance:
		return
	var mesh := _mesh_instance.mesh as PlaneMesh
	if mesh == null:
		return
	mesh.size = Vector2(4.0 / 3.0 * size, size)
	var material := _material()
	if material == null:
		return
	material.set_shader_parameter("segment_count", stamina)
	material.set_shader_parameter("progress", progress)
	material.set_shader_parameter("taken_progress", _taken_progress)


func _material() -> ShaderMaterial?:
	if not _mesh_instance:
		return null
	return _mesh_instance.get_active_material(0) as ShaderMaterial
