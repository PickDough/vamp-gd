class_name Run
extends Node3D

## One play session: builds the map for a letter, spawns the player on it and wires the systems together. Emits
## finished when the player dies or quits from the pause menu. Its Score times the run from the moment it starts.
## Popups, notifications and pausing go through `gameplay_ui`.

signal finished

const PLAYER_SCENE_PATH := &"res://actors/player/player_body.tscn"
const HUD_SCENE_PATH := &"res://ui/hud/hud.tscn"
const GAMEPLAY_UI_SCENE_PATH := &"res://ui/gameplay_ui/gameplay_ui.tscn"

@export var letter: String = "A"

var map: Map
var player: PlayerBody? = null
var score: Score
var gameplay_ui: GameplayUi


func _ready() -> void:
	map = Map.new_from_letter(letter)
	map.ready_for_player.connect(_on_map_ready_for_player)
	add_child(map)
	score = Score.new()
	add_child(score)
	gameplay_ui = (load(GAMEPLAY_UI_SCENE_PATH) as PackedScene).instantiate() as GameplayUi
	gameplay_ui.quit_requested.connect(finished.emit)
	add_child(gameplay_ui)


func _on_map_ready_for_player(spawn_point: Vector3) -> void:
	_setup_player(spawn_point)


func _setup_player(spawn_point: Vector3) -> void:
	player = (load(PLAYER_SCENE_PATH) as PackedScene).instantiate() as PlayerBody
	_setup_hud()

	add_child(player)
	player.global_position = spawn_point
	map.enemy_spawner.setup(player, map.navigation_region)
	player.setup(map.enemy_spawner.hive, score)
	player.died.connect(finished.emit)


func _setup_hud() -> void:
	var hud := (load(HUD_SCENE_PATH) as PackedScene).instantiate() as Control
	add_child(hud)
	(hud.get_node("Bridge") as HudBridge).setup(player)
