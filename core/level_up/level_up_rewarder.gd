class_name LevelUpRewarder
extends Node

@export var _player: PlayerBody? = null
@export var _level_up_pool: Array[PackedScene] = []
@export var options: int = 4

var _available_skills: Array[Skill] = []


func _enter_tree() -> void:
	_player = await DI.get_instance_async(PlayerBody)
	_player.level_up.connect(_on_player_level_up)


func _ready() -> void:
	for scene in _level_up_pool:
		var skill = scene.instantiate() as Skill
		_available_skills.append(skill)


func _on_player_level_up() -> void:
	var current_skills = len(_player.skills)
	var free_skill_slots = _player.player_attributes.skill_limit - current_skills

	var rewards = []
	var available_new_skills = _available_skills
	var available_skill_upgrades = _player.skills.duplicate()
	for i in options:
		if free_skill_slots > 0:
			if AutoloadGame.rng.randf() > 0.5:
				rewards.append(_pick_random_new_skill())
			else:
				rewards.append(_pick_random_skill_upgrade())


func _pick_random_new_skill(available_skills: Array[Skill]) -> Skill:
	AutoloadGame.rng.pick_random(available_skills)


func _pick_random_skill_upgrade(available_skills: Array[Skill]) -> SkillUpgrade:
	pass


func _filter_skills(a: Array[Skill], b: Array[Skill]) -> Array[Skill]:
	res = []

	for skill in a:
		if skill:
			res.append(skill)
	return res
