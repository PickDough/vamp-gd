extends Node

## Game-wide services. Holds no references to scene nodes.

var rng := RandomNumberGenerator.new()


func _exit_tree() -> void:
	VertexAnimation.clear_cache()
