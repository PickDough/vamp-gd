shader_type canvas_item;
render_mode unshaded;

// CRT + VHS screen effect. Reads what is already drawn under the node, so put it on a full-screen ColorRect above
// what it should affect. Main draws it over the whole game at intensity 1; the popup draws a second copy behind its
// panel with higher intensity and focus, so the game behind the popup gets both passes and the panel only the base.
//
// Every size is measured against the shorter screen side (pixel sizes are given for a 720 px shorter side), and the
// curvature is normalised by the diagonal, so the effect looks the same in portrait and landscape.

uniform sampler2D screen_texture : hint_screen_texture, filter_linear, repeat_disable;

group_uniforms strength;
/** Scales every CRT and VHS artefact. */
uniform float intensity : hint_range(0.0, 4.0) = 1.0;
/** Blurs, dims and desaturates; for the game behind a popup. */
uniform float focus : hint_range(0.0, 1.0) = 0.0;

group_uniforms crt;
uniform float curvature : hint_range(0.0, 0.3) = 0.025;
uniform float scanline_strength : hint_range(0.0, 1.0) = 0.16;
/** Scanlines across the shorter side; one line is never thinner than two pixels. */
uniform float scanline_count : hint_range(100.0, 800.0) = 360.0;
uniform float vignette : hint_range(0.0, 1.0) = 0.22;
/** Fraction of the shorter side. */
uniform float corner_radius : hint_range(0.0, 0.2) = 0.03;

group_uniforms vhs;
uniform float chroma_offset : hint_range(0.0, 8.0) = 1.2;
uniform float line_jitter : hint_range(0.0, 4.0) = 0.5;
uniform float noise_strength : hint_range(0.0, 0.3) = 0.035;
uniform float tracking_strength : hint_range(0.0, 1.0) = 0.25;
uniform float tracking_speed = 0.12;

group_uniforms focus_look;
uniform float focus_blur : hint_range(0.0, 8.0) = 3.0;
uniform float focus_dim : hint_range(0.0, 1.0) = 0.45;
uniform float focus_desaturate : hint_range(0.0, 1.0) = 0.65;
uniform vec4 focus_tint : source_color = vec4(0.38, 0.3, 0.45, 1.0);
group_uniforms;

const vec3 LUMA = vec3(0.299, 0.587, 0.114);
const float REFERENCE_SHORT_SIDE = 720.0;


float hash(vec2 point) {
	return fract(sin(dot(point, vec2(12.9898, 78.233))) * 43758.5453);
}


void fragment() {
	vec2 screen_size = 1.0 / SCREEN_PIXEL_SIZE;
	float short_side = min(screen_size.x, screen_size.y);
	float pixel_scale = short_side / REFERENCE_SHORT_SIDE;

	// Barrel distortion. Dividing by the diagonal puts every corner at radius 1 in any orientation, and dividing by
	// (1 + k) pins the corners in place, so the image bulges without pushing the HUD off the edges.
	vec2 centered = SCREEN_UV * 2.0 - 1.0;
	vec2 physical = centered * screen_size / length(screen_size);
	float radius_squared = dot(physical, physical);
	float bend = curvature * intensity;
	vec2 uv = centered * (1.0 + bend * radius_squared) / (1.0 + bend) * 0.5 + 0.5;

	// Tape: a tracking band rolls down the screen and every line wobbles sideways a little.
	float line = floor(uv.y * screen_size.y / max(1.0, pixel_scale));
	float band_distance = abs(fract(uv.y - TIME * tracking_speed + 0.5) - 0.5);
	float band = smoothstep(0.05, 0.0, band_distance) * tracking_strength;
	float jitter = (hash(vec2(line, floor(TIME * 30.0))) - 0.5) * line_jitter;
	jitter += band * 10.0 * (hash(vec2(line * 0.37, TIME)) - 0.3);
	uv.x += jitter * intensity * pixel_scale * SCREEN_PIXEL_SIZE.x;

	float chroma = chroma_offset * intensity * pixel_scale * SCREEN_PIXEL_SIZE.x;
	vec3 color = vec3(
		texture(screen_texture, uv + vec2(chroma, 0.0)).r,
		texture(screen_texture, uv).g,
		texture(screen_texture, uv - vec2(chroma, 0.0)).b
	);

	if (focus > 0.0) {
		vec2 blur = focus_blur * focus * pixel_scale * SCREEN_PIXEL_SIZE;
		vec3 blurred = texture(screen_texture, uv + blur).rgb;
		blurred += texture(screen_texture, uv - blur).rgb;
		blurred += texture(screen_texture, uv + vec2(blur.x, -blur.y)).rgb;
		blurred += texture(screen_texture, uv + vec2(-blur.x, blur.y)).rgb;
		color = mix(color, (blurred + color) * 0.2, focus);

		vec3 tinted = vec3(dot(color, LUMA)) * focus_tint.rgb * 2.0;
		color = mix(color, tinted, focus_desaturate * focus);
		color *= 1.0 - focus_dim * focus;
	}

	// Scanlines on whole pixel rows, so they never alias into moire on small or high-DPI screens.
	float period = max(2.0, floor(short_side / scanline_count + 0.5));
	float is_dark_row = step(period * 0.5, mod(floor(FRAGCOORD.y), period));
	color *= 1.0 - scanline_strength * min(intensity, 2.5) * is_dark_row;

	float grain = hash(FRAGCOORD.xy + fract(TIME) * 100.0) - 0.5;
	color += grain * (noise_strength * intensity + band * 0.15);

	color *= max(0.0, 1.0 - vignette * min(intensity, 3.0) * radius_squared * radius_squared);

	// Rounded screen corners, in pixels.
	vec2 half_size = screen_size * 0.5;
	float corner = corner_radius * short_side;
	vec2 corner_offset = abs(SCREEN_UV * screen_size - half_size) - (half_size - corner);
	float corner_distance = length(max(corner_offset, 0.0)) - corner;
	color *= 1.0 - smoothstep(-1.0, 1.0, corner_distance);

	COLOR = vec4(color, 1.0);
}
