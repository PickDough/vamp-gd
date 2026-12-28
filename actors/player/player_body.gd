class_name PlayerBody
extends CharacterBody3D
uses Damageable, Pushable, Tintable

## Connects player input and movement to the model, stamina, flow, damage and fall checks.

signal damaged(hit: HitInfo)
signal died
signal health_changed(health: float, max_health: float)
@warning_ignore("unused_signal")
signal gold_gained(gold: int)
signal air_jumped
signal not_enough_stamina

enum MoveState {
	GROUND,
	AIR,
	SLIDE,
	RAIL,
}

const DIRECTION_EPSILON := 0.001
const ANGLE_EPSILON := 1e-5

@export_group("Attributes")
@export var player_attributes: PlayerAttributes

@export var movement_config: PlayerMovementConfig

@export_group("Damage")
@export var fall_death_distance: float = 20.0

var experience: PlayerExperience
var flow: PlayerFlow

var movement: PlayerMovement
var state: MoveState:
	get:
		if movement.is_on_rail():
			return MoveState.RAIL
		if movement.is_in_air():
			return MoveState.AIR
		return MoveState.SLIDE if is_sliding else MoveState.GROUND
var accepts_input: bool = true
var is_close_to_floor: bool:  # lint-ignore: private-member
	get:
		return _ground_ray.is_colliding()
var is_sliding: bool:
	get:
		return movement.is_sliding()
var current_health: float:
	get:
		return _health.current
var max_health: float:
	get:
		return _health.max_health
var current_stamina_percent: float = 100.0:
	set(value):
		current_stamina_percent = clampf(value, 0.0, 100.0)

var current_stamina: int:
	get:
		var filled := current_stamina_percent * float(player_attributes.stamina) / 100.0
		return mini(player_attributes.stamina, floori(filled + 0.001))

var _heading: Basis
var _last_floor_height: float = NAN

@onready var skills: PlayerSkills = $Skills

@onready var _mesh: PlayerModel = $Mesh
@onready var _ground_ray: RayCast3D = $GroundRay
@onready var _ground_shape: ShapeCast3D = $GroundShape
@onready var _contact_damage: ContactDamage = $ContactDamage


func _enter_tree() -> void:
	if not is_node_ready():
		player_attributes = player_attributes.duplicate()
		experience = PlayerExperience.new(player_attributes)
		flow = PlayerFlow.new(player_attributes)
	DI.register(self, PlayerBody)


func _ready() -> void:
	_heading = _mesh.global_basis.orthonormalized()
	_ground_ray.target_position = Vector3.DOWN * movement_config.ground_check
	movement = PlayerMovement.new(self, movement_config, player_attributes, _spend_stamina)
	movement.rail_probe = _ground_shape
	movement.move_started.connect(_on_move_started)
	_health.damaged.connect(damaged.emit)
	_health.died.connect(_on_health_died)
	_contact_damage.contacted.connect(take_hit)
	health_changed.emit(_health.current, _health.max_health)


func _physics_process(delta: float) -> void:
	if not _is_in_physics_space():
		return

	current_stamina_percent += (100.0 / player_attributes.stamina) / player_attributes.stamina_cooldown * delta
	movement.step(_read_intent(), delta, -_heading.z, _physics.physics_velocity)
	var facing := Vector3(velocity.x, 0.0, velocity.z)
	if facing.length() > DIRECTION_EPSILON:
		_turn_toward(facing, delta)

	_mesh.face_travel(_heading, movement.active_rail(), velocity, delta)
	flow.tick(delta, _horizontal_speed(), not is_on_floor())
	_check_fall()


func _is_in_physics_space() -> bool:
	return PhysicsServer3D.body_get_direct_state(get_rid()) != null


func _read_intent() -> PlayerIntent:
	var intent := PlayerIntent.new()
	if not accepts_input:
		return intent
	intent.jump = Input.is_action_just_pressed("ui_accept")
	intent.slide = Input.is_action_just_pressed("slide") and is_on_floor() and not intent.jump
	var input_direction := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
	intent.direction = (transform.basis * Vector3(input_direction.x, 0.0, input_direction.y)).normalized()
	return intent


func _on_move_started(move: PlayerFlow.Move) -> void:
	if move == PlayerFlow.Move.AIR_JUMP:
		air_jumped.emit()
	flow.record(move)


func _horizontal_speed() -> float:
	return Vector2(velocity.x, velocity.z).length()


func _turn_toward(world_direction: Vector3, delta: float) -> void:
	var current := _heading
	var target := Basis.looking_at(world_direction, Vector3.UP)
	var angle: float = current.get_rotation_quaternion().angle_to(target.get_rotation_quaternion())
	var weight := minf(1.0, movement_config.rotation_speed * delta / angle) if angle > ANGLE_EPSILON else 1.0
	_heading = current.slerp(target, weight).orthonormalized()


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


func _spend_stamina() -> bool:
	if current_stamina < 1:
		not_enough_stamina.emit()
		return false

	current_stamina_percent -= 100.0 / float(player_attributes.stamina)
	return true
