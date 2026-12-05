trait_name Tintable
extends Node

## Something that can show a tint (hit flashes, white for none): show_tint() goes to the node `_model` points at, which
## must have a show_tint(color: Color) method.

@export var _model: Node


func show_tint(color: Color) -> void:
	_model.call(&"show_tint", color)
