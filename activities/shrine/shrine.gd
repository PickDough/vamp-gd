@tool
class_name Shrine
extends Node3D

## A spot on the map that activates once the player has stood inside its radius for time_to_activate seconds in
## total. The ring on the floor fills while the player stands in it and drains twice as fast when they leave. Emits
## activated once.

signal activated

@export var radius: float = 5.0:
	set(value):
		radius = value
		if not is_node_ready():
			return
		_sphere_shape.radius = radius
		_plane_mesh.size = Vector2(radius * 2.0, radius * 2.0)

@export var time_to_activate: float = 1.0

var _has_activated: bool = false

@onready var _sphere_shape: SphereShape3D = ($Area3D/CollisionShape3D as CollisionShape3D).shape
@onready var _shader: ShaderMaterial = ($Sprite3D as MeshInstance3D).get_active_material(0)
@onready var _plane_mesh: PlaneMesh = ($Sprite3D as MeshInstance3D).mesh
@onready var _area: Area3D = $Area3D


func _physics_process(delta: float) -> void:
	if _has_activated:
		return

	var progress: float = _shader.get_shader_parameter("progress")

	if not _area.has_overlapping_bodies():
		_shader.set_shader_parameter("progress", clampf(progress - 2.0 * delta / time_to_activate, 0.0, 1.0))
		return

	if progress >= 1.0:
		_has_activated = true
		activated.emit()
		return

	_shader.set_shader_parameter("progress", clampf(progress + delta / time_to_activate, 0.0, 1.0))
