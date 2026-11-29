class_name DeathBody
extends RigidBody3D

## The ragdoll left behind by a dead enemy: an instance of its model in its body color, a shade darker, with matte
## cartoon shading and its collision shape. Over its timeout it burns away (ragdoll_dissolve.gdshader: a glowing
## ember front eats through it, starting after DISSOLVE_DELAY) and then frees itself. It copies what it needs from the
## enemy when it enters the tree, so create it while the enemy is alive and add it to the scene root right away.

const RAGDOLL_COLLISION_LAYER := 1 << 4
const RAGDOLL_COLLISION_MASK := 1
const RAGDOLL_ANGULAR_DAMP := 14.0
const DISSOLVE_SHADER_PATH := "res://actors/enemies/death/ragdoll_dissolve.gdshader"
const DEAD_DARKENING := 0.25
const DISSOLVE_DELAY := 0.3

var _material := ShaderMaterial.new()
var _body: Enemy
var _timeout: float


func _init(body: Enemy, timeout: float) -> void:
	transform = body.global_transform.orthonormalized()
	_timeout = timeout
	angular_damp = RAGDOLL_ANGULAR_DAMP
	mass = body.mass
	collision_layer = RAGDOLL_COLLISION_LAYER
	collision_mask = RAGDOLL_COLLISION_MASK
	_body = body


func _ready() -> void:
	_add_visuals(_body)
	_body = null
	_dissolve_over(_timeout)


func _add_visuals(body: Enemy) -> void:
	var model := body.model_scene.instantiate() as EnemyModel
	model.transform = body.model_transform
	add_child(model)
	var bounds := model.mesh.mesh.get_aabb()
	_material.shader = load(DISSOLVE_SHADER_PATH) as Shader
	_material.set_shader_parameter(&"albedo", body.body_color.darkened(DEAD_DARKENING))
	_material.set_shader_parameter(&"bounds_position", bounds.position)
	_material.set_shader_parameter(&"bounds_size", bounds.size)
	_material.set_shader_parameter(&"dissolve", 0.0)
	model.mesh.material_override = _material
	var collision := CollisionShape3D.new()
	collision.shape = body.ragdoll_shape
	collision.scale = Vector3.ONE * body.ragdoll_shape_scale
	add_child(collision)


func _dissolve_over(timeout: float) -> void:
	var tween := create_tween()
	tween.tween_interval(minf(DISSOLVE_DELAY, timeout))
	tween.tween_property(_material, ^"shader_parameter/dissolve", 1.0, maxf(timeout - DISSOLVE_DELAY, 0.0))
	tween.tween_callback(queue_free)
