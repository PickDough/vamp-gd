shader_type particles;

// Rocket exhaust: puffs leave the emitter's +Z in a cone, slow down by drag, drift up by rise, spin, grow and cool
// from fire to smoke. Drawn by rpg_smoke.gdshader, which reads:
//   COLOR.rgb   fire_color cooling to smoke_color
//   COLOR.a     presence: 0 -> 1 over fade_in_end, back to 0 from fade_out_start (the draw shader burns the puff
//               away with it instead of making it transparent)
//   CUSTOM.x    spin angle in radians
//   CUSTOM.y    age, 0 at birth to 1 at death
//   CUSTOM.z    heat, 1 while fire, 0 once cooled (drives the glow)
//   CUSTOM.w    the puff's random size factor

const uint SPIN_SEED_OFFSET = 1000u;

group_uniforms emission;
uniform float exhaust_speed : hint_range(0.0, 20.0) = 2.0;
uniform float spread : hint_range(0.0, 5.0) = 0.6;
uniform float spin_speed_max : hint_range(0.0, 10.0) = 2.0;

group_uniforms color;
uniform vec3 fire_color : source_color = vec3(1.0, 0.55, 0.15);
uniform vec3 smoke_color : source_color = vec3(0.5, 0.5, 0.5);
uniform float fire_end : hint_range(0.0, 1.0) = 0.35;

group_uniforms life;
uniform float fade_in_end : hint_range(0.0, 1.0) = 0.08;
uniform float fade_out_start : hint_range(0.0, 1.0) = 0.4;

group_uniforms size;
uniform float scale_start : hint_range(0.0, 5.0) = 0.5;
uniform float scale_end : hint_range(0.0, 10.0) = 2.0;
uniform float scale_random_min : hint_range(0.0, 2.0) = 0.7;
uniform float scale_random_max : hint_range(0.0, 2.0) = 1.3;

group_uniforms motion;
uniform float drag : hint_range(0.0, 10.0) = 2.0;
uniform float rise : hint_range(0.0, 10.0) = 0.5;
group_uniforms;

uint hash(uint x) {
	x = ((x >> 16u) ^ x) * 73244475u;
	x = ((x >> 16u) ^ x) * 73244475u;
	x = (x >> 16u) ^ x;
	return x;
}

float rand(inout uint seed) {
	seed = hash(seed);
	return float(seed) / 4294967295.0;
}

float random_range(float from, float to, inout uint seed) {
	return mix(from, to, rand(seed));
}

mat4 with_uniform_scale(mat4 transform, float scale) {
	mat4 scaled = mat4(scale);
	scaled[3] = transform[3];
	return scaled;
}

void start() {
	uint seed = NUMBER + RANDOM_SEED;
	vec3 local_velocity = vec3(random_range(-spread, spread, seed), random_range(-spread, spread, seed), exhaust_speed);

	TRANSFORM = EMISSION_TRANSFORM;
	VELOCITY = mat3(EMISSION_TRANSFORM) * local_velocity;
	COLOR = vec4(fire_color, 0.0);
	CUSTOM = vec4(random_range(0.0, TAU, seed), 0.0, 1.0, random_range(scale_random_min, scale_random_max, seed));
}

void process() {
	// regenerated every frame instead of stored: the same seed always hashes to the same speed
	uint spin_seed = NUMBER + RANDOM_SEED + SPIN_SEED_OFFSET;
	float spin_speed = random_range(-spin_speed_max, spin_speed_max, spin_seed);

	CUSTOM.y += DELTA / LIFETIME;
	float age = CUSTOM.y;
	float cooled = smoothstep(0.0, fire_end, age);

	CUSTOM.x += spin_speed * DELTA;
	CUSTOM.z = 1.0 - cooled;
	COLOR.rgb = mix(fire_color, smoke_color, cooled);
	COLOR.a = smoothstep(0.0, fade_in_end, age) * (1.0 - smoothstep(fade_out_start, 1.0, age));

	TRANSFORM = with_uniform_scale(TRANSFORM, mix(scale_start, scale_end, age) * CUSTOM.w);

	VELOCITY *= 1.0 - drag * DELTA;
	VELOCITY.y += rise * DELTA;
}
