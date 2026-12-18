class_name PlayerBody
extends CharacterBody3D
uses Damageable, Pushable, Tintable

## The player's body: walks, jumps, air-jumps and slides, and takes hits and knockback. Steering turns the velocity
## toward the input at turn_speed, losing turn_speed_loss of its speed per 90 degrees, and speeds it up to walking speed
## (or stops it) at `acceleration`; friction sheds speed above walking speed at `deceleration`. Per state (ground, air,
## slide), steering divides those rates and friction multiplies them; 1 is running.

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
}

const DIRECTION_EPSILON := 0.001
const ANGLE_EPSILON := 1e-5
const SPEED_EPSILON := 0.01

@export_group("Attributes")
@export var player_attributes: PlayerAttributes

@export_group("Movement")
@export var rotation_speed: float = 5.0
@export var gravity_scale: float = 1.0
@export var ground_check: float = 1.0
@export var acceleration: float = 80.0
@export var turn_speed: float = 20.0
@export var turn_speed_loss: float = 0.1
@export var deceleration: float = 1.5

@export_group("Steering", "steering_")
@export var steering_ground: float = 1.0
@export var steering_air: float = 1.5
@export var steering_slide: float = 2.0

@export_group("Friction", "friction_")
@export var friction_ground: float = 1.0
@export var friction_air: float = 0.5
@export var friction_slide: float = 2.0

@export_group("Slide", "slide_")
@export var slide_peak_speed_multiplier: float = 3.0
@export var slide_end_speed_multiplier: float = 1.0

@export_group("Damage")
@export var fall_death_distance: float = 20.0

var experience: PlayerExperience
var flow: PlayerFlow

var accepts_input: bool = true
var is_close_to_floor: bool:  # lint-ignore: private-member
	get:
		return _ground_ray.is_colliding()
var is_sliding: bool = false  # lint-ignore: private-member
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

var _last_floor_height: float = NAN
var _air_jumps_left: int = 0

@onready var skills: PlayerSkills = $Skills

@onready var _mesh: PlayerModel = $Mesh
@onready var _ground_ray: RayCast3D = $GroundRay
@onready var _contact_damage: ContactDamage = $ContactDamage


func _enter_tree() -> void:
	if not is_node_ready():
		player_attributes = player_attributes.duplicate()
		experience = PlayerExperience.new(player_attributes)
		flow = PlayerFlow.new(player_attributes)
	DI.register(self, PlayerBody)


func _ready() -> void:
	_ground_ray.target_position = Vector3.DOWN * ground_check
	_health.damaged.connect(damaged.emit)
	_health.died.connect(_on_health_died)
	_contact_damage.contacted.connect(take_hit)
	health_changed.emit(_health.current, _health.max_health)


func _physics_process(delta: float) -> void:
	if not _is_in_physics_space():
		return

	current_stamina_percent += (100.0 / player_attributes.stamina) / player_attributes.stamina_cooldown * delta
	var intent := _read_intent()
	_act_on(intent)
	velocity = _next_velocity(intent, delta)
	var facing := Vector3(velocity.x, 0.0, velocity.z)
	if facing.length() > DIRECTION_EPSILON:
		_turn_toward(facing, delta)

	_move()
	flow.tick(delta, _horizontal_speed(), not is_on_floor())
	_check_fall()


func _move() -> void:
	var push := _physics.physics_velocity
	velocity += push
	move_and_slide()
	velocity -= push
	if is_sliding and _horizontal_speed() <= player_attributes.speed * slide_end_speed_multiplier + SPEED_EPSILON:
		is_sliding = false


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


func _act_on(intent: PlayerIntent) -> void:
	if is_on_floor():
		_air_jumps_left = player_attributes.extra_jumps_count
	if intent.jump and _can_jump() and _spend_stamina():
		_jump(intent.direction)
	if intent.slide and _can_slide(intent.direction) and _spend_stamina():
		_start_slide(intent.direction)


func _can_jump() -> bool:
	return is_on_floor() or _air_jumps_left > 0


func _can_slide(direction: Vector3) -> bool:
	return not is_sliding and direction.length() >= DIRECTION_EPSILON


func _jump(direction: Vector3) -> void:
	if is_on_floor():
		is_sliding = false
		velocity.y = player_attributes.jump_velocity
		flow.record(PlayerFlow.Move.JUMP)
	elif _air_jumps_left > 0:
		_air_jumps_left -= 1
		var horizontal := direction * player_attributes.speed
		velocity = Vector3(horizontal.x, player_attributes.jump_velocity, horizontal.z)
		air_jumped.emit()
		flow.record(PlayerFlow.Move.AIR_JUMP)


func _start_slide(direction: Vector3) -> void:
	is_sliding = true
	var speed := maxf(player_attributes.speed * slide_peak_speed_multiplier, _horizontal_speed())
	velocity = Vector3(direction.x * speed, velocity.y, direction.z * speed)
	flow.record(PlayerFlow.Move.SLIDE)


func _next_velocity(intent: PlayerIntent, delta: float) -> Vector3:
	var next := velocity
	if not is_on_floor():
		next += get_gravity() * gravity_scale * delta
	var state := _move_state()
	var horizontal := Vector3(next.x, 0.0, next.z)
	var walking_speed := player_attributes.speed
	horizontal = _apply_friction(horizontal, _friction_of(state) * deceleration * walking_speed * delta)
	var steering := maxf(_steering_of(state), DIRECTION_EPSILON)
	horizontal = _apply_steering(horizontal, intent.direction, steering, delta)
	return Vector3(horizontal.x, next.y, horizontal.z)


func _apply_friction(horizontal: Vector3, amount: float) -> Vector3:
	var speed := horizontal.length()
	if speed <= player_attributes.speed:
		return horizontal

	return horizontal.limit_length(maxf(player_attributes.speed, speed - amount))


func _apply_steering(horizontal: Vector3, direction: Vector3, steering: float, delta: float) -> Vector3:
	var walking_speed := player_attributes.speed
	var speed_change := acceleration * walking_speed / steering * delta
	var speed := horizontal.length()
	if direction.length() < DIRECTION_EPSILON:
		return horizontal if speed > walking_speed else horizontal.move_toward(Vector3.ZERO, speed_change)
	if speed < DIRECTION_EPSILON:
		return direction * minf(walking_speed, speed_change)

	var turned := _turn(horizontal, direction, turn_speed / steering * delta)
	var turned_speed := turned.length()
	if turned_speed >= walking_speed:
		return turned
	var heading := turned / turned_speed if turned_speed > DIRECTION_EPSILON else direction
	return heading * minf(walking_speed, turned_speed + speed_change)


func _turn(horizontal: Vector3, direction: Vector3, max_angle: float) -> Vector3:
	var angle := clampf(horizontal.signed_angle_to(direction, Vector3.UP), -max_angle, max_angle)
	var kept := maxf(0.0, 1.0 - turn_speed_loss * absf(angle) / (PI / 2.0))
	return horizontal.rotated(Vector3.UP, angle) * kept


func _move_state() -> MoveState:
	if not is_on_floor():
		return MoveState.AIR
	return MoveState.SLIDE if is_sliding else MoveState.GROUND


func _steering_of(state: MoveState) -> float:
	match state:
		MoveState.AIR:
			return steering_air
		MoveState.SLIDE:
			return steering_slide
	return steering_ground


func _friction_of(state: MoveState) -> float:
	match state:
		MoveState.AIR:
			return friction_air
		MoveState.SLIDE:
			return friction_slide
	return friction_ground


func _horizontal_speed() -> float:
	return Vector2(velocity.x, velocity.z).length()


func _turn_toward(world_direction: Vector3, delta: float) -> void:
	var current: Basis = _mesh.global_basis.orthonormalized()
	var target := Basis.looking_at(world_direction, Vector3.UP)
	var angle: float = current.get_rotation_quaternion().angle_to(target.get_rotation_quaternion())
	var weight := minf(1.0, rotation_speed * delta / angle) if angle > ANGLE_EPSILON else 1.0
	_mesh.global_basis = current.slerp(target, weight).orthonormalized()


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
