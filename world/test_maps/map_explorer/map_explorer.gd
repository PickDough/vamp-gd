class_name MapExplorer
extends Node

## Dev-only map picker, opened with F6 and not reachable from the game. Lists every `*_map.tscn` under `MAPS_DIR`, its
## subfolders included, as a button, and plays the picked map in a normal Run without skills. Quitting from the pause
## menu, or dying, frees the run and shows the list again. A new test map shows up without touching this scene.

const MAPS_DIR := "res://world/test_maps/"
const MAP_SUFFIX := "_map.tscn"

var run: Run? = null

@onready var _menu: CanvasLayer = $Menu
@onready var _list: VBoxContainer = %MapList


static func map_paths(dir: String) -> PackedStringArray:
	var paths := PackedStringArray()
	for entry in ResourceLoader.list_directory(dir):
		if entry.ends_with("/"):
			paths.append_array(map_paths(dir + entry))
		elif entry.ends_with(MAP_SUFFIX):
			paths.append(dir + entry)
	return paths


func _ready() -> void:
	for path in map_paths(MAPS_DIR):
		_add_button(path)
	_show_menu()


func _add_button(path: String) -> void:
	var button := Button.new()
	button.text = path.get_file().trim_suffix(MAP_SUFFIX).capitalize()
	button.name = button.text.to_pascal_case()
	button.pressed.connect(_start_run.bind(path))
	_list.add_child(button)


func _start_run(path: String) -> void:
	run = DI.instantiate(Run) as Run
	run.map_scene = load(path) as PackedScene
	run.default_skill = null
	run.finished.connect(_show_menu, CONNECT_DEFERRED)
	add_child(run)
	_menu.hide()
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED


func _show_menu() -> void:
	if run != null:
		run.queue_free()
		run = null
	_menu.show()
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	if _list.get_child_count() > 0:
		(_list.get_child(0) as Button).grab_focus()
