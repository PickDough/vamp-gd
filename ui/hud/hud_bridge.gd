class_name HudBridge
extends Node

## Root of the HUD: holds the health bar, the experience bar and the gold label, and gives them their starting
## values when it is ready.

@onready var health_bar: HealthBar = TreeQuery.must_find_under(get_parent(), HealthBar)
@onready var experience_bar: ExperienceBar = TreeQuery.must_find_under(get_parent(), ExperienceBar)
@onready var gold_label: GoldLabel = TreeQuery.must_find_under(get_parent(), GoldLabel)


func setup(player: PlayerBody) -> void:
	player.damaged.connect(_update_health_on_hit)
	player.health_changed.connect(_update_health)
	player.experience_gained.connect(_update_experience)
	player.gold_gained.connect(_update_gold)


func _update_health(health: float, max_health: float) -> void:
	health_bar.max_health = max_health
	health_bar.health = health


func _update_health_on_hit(hit: HitInfo) -> void:
	health_bar.health -= hit.amount


func _update_experience(experience: int) -> void:
	experience_bar.experience_progress = experience


func _update_gold(gold: int) -> void:
	gold_label.gold = gold
