class_name PlayerAttributes
extends Resource

## The player's modifiers and currencies for a run: speed and jump velocity multipliers, extra jumps, experience and
## gold.

@export var speed: float = 5.0
@export var speed_modifier: float = 1.0

@export var jump_velocity: float = 6.5
@export var jump_velocity_modifier: float = 1.0

@export var extra_jumps_count: int = 0

@export var experience_points: int = 0
@export var gold: int = 0
