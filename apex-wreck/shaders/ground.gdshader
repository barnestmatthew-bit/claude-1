shader_type spatial;
// Road, run-off and quay surfaces with detail that costs no download:
//  · the surface texture is sampled at two scales (one rotated) and blended
//    by a noise mask, so it never visibly repeats;
//  · large soft patches (lighter/darker, slightly shinier "wet" areas, oil
//    and rubber stains) come from noise textures generated when the game
//    loads, not from files;
//  · paint (curbs, lines) comes from vertex colours.
render_mode blend_mix, cull_disabled;

uniform sampler2D albedo_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D normal_tex : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D macro_noise : filter_linear_mipmap, repeat_enable;   // generated at load
uniform sampler2D stain_noise : filter_linear_mipmap, repeat_enable;   // generated at load
uniform vec3 tint : source_color = vec3(1.0);
uniform float tile = 0.25;          // texture repeats per metre
uniform float macro_scale = 0.012;  // patches per metre
uniform float macro_strength = 0.22;
uniform float stain_strength = 0.22;
uniform float roughness_base = 0.85;
uniform float normal_strength = 0.6;
uniform bool use_vertex_colour = true;
uniform float specular = 0.15;

varying vec3 wpos;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec2 p = wpos.xz;
	vec2 uv1 = p * tile;
	vec2 uv2 = mat2(vec2(0.8, -0.6), vec2(0.6, 0.8)) * p * tile * 0.43 + vec2(0.37, 0.71);
	float m = texture(macro_noise, p * macro_scale).r;
	float blend = smoothstep(0.35, 0.65, texture(macro_noise, p * macro_scale * 2.7 + 0.5).r);
	vec3 a = mix(texture(albedo_tex, uv1).rgb, texture(albedo_tex, uv2).rgb, blend);
	vec3 n = mix(texture(normal_tex, uv1).rgb, texture(normal_tex, uv2).rgb, blend);
	// Big soft variation, then darker stains (oil, rubber, damp).
	float vary = 1.0 + (m - 0.5) * 2.0 * macro_strength;
	float stain = smoothstep(0.62, 0.8, texture(stain_noise, p * macro_scale * 4.0).r);
	vec3 base = a * tint * vary;
	if (use_vertex_colour) {
		vec3 vc = COLOR.rgb;
#if CURRENT_RENDERER != RENDERER_COMPATIBILITY
		vc = pow(vc, vec3(1.8));   // the phone/web renderer reads vertex colours as sRGB; match it here
#endif
		base *= vc;
	}
	base *= 1.0 - stain * stain_strength;
	ALBEDO = base;
	ROUGHNESS = clamp(roughness_base - stain * 0.35 - (1.0 - m) * 0.1, 0.25, 1.0);
	SPECULAR = specular;   // concrete and asphalt are barely shiny: no white glare toward the sun
	NORMAL_MAP = n;
	NORMAL_MAP_DEPTH = normal_strength;
}
