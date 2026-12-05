class_name OnHitEffect
extends Node

## Reacts to its owner's Health taking damage: knocks the owner along the hit and lifted by knockback_lift, and
## flashes it red before fading back to white. The owner is its parent, which uses Pushable and Tintable and has a
## Health child. Death is the owner's business.

const FLASH_IN_DURATION := 0.05
const FLASH_OUT_DURATION := 0.15

@export var knockback_duration: float = 0.15

@onready var _health: Health = $"../Health"
@onready var _body: Pushable = $".."
@onready var _tintable: Tintable = $".."


func _ready() -> void:
	_health.damaged.connect(_on_damage)


func _on_damage(info: HitInfo) -> void:
	_knockback(info)
	_flash()


func _knockback(info: HitInfo) -> void:
	if info.time_offset > 0.0:
		await get_tree().create_timer(info.time_offset).timeout
	_body.apply_impulse(
		Impulse.new(
			info.hit_force * 0.5,
			knockback_duration if info.knockback_duration < 0.0 else info.knockback_duration,
		)
	)
	var builder := DeDraw.ArrowBuilder.new(_body.global_position, _body.global_position + info.hit_force * 0.5)
	DeDraw.arrow(builder, str(_body.get_instance_id()))


func _flash() -> void:
	var tween := create_tween()
	tween.tween_method(_tintable.show_tint, Color.WHITE, Color.RED, FLASH_IN_DURATION)
	tween.tween_method(_tintable.show_tint, Color.RED, Color.WHITE, FLASH_OUT_DURATION)
