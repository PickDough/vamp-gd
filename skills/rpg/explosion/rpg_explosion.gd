class_name RpgExplosion
extends Node3D

## The visual of an RpgRocket's explosion: a shock wave ring and a near-transparent dome that grows with it, both
## travelling at the rocket's spread speed so they reach each enemy when its knockback does, and both gone at the
## explosion's radius. Frees itself once the ring reaches the radius. Build one with create(), give it its position,
## then add it to the tree.

@export var ring_height_above_ground: float = 0.02
@export var min_dome_size: float = 0.01

var _radius: float
var _spread_speed: float
var _elapsed: float = 0.0

@onready var _shockwave: MeshInstance3D = $Shockwave
@onready var _dome: MeshInstance3D = $Dome


static func create(radius: float, spread_speed: float) -> RpgExplosion:
	var explosion := DI.instantiate(RpgExplosion) as RpgExplosion
	explosion._radius = radius
	explosion._spread_speed = spread_speed
	return explosion


func _ready() -> void:
	_shockwave.position = Vector3(0.0, ring_height_above_ground, 0.0)
	_shockwave.scale = Vector3.ONE * _radius * 2.0
	_dome.position = Vector3.ZERO
	_dome.scale = Vector3.ONE * min_dome_size
	for mesh: MeshInstance3D in [_shockwave, _dome]:
		mesh.set_instance_shader_parameter("spread_speed", _spread_speed)
		mesh.set_instance_shader_parameter("world_radius", _radius)


func _process(delta: float) -> void:
	_elapsed += delta
	for mesh: MeshInstance3D in [_shockwave, _dome]:
		mesh.set_instance_shader_parameter("elapsed", _elapsed)
	var dome_radius := minf(_elapsed * _spread_speed, _radius)
	_dome.scale = Vector3.ONE * maxf(dome_radius * 2.0, min_dome_size)
	if _elapsed >= _duration():
		queue_free()


func _duration() -> float:
	return _radius / _spread_speed
