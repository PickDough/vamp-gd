class_name JumpAbility
extends RefCounted

## Tracks available air jumps. Takeoff cancels downward speed and adds jump speed to any upward momentum.

var remaining: int = 0


func launch(motion: PlayerMotion, velocity: Vector3, speed: float) -> void:
	motion.add_impulse(Vector3.UP * (speed - minf(velocity.y, 0.0)))


func redirect(motion: PlayerMotion, velocity: Vector3, target: Vector3, amount: float) -> void:
	remaining -= 1
	var change := velocity.move_toward(target, amount) - velocity
	motion.add_impulse(Vector3(change.x, 0.0, change.z))
