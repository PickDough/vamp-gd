trait_name Skill
extends Node

## A skill the player carries. `stats` is what the skill reads when it casts; `upgrade_pool` lists the upgrades a
## level-up may offer for it, `display_name` is what the level-up screen calls it (the class name when empty) and
## `icon` is how the HUD and the level-up screen show it.
##
## add_upgrade() records an upgrade, applies it to `stats` (SkillStats.apply_upgrade) and emits stats_changed, so an
## adopter that caches a stat (a timer's wait time) can refresh it. Keep engine callbacks out of this trait: adopters
## define their own.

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


func upgrade_count(attribute: SkillUpgrade.SkillAttribute) -> int:
	var taken := 0
	for upgrade in _upgrades:
		if upgrade.attribute == attribute:
			taken += 1
	return taken


func add_upgrade(upgrade: SkillUpgrade) -> void:
	_upgrades.append(upgrade)
	stats.apply_upgrade(upgrade)
	stats_changed.emit()
