@tool
class_name GoldLabel
extends Label

## The HUD's gold counter: a Label that shows `gold` as "N gold".

@export var gold: int = 0:
	set(value):
		gold = value
		text = str(gold) + " gold"
