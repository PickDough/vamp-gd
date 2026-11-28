class_name LevelUpChoice
extends VBoxContainer

## Content of the level-up popup, laid out like the pause menu: a title and one button per option. A button shows
## the skill's icon with the upgrade's UpgradeBadge on it, the skill's name and what the option does. The first pick
## emits chosen and then close_requested; later presses are ignored. Build one with create().

signal chosen(reward: LevelUpReward)
signal close_requested

const ICON_SIZE := Vector2(72, 72)
const BADGE_RADIUS := 15.0
const BUTTON_PADDING := 12.0
const DESCRIPTION_FONT_SIZE := 22
const DESCRIPTION_COLOR := Color(0.57, 0.88, 0.73)

var _options: Array[LevelUpReward] = []
var _has_chosen: bool = false

@onready var _options_root: VBoxContainer = $Options


static func create(choice_options: Array[LevelUpReward]) -> LevelUpChoice:
	var choice := DI.instantiate(LevelUpChoice) as LevelUpChoice
	choice._options = choice_options
	return choice


func _ready() -> void:
	for reward in _options:
		_options_root.add_child(_button_for(reward))
	_focus_first.call_deferred()


func _focus_first() -> void:
	if _options_root.get_child_count() > 0:
		(_options_root.get_child(0) as Button).grab_focus()


func _button_for(reward: LevelUpReward) -> Button:
	var button := Button.new()
	button.custom_minimum_size = Vector2(0, ICON_SIZE.y + BUTTON_PADDING * 2.0)
	button.pressed.connect(_choose.bind(reward))
	var row := HBoxContainer.new()
	row.mouse_filter = MOUSE_FILTER_IGNORE
	row.add_theme_constant_override(&"separation", 16)
	row.set_anchors_and_offsets_preset(PRESET_FULL_RECT, PRESET_MODE_KEEP_SIZE, int(BUTTON_PADDING))
	row.add_child(_icon_for(reward))
	row.add_child(_labels_for(reward))
	button.add_child(row)
	return button


func _icon_for(reward: LevelUpReward) -> SkillIcon:
	var icon := SkillIcon.new()
	icon.skill = reward.skill
	icon.shows_upgrades = false
	icon.custom_minimum_size = ICON_SIZE
	icon.size_flags_vertical = SIZE_SHRINK_CENTER
	icon.mouse_filter = MOUSE_FILTER_IGNORE
	if reward.upgrade != null:
		var center := ICON_SIZE - Vector2.ONE * BADGE_RADIUS
		icon.draw.connect(UpgradeBadge.draw.bind(icon, reward.upgrade.attribute, center, BADGE_RADIUS))
	return icon


func _labels_for(reward: LevelUpReward) -> VBoxContainer:
	var labels := VBoxContainer.new()
	labels.mouse_filter = MOUSE_FILTER_IGNORE
	labels.size_flags_vertical = SIZE_SHRINK_CENTER
	labels.add_theme_constant_override(&"separation", 0)
	var title := Label.new()
	title.text = reward.title
	title.mouse_filter = MOUSE_FILTER_IGNORE
	labels.add_child(title)
	var description := Label.new()
	description.text = _describe(reward.upgrade)
	description.mouse_filter = MOUSE_FILTER_IGNORE
	description.add_theme_font_size_override(&"font_size", DESCRIPTION_FONT_SIZE)
	description.add_theme_color_override(&"font_color", DESCRIPTION_COLOR)
	labels.add_child(description)
	return labels


func _choose(reward: LevelUpReward) -> void:
	if _has_chosen:
		return
	_has_chosen = true
	chosen.emit(reward)
	close_requested.emit()


func _describe(upgrade: SkillUpgrade?) -> String:
	if upgrade == null:
		return "New skill"
	var parts: Array[String] = [str(SkillStats.SkillAttribute.keys()[upgrade.attribute]).capitalize()]
	if not is_zero_approx(upgrade.additive_value):
		parts.append(_signed(upgrade.additive_value))
	if not is_equal_approx(upgrade.multiplicative_value, 1.0):
		parts.append(_signed((upgrade.multiplicative_value - 1.0) * 100.0) + "%")
	return " ".join(parts)


func _signed(amount: float) -> String:
	var magnitude := absf(amount)
	var shown := str(roundi(magnitude)) if is_equal_approx(magnitude, roundf(magnitude)) else str(magnitude)
	return ("+" if amount >= 0.0 else "-") + shown
