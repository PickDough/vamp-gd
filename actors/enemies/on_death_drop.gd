extends Node

## Drops `experience` worth of gems into the run's ExpField where its parent dies. Place it next to the parent's
## Health.

@export var experience: int = 5

var _exp_field: ExpField

@onready var _health: Health = $"../Health"
@onready var _body: Node3D = get_parent()


func _enter_tree() -> void:
	_exp_field = DI.get_instance(ExpField)


func _ready() -> void:
	_health.died.connect(_on_health_died)


func _on_health_died(_hit: HitInfo) -> void:
	_exp_field.add_gem(_body.global_position, experience)
