class_name PlayerSkills
extends Node

## The player's skills: the Skill children it has when it enters the tree, plus each one add_skill() adds (emitting
## skill_added). A skill leaves `skills` when it leaves the tree.

signal skill_added(skill: Skill)

var skills: Array[Skill] = []


func _enter_tree() -> void:
	for child in get_children():  # lint-ignore: node-reference
		if child is Skill:
			_track_skill(child as Skill)


func add_skill(skill: Skill) -> void:
	skill_added.emit(skill)
	add_child(skill)
	_track_skill(skill)


func add_skill_upgrade(skill: Skill, upgrade: SkillUpgrade) -> void:
	skill.add_upgrade(upgrade)


func _track_skill(skill: Skill) -> void:
	skills.append(skill)
	skill.tree_exiting.connect(skills.erase.bind(skill), CONNECT_ONE_SHOT)
