shader_type spatial;
// Distant city towers: walls with a grid of windows worked out from the
// world position (no textures). Each tower's instance colour sets its wall
// tint; some windows are lit, some reflect the sky, floors and columns vary.
render_mode blend_mix;

uniform float floor_h = 3.6;
uniform float bay_w = 3.0;

varying vec3 wpos;
varying vec3 wnrm;

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wnrm = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

void fragment() {
	vec3 wall = COLOR.rgb;
	if (wnrm.y > 0.5) {
		ALBEDO = wall * 0.6;
		ROUGHNESS = 0.9;
	} else {
		float u = abs(wnrm.x) > 0.5 ? wpos.z : wpos.x;
		vec2 cell = vec2(floor(u / bay_w), floor(wpos.y / floor_h));
		vec2 f = vec2(fract(u / bay_w), fract(wpos.y / floor_h));
		float win = step(0.18, f.x) * step(f.x, 0.82) * step(0.25, f.y) * step(f.y, 0.85);
		float h = hash(cell + floor(wpos.xz * 0.01));
		vec3 glass = mix(vec3(0.05, 0.08, 0.12), vec3(0.22, 0.3, 0.4), h);    // dark glass with some sky in it
		ALBEDO = mix(wall, glass, win);
		ROUGHNESS = mix(0.85, 0.15, win);
		METALLIC = win * 0.4;
		EMISSION = win * step(0.93, h) * vec3(1.0, 0.85, 0.6) * 0.6;          // a few lit windows
	}
}
