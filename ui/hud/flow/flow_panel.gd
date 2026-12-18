class_name FlowPanel
extends PanelContainer

## The HUD's flow readout: speed and banked score always, and while a combo runs its points, multiplier, meter, the
## multiplier's parts and the points per move, each fading shortly after it last scored. It reads `flow` every frame
## and does nothing until it is set.

var flow: PlayerFlow:
	set(value):
		flow = value
		set_process(true)

var _entry_names: Dictionary[PlayerFlow.Move, Label] = { }
var _entry_points: Dictionary[PlayerFlow.Move, Label] = { }

@onready var _speed_label: Label = %SpeedLabel
@onready var _score_label: Label = %ScoreLabel
@onready var _combo: Control = %Combo
@onready var _points_label: Label = %PointsLabel
@onready var _multiplier_label: Label = %MultiplierLabel
@onready var _meter_bar: ProgressBar = %MeterBar
@onready var _breakdown_label: Label = %BreakdownLabel
@onready var _entries: GridContainer = %Entries


func _ready() -> void:
	set_process(false)
	for move: PlayerFlow.Move in PlayerFlow.Move.values():
		_add_entry_row(move)


func _process(_delta: float) -> void:
	_speed_label.text = "%.1f u/s" % flow.speed
	_score_label.text = "SCORE %d" % flow.banked_points
	_combo.visible = flow.is_active
	if flow.is_active:
		_show_combo()


func _show_combo() -> void:
	_points_label.text = str(floori(flow.combo_points))
	_multiplier_label.text = "×%.2f" % flow.multiplier
	_meter_bar.value = flow.meter
	_breakdown_label.text = (
		"VARIETY +%.2f  TIME +%.2f  SPEED ×%.1f" % [flow.variety_bonus, flow.time_bonus, flow.speed_factor]
	)
	for move: PlayerFlow.Move in _entry_names:
		var opacity := flow.entry_opacity(move)
		_entry_names[move].modulate.a = opacity
		_entry_points[move].modulate.a = opacity
		_entry_names[move].visible = opacity > 0.0
		_entry_points[move].visible = opacity > 0.0
		_entry_points[move].text = "+%d" % floori(flow.points_of(move))


func _add_entry_row(move: PlayerFlow.Move) -> void:
	var name_label := Label.new()
	name_label.text = _name_of(move)
	name_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var points_label := Label.new()
	points_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_entries.add_child(name_label)
	_entries.add_child(points_label)
	_entry_names[move] = name_label
	_entry_points[move] = points_label


func _name_of(move: PlayerFlow.Move) -> String:
	match move:
		PlayerFlow.Move.JUMP:
			return "JUMP"
		PlayerFlow.Move.AIR_JUMP:
			return "AIR JUMP"
		PlayerFlow.Move.SLIDE:
			return "SLIDE"
	return "AIR TIME"
