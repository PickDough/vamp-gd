shader_type canvas_item;
render_mode unshaded;

// CRT look for a popup panel, without the VHS artefacts of vhs_background.gdshader: the panel bulges like a convex
// tube (barrel distortion), with soft scanlines, a vignette, rounded corners and a faint glass sheen. Meant for a
// CanvasGroup: the group renders the panel into the screen texture, and this shader bends it inside `panel_rect`
// (position and size in screen UV, set by ModalPopup every frame). Everything outside the bent panel is transparent.

uniform sampler2D screen_texture : hint_screen_texture, repeat_disable, filter_linear;

uniform vec4 panel_rect = vec4(0.0, 0.0, 1.0, 1.0);
uniform float curvature : hint_range(0.0, 0.5) = 0.12;
uniform float scanline_strength : hint_range(0.0, 1.0) = 0.14;
/** Scanlines across the shorter screen side, matching the screen-wide pass. */
uniform float scanline_count : hint_range(100.0, 800.0) = 360.0;
uniform float vignette : hint_range(0.0, 1.0) = 0.35;
/** Fraction of the panel's shorter side. */
uniform float corner_radius : hint_range(0.0, 0.5) = 0.06;
uniform float sheen : hint_range(0.0, 0.5) = 0.06;

void fragment() {
	vec2 screen_size = 1.0 / SCREEN_PIXEL_SIZE;
	vec2 panel_pixels = panel_rect.zw * screen_size;
	vec2 local = (SCREEN_UV - panel_rect.xy) / panel_rect.zw;

	// Corners sit at radius 1 whatever the panel's proportions, so wide and tall panels bulge alike.
	vec2 centered = local * 2.0 - 1.0;
	vec2 physical = centered * panel_pixels / length(panel_pixels);
	float radius_squared = dot(physical, physical);
	vec2 bent = centered * (1.0 + curvature * radius_squared) * 0.5 + 0.5;

	float corner = corner_radius * min(panel_pixels.x, panel_pixels.y);
	vec2 corner_offset = abs(bent - 0.5) * panel_pixels - (panel_pixels * 0.5 - corner);
	float corner_distance = length(max(corner_offset, 0.0)) + min(max(corner_offset.x, corner_offset.y), 0.0) - corner;
	float inside = 1.0 - smoothstep(-1.0, 0.5, corner_distance);

	vec4 color = textureLod(screen_texture, panel_rect.xy + bent * panel_rect.zw, 0.0);
	if (color.a > 0.0001) {
		color.rgb /= color.a;
	}

	float period = max(2.0, floor(min(screen_size.x, screen_size.y) / scanline_count + 0.5));
	float scan = 0.5 + 0.5 * cos(bent.y * panel_pixels.y * 2.0 * PI / period);
	color.rgb *= 1.0 - scanline_strength * (1.0 - scan);

	color.rgb *= max(0.0, 1.0 - vignette * radius_squared * radius_squared);
	color.rgb += sheen * smoothstep(0.9, 0.0, length(centered - vec2(-0.45, -0.65)));

	COLOR *= vec4(color.rgb, color.a * inside);
}
