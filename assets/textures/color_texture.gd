@tool
class_name ColorTexture
extends ImageTexture

## A solid-color texture resource: an ImageTexture of `size` filled with `color`, rebuilt whenever either one
## changes, in the editor too.

@export var color: Color = Color.WHITE:
	set(val):
		color = val
		_set_image()

@export var size: Vector2i = Vector2i(16, 16):
	set(val):
		print("size changed: ", val)
		size = val
		_set_image()


func _init() -> void:
	_set_image()


func _set_image() -> void:
	var image = Image.create(size.x, size.y, true, Image.FORMAT_RGBA8)
	image.fill(color)
	set_image(image)
