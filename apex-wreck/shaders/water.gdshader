shader_type spatial;
// Harbour water: deep blue-green, small moving ripples from layered waves,
// glossy so it reflects the sky; works on the Mobile renderer.
render_mode specular_schlick_ggx;

uniform vec3 deep_colour : source_color = vec3(0.025, 0.13, 0.2);
uniform vec3 shallow_colour : source_color = vec3(0.06, 0.3, 0.36);
uniform float ripple = 0.12;

varying vec3 world_pos;

void vertex() {
	world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

vec2 wave(vec2 p, vec2 dir, float freq, float speed, float amp) {
	float ph = dot(p, dir) * freq + TIME * speed;
	return dir * cos(ph) * amp * freq;
}

void fragment() {
	vec2 p = world_pos.xz;
	vec2 g = wave(p, normalize(vec2(1.0, 0.3)), 0.35, 1.3, 1.0)
		+ wave(p, normalize(vec2(-0.4, 1.0)), 0.6, 1.9, 0.6)
		+ wave(p, normalize(vec2(0.8, -0.9)), 1.4, 2.7, 0.25)
		+ wave(p, normalize(vec2(-1.0, -0.2)), 3.1, 3.6, 0.1);
	vec3 n_world = normalize(vec3(-g.x * ripple, 1.0, -g.y * ripple));
	NORMAL = normalize((VIEW_MATRIX * vec4(n_world, 0.0)).xyz);
	float fres = pow(1.0 - clamp(dot(NORMAL, VIEW), 0.0, 1.0), 3.0);
	ALBEDO = mix(deep_colour, shallow_colour, fres * 0.6);
	ROUGHNESS = 0.03;
	METALLIC = 0.0;
	SPECULAR = 0.7;
}
