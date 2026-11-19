@tool
extends ProgressBar

## The HUD's experience bar: a ProgressBar filled to experience_progress (0 to 100), with its Label child showing
## "level/max_level". Runs in the editor so the inspector previews it.

@export_range(0.0, 100.0, 0.01) var experience_progress: float:
	set(val):
		experience_progress = val
		value = val

@export var level: int:
	set(value):
		level = value
		if not level_label:
			return
		level_label.text = "%d/%d" % [level, max_level]

@export var max_level: int:
	set(value):
		max_level = value
		if not level_label:
			return
		level_label.text = "%d/%d" % [level, max_level]

@onready var level_label: Label = $Label
