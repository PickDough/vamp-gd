class_name Main
extends Node

## Root of the game. Shows the main menu and starts runs; the only code that changes screens. A finished run
## returns to the main menu. Draws the screen-wide CRT/VHS pass, and turns the project's portrait base size sideways
## while the window is landscape, so UI keeps the same size against the shorter screen side in both orientations.

const MAIN_MENU_SCENE_PATH := "res://ui/screens/main_menu/main_menu.tscn"
const RUN_SCENE_PATH := "res://run/run.tscn"

var _screen: Node? = null


func _ready() -> void:
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	get_tree().root.size_changed.connect(_fit_content_scale_to_orientation)
	_fit_content_scale_to_orientation()
	_show_main_menu()


func _input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel"):
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE


func _show_main_menu() -> void:
	var menu := (load(MAIN_MENU_SCENE_PATH) as PackedScene).instantiate() as MainMenu
	menu.play_pressed.connect(_start_run)
	_show(menu)


func _start_run(letter: String) -> void:
	var run := (load(RUN_SCENE_PATH) as PackedScene).instantiate() as Run
	run.letter = letter
	run.finished.connect(_show_main_menu, CONNECT_DEFERRED)
	_show(run)


func _fit_content_scale_to_orientation() -> void:
	var window := get_tree().root
	var width: int = ProjectSettings.get_setting("display/window/size/viewport_width")
	var height: int = ProjectSettings.get_setting("display/window/size/viewport_height")
	var short_side := mini(width, height)
	var long_side := maxi(width, height)
	var is_landscape := window.size.x > window.size.y
	var base_size := Vector2i(long_side, short_side) if is_landscape else Vector2i(short_side, long_side)
	if window.content_scale_size != base_size:
		window.content_scale_size = base_size


func _show(screen: Node) -> void:
	var previous := _screen
	if previous != null:
		previous.queue_free()
	_screen = screen
	add_child(screen)
