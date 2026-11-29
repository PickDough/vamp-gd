class_name ContactDamage
extends Node3D

## Reports enemies touching it: each physics frame it asks the TargetFinder for the nearest target within
## contact_range of its own position and emits contacted with a hit worth the current minute of the run (from the
## Score), pushing knockback_force away from that target and lifted by knockback_lift. Place it at its PlayerBody's
## origin. Takes the finder and the score from DI when it enters the tree, and stops when the body dies; the body
## decides what a contact does.

signal contacted(hit: HitInfo)

@export var contact_range: float = 1.0
@export var knockback_force: float = 4.0
@export var knockback_lift: float = 0.5

var _target_finder: TargetFinder
var _score: Score

@onready var _body: PlayerBody = $".."


func _enter_tree() -> void:
	_target_finder = DI.get_instance(TargetFinder)
	_score = DI.get_instance(Score)


func _ready() -> void:
	_body.died.connect(set_physics_process.bind(false))


func _physics_process(_delta: float) -> void:
	for target in _target_finder.find_nearest(global_position, contact_range, 1):
		var away := target.global_position.direction_to(global_position)
		away.y = 0.0
		var hit := HitInfo.new(_score.current_minute * target.base_damage)
		hit.hit_point = target.global_position
		hit.hit_force = (away.normalized() + Vector3.UP * knockback_lift).normalized() * knockback_force
		contacted.emit(hit)
