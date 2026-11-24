extends Node

## Dependency container. Nodes look up the services they need here in `_enter_tree()` instead of having an owner
## hand them over through setup methods, and scenes are instantiated by their root script's type instead of by path.
##
## Instances: `register(instance, type)` stores an instance under a type (a class_name script, a trait or a native
## class); `get_instance(type)` returns it, or null while nothing is registered under that type. The type isn't
## checked on registration (traits can't be checked at runtime); assigning the result to a typed variable is. A
## registered Node is unregistered when it leaves the tree, so the container never hands out a freed node.
## Registering again under the same type replaces the previous instance.
##
## Scenes: `scenes` lists the scenes `instantiate(type)` can build, keyed by the script on their root node. The paths
## are strings rather than PackedScene resources so this autoload scene loads nothing when scripts that use `DI` are
## compiled; the scenes are loaded once, when the container is ready.

signal scene_registered(type: Variant)

@export_file("*.tscn") var scenes: Array[String] = []

var _instances: Dictionary[Variant, Object] = { }
var _scenes: Dictionary[Script, PackedScene] = { }


func _ready() -> void:
	for path in scenes:
		_index_scene(path)


func register(instance: Object, type: Variant) -> void:
	_instances[type] = instance
	var node := instance as Node
	if node != null:
		var unregister := _unregister.bind(node)
		if not node.tree_exiting.is_connected(unregister):
			node.tree_exiting.connect(unregister, CONNECT_ONE_SHOT)
	scene_registered.emit(type)


func get_instance(type: Variant) -> Variant:
	var instance: Object? = _instances.get(type)
	if instance != null and not is_instance_valid(instance):
		_instances.erase(type)
		return null
	return instance


func get_instance_async(type: Variant) -> Variant:  # lint-ignore: private-member
	var instance: Object? = _instances.get(type)
	while instance == null:
		await scene_registered
		instance = _instances.get(type)
	return instance


func instantiate(type: Script) -> Node?:
	var scene: PackedScene? = _scenes.get(type)
	if scene == null:
		push_error("DI: no scene registered for %s" % type.resource_path)
		return null
	return scene.instantiate()


func _index_scene(path: String) -> void:
	var scene := load(path) as PackedScene
	if scene == null:
		push_error("DI: %s is not a scene" % path)
		return

	var script := _root_script(scene)
	if script == null:
		push_error("DI: the root node of %s has no script" % path)
		return
	if _scenes.has(script):
		push_error("DI: %s and %s share root script %s" % [_scenes[script].resource_path, path, script.resource_path])
		return

	_scenes[script] = scene


func _root_script(scene: PackedScene) -> Script?:
	var state := scene.get_state()
	for index in state.get_node_property_count(0):
		if state.get_node_property_name(0, index) == &"script":
			var script: Variant = state.get_node_property_value(0, index)
			return script if script is Script else null

	var base := state.get_node_instance(0)
	return _root_script(base) if base != null else null


func _unregister(node: Node) -> void:
	for type: Variant in _instances.keys():
		if _instances[type] == node:
			_instances.erase(type)
