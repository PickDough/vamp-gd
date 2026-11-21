class_name PauseMenu
extends VBoxContainer

## Content of the pause popup. Only reports which button was pressed; GameplayUi decides what each one does.

signal continue_pressed
signal settings_pressed
signal quit_pressed

@onready var _continue_button: Button = $Continue
@onready var _settings_button: Button = $Settings
@onready var _quit_button: Button = $Quit


func _ready() -> void:
	_continue_button.pressed.connect(continue_pressed.emit)
	_settings_button.pressed.connect(settings_pressed.emit)
	_quit_button.pressed.connect(quit_pressed.emit)
	focus_first.call_deferred()


func focus_first() -> void:
	_continue_button.grab_focus()
