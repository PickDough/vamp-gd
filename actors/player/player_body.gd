class_name PlayerBody
extends CharacterBody3D
uses Damageable, HitReactive

## The player character's body: turns input into walking, turning the model toward the walking direction, and
## jumping, and takes knockback. It announces what happens to it (damaged and died, re-emitted from its Health);
## its components subscribe to those signals themselves (Invulnerability, PlayerModel, ContactDamage). It registers
## itself with DI, and turns a contact into a hit, ignored while invulnerable. Falling more than fall_death_distance
## below the last floor it stood on drains its Health outright. When its Health runs out it stops moving and emits
## died. add_experience() adds to its own copy of player_attributes (one per run) and emits level_up with each level
## reached, in order. `skills` lists the skills under its Skills node, collected when it enters the tree and before
## it registers with DI, so whoever waits for it there finds them (a skill leaves the list when it leaves the tree);
## add_skill() puts another one there and emits skill_added. With accepts_input off it ignores walking, jumping and
## sliding input (its owner turns it off while menus that use the same keys are open).
##
## The slide action starts a PlayerSlide (its Slide node) in the walking direction while on the floor: for as long
## as it lasts the body moves along the slide's direction at the slide's speed (walking input steers it) and faces
## it. is_sliding is what the AnimationTree's Slide state follows. Jumping from the floor cancels a slide. In the air
## it can jump player_attributes.extra_jumps_count more times before landing again, and emits air_jumped for each.
##
## Knockback comes from BodyPhysics.consume_impulse() and is added to the velocity only around move_and_slide(), so
## the push lasts exactly as long as the impulse instead of carrying over into the next frame's walking velocity.

signal damaged(hit: HitInfo)
signal died
signal health_changed(health: float, max_health: float)
signal experience_gained(experience: int)
@warning_ignore("unused_signal")
signal gold_gained(gold: int)
signal level_up(level: int)
signal skill_added(skill: Skill)
signal air_jumped

const DIRECTION_EPSILON := 0.001
const ANGLE_EPSILON := 1e-5

@export var player_attributes: PlayerAttributes
@export var ground_check: float = 1.0
@export var rotation_speed: float = 5.0
@export var gravity_scale: float = 1.0
@export var mass: float = 1.0
@export var fall_death_distance: float = 20.0

var accepts_input: bool = true
var is_close_to_floor: bool:  # lint-ignore: private-member
	get:
		return _ground_ray.is_colliding()
var is_sliding: bool:  # lint-ignore: private-member
	get:
		return _slide.is_active
var current_health: float:
	get:
		return _health.current
var max_health: float:
	get:
		return _health.max_health

var skills: Array[Skill] = []

var _is_invulnerable: bool:
	get:
		return _invulnerability.is_active

var _physics := BodyPhysics.new()
var _last_floor_height: float = NAN
var _air_jumps_left: int = 0

@onready var _model: PlayerModel = $Mesh
@onready var _ground_ray: RayCast3D = $GroundRay
@onready var _invulnerability: Invulnerability = $Invulnerability
@onready var _contact_damage: ContactDamage = $ContactDamage
@onready var _skills_root: Node3D = $Skills
@onready var _slide: PlayerSlide = $Slide


func _enter_tree() -> void:
	for child in get_node(^"Skills").get_children():  # lint-ignore: node-reference
		if child is Skill:
			_track_skill(child as Skill)
	DI.register(self, PlayerBody)


func _ready() -> void:
	player_attributes = player_attributes.duplicate()
	_ground_ray.target_position = Vector3.DOWN * ground_check
	_health.damaged.connect(damaged.emit)
	_health.died.connect(_on_health_died)
	_contact_damage.contacted.connect(take_hit)
	health_changed.emit(_health.current, _health.max_health)


func _physics_process(delta: float) -> void:
	if not _is_in_physics_space():
		return

	var intent := _read_intent()
	_act_on(intent, delta)
	velocity = _next_velocity(intent, delta)
	var facing := _slide.direction if is_sliding else intent.direction
	if facing.length() > DIRECTION_EPSILON:
		_turn_toward(global_transform.basis * facing, delta)

	var push := _physics.consume_impulse(delta, mass)
	velocity += push
	move_and_slide()
	velocity -= push
	_check_fall()


func take_hit(hit: HitInfo) -> void:
	if not _is_invulnerable:
		_health.apply(hit)


func apply_impulse(impulse: Impulse) -> void:
	_physics.apply(impulse)


func show_tint(color: Color) -> void:
	_model.show_tint(color)


func add_experience(experience: int) -> void:
	var previous_level := player_attributes.level
	player_attributes.experience_points += experience
	experience_gained.emit(experience)
	for reached in range(previous_level + 1, player_attributes.level + 1):
		level_up.emit(reached)


func add_skill(skill: Skill) -> void:
	_skills_root.add_child(skill)
	_track_skill(skill)
	skill_added.emit(skill)


func add_skill_upgrade(skill: Skill, upgrade: SkillUpgrade) -> void:
	skill.add_upgrade(upgrade)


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


func _act_on(intent: PlayerIntent, delta: float) -> void:
	if is_on_floor():
		_air_jumps_left = player_attributes.extra_jumps_count
	if intent.jump:
		_jump()
	if intent.slide:
		_slide.try_start(intent.direction)
	elif is_sliding:
		_slide.steer(intent.direction, delta)


func _jump() -> void:
	if is_on_floor():
		_slide.cancel()
	elif _air_jumps_left > 0:
		_air_jumps_left -= 1
		air_jumped.emit()
	else:
		return

	velocity.y = player_attributes.jump_velocity


func _next_velocity(intent: PlayerIntent, delta: float) -> Vector3:
	var next := velocity
	if not is_on_floor():
		next += get_gravity() * gravity_scale * delta
	if is_sliding:
		var slide_velocity := _slide.direction * player_attributes.speed * _slide.speed_multiplier
		return Vector3(slide_velocity.x, next.y, slide_velocity.z)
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


func _track_skill(skill: Skill) -> void:
	skills.append(skill)
	skill.tree_exiting.connect(skills.erase.bind(skill), CONNECT_ONE_SHOT)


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
