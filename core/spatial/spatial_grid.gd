class_name SpatialGrid
extends RefCounted

## Buckets points into square XZ cells so neighbours are found without scanning every point. rebuild() keeps the array
## it is given, so the caller must stop writing to it; queries only read and may run on any number of threads between
## rebuilds. repulsion() sums flat pushes from neighbours within a radius, from 1 at no distance to 0 at the radius.
## Each point is one int64 of cell key and index, so a single native sort groups points by cell.

const INDEX_BITS := 24
const INDEX_MASK := (1 << INDEX_BITS) - 1
const CELL_BITS := 16
const CELL_MASK := (1 << CELL_BITS) - 1

var positions := PackedVector3Array()

var _cell_size: float
var _entries := PackedInt64Array()
var _cells: Dictionary[int, Vector2i] = { }


func _init(cell_size: float) -> void:
	_cell_size = cell_size


func rebuild(new_positions: PackedVector3Array) -> void:
	positions = new_positions
	_entries.resize(positions.size())
	for index in positions.size():
		var position := positions[index]
		_entries[index] = (_cell_key(_cell_of(position.x), _cell_of(position.z)) << INDEX_BITS) | index

	_entries.sort()
	_fill_cells()


func candidates(center: Vector3, radius: float, found: PackedInt32Array) -> void:
	found.clear()
	for cell_x in range(_cell_of(center.x - radius), _cell_of(center.x + radius) + 1):
		for cell_z in range(_cell_of(center.z - radius), _cell_of(center.z + radius) + 1):
			var span: Vector2i = _cells.get(_cell_key(cell_x, cell_z), Vector2i.ZERO)
			for entry in range(span.x, span.x + span.y):
				found.append(_entries[entry] & INDEX_MASK)


func repulsion(index: int, radius: float) -> Vector3:
	var center := positions[index]
	var push := Vector3.ZERO
	for cell_x in range(_cell_of(center.x - radius), _cell_of(center.x + radius) + 1):
		for cell_z in range(_cell_of(center.z - radius), _cell_of(center.z + radius) + 1):
			var span: Vector2i = _cells.get(_cell_key(cell_x, cell_z), Vector2i.ZERO)
			for entry in range(span.x, span.x + span.y):
				var other := _entries[entry] & INDEX_MASK
				var offset := center - positions[other]
				offset.y = 0.0
				var distance := offset.length()
				if other == index or distance >= radius:
					continue
				var direction := offset / distance if distance > 0.0 else Vector3.RIGHT * signf(other - index)
				push += direction * (1.0 - distance / radius)

	return push


func _fill_cells() -> void:
	_cells.clear()
	var start := 0
	var count := _entries.size()
	for index in range(1, count + 1):
		if index < count and _entries[index] >> INDEX_BITS == _entries[start] >> INDEX_BITS:
			continue

		_cells[_entries[start] >> INDEX_BITS] = Vector2i(start, index - start)
		start = index


func _cell_of(coordinate: float) -> int:
	return floori(coordinate / _cell_size)


func _cell_key(cell_x: int, cell_z: int) -> int:
	return ((cell_x & CELL_MASK) << CELL_BITS) | (cell_z & CELL_MASK)
