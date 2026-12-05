trait_name Skill
extends Node

## A skill the player carries. `stats` is what it reads when it casts, `upgrade_pool` the upgrades a level-up may offer,
## `display_name` its level-up name (the class name when empty) and `icon` its picture. add_upgrade() applies an upgrade
## to `stats` and emits stats_changed, so adopters caching a stat can refresh it. Keep engine callbacks out of this
## trait: adopters define their own.

signal stats_changed

@export var display_name: String = ""
@export var icon: Texture2D? = null
@export var stats: SkillStats
@export var upgrade_pool: Array[SkillUpgrade] = []

var _upgrades: Array[SkillUpgrade] = []


func skill_name() -> String:
	if not display_name.is_empty():
		return display_name
	var script: Script = get_script()
	return String(script.get_global_name())


func upgrade_count(attribute: SkillStats.SkillAttribute) -> int:
	var taken := 0
	for upgrade in _upgrades:
		if upgrade.attribute == attribute:
			taken += 1
	return taken


func add_upgrade(upgrade: SkillUpgrade) -> void:
	_upgrades.append(upgrade)
	stats.apply_upgrade(upgrade)
	stats_changed.emit()
