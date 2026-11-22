class_name ExpField
extends Node3D

## The run's experience gems. add_gem() drops one gem_height above a point; gems within the player's
## exp_gather_radius fly toward a point target_height above the player at pull_speed, and those within
## exp_pickup_radius of that point are collected into the player's experience. Registers itself with DI, and takes
## the player from DI each frame, since the field exists before the player spawns.
##
## A gem is an index: its position lives in the SpatialHash (the only copy), its value at the same index in
## _values, and its MultiMesh instance at the same index too. Collecting a gem swap-removes it from all three, and the
## MultiMesh draws the first `count` instances. Gems move in _process rather than _physics_process because MultiMesh
## instances aren't physics-interpolated, so moving them per physics tick would stutter. The MultiMesh is duplicated
## per field so a new run doesn't inherit the previous run's gems, and grows when the field outgrows it.

const CELL_SIZE := 2.0

@export var gem_height: float = 0.2
@export var pull_speed: float = 10.0
@export var target_height: float = 2.0

var _gems := SpatialHash.new(CELL_SIZE)
var _values := PackedInt32Array()
var _found := PackedInt32Array()
var _collected := PackedInt32Array()

@onready var _renderer: MultiMeshInstance3D = $ExpRenderer
@onready var _multimesh: MultiMesh = _renderer.multimesh.duplicate() as MultiMesh


func _enter_tree() -> void:
	DI.register(self, ExpField)


func _ready() -> void:
	_multimesh.visible_instance_count = 0
	_renderer.multimesh = _multimesh


func _process(delta: float) -> void:
	var player: PlayerBody? = DI.get_instance(PlayerBody)
	if player == null or _gems.count == 0:
		return

	_pull_toward(player, delta)
	_collect(player)


func _draw(index: int) -> void:
	_multimesh.set_instance_transform(index, Transform3D(Basis(), _gems.positions[index]))


func add_gem(drop_position: Vector3, value: int) -> void:
	var index := _gems.add(drop_position + Vector3.UP * gem_height)
	_values.append(value)
	if _gems.count > _multimesh.instance_count:
		_grow()
	_draw(index)
	_multimesh.visible_instance_count = _gems.count


func _pull_toward(player: PlayerBody, delta: float) -> void:
	var target := _target_of(player)
	var attributes := player.player_attributes
	_gems.find_within(player.global_position, attributes.exp_gather_radius, _found)
	_collected.clear()
	for index in _found:
		var position_now := _gems.positions[index]
		if position_now.distance_to(target) <= attributes.exp_pickup_radius:
			_collected.append(index)
		else:
			_gems.move(index, position_now.move_toward(target, pull_speed * delta))
			_draw(index)


func _collect(player: PlayerBody) -> void:
	if _collected.is_empty():
		return

	_collected.sort()
	var experience := 0
	for slot in range(_collected.size() - 1, -1, -1):
		var index := _collected[slot]
		experience += _values[index]
		_remove(index)
	_multimesh.visible_instance_count = _gems.count
	player.add_experience(experience)


func _remove(index: int) -> void:
	var moved := _gems.remove_at(index)
	_values[index] = _values[moved]
	_values.resize(_gems.count)
	if index < _gems.count:
		_draw(index)


func _grow() -> void:
	_multimesh.instance_count = maxi(_multimesh.instance_count * 2, _gems.count)
	for index in _gems.count:
		_draw(index)


func _target_of(player: PlayerBody) -> Vector3:
	return player.global_position + Vector3.UP * target_height
