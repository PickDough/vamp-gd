class_name HudBridge
extends Node

## Root of the HUD: holds the health bar, the experience bar and the gold label, and gives them their starting
## values when it is ready.

@onready var health_bar: HealthBar = $HealthBar
@onready var experience_bar: ExperienceBar = $ExperienceBar
@onready var gold_label: GoldLabel = $GoldLabel


func _ready() -> void:
	health_bar.health = 100.0
	health_bar.max_health = 100.0
	experience_bar.experience_progress = 0.0
	experience_bar.max_level = 100
	gold_label.text = "0"
