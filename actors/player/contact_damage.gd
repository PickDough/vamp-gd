class_name ContactDamage
extends Node3D

## Reports enemies touching it: each physics frame it asks the TargetFinder for the nearest target within
## contact_range of its own position and emits contacted with a hit worth the current minute of the run (from the
## Score), pointing away from that target. Place it at its PlayerBody's origin. Does nothing until setup() hands it
## the finder and the score, and stops when the body dies; the body decides what a contact does.

signal contacted(hit: HitInfo)

@export var contact_range: float = 1.0

var _target_finder: TargetFinder? = null
var _score: Score? = null

@onready var _body: PlayerBody = $".."


func _ready() -> void:
	_body.died.connect(set_physics_process.bind(false))


func _physics_process(_delta: float) -> void:
	var target_finder := _target_finder
	var score := _score
	if target_finder == null or score == null:
		return

	for target in target_finder.find_nearest(global_position, contact_range, 1):
		var away := target.global_position.direction_to(global_position)
		away.y = 0.0
		var hit := HitInfo.new(score.current_minute * target.base_damage)
		hit.hit_point = target.global_position
		hit.hit_direction = away.normalized()
		contacted.emit(hit)


func setup(target_finder: TargetFinder, score: Score) -> void:
	_target_finder = target_finder
	_score = score
