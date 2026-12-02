shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled;

// Ground ring of the explosion's shock wave, drawn on a flat 1x1 PlaneMesh that RpgExplosion scales to
// 2 * world_radius. The ring should sit at elapsed * spread_speed world units from the centre, so it reaches each
// enemy exactly when RpgRocket's delayed knockback (time_offset = distance / explosion_spread_speed) does, and be
// thinned to nothing by world_radius, so its last visible size is the explosion's real reach. RpgExplosion sets the
// instance uniforms on its MeshInstance3D every frame.

instance uniform float elapsed = 0.0;
instance uniform float spread_speed = 5.0;
instance uniform float world_radius = 3.0;

group_uniforms ring;
uniform vec3 ring_color : source_color = vec3(1.0, 0.9, 0.7);
uniform float ring_width : hint_range(0.0, 2.0) = 0.35;
uniform float edge_softness : hint_range(0.0, 0.2) = 0.02;
uniform float fade_start : hint_range(0.0, 1.0) = 0.6;

group_uniforms noise;
uniform sampler2D noise_texture : hint_default_white, filter_linear_mipmap, repeat_enable;
uniform float noise_scale : hint_range(0.1, 4.0) = 1.0;
uniform float noise_strength : hint_range(0.0, 1.0) = 0.2;
group_uniforms;

void fragment() {
	vec2 center = (UV - 0.5) * vec2(1.0, -1.0) * 2.0;
	float dist = length(center) * world_radius;

	float n = (texture(noise_texture, UV * noise_scale).x - 0.5) * noise_strength; 

	float ring_radius = elapsed * spread_speed;
	
	float distance_to_ring = abs(dist + n - (ring_radius));

	float fade = ring_radius / world_radius;
	float fade_mask = 1.0 - smoothstep(fade_start, 1.0, fade);

	float softness = max(fwidth(distance_to_ring), edge_softness);
	float band = 1.0-smoothstep(ring_width * 0.5 * fade_mask - softness, ring_width * 0.5 * fade_mask + softness, distance_to_ring);

	ALBEDO = ring_color;
	ALPHA = band * fade_mask;
}
