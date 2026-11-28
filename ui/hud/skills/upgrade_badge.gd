class_name UpgradeBadge
extends RefCounted

## Draws the badge for one upgraded attribute onto any CanvasItem: a dark disc with a light rim and the attribute's
## symbol in its colour. Damage is a triangle, speed a double chevron, area a ringed dot, cooldown a clock, critical
## chance a diamond, critical multiplier a cross, count three dots and target range a crosshair. A count above 1
## sits on a light dot over the badge's upper-right edge, in the canvas's theme font when it is a Control.

const FILL := Color(0.08, 0.06, 0.12, 0.9)
const RIM := Color(0.93, 0.9, 0.97)
const COLORS: Dictionary[SkillStats.SkillAttribute, Color] = {
	SkillStats.SkillAttribute.DAMAGE: Color(1.0, 0.42, 0.42),
	SkillStats.SkillAttribute.SPEED: Color(0.55, 0.85, 1.0),
	SkillStats.SkillAttribute.AREA: Color(0.57, 0.88, 0.73),
	SkillStats.SkillAttribute.COOLDOWN: Color(0.75, 0.65, 1.0),
	SkillStats.SkillAttribute.CRITICAL_CHANCE: Color(1.0, 0.84, 0.3),
	SkillStats.SkillAttribute.CRITICAL_MULTIPLIER: Color(1.0, 0.6, 0.2),
	SkillStats.SkillAttribute.COUNT: Color(0.93, 0.9, 0.97),
	SkillStats.SkillAttribute.TARGET_RANGE: Color(0.45, 0.95, 0.95),
}


static func draw(
	canvas: CanvasItem,
	attribute: SkillStats.SkillAttribute,
	center: Vector2,
	radius: float,
	count: int = 1,
) -> void:
	canvas.draw_circle(center, radius, FILL)
	canvas.draw_arc(center, radius, 0.0, TAU, 20, RIM, 1.5)
	_draw_symbol(canvas, attribute, center, radius * 0.6, COLORS[attribute])
	if count > 1:
		_draw_count(canvas, center + Vector2(radius, -radius) * 0.75, radius * 0.6, count)


static func _draw_symbol(
	canvas: CanvasItem,
	attribute: SkillStats.SkillAttribute,
	center: Vector2,
	r: float,
	color: Color,
) -> void:
	var width := maxf(1.5, r * 0.3)
	match attribute:
		SkillStats.SkillAttribute.DAMAGE:
			_polygon(canvas, center, r, [Vector2(0, -1), Vector2(0.8, 1), Vector2(-0.8, 1)], color)
		SkillStats.SkillAttribute.SPEED:
			_chevrons(canvas, center, r, color, width)
		SkillStats.SkillAttribute.AREA:
			canvas.draw_arc(center, r, 0.0, TAU, 20, color, width)
			canvas.draw_circle(center, r * 0.3, color)
		SkillStats.SkillAttribute.COOLDOWN:
			_clock(canvas, center, r, color, width)
		SkillStats.SkillAttribute.CRITICAL_CHANCE:
			_polygon(canvas, center, r, [Vector2(0, -1), Vector2(0.7, 0), Vector2(0, 1), Vector2(-0.7, 0)], color)
		SkillStats.SkillAttribute.CRITICAL_MULTIPLIER:
			_cross(canvas, center, r * 0.75, color, width * 1.3, true)
		SkillStats.SkillAttribute.COUNT:
			_dots(canvas, center, r, color)
		SkillStats.SkillAttribute.TARGET_RANGE:
			canvas.draw_arc(center, r * 0.75, 0.0, TAU, 16, color, width)
			_cross(canvas, center, r, color, width, false)


static func _polygon(canvas: CanvasItem, center: Vector2, r: float, points: Array[Vector2], color: Color) -> void:
	var scaled := PackedVector2Array()
	for point in points:
		scaled.append(center + point * r)
	canvas.draw_colored_polygon(scaled, color)


static func _chevrons(canvas: CanvasItem, center: Vector2, r: float, color: Color, width: float) -> void:
	for shift: float in [-r * 0.45, r * 0.35]:
		var tip := center + Vector2(shift + r * 0.35, 0)
		var back := Vector2(-r * 0.7, r * 0.7)
		canvas.draw_polyline(PackedVector2Array([tip + Vector2(back.x, -back.y), tip, tip + back]), color, width)


static func _clock(canvas: CanvasItem, center: Vector2, r: float, color: Color, width: float) -> void:
	canvas.draw_arc(center, r, 0.0, TAU, 20, color, width)
	canvas.draw_line(center, center + Vector2(0, -r * 0.7), color, width)
	canvas.draw_line(center, center + Vector2(r * 0.5, 0), color, width)


static func _cross(canvas: CanvasItem, center: Vector2, r: float, color: Color, width: float, diagonal: bool) -> void:
	var a := Vector2(r, r) if diagonal else Vector2(r, 0)
	var b := Vector2(r, -r) if diagonal else Vector2(0, r)
	canvas.draw_line(center - a, center + a, color, width)
	canvas.draw_line(center - b, center + b, color, width)


static func _dots(canvas: CanvasItem, center: Vector2, r: float, color: Color) -> void:
	for offset: Vector2 in [Vector2(-0.6, 0.35), Vector2(0.6, 0.35), Vector2(0, -0.5)]:
		canvas.draw_circle(center + offset * r, r * 0.3, color)


static func _draw_count(canvas: CanvasItem, center: Vector2, radius: float, count: int) -> void:
	var font := (canvas as Control).get_theme_default_font() if canvas is Control else ThemeDB.fallback_font
	var font_size := maxi(8, roundi(radius * 1.6))
	var text := str(count)
	var text_size := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size)
	var baseline := center + Vector2(-text_size.x * 0.5, font.get_ascent(font_size) * 0.5 - 1.0)
	canvas.draw_circle(center, radius, RIM)
	canvas.draw_string(font, baseline, text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, FILL)
