@tool
extends Node3D

## The stamina bar over the player: a plane whose shader draws one segment per point of stamina and how full the
## current segment is. It follows the player's stamina in game and previews its export values in the editor.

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
		progress = value
		_update()

@onready var stamina_bar: MeshInstance3D = $MeshInstance3D

@onready var player_body: PlayerBody = $"../"


func _ready() -> void:
	if Engine.is_editor_hint():
		return
	stamina = player_body.player_attributes.stamina


func _process(_delta: float) -> void:
	if Engine.is_editor_hint():
		return
	progress = player_body.current_stamina_percent


func _update() -> void:
	if not stamina_bar:
		return
	var mesh := stamina_bar.mesh as PlaneMesh
	mesh.size = Vector2(4.0 / 3.0 * size, size)
	var material := stamina_bar.get_active_material(0) as ShaderMaterial
	material.set_shader_parameter("segment_count", stamina)
	material.set_shader_parameter("progress", progress)
