class_name Run
extends Node3D

## One play session: builds the map for a letter and spawns the player and the HUD on it. The pieces find each other
## through DI. Emits finished when the player dies or quits from the pause menu. Its Score times the run from the
## moment it starts. Popups, notifications and pausing go through `gameplay_ui`. Its LevelUpRewarder's choices are
## shown one at a time as LevelUpChoice popups. The player ignores input while a popup is open, since menus use the
## same keys as walking and jumping.

signal finished

@export var letter: String = "A"

var map: Map
var player: PlayerBody? = null
var score: Score
var gameplay_ui: GameplayUi

var _level_up_rewarder: LevelUpRewarder? = null


func _ready() -> void:
	score = Score.new()
	add_child(score)
	map = Map.new_from_letter(letter)
	map.ready_for_player.connect(_on_map_ready_for_player)
	add_child(map)
	gameplay_ui = DI.instantiate(GameplayUi) as GameplayUi
	gameplay_ui.quit_requested.connect(finished.emit)
	gameplay_ui.popup_opened.connect(_update_player_input.unbind(1))
	gameplay_ui.popup_closed.connect(_update_player_input.unbind(1))
	add_child(gameplay_ui)
	_level_up_rewarder = DI.instantiate(LevelUpRewarder) as LevelUpRewarder
	_level_up_rewarder.choice_needed.connect(_show_level_up_choice)
	add_child(_level_up_rewarder)


func _on_map_ready_for_player(spawn_point: Vector3) -> void:
	_setup_player(spawn_point)


func _setup_player(spawn_point: Vector3) -> void:
	player = DI.instantiate(PlayerBody) as PlayerBody
	add_child(player)
	player.global_position = spawn_point
	player.died.connect(finished.emit)
	add_child(DI.instantiate(HudBridge))


func _show_level_up_choice(options: Array[LevelUpReward]) -> void:
	var choice := LevelUpChoice.create(options)
	choice.chosen.connect(_level_up_rewarder.choose)
	var popup := gameplay_ui.open_popup(choice)
	popup.closed.connect(_level_up_rewarder.finish_choice)


func _update_player_input() -> void:
	if player != null:
		player.accepts_input = not gameplay_ui.has_open_popups
