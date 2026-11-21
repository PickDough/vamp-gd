class_name PlayerBody
extends CharacterBody3D
uses Damageable, HitReactive

## The player character's body: turns input into walking, turning the model toward the walking direction, and
## jumping, and takes knockback. It announces what happens to it (damaged and died, re-emitted from its Health);
## its components subscribe to those signals themselves (Invulnerability, PlayerModel, ContactDamage). The body only
## hands setup() dependencies to ContactDamage and the Skills, and turns a contact into a hit, ignored while
## invulnerable. Falling more than fall_death_distance below the last floor it stood on drains its Health outright.
## When its Health runs out it stops moving and emits died.
##
## Knockback comes from BodyPhysics.consume_impulse() and is added to the velocity only around move_and_slide(), so
## the push lasts exactly as long as the impulse instead of carrying over into the next frame's walking velocity.

signal damaged(hit: HitInfo)
signal died
signal health_changed(health: float, max_health: float)
@warning_ignore("unused_signal")
signal experience_gained(experience: int)
@warning_ignore("unused_signal")
signal gold_gained(gold: int)

const DIRECTION_EPSILON := 0.001
const ANGLE_EPSILON := 1e-5

@export var player_attributes: PlayerAttributes
@export var ground_check: float = 1.0
@export var rotation_speed: float = 5.0
@export var gravity_scale: float = 1.0
@export var mass: float = 1.0
@export var fall_death_distance: float = 20.0

var facing: Vector3:
	get:
		return -_model.global_basis.z
var is_close_to_floor: bool:  # lint-ignore: private-member
	get:
		return _ground_ray.is_colliding()
var is_invulnerable: bool:
	get:
		return _invulnerability.is_active

var _physics := BodyPhysics.new()
var _last_floor_height: float = NAN

@onready var _model: PlayerModel = $Mesh
@onready var _ground_ray: RayCast3D = $GroundRay
@onready var _skills: Node3D = $Skills
@onready var _invulnerability: Invulnerability = $Invulnerability
@onready var _contact_damage: ContactDamage = $ContactDamage


func _ready() -> void:
	_ground_ray.target_position = Vector3.DOWN * ground_check
	_health.damaged.connect(damaged.emit)
	_health.died.connect(_on_health_died)
	_contact_damage.contacted.connect(take_hit)
	health_changed.emit(_health.current, _health.max_health)


func _physics_process(delta: float) -> void:
	if not _is_in_physics_space():
		return

	var intent := _read_intent()
	velocity = _next_velocity(intent, delta)
	if intent.direction.length() > DIRECTION_EPSILON:
		_turn_toward(global_transform.basis * intent.direction, delta)

	var push := _physics.consume_impulse(delta, mass)
	velocity += push
	move_and_slide()
	velocity -= push
	_check_fall()


func setup(target_finder: TargetFinder, score: Score) -> void:
	_contact_damage.setup(target_finder, score)
	_skills.propagate_call(&"setup", [target_finder])


func take_hit(hit: HitInfo) -> void:
	if not is_invulnerable:
		_health.apply(hit)


func apply_impulse(impulse: Impulse) -> void:
	_physics.apply(impulse)


func show_tint(color: Color) -> void:
	_model.show_tint(color)


func _is_in_physics_space() -> bool:
	return PhysicsServer3D.body_get_direct_state(get_rid()) != null


func _read_intent() -> PlayerIntent:
	var intent := PlayerIntent.new()
	intent.jump = Input.is_action_just_pressed("ui_accept") and is_on_floor()
	var input_direction := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
	intent.direction = (transform.basis * Vector3(input_direction.x, 0.0, input_direction.y)).normalized()
	return intent


func _next_velocity(intent: PlayerIntent, delta: float) -> Vector3:
	var next := velocity
	if not is_on_floor():
		next += get_gravity() * gravity_scale * delta
	if intent.jump:
		next.y = player_attributes.jump_velocity
	var walking := intent.direction.length() > DIRECTION_EPSILON
	next.x = intent.direction.x * player_attributes.speed if walking \
			else move_toward(velocity.x, 0.0, player_attributes.speed)
	next.z = intent.direction.z * player_attributes.speed if walking \
			else move_toward(velocity.z, 0.0, player_attributes.speed)
	return next


func _turn_toward(world_direction: Vector3, delta: float) -> void:
	var current: Basis = _model.global_basis.orthonormalized()
	var target := Basis.looking_at(world_direction, Vector3.UP)
	var angle: float = current.get_rotation_quaternion().angle_to(target.get_rotation_quaternion())
	var weight := minf(1.0, rotation_speed * delta / angle) if angle > ANGLE_EPSILON else 1.0
	_model.global_basis = current.slerp(target, weight).orthonormalized()


func _check_fall() -> void:
	if is_nan(_last_floor_height) or is_on_floor():
		_last_floor_height = global_position.y
	elif _last_floor_height - global_position.y > fall_death_distance:
		var fall := HitInfo.new(_health.current)
		fall.hit_point = global_position
		_health.apply(fall)


func _on_health_died(_hit: HitInfo) -> void:
	set_physics_process(false)
	died.emit()
