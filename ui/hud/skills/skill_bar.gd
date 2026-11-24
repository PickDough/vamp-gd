class_name SkillBar
extends HBoxContainer

## The HUD's row of the player's skills, one SkillIcon each on a panel, in the order they were gained. add_skill()
## appends one and keeps it redrawn whenever the skill's stats change (an upgrade).

@export var icon_size: Vector2 = Vector2(64, 64)
@export var badge_radius: float = 11.0


func add_skill(skill: Skill) -> void:
	var icon := SkillIcon.new()
	icon.skill = skill
	icon.custom_minimum_size = icon_size
	icon.badge_radius = badge_radius
	icon.shows_backdrop = true
	icon.mouse_filter = MOUSE_FILTER_IGNORE
	add_child(icon)
	skill.stats_changed.connect(icon.refresh)
	skill.tree_exiting.connect(icon.queue_free, CONNECT_ONE_SHOT)
