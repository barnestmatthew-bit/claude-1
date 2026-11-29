shader_type spatial;
// Concrete barrier blocks, weathered in the shader (no extra textures):
// paint bands from vertex colours, concrete texture, grime at the foot,
// black tyre scuffs where cars have rubbed along, and rain streaks from the top.
render_mode blend_mix, cull_disabled;

uniform sampler2D albedo_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D noise_tex : filter_linear_mipmap, repeat_enable;   // generated at load

varying vec3 wpos;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float u = wpos.x + wpos.z;
	vec3 vc = COLOR.rgb;
#if CURRENT_RENDERER != RENDERER_COMPATIBILITY
	vc = pow(vc, vec3(1.8));   // match how the phone/web renderer reads vertex colours
#endif
	vec3 tex = texture(albedo_tex, vec2(u, wpos.y) * 0.35).rgb;
	vec3 col = vc * mix(vec3(1.0), tex, 0.6);
	float h = wpos.y;
	col *= mix(0.6, 1.0, smoothstep(0.0, 0.25, h));                         // grime at the foot
	float n = texture(noise_tex, vec2(u * 0.08, 0.5)).r;
	float scuff = smoothstep(0.62, 0.78, n) * (1.0 - smoothstep(0.15, 0.7, abs(h - 0.45) * 2.0));
	col = mix(col, vec3(0.04), scuff * 0.75);                               // tyre rubber
	float streak = texture(noise_tex, vec2(u * 0.9, h * 0.08)).r;
	col *= 1.0 - smoothstep(0.6, 0.85, streak) * 0.25 * smoothstep(0.2, 1.3, h);
	ALBEDO = col;
	ROUGHNESS = 0.9 - scuff * 0.3;
	SPECULAR = 0.12;
}
