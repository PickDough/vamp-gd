@tool
class_name GridSurface
extends StaticBody3D

## A skate grid: a slab, flat or tilted, that the player stands on like ground. It sits on the world and grids
## physics layers and only holds data: movement code reads speed_multiplier and friction from `collider is
## GridSurface`, where 1 means the same as plain ground. size resizes the box mesh and its collision shape together;
## both are local to the scene, so every grid has its own.

@export var size: Vector3 = Vector3(8.0, 0.2, 8.0):
	set(value):
		size = value
		_apply_size()
@export var speed_multiplier: float = 1.0
@export var friction: float = 1.0

@onready var _mesh: BoxMesh = ($Mesh as MeshInstance3D).mesh
@onready var _shape: BoxShape3D = ($Shape as CollisionShape3D).shape


func _ready() -> void:
	_apply_size()


func _apply_size() -> void:
	if not is_node_ready():
		return
	_mesh.size = size
	_shape.size = size
