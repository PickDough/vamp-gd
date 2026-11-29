shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled;

// Cartoon smoke puff for rpg_rocket.gdshader's particles, matching the game's toon look: a solid lumpy ball with a
// crisp but antialiased edge (blended over edge_softness, at least a pixel), two-tone lit like toon_light.gdshaderinc,
// with a thin outline band just inside its edge. Puffs blend, so the emitter draws them in view-depth order.
//
// A cone (1 at the centre, 0 at the quad's edge) bumped by noise is cut at `cutoff`, so the silhouette is lumpy while
// the inside stays solid; keep cutoff >= noise_strength / 2 or the biggest bumps reach the quad's border and get
// clipped straight. As the particle's COLOR.a (its presence) falls, the cut rises past the top of the cone and the
// puff breaks into islands before it disappears. Hot puffs (heat) glow and skip the shading and the outline.

group_uniforms shape;
uniform sampler2D noise_texture : hint_default_white, filter_linear_mipmap, repeat_enable;
uniform float noise_scale : hint_range(0.1, 4.0) = 0.5;
uniform float noise_strength : hint_range(0.0, 1.0) = 0.3;
uniform float noise_scroll : hint_range(0.0, 2.0) = 0.3;
uniform float cutoff : hint_range(0.0, 1.0) = 0.35;
uniform float edge_softness : hint_range(0.0, 0.2) = 0.03;

group_uniforms light;
uniform vec3 light_color : source_color = vec3(1.0, 0.97, 0.92);
uniform vec3 shadow_color : source_color = vec3(0.35, 0.33, 0.42);
uniform vec3 light_direction = vec3(-0.4, 0.8, 0.45);
uniform float toon_softness : hint_range(0.0, 0.5) = 0.04;

group_uniforms outline;
uniform vec3 outline_color : source_color = vec3(0.85, 0.42, 0.18);
uniform float outline_width : hint_range(0.0, 0.3) = 0.03;

group_uniforms glow;
uniform float fire_glow : hint_range(0.0, 16.0) = 4.0;
group_uniforms;

varying float age;
varying float heat;
varying mat2 spin_rotation;

// Particle billboard, same as StandardMaterial3D's "Particle Billboard" + "Keep Scale": face the camera, spin by
// INSTANCE_CUSTOM.x, keep the particle's scale.
void vertex() {
	float spin = INSTANCE_CUSTOM.x;
	spin_rotation = mat2(vec2(cos(spin), -sin(spin)), vec2(sin(spin), cos(spin)));

	mat4 facing_camera = mat4(
		normalize(INV_VIEW_MATRIX[0]),
		normalize(INV_VIEW_MATRIX[1]),
		normalize(INV_VIEW_MATRIX[2]),
		MODEL_MATRIX[3]
	);
	mat4 spun = mat4(
		vec4(spin_rotation[0], 0.0, 0.0),
		vec4(spin_rotation[1], 0.0, 0.0),
		vec4(0.0, 0.0, 1.0, 0.0),
		vec4(0.0, 0.0, 0.0, 1.0)
	);
	mat4 scaled = mat4(
		vec4(length(MODEL_MATRIX[0].xyz), 0.0, 0.0, 0.0),
		vec4(0.0, length(MODEL_MATRIX[1].xyz), 0.0, 0.0),
		vec4(0.0, 0.0, length(MODEL_MATRIX[2].xyz), 0.0),
		vec4(0.0, 0.0, 0.0, 1.0)
	);
	MODELVIEW_MATRIX = VIEW_MATRIX * facing_camera * spun * scaled;
	MODELVIEW_NORMAL_MATRIX = mat3(MODELVIEW_MATRIX);

	age = INSTANCE_CUSTOM.y;
	heat = INSTANCE_CUSTOM.z;
}

void fragment() {
	// -1..1 across the quad, y up; the spin turns it into screen-aligned coordinates for the lighting
	vec2 centered = vec2(UV.x - 0.5, 0.5 - UV.y) * 2.0;
	vec2 upright = spin_rotation * centered;

	float n = texture(noise_texture, UV * noise_scale + age * noise_scroll).r;
	float shape = 1.0 - length(centered) + (n - 0.5) * noise_strength;
	float fully_burnt = 1.0 + 0.5 * noise_strength;
	float threshold = mix(fully_burnt, cutoff, COLOR.a);

	vec2 on_ball = upright / (1.0 - cutoff);
	vec3 normal = vec3(on_ball, sqrt(max(0.0, 1.0 - dot(on_ball, on_ball))));
	float lit = smoothstep(0.0, toon_softness, dot(normal, normalize(light_direction)));
	vec3 shade = mix(mix(shadow_color, light_color, lit), vec3(1.0), heat);

	// at least one pixel of blend so the cut is antialiased at any distance
	float blend = max(fwidth(shape), edge_softness);
	float outline_edge = threshold + outline_width;
	float outline = (1.0 - smoothstep(outline_edge - blend, outline_edge + blend, shape)) * (1.0 - heat);
	vec3 color = COLOR.rgb * shade * (1.0 + heat * fire_glow);

	ALBEDO = mix(color, outline_color, outline);
	ALPHA = smoothstep(threshold - blend, threshold + blend, shape);
}
