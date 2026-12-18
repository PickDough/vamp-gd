@tool
class_name ParkourWall
extends StaticBody3D

## A wall the player can slide down and jump off. It sits on the world and walls physics layers, so movement code
## can tell it from other geometry with `collider is ParkourWall` and read can_wall_slide and can_wall_jump. size
## resizes the box mesh and its collision shape together; both are local to the scene, so every wall has its own.

@export var size: Vector3 = Vector3(4.0, 6.0, 1.0):
	set(value):
		size = value
		_apply_size()
@export var can_wall_slide: bool = true
@export var can_wall_jump: bool = true

@onready var _mesh: BoxMesh = ($Mesh as MeshInstance3D).mesh
@onready var _shape: BoxShape3D = ($Shape as CollisionShape3D).shape


func _ready() -> void:
	_apply_size()


func _apply_size() -> void:
	if not is_node_ready():
		return
	_mesh.size = size
	_shape.size = size
