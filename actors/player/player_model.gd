class_name PlayerModel
extends Node3D

## The player's imported model and how it looks: a hit flash, a blink after each hit (it subscribes to its
## PlayerBody's damaged and died signals; keep blink_duration in step with the body's Invulnerability), and the
## bounds its outline pass needs. Every other animation state follows the body through the AnimationTree's advance
## expressions; an air jump is an event rather than a state of the body, so on air_jumped it travels to DoubleJump
## itself, restarting it when another air jump comes while it plays.
## The flash is an unshaded overlay on every mesh, so it works whatever materials the model has; its opacity follows
## how far the tint is from white. Each mesh hands its bounds to the outline pass of its material
## (assets/shaders/outline.gdshader), which grows the hull from the mesh's center.

const MAX_FLASH_OPACITY := 0.7
const BLINK_PERIOD := 0.15
const DOUBLE_JUMP_STATE := &"DoubleJump"

@export var blink_duration: float = 1.5

var _flash_material := StandardMaterial3D.new()
var _blink_time_left: float = 0.0

@onready var _body: PlayerBody = $".."
@onready var _animation_tree: AnimationTree = $AnimationTree


func _ready() -> void:
	_body.damaged.connect(_on_body_damaged)
	_body.died.connect(_on_body_died)
	_body.air_jumped.connect(_on_body_air_jumped)
	_flash_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_flash_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	show_tint(Color.WHITE)
	for mesh: MeshInstance3D in find_children("*", "MeshInstance3D", true, false):
		mesh.material_overlay = _flash_material
		var bounds := mesh.get_aabb()
		mesh.set_instance_shader_parameter(&"outline_center", bounds.get_center())
		mesh.set_instance_shader_parameter(&"outline_extent", bounds.size / 2.0)


func _process(delta: float) -> void:
	if _blink_time_left <= 0.0:
		return

	_blink_time_left -= delta
	visible = _blink_time_left <= 0.0 or fmod(_blink_time_left, BLINK_PERIOD) > BLINK_PERIOD / 2.0


func show_tint(color: Color) -> void:
	var strength := 1.0 - minf(color.g, color.b)
	_flash_material.albedo_color = Color(color, strength * MAX_FLASH_OPACITY)


func _on_body_damaged(_hit: HitInfo) -> void:
	_blink_time_left = blink_duration


func _on_body_died() -> void:
	_blink_time_left = 0.0
	visible = true


func _on_body_air_jumped() -> void:
	var playback: AnimationNodeStateMachinePlayback = _animation_tree.get(&"parameters/playback")
	if playback.get_current_node() == DOUBLE_JUMP_STATE:
		playback.start(DOUBLE_JUMP_STATE)
	else:
		playback.travel(DOUBLE_JUMP_STATE)
