trait_name RailTrack
extends Path3D

## World-space queries supplied by a grindable path to movement modes.


func closest_offset(_world_position: Vector3) -> float:
	push_error("Missing closest_offset")
	return 0.0


func point_at(_offset: float) -> Vector3:
	push_error("Missing point_at")
	return Vector3.ZERO


func direction_at(_offset: float) -> Vector3:
	push_error("Missing direction_at")
	return Vector3.ZERO
