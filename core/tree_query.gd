class_name TreeQuery

## Lookups for nodes whose place in the tree isn't known in advance, such as spawned nodes: a depth-first search
## from a node (itself included) for the first node of a type, optionally with an exact name. A script's own
## children use typed @onready variables instead.


static func find_under(
	node: Node?,
	type: Variant,
	name: String? = null,
) -> Node?:
	if node == null:
		return null
	if is_instance_of(node, type) and (name == null or node.name == name):
		return node

	for child in node.get_children():
		var found: Node? = find_under(child, type, name)
		if found != null:
			return found

	return null


static func find_under_all(node: Node?, type: Variant, recursive: bool = false) -> Array[Node]:
	var found: Array[Node] = []
	if node == null:
		return found

	for child in node.get_children():
		if is_instance_of(child, type):
			found.append(child)
		if recursive:
			found.append_array(find_under_all(child, type, recursive))

	return found


static func must_find_under(
	node: Node?,
	type: Variant,
	name: String? = null,
) -> Node:
	var found: Node? = find_under(node, type, name)
	if found == null:
		push_error("Node of type %s with name %s not found under %s" % [type, name, node.name])
	return found
