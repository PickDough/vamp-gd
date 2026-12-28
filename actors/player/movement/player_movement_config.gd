class_name PlayerMovementConfig
extends Resource

## Player movement tuning. Steering divides acceleration and turn rate. Friction scales overspeed decay.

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
@export var steering_rail: float = 50.0

@export_group("Friction", "friction_")
@export var friction_ground: float = 1.0
@export var friction_air: float = 0.5
@export var friction_slide: float = 2.0
@export var friction_rail: float = 2.0

@export_group("Slide", "slide_")
@export var slide_peak_speed_multiplier: float = 3.0
@export var slide_end_speed_multiplier: float = 1.0

@export_group("Rail", "rail_")
@export var rail_entry_boost_multiplier: float = 0.25
@export var rail_speed_multiplier: float = 1.5
@export var rail_slope_influence: float = 0.75
@export_custom(PROPERTY_HINT_NONE, "suffix:m/s²") var rail_acceleration: float = 6.0
@export_custom(PROPERTY_HINT_NONE, "suffix:m/s²") var rail_deceleration: float = 2.0
@export var rail_inbetween_cooldown: float = 0.2
