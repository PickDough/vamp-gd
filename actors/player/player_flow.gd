class_name PlayerFlow
extends RefCounted

## The player's flow combo. record() a jump, air jump or slide to start or refresh it: it scores points and refills the
## meter. Airborne time scores points without draining the meter; on the ground the meter drains, slower the further
## speed is above walking speed and faster the bigger the combo. Combo points are multiplied by variety, time and speed;
## an empty meter banks them. A move's entry stays visible for a moment after it last scored.

enum Move {
	JUMP,
	AIR_JUMP,
	SLIDE,
	AIR_TIME,
}

var speed: float = 0.0
var meter: float = 0.0
var combo_points: float = 0.0
var banked_points: int = 0
var is_active: bool:
	get:
		return meter > 0.0
var multiplier: float:
	get:
		return (1.0 + variety_bonus + time_bonus) * speed_factor
var variety_bonus: float:
	get:
		return _player_attributes.flow_variety_bonus_per_move * maxi(0, _distinct_moves() - 1)
var time_bonus: float:
	get:
		return minf(
			_player_attributes.flow_max_time_bonus,
			_player_attributes.flow_time_bonus_per_second * _combo_seconds,
		)
var speed_factor: float:
	get:
		return 1.0 + _player_attributes.flow_max_speed_bonus * _speed_ratio()

var _player_attributes: PlayerAttributes
var _points_by_move: Dictionary[Move, float] = { }
var _seconds_since_scored: Dictionary[Move, float] = { }
var _combo_seconds: float = 0.0


func _init(player_attributes: PlayerAttributes) -> void:
	_player_attributes = player_attributes


func record(move: Move) -> void:
	meter = 1.0
	_add_points(move, _points_of(move))


func tick(delta: float, horizontal_speed: float, is_airborne: bool) -> void:
	speed = horizontal_speed
	if not is_active:
		return

	_combo_seconds += delta
	_age_entries(delta)
	if is_airborne:
		_add_points(Move.AIR_TIME, _player_attributes.flow_air_time_points_per_second * delta)
		return
	meter -= delta * _drain_per_second()
	if meter <= 0.0:
		_bank()


func points_of(move: Move) -> float:
	return _points_by_move.get(move, 0.0)


func entry_opacity(move: Move) -> float:
	var age: float = _seconds_since_scored.get(move, _player_attributes.flow_entry_seconds)
	return clampf((_player_attributes.flow_entry_seconds - age) / _player_attributes.flow_entry_fade_seconds, 0.0, 1.0)


func _drain_per_second() -> float:
	var speed_factor_on_drain := lerpf(1.0, _player_attributes.flow_min_drain_factor, _speed_ratio())
	var combo_factor := 1.0 + combo_points / _player_attributes.flow_drain_doubling_points
	return speed_factor_on_drain * combo_factor / _player_attributes.flow_meter_seconds


func _age_entries(delta: float) -> void:
	for move: Move in _seconds_since_scored:
		_seconds_since_scored[move] += delta


func _points_of(move: Move) -> float:
	match move:
		Move.JUMP:
			return _player_attributes.flow_jump_points
		Move.AIR_JUMP:
			return _player_attributes.flow_air_jump_points
		Move.SLIDE:
			return _player_attributes.flow_slide_points
	return 0.0


func _add_points(move: Move, points: float) -> void:
	combo_points += points
	_points_by_move[move] = points_of(move) + points
	_seconds_since_scored[move] = 0.0


func _distinct_moves() -> int:
	var distinct := 0
	for move: Move in _points_by_move:
		if move != Move.AIR_TIME:
			distinct += 1
	return distinct


func _speed_ratio() -> float:
	var walking_speed := _player_attributes.speed
	return clampf(
		(speed - walking_speed) / (walking_speed * (_player_attributes.flow_full_speed_multiplier - 1.0)),
		0.0,
		1.0,
	)


func _bank() -> void:
	banked_points += roundi(combo_points * multiplier)
	meter = 0.0
	combo_points = 0.0
	_combo_seconds = 0.0
	_points_by_move.clear()
	_seconds_since_scored.clear()
