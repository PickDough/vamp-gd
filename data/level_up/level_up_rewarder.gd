class_name LevelUpRewarder
extends Node

## Lets the player pick a reward for every level they reach. Level-ups are counted as they come and shown one at a
## time: each opens a LevelUpChoice popup through the GameplayUi with up to `options` rewards, and the next one opens
## once that popup has closed. The picked reward is applied to the player.
##
## A choice never offers the same reward twice. While the player has a free skill slot and the level-up pool still
## has a skill they don't own, each reward is a new skill or an upgrade with even odds; otherwise it is an upgrade of
## a skill they own. Skills are told apart by skill_name(). The GameplayUi and the player come from DI once they
## exist, so the rewarder can be added before either.

@export var _level_up_pool: Array[PackedScene] = []
@export var options: int = 4

var _pool_skills: Array[Skill] = []
var _rewards_to_choose: int = 0
var _is_showing_reward: bool = false
var _player: PlayerBody? = null
var _gameplay_ui: GameplayUi? = null


func _enter_tree() -> void:
	_gameplay_ui = await DI.get_instance_async(GameplayUi)
	_player = await DI.get_instance_async(PlayerBody)
	_player.level_up.connect(_on_player_level_up)


func _ready() -> void:
	for scene in _level_up_pool:
		_pool_skills.append(scene.instantiate() as Skill)


func _process(_delta: float) -> void:
	if _rewards_to_choose > 0 and not _is_showing_reward:
		_show_choice()


func _notification(what: int) -> void:
	if what == NOTIFICATION_PREDELETE:
		_free_unpicked_skills()


func _on_player_level_up(_level: int) -> void:
	_rewards_to_choose += 1


func _show_choice() -> void:
	var rewards := _roll_rewards()
	if rewards.is_empty():
		_rewards_to_choose = 0
		return
	_is_showing_reward = true
	var choice := LevelUpChoice.create(rewards)
	choice.chosen.connect(_on_reward_chosen)
	_gameplay_ui.open_popup(choice).closed.connect(_on_choice_closed)


func _on_reward_chosen(reward: LevelUpReward) -> void:
	reward.apply(_player)


func _on_choice_closed() -> void:
	_rewards_to_choose -= 1
	_is_showing_reward = false


func _roll_rewards() -> Array[LevelUpReward]:
	var rewards: Array[LevelUpReward] = []
	while rewards.size() < options:
		var reward := _roll_reward(rewards)
		if reward == null:
			break
		rewards.append(reward)
	return rewards


func _roll_reward(offered: Array[LevelUpReward]) -> LevelUpReward?:
	var new_skills := _new_skills_left(offered)
	var upgrade := _random_upgrade(offered)
	var wants_new_skill := AutoloadGame.rng.randf() > 0.5 or upgrade == null
	if not new_skills.is_empty() and wants_new_skill:
		var skill: Skill = new_skills.pick_random()
		return LevelUpReward.new(skill)
	return upgrade


func _new_skills_left(offered: Array[LevelUpReward]) -> Array[Skill]:
	var left: Array[Skill] = []
	if _player.skills.size() >= _player.player_attributes.skill_limit:
		return left

	var taken_names := _names_of(_player.skills)
	for reward in offered:
		taken_names.append(reward.skill.skill_name())
	for skill in _pool_skills:
		if not taken_names.has(skill.skill_name()):
			left.append(skill)
	return left


func _random_upgrade(offered: Array[LevelUpReward]) -> LevelUpReward?:
	var upgrades: Array[LevelUpReward] = []
	for skill in _player.skills:
		for upgrade in skill.upgrade_pool:
			if not _is_offered(upgrade, offered):
				upgrades.append(LevelUpReward.new(skill, upgrade))
	if upgrades.is_empty():
		return null
	var picked: LevelUpReward = upgrades.pick_random()
	return picked


func _is_offered(upgrade: SkillUpgrade, offered: Array[LevelUpReward]) -> bool:
	for reward in offered:
		if reward.upgrade == upgrade:
			return true
	return false


func _names_of(skills: Array[Skill]) -> Array[String]:
	var names: Array[String] = []
	for skill in skills:
		names.append(skill.skill_name())
	return names


func _free_unpicked_skills() -> void:
	for skill in _pool_skills:
		if is_instance_valid(skill) and not skill.is_inside_tree():
			skill.free()
