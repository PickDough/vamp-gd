shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled;

uniform float circle_Y_offset = -3.0;

uniform float width = 0.2;
uniform float outline_width = 0.01;

uniform int segment_count = 4;
uniform float full_segment_angle = 2.0;
uniform float segment_gap = 2.0;
uniform float outline_segment_angle = 0.5;

uniform float alpha = 0.8;
uniform vec3 color: source_color = vec3(1.0);
uniform vec3 outline_color: source_color = vec3(0.0);
uniform float progress: hint_range(0.0, 100.0, 0.01) = 50.0;
uniform float taken_progress: hint_range(0.0, 100.0, 0.01) = 0.0;
uniform vec3 taken_color: source_color = vec3(1.0, 0.0, 0.0);

void vertex() {
	MODELVIEW_MATRIX = VIEW_MATRIX * mat4(INV_VIEW_MATRIX[0], INV_VIEW_MATRIX[1], INV_VIEW_MATRIX[2], MODEL_MATRIX[3]);
}

void fragment() {
	vec2 center = (UV - 0.5) * vec2(1.0, -1.0);

	float r = abs(circle_Y_offset);
	vec2 p = center - vec2(0.0, circle_Y_offset);

	float theta = degrees(atan(p.y, p.x));
	float start_angle = 90.0 - full_segment_angle / 2.0;
	float segment_angle = full_segment_angle / float(segment_count);

	float segment_percent = 100.0 / float(segment_count);
	float theta_percent = 100.0 - 100.0 * (theta - start_angle) / full_segment_angle;

	float theta_segment = floor(theta_percent / segment_percent);
	float progress_segment = floor(progress / segment_percent);

	float circle_width = abs(length(p) - r);
	float wdth = width + outline_width;

	if (circle_width > wdth) {
		ALPHA = 0.0;
	}
	else {
		ALPHA = alpha;
	}
	if (theta < 90.0 - full_segment_angle / 2.0 || theta > 90.0 + full_segment_angle / 2.0) {
		ALPHA = 0.0;
	}

	float half_gap = segment_gap / 2.0;

	for (int i = 0; i < segment_count + 1; i++) {
		float ang = start_angle + segment_angle * float(i);
		float gap = half_gap;
		if (i == 0 || i == segment_count + 1) {
			gap *= 2.0;
		}
		if (abs(theta - ang) < gap) {
			ALPHA = 0.0;
			break;
		}
	}

	vec3 outln_color = outline_color;
	if (theta_segment + 1.0 > progress_segment) {
		outln_color *= 0.1;
	}

	ALBEDO = color;
	if (theta_percent > progress) {
		ALBEDO *= 0.15;
	}
	if (theta_percent > progress && theta_percent < taken_progress) {
		ALBEDO = taken_color;
	}
	if (circle_width > width) {
		ALBEDO = outln_color;
	}
	for (int i = 0; i < segment_count; i++) {
		float ang = start_angle + segment_angle * float(i);
		float gap = half_gap;
		if (i == 0) {
			gap *= 2.0;
		}
		float diff_start = abs(theta - (ang + gap));
		float diff_end = abs(theta - (ang + segment_angle - half_gap));
		if (diff_start < outline_segment_angle || diff_end < outline_segment_angle) {
			ALBEDO = outln_color;
		}
	}
}
