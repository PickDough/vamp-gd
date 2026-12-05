class_name LevelUpReward
extends RefCounted

## One option on the level-up screen: a skill the player doesn't have yet (upgrade is null), or an upgrade for one
## they do. LevelUpRewarder builds and applies them; the screen reads title and draws the skill and upgrade.

var skill: Skill
var upgrade: SkillUpgrade? = null
var title: String:
	get:
		return skill.skill_name()


func _init(reward_skill: Skill, reward_upgrade: SkillUpgrade? = null) -> void:
	skill = reward_skill
	upgrade = reward_upgrade


func apply(player: PlayerBody) -> void:
	if upgrade != null:
		player.skills.add_skill_upgrade(skill, upgrade)
	else:
		player.skills.add_skill(skill)
