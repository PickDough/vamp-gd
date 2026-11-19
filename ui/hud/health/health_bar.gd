@tool
extends TextureProgressBar

## The HUD's health bar: a TextureProgressBar filled to health / max_health, with the current health in its Label
## child. Health stays within 0 to max_health, and changing max_health keeps the same fraction filled. The fill
## texture is resized to the bar's custom minimum size. Runs in the editor so the inspector previews it.

@export var health: float:
	set(val):
		health = clamp(val, 0.0, max_health) if max_health > 0.0 else maxf(val, 0.0)
		_sync()

@export var max_health: float:
	set(val):
		var old := max_health
		max_health = maxf(val, 0.0)
		if is_node_ready() and old > 0.0 and not is_equal_approx(old, max_health):
			health = health * (max_health / old)
			return
		if max_health > 0.0 and health > max_health:
			health = max_health
			return
		_sync()

var health_label: Label


func _enter_tree() -> void:
	health_label = $Label as Label
	_sync()


func _ready() -> void:
	minimum_size_changed.connect(_on_minimum_size_changed)
	_on_minimum_size_changed()
	_sync()


func _sync() -> void:
	value = 0.0 if max_health <= 0.0 else health / max_health * 100.0
	if not health_label:
		return
	health_label.text = "%*.*f" % [4, 1, health]


func _on_minimum_size_changed() -> void:
	var txt := texture_progress
	if txt == null:
		return
	var min_size := custom_minimum_size
	if min_size.x <= 0.0 or min_size.y <= 0.0:
		return
	txt.size = Vector2i(int(min_size.x), int(min_size.y))
