class_name HudBridge
extends Control

## Root of the HUD: holds the health bar, the experience bar, the gold label, the flow panel and the skill bar, and
## keeps them in step with the player it takes from DI, starting from the player's health, level and skills, and no
## gold, when it is ready. Add it after the player.

var _player: PlayerBody

@onready var health_bar: HealthBar = TreeQuery.must_find_under(self, HealthBar)
@onready var experience_bar: ExperienceBar = TreeQuery.must_find_under(self, ExperienceBar)
@onready var gold_label: GoldLabel = TreeQuery.must_find_under(self, GoldLabel)
@onready var flow_panel: FlowPanel = TreeQuery.must_find_under(self, FlowPanel)
@onready var skill_bar: SkillBar = TreeQuery.must_find_under(self, SkillBar)


func _enter_tree() -> void:
	_player = DI.get_instance(PlayerBody)
	_player.damaged.connect(_update_health_on_hit)
	_player.health_changed.connect(_update_health)
	_player.experience.experience_gained.connect(_update_experience)
	_player.gold_gained.connect(_update_gold)
	_player.skills.skill_added.connect(_add_skill)


func _ready() -> void:
	_update_health(_player.current_health, _player.max_health)
	_show_experience()
	gold_label.gold = 0
	flow_panel.flow = _player.flow
	for skill in _player.skills.skills:
		skill_bar.add_skill(skill)


func _update_health(health: float, max_health: float) -> void:
	health_bar.max_health = max_health
	health_bar.health = health


func _update_health_on_hit(hit: HitInfo) -> void:
	health_bar.health -= hit.amount


func _update_experience(_experience: int) -> void:
	_show_experience()


func _update_gold(gold: int) -> void:
	gold_label.gold = gold


func _show_experience() -> void:
	var attributes := _player.player_attributes
	experience_bar.max_level = attributes.max_level
	experience_bar.level = attributes.level
	experience_bar.experience_progress = attributes.level_progress * 100.0


func _add_skill(skill: Skill) -> void:
	skill_bar.add_skill(skill)
