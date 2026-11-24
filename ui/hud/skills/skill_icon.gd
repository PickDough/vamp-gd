class_name SkillIcon
extends Control

## One of the player's skills: the skill's icon with an UpgradeBadge for every attribute it has upgraded, filling
## rows from the bottom-right corner leftward, BADGES_PER_ROW to a row. Call refresh() when the skill's upgrades
## change. With shows_upgrades off it draws the icon alone. With shows_backdrop on it sits on the theme's Button
## panel (the pause button's look), inset by backdrop_padding, so it reads against the floor.

const BADGES_PER_ROW := 3

@export var badge_radius: float = 9.0
@export var shows_upgrades: bool = true
@export var shows_backdrop: bool = false
@export var backdrop_padding: float = 6.0

var skill: Skill? = null


func _draw() -> void:
	if skill == null:
		return
	var icon_rect := Rect2(Vector2.ZERO, size)
	if shows_backdrop:
		draw_style_box(get_theme_stylebox(&"normal", &"Button"), icon_rect)
		icon_rect = icon_rect.grow(-backdrop_padding)
	if skill.icon != null:
		draw_texture_rect(skill.icon, icon_rect, false)
	if shows_upgrades:
		_draw_badges()


func refresh() -> void:
	queue_redraw()


func _draw_badges() -> void:
	var slot := 0
	for attribute: SkillUpgrade.SkillAttribute in SkillUpgrade.SkillAttribute.values():
		var taken := skill.upgrade_count(attribute)
		if taken > 0:
			UpgradeBadge.draw(self, attribute, _badge_center(slot), badge_radius, taken)
			slot += 1


func _badge_center(slot: int) -> Vector2:
	var step := badge_radius * 2.0 + 2.0
	var column := slot % BADGES_PER_ROW
	var row := floori(slot / float(BADGES_PER_ROW))
	return size - Vector2(badge_radius + column * step, badge_radius + row * step)
