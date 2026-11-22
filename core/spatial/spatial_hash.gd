class_name SpatialHash
extends RefCounted

## Points that mostly stay put, bucketed into square cells on the XZ plane, updated one point at a time. Where
## SpatialGrid rebuilds everything each tick for points that all move, this one is for points that are added, moved
## and removed individually (pickups lying on the floor), so a change costs one or two cells, never a rebuild.
##
## The hash owns the positions and hands out indices: add() appends a point and returns its index, and the caller
## keeps its own data for that point at the same index in parallel arrays. remove_at() keeps the points packed by
## moving the last point into the freed index, and returns where that point came from, so the caller mirrors it:
## `values[index] = values[moved]` then `values.resize(hash.count)`. That is a no-op copy when the removed point was
## the last one.
##
## candidates() returns every point in the cells a circle touches, a superset to filter by distance; find_within()
## does that filtering. positions is read-only for callers. Cell coordinates wrap past +-32768 cells, far beyond any
## map. Main thread only.
##
## Each cell's index array is taken out of the dictionary before it changes, so it has a single owner and changes in
## place instead of being copied (packed arrays are copy-on-write).

const CELL_BITS := 16
const CELL_MASK := (1 << CELL_BITS) - 1

var positions := PackedVector3Array()
var count: int:
	get:
		return positions.size()

var _cell_size: float
var _cells: Dictionary[int, PackedInt32Array] = { }


func _init(cell_size: float) -> void:
	_cell_size = cell_size


func add(position: Vector3) -> int:
	var index := positions.size()
	positions.append(position)
	_add_to_cell(_key_of(position), index)
	return index


func remove_at(index: int) -> int:
	var last := positions.size() - 1
	_remove_from_cell(_key_of(positions[index]), index)
	if index != last:
		_rename_in_cell(_key_of(positions[last]), last, index)
		positions[index] = positions[last]
	positions.resize(last)
	return last


func move(index: int, position: Vector3) -> void:
	var old_key := _key_of(positions[index])
	var new_key := _key_of(position)
	if old_key != new_key:
		_remove_from_cell(old_key, index)
		_add_to_cell(new_key, index)
	positions[index] = position


func clear() -> void:
	positions.clear()
	_cells.clear()


func candidates(center: Vector3, radius: float, found: PackedInt32Array) -> void:
	found.clear()
	for cell_x in range(_cell_of(center.x - radius), _cell_of(center.x + radius) + 1):
		for cell_z in range(_cell_of(center.z - radius), _cell_of(center.z + radius) + 1):
			var cell: PackedInt32Array? = _cells.get(_cell_key(cell_x, cell_z))
			if cell != null:
				found.append_array(cell)


func find_within(center: Vector3, radius: float, found: PackedInt32Array) -> void:
	candidates(center, radius, found)
	var radius_squared := radius * radius
	var kept: int = 0
	for index in found:
		if positions[index].distance_squared_to(center) <= radius_squared:
			found[kept] = index
			kept += 1
	found.resize(kept)


func _add_to_cell(key: int, index: int) -> void:
	var cell: PackedInt32Array = _cells.get(key, PackedInt32Array())
	_cells.erase(key)
	cell.append(index)
	_cells[key] = cell


func _remove_from_cell(key: int, index: int) -> void:
	var cell: PackedInt32Array = _cells[key]
	_cells.erase(key)
	var slot := cell.find(index)
	cell[slot] = cell[cell.size() - 1]
	cell.resize(cell.size() - 1)
	if not cell.is_empty():
		_cells[key] = cell


func _rename_in_cell(key: int, from: int, to: int) -> void:
	var cell: PackedInt32Array = _cells[key]
	_cells.erase(key)
	cell[cell.find(from)] = to
	_cells[key] = cell


func _key_of(position: Vector3) -> int:
	return _cell_key(_cell_of(position.x), _cell_of(position.z))


func _cell_of(coordinate: float) -> int:
	return floori(coordinate / _cell_size)


func _cell_key(cell_x: int, cell_z: int) -> int:
	return ((cell_x & CELL_MASK) << CELL_BITS) | (cell_z & CELL_MASK)
