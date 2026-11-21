class_name ModalPopup
extends Control

## A frame that shows any Control as a modal popup: a stronger copy of the screen's CRT/VHS effect over the game
## behind it, and the content centred on a checkerboard panel that crt_panel.gdshader bends into a convex CRT tube.
## Fades in when added to the tree and emits `opened` once fully shown; `close()` fades it out, emits `closed` and
## frees it.
##
## The content may declare `signal close_requested`; the popup closes when it fires. Whoever shows the popup decides
## what the popup does to the game: `GameplayUi` slows the game down to `time_scale` (a fraction of normal speed)
## while it is open. `backdrop_intensity` is the backdrop pass's strength once faded in; the screen-wide pass adds
## its own 1.0 on top. `is_dismissible` lets ui_cancel close the popup; leave it off for choices the player has to
## make.
##
## The panel takes at least `portrait_size` of the screen (as fractions of width and height) while the screen is
## taller than wide, and `landscape_size` otherwise, and follows the screen when it turns. The content fills the
## panel's width and is centred vertically; content bigger than that grows the panel.

signal opened
signal closed

const SCENE_PATH := "res://ui/popup/modal_popup.tscn"
const FADE_DURATION := 0.2

@export_range(0.0, 1.0, 0.01) var time_scale: float = 0.2
@export var backdrop_intensity: float = 2.0
@export var is_dismissible: bool = false
@export var portrait_size: Vector2 = Vector2(0.86, 0.5)
@export var landscape_size: Vector2 = Vector2(0.62, 0.78)

var content: Control? = null

var _is_closing: bool = false
var _tween: Tween? = null

@onready var _backdrop: ColorRect = $Backdrop
@onready var _backdrop_material: ShaderMaterial = _backdrop.material
@onready var _screen_material: ShaderMaterial = ($Screen as CanvasGroup).material
@onready var _center: CenterContainer = $Screen/Center
@onready var _frame: PanelContainer = $Screen/Center/Frame
@onready var _checkerboard_material: ShaderMaterial = ($Screen/Center/Frame/Checkerboard as ColorRect).material
@onready var _content_slot: PanelContainer = $Screen/Center/Frame/Border/ContentSlot


static func create(popup_content: Control) -> ModalPopup:
	var popup := (load(SCENE_PATH) as PackedScene).instantiate() as ModalPopup
	popup.content = popup_content
	return popup


func _ready() -> void:
	if content != null:
		content.size_flags_vertical = SIZE_SHRINK_CENTER
		_content_slot.add_child(content)
		if content.has_signal(&"close_requested"):
			content.connect(&"close_requested", close)
	_frame.resized.connect(_on_frame_resized)
	get_viewport().size_changed.connect(_fit_frame_to_screen)
	_fit_frame_to_screen()

	_set_shown(0.0)
	_fade(1.0).finished.connect(opened.emit)


func _process(_delta: float) -> void:
	var screen := get_viewport_rect().size
	var panel := _frame.get_global_transform_with_canvas() * Rect2(Vector2.ZERO, _frame.size)
	var panel_uv := Vector4(
		panel.position.x / screen.x,
		panel.position.y / screen.y,
		panel.size.x / screen.x,
		panel.size.y / screen.y,
	)
	_screen_material.set_shader_parameter("panel_rect", panel_uv)


func close() -> void:
	if _is_closing:
		return
	_is_closing = true
	mouse_filter = MOUSE_FILTER_IGNORE
	_backdrop.mouse_filter = MOUSE_FILTER_IGNORE
	await _fade(0.0).finished
	closed.emit()
	queue_free()


func _fade(target: float) -> Tween:
	if _tween != null:
		_tween.kill()
	var shown := _frame.modulate.a
	var tween := create_tween().set_ignore_time_scale(true).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_OUT)
	tween.tween_method(_set_shown, shown, target, FADE_DURATION * absf(target - shown))
	_tween = tween
	return tween


func _set_shown(amount: float) -> void:
	_backdrop_material.set_shader_parameter("intensity", backdrop_intensity * amount)
	_backdrop_material.set_shader_parameter("focus", amount)
	_frame.modulate.a = amount
	_frame.scale = Vector2.ONE * lerpf(0.92, 1.0, amount)


func _fit_frame_to_screen() -> void:
	var screen := get_viewport_rect().size
	_center.position = Vector2.ZERO
	_center.size = screen
	var fraction := landscape_size if screen.x > screen.y else portrait_size
	_frame.custom_minimum_size = screen * fraction


func _on_frame_resized() -> void:
	_frame.pivot_offset = _frame.size * 0.5
	var square_cells_aspect := Vector2(_frame.size.y, _frame.size.x)
	_checkerboard_material.set_shader_parameter("aspect_ratio_vector", square_cells_aspect)
