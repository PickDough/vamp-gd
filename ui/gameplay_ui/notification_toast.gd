class_name NotificationToast
extends PanelContainer

## One line of text shown by GameplayUi.notify(). Only displays its text; GameplayUi fades and frees it.

@export var text: String = "":
	set(value):
		text = value
		if is_node_ready():
			_label.text = text

@onready var _label: Label = $Label


func _ready() -> void:
	_label.text = text
