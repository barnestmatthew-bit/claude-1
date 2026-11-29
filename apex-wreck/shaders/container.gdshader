shader_type spatial;
// Shipping containers: instance colour, corrugated ribs, and weathering made
// in the shader (no extra textures): grime toward the bottom, rust streaks
// running down from the roof, faded paint on top, per-container variation.
render_mode blend_mix;

uniform sampler2D rib_normal : hint_normal, filter_linear_mipmap, repeat_enable;
uniform sampler2D streak_noise : filter_linear_mipmap, repeat_enable;   // generated at load
uniform float rib_scale = 1.6;

varying vec3 wpos;
varying vec3 lpos;
varying vec3 wnrm;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	lpos = VERTEX;
	wnrm = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

void fragment() {
	vec3 col = COLOR.rgb;
	float h = clamp(lpos.y / 2.6, 0.0, 1.0);
	// Rust / dirt streaks: stretched noise, stronger near the top edge.
	vec2 sp = vec2(wpos.x + wpos.z, wpos.y * 0.15) * vec2(0.9, 1.0);
	float streak = texture(streak_noise, sp * 0.35).r;
	streak = smoothstep(0.55, 0.85, streak) * (0.35 + 0.65 * h);
	vec3 rust = vec3(0.36, 0.2, 0.12);
	col = mix(col, rust, streak * 0.45);
	col *= mix(0.62, 1.0, smoothstep(0.0, 0.45, h));         // grime at the bottom
	if (wnrm.y > 0.5) {
		col = mix(col, vec3(0.55), 0.3);                      // sun-faded roofs
	}
	ALBEDO = col;
	ROUGHNESS = 0.55 + streak * 0.35;
	METALLIC = 0.3 * (1.0 - streak);
	// Ribs on the walls (world-space, picked by which way the face points).
	vec2 ruv = abs(wnrm.x) > 0.5 ? wpos.zy : wpos.xy;
	NORMAL_MAP = texture(rib_normal, ruv * rib_scale).rgb;
	NORMAL_MAP_DEPTH = wnrm.y > 0.5 ? 0.0 : 1.0;
}
