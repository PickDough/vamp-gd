shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled;

uniform float progress : hint_range(0.0, 1.0) = 0.0; // 0 = empty, 1 = full ring
uniform float outer_radius = 0.5;
uniform float thickness = 0.06;
uniform vec4 fill_color : source_color = vec4(1.0);
uniform vec4 track_color : source_color = vec4(1.0, 1.0, 1.0, 0.15); // the unfilled ring
uniform bool billboard = false;   // true: always face the camera

void vertex() {
	if (billboard) {
		// keep the quad's position and size, but turn it to face the camera
		MODELVIEW_MATRIX = VIEW_MATRIX * mat4(
				INV_VIEW_MATRIX[0] * length(MODEL_MATRIX[0].xyz),
				INV_VIEW_MATRIX[1] * length(MODEL_MATRIX[1].xyz),
				INV_VIEW_MATRIX[2] * length(MODEL_MATRIX[2].xyz),
				MODEL_MATRIX[3]);
	}
}

void fragment() {
	vec2 p = UV - 0.5;                  // centre the ring
	float dist = length(p);

	// the ring, with soft edges so it isn't jagged
	float aa = fwidth(dist);
	float ring = smoothstep(outer_radius - thickness - aa, outer_radius - thickness, dist)
			* (1.0 - smoothstep(outer_radius - aa, outer_radius, dist));

	// 0..1 going clockwise around the circle, starting at the top of the texture
	float around = fract(atan(p.x, -p.y) / TAU + 1.0);
	float filled = step(around, progress) * step(0.0001, progress);

	vec4 color = mix(track_color, fill_color, filled);
	ALBEDO = color.rgb;
	ALPHA = color.a * ring;
}