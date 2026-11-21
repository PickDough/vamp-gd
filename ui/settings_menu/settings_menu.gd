class_name SettingsMenu
extends VBoxContainer

## Content of the settings popup: master volume and fullscreen, applied as they change. Settings aren't saved
## between launches yet.

signal close_requested

const MASTER_BUS := &"Master"

@onready var _volume_slider: HSlider = $Volume/Slider
@onready var _fullscreen_toggle: CheckButton = $Fullscreen
@onready var _back_button: Button = $Back


func _ready() -> void:
	var bus := AudioServer.get_bus_index(MASTER_BUS)
	_volume_slider.value = db_to_linear(AudioServer.get_bus_volume_db(bus))
	_fullscreen_toggle.button_pressed = DisplayServer.window_get_mode() == DisplayServer.WINDOW_MODE_FULLSCREEN

	_volume_slider.value_changed.connect(_on_slider_value_changed)
	_fullscreen_toggle.toggled.connect(_on_fullscreen_toggled)
	_back_button.pressed.connect(close_requested.emit)
	_volume_slider.grab_focus.call_deferred()


func _on_slider_value_changed(value: float) -> void:
	var bus := AudioServer.get_bus_index(MASTER_BUS)
	AudioServer.set_bus_volume_db(bus, linear_to_db(value))
	AudioServer.set_bus_mute(bus, value <= 0.0)


func _on_fullscreen_toggled(is_on: bool) -> void:
	var mode := DisplayServer.WINDOW_MODE_FULLSCREEN if is_on else DisplayServer.WINDOW_MODE_WINDOWED
	DisplayServer.window_set_mode(mode)
