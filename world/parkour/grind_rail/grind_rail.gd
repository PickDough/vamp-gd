@tool
class_name GrindRail
extends Path3D
uses RailTrack

## A rail to grind along its curve. Rebuilds its tube and support posts whenever the curve changes, in the editor
## too; posts reach down to the rail's own origin, so place the rail node at floor height. The tube's collider is on
## the rails physics layer only, so the player passes through until movement code snaps onto it. Offsets are
## distances along the curve; the helpers convert between them and world space.

const TUBE_SIDES := 12
const POST_RADIUS := 0.06
const MIN_POST_HEIGHT := 0.3
const DIRECTION_STEP := 0.05

@export var radius: float = 0.09:
	set(value):
		radius = value
		_rebuild()
@export var post_spacing: float = 5.0:
	set(value):
		post_spacing = value
		_rebuild()
@export var post_material: Material

var length: float:
	get:
		return curve.get_baked_length()

@onready var _tube: CSGPolygon3D = $Tube
@onready var _posts: Node3D = $Posts


func _ready() -> void:
	curve_changed.connect(_rebuild)
	_rebuild()


func closest_offset(world_position: Vector3) -> float:
	return curve.get_closest_offset(to_local(world_position))


func point_at(offset: float) -> Vector3:
	return to_global(curve.sample_baked(offset, true))


func direction_at(offset: float) -> Vector3:
	var ahead := curve.sample_baked(minf(offset + DIRECTION_STEP, length), true)
	var behind := curve.sample_baked(maxf(offset - DIRECTION_STEP, 0.0), true)
	return (global_basis * (ahead - behind)).normalized()


func _rebuild() -> void:
	if not is_node_ready() or curve == null:
		return
	_tube.polygon = _tube_outline()
	for post in _posts.get_children():
		post.free()
	var count := maxi(2, int(length / post_spacing) + 1)
	for index in count:
		_add_post(curve.sample_baked(length * index / float(count - 1), true))


func _tube_outline() -> PackedVector2Array:
	var outline := PackedVector2Array()
	for side in TUBE_SIDES:
		var angle := TAU * side / float(TUBE_SIDES)
		outline.append(Vector2(cos(angle), sin(angle)) * radius)
	return outline


func _add_post(top: Vector3) -> void:
	var height := top.y - radius
	if height < MIN_POST_HEIGHT:
		return
	var mesh := CylinderMesh.new()
	mesh.top_radius = POST_RADIUS
	mesh.bottom_radius = POST_RADIUS
	mesh.height = height
	var post := MeshInstance3D.new()
	post.mesh = mesh
	post.material_override = post_material
	post.position = Vector3(top.x, height / 2.0, top.z)
	_posts.add_child(post)
