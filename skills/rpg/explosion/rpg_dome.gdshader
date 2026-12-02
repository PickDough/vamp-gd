shader_type spatial;
render_mode unshaded, cull_back, depth_draw_never, shadows_disabled;

// Near-transparent bubble on a unit SphereMesh that RpgExplosion scales every frame to 2 * min(elapsed * spread_speed,
// world_radius), so it grows with the shock wave ring and stops at the explosion's reach. RpgExplosion sets the instance
// uniforms on its MeshInstance3D every frame.

instance uniform float elapsed = 0.0;
instance uniform float spread_speed = 5.0;
instance uniform float world_radius = 3.0;

uniform vec3 dome_color : source_color = vec3(1.0, 0.85, 0.6);
uniform float center_opacity : hint_range(0.0, 1.0) = 0.04;
uniform float rim_opacity : hint_range(0.0, 1.0) = 0.45;
uniform float rim_power : hint_range(0.5, 8.0) = 3.0;
uniform float fade_start : hint_range(0.0, 1.0) = 0.6;

void fragment() {
	// 1. Facing: dot of NORMAL and VIEW. Both are in view space and point out of the surface / towards the camera,
	//    so it's 1 where the sphere faces you (its middle) and 0 at its outline. clamp it to 0..1.
	float facing = clamp(dot(NORMAL, VIEW), 0.0, 1.0);
	// 2. Rim: 1.0 minus step 1. Now the outline is 1 and the middle is 0.
	float rim = 1.0 - facing;
	float softness = max(fwidth(rim), 0.03);
	// 3. Sharpen: pow of step 2 by rim_power. Higher power = only a thin band near the outline stays bright.
	float sharpen = pow(rim, rim_power);
	// 4. Opacity: mix from center_opacity to rim_opacity, using step 3 as the amount.
	float opacity = mix(center_opacity, rim_opacity, sharpen);
	// 5. ALBEDO = dome_color, ALPHA = step 4.
	//    Check (editor preview, or the Cursor preview on the sphere mesh): a see-through bubble with a brighter edge.
	//    The script grows it; the lower half is hidden by the ground, so in game it reads as a dome.
	ALBEDO = dome_color;
	ALPHA = opacity;
	// 6. Fade: elapsed * spread_speed / world_radius = how far it has travelled (0 start, 1 full reach).
	//    smoothstep from fade_start to 1.0 on it, then 1.0 minus it. Multiply ALPHA by that,
	//    so the dome is gone when it reaches the explosion's reach, same as the ring.
	float fade = elapsed * spread_speed / world_radius;
	float fade_mask = 1.0 - smoothstep(fade_start, 1.0, fade);
	ALPHA *= fade_mask;
	// 7. Optional, toon look: instead of the soft pow curve, cut step 2 at a threshold so the rim is a crisp band.
	//    Same trick as the ring edge: smoothstep around the threshold, softness = max(fwidth(step 2), a small number).
	//    Then 1.0 = rim band (rim_opacity), 0.0 = inside (center_opacity).
}
