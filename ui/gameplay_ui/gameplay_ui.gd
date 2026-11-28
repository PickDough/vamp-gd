class_name GameplayUi
extends Node

## Everything that appears over gameplay besides the HUD: popups, notifications and the pause menu. It is the only
## code that changes Engine.time_scale or pauses the tree, and it puts both back when it leaves the tree.
##
## `open_popup(content)` shows any Control in a ModalPopup; open popups slow the game to the lowest `time_scale` among
## them (or the one passed in) and show the mouse, which goes back to its earlier mode once the last one closes.
## Pausing stops the tree on top of that; popups freeze under the pause menu and carry on when it closes. Settings
## open over the pause menu with a lighter backdrop so the pause menu stays readable behind them. ui_cancel (and
## Android's back button) closes settings, then resumes, then closes a dismissible popup, and otherwise pauses.

signal popup_opened(popup: ModalPopup)
signal popup_closed(popup: ModalPopup)
signal pause_changed(is_paused: bool)
signal quit_requested

const NOTIFICATION_FADE_DURATION := 0.25
const SETTINGS_BACKDROP_INTENSITY := 1.0

@export var notification_duration: float = 2.5
@export var max_notifications: int = 4

var has_open_popups: bool:
	get:
		return not _popups.is_empty()

var _is_paused: bool = false
var _popups: Array[ModalPopup] = []
var _pause_popup: ModalPopup? = null
var _pause_menu: PauseMenu? = null
var _settings_popup: ModalPopup? = null
var _mouse_mode_before_pause: Input.MouseMode = Input.MOUSE_MODE_VISIBLE
var _mouse_mode_before_popups: Input.MouseMode = Input.MOUSE_MODE_VISIBLE

@onready var _popup_root: Control = $PopupLayer/Popups
@onready var _notifications: VBoxContainer = $OverlayLayer/Overlay/Notifications
@onready var _pause_button: Button = $OverlayLayer/Overlay/PauseButton
@onready var _pause_root: Control = $PauseLayer/Pause


func _enter_tree() -> void:
	DI.register(self, GameplayUi)


func _ready() -> void:
	_pause_button.pressed.connect(pause)


func _exit_tree() -> void:
	Engine.time_scale = 1.0
	get_tree().paused = false


func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT and OS.has_feature("mobile"):
		pause()
	elif what == NOTIFICATION_WM_GO_BACK_REQUEST:
		_on_cancel()


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel"):
		get_viewport().set_input_as_handled()
		_on_cancel()


func open_popup(content: Control, time_scale: float? = null) -> ModalPopup:
	var popup := ModalPopup.create(content)
	if time_scale != null:
		popup.time_scale = time_scale
	popup.closed.connect(_on_popup_closed.bind(popup))
	if _popups.is_empty():
		_mouse_mode_before_popups = Input.mouse_mode
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	_popups.append(popup)
	_popup_root.add_child(popup)
	_refresh_time_scale()
	popup_opened.emit(popup)
	return popup


func notify(text: String, duration: float = notification_duration) -> void:
	var toast := DI.instantiate(NotificationToast) as NotificationToast
	toast.text = text
	toast.modulate.a = 0.0
	_notifications.add_child(toast)
	while _notifications.get_child_count() > max_notifications:
		var oldest := _notifications.get_child(0)
		_notifications.remove_child(oldest)
		oldest.queue_free()

	var tween := toast.create_tween().set_ignore_time_scale(true)
	tween.tween_property(toast, "modulate:a", 1.0, NOTIFICATION_FADE_DURATION)
	tween.tween_interval(duration)
	tween.tween_property(toast, "modulate:a", 0.0, NOTIFICATION_FADE_DURATION)
	tween.tween_callback(toast.queue_free)


func pause() -> void:
	if _is_paused:
		return
	_is_paused = true
	get_tree().paused = true
	_mouse_mode_before_pause = Input.mouse_mode
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	_pause_button.hide()

	_pause_menu = DI.instantiate(PauseMenu) as PauseMenu
	_pause_menu.continue_pressed.connect(_resume)
	_pause_menu.settings_pressed.connect(_open_settings)
	_pause_menu.quit_pressed.connect(_on_pause_menu_quit_pressed)
	_pause_popup = ModalPopup.create(_pause_menu)
	_pause_root.add_child(_pause_popup)
	pause_changed.emit(true)


func _resume() -> void:
	if not _is_paused:
		return
	_is_paused = false
	if _settings_popup != null:
		_settings_popup.close()
		_settings_popup = null
	if _pause_popup != null:
		_pause_popup.close()
		_pause_popup = null
	_pause_menu = null

	get_tree().paused = false
	Input.mouse_mode = _mouse_mode_before_pause
	_pause_button.show()
	pause_changed.emit(false)


func _on_cancel() -> void:
	if _settings_popup != null:
		_settings_popup.close()
	elif _is_paused:
		_resume()
	elif not _popups.is_empty() and _popups[-1].is_dismissible:
		_popups[-1].close()
	else:
		pause()


func _open_settings() -> void:
	if _settings_popup != null:
		return
	var settings := DI.instantiate(SettingsMenu) as SettingsMenu
	var popup := ModalPopup.create(settings)
	popup.backdrop_intensity = SETTINGS_BACKDROP_INTENSITY
	popup.closed.connect(_on_settings_closed.bind(popup))
	_settings_popup = popup
	_pause_root.add_child(popup)


func _refresh_time_scale() -> void:
	var time_scale := 1.0
	for popup: ModalPopup in _popups:
		time_scale = minf(time_scale, popup.time_scale)
	Engine.time_scale = time_scale


func _on_popup_closed(popup: ModalPopup) -> void:
	_popups.erase(popup)
	if _popups.is_empty():
		Input.mouse_mode = _mouse_mode_before_popups
	_refresh_time_scale()
	popup_closed.emit(popup)


func _on_settings_closed(popup: ModalPopup) -> void:
	if _settings_popup == popup:
		_settings_popup = null
	if _pause_menu != null:
		_pause_menu.focus_first()


func _on_pause_menu_quit_pressed() -> void:
	get_tree().paused = false
	Engine.time_scale = 1.0
	quit_requested.emit()
