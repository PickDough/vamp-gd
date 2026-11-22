class_name Run
extends Node3D

## One play session: builds the map for a letter and spawns the player and the HUD on it. The pieces find each other
## through DI. Emits finished when the player dies or quits from the pause menu. Its Score times the run from the
## moment it starts. Popups, notifications and pausing go through `gameplay_ui`.

signal finished

@export var letter: String = "A"

var map: Map
var player: PlayerBody? = null
var score: Score
var gameplay_ui: GameplayUi


func _ready() -> void:
	score = Score.new()
	add_child(score)
	map = Map.new_from_letter(letter)
	map.ready_for_player.connect(_on_map_ready_for_player)
	add_child(map)
	gameplay_ui = DI.instantiate(GameplayUi) as GameplayUi
	gameplay_ui.quit_requested.connect(finished.emit)
	add_child(gameplay_ui)


func _on_map_ready_for_player(spawn_point: Vector3) -> void:
	_setup_player(spawn_point)


func _setup_player(spawn_point: Vector3) -> void:
	player = DI.instantiate(PlayerBody) as PlayerBody
	add_child(player)
	player.global_position = spawn_point
	player.died.connect(finished.emit)
	add_child(DI.instantiate(HudBridge))
