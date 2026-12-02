class_name RpgRocket
extends Node3D

## One rocket: launched upwards, tilted by up to launch_spread_degrees at random, then steered towards the position it
## was given. Steering is an acceleration (units/s²) that starts at launch_steering and grows by steering_growth every
## second of flight, so the launch momentum always loses in the end and the rocket comes down on the target instead of
## circling it. It explodes within min_distance_to_target of the target, on reaching the ground, or past
## max_flight_time. The nose is -Z, the nozzle and smoke come out of +Z.
##
## The explosion hits every target within stats.area of it and pushes each one away and up by explosion_force and
## explosion_lift, strongest at the centre and nothing at the edge. The push reaches a target after its distance divided
## by the spread speed, explosion_spread_speed times stats.speed, like a shock wave; the RpgExplosion it leaves behind
## travels at the same speed. Targets aren't physics bodies, so it asks the TargetFinder (from DI) instead of using an
## Area3D. Build one with create().

@export_group("Launch")
@export var launch_speed: float = 12.0
@export var launch_spread_degrees: float = 25.0
@export var launch_steering: float = 15.0
@export var steering_growth: float = 40.0
@export var max_flight_time: float = 6.0

@export_category("Explosion")
@export var min_distance_to_target: float = 0.25
@export var explosion_force: float = 12.0
@export var explosion_lift: float = 0.8
@export var explosion_spread_speed: float = 5.0

var _stats: SkillStats
var _target_position: Vector3
var _flying_speed: float
var _velocity: Vector3
var _flight_time: float = 0.0
var _hit: HitInfo
var _target_finder: TargetFinder


static func create(stats: SkillStats, target_position: Vector3, flying_speed: float) -> RpgRocket:
	var rocket := DI.instantiate(RpgRocket) as RpgRocket
	rocket._stats = stats
	rocket._target_position = target_position
	rocket._flying_speed = flying_speed
	rocket._hit = stats.roll_hit()
	return rocket


func _enter_tree() -> void:
	_target_finder = DI.get_instance(TargetFinder)


func _ready() -> void:
	_velocity = _launch_direction() * launch_speed
	_face(_velocity)


func _physics_process(delta: float) -> void:
	_flight_time += delta
	var to_target := _target_position - global_position
	var desired := to_target.normalized() * _flying_speed
	var turn := launch_steering + steering_growth * _flight_time
	_velocity = _velocity.move_toward(desired, turn * delta)

	var step := _velocity * delta
	if min_distance_to_target >= to_target.length() or _flight_time >= max_flight_time or global_position.y <= 0.0:
		_explode()
		return

	global_position += step
	_face(_velocity)


func _launch_direction() -> Vector3:
	var rng := AutoloadGame.rng
	var tilt_axis := Vector3.RIGHT.rotated(Vector3.UP, rng.randf() * TAU)
	var tilt := deg_to_rad(launch_spread_degrees) * rng.randf()
	return Vector3.UP.rotated(tilt_axis, tilt)


func _face(direction: Vector3) -> void:
	if direction.is_zero_approx():
		return
	var up := Vector3.UP if absf(direction.normalized().dot(Vector3.UP)) < 0.99 else Vector3.BACK
	look_at(global_position + direction, up)


func _explode() -> void:
	set_physics_process(false)
	for target in _target_finder.find_nearest(global_position, _stats.area):
		_hit_target(target)
	_spawn_explosion()
	queue_free()


func _spawn_explosion() -> void:
	var explosion := RpgExplosion.create(_stats.area, _spread_speed())
	explosion.top_level = true
	explosion.position = global_position
	get_parent().add_child(explosion)


func _spread_speed() -> float:
	return explosion_spread_speed * _stats.speed


func _hit_target(target: Node3D) -> void:
	if target is not Damageable:
		return
	var push := _push_for(target)
	var hit := HitInfo.new(_hit.amount, _hit.is_critical)
	hit.hit_point = target.global_position
	hit.hit_force = push
	hit.knockback_duration = 0.25
	hit.time_offset = (target.global_position - global_position).length() / _spread_speed()
	(target as Damageable).take_hit(hit)


func _push_for(target: Node3D) -> Vector3:
	var away := target.global_position - global_position
	away.y = 0.0
	var closeness := 1.0 - away.length_squared() / (_stats.area ** 2)
	var strength := lerpf(0.0, explosion_force, closeness)
	var flat := away.normalized() * strength * explosion_force
	return flat + Vector3.UP * explosion_lift * closeness
