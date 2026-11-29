shader_type canvas_item;
// The "lens" over each player's view: makes a lower-resolution 3D render read
// closer to HD for very little cost.
//  · Contrast-adaptive sharpening (after AMD FidelityFX CAS): sharpens more
//    where the image is soft and less on edges that are already strong, so it
//    adds crispness without heavy halos. Sampled at the 3D render's own pixel
//    size (it's drawn upscaled), so it undoes the upscale blur.
//  · Grading: a little saturation and vibrance (boosts dull colours more than
//    bright ones), a contrast bump, and a very soft vignette.

uniform float sharpness : hint_range(0.0, 1.0) = 0.6;
uniform float render_scale = 1.0;      // 3D resolution / screen resolution
uniform float saturation = 1.08;
uniform float vibrance = 0.18;
uniform float contrast = 1.07;
uniform float vignette = 0.18;

vec3 grade(vec3 c, vec2 uv) {
	float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
	c = mix(vec3(l), c, saturation);
	float mx = max(c.r, max(c.g, c.b));
	float mn = min(c.r, min(c.g, c.b));
	float sat = mx - mn;
	c = mix(vec3(l), c, 1.0 + vibrance * (1.0 - sat));
	c = (c - 0.5) * contrast + 0.5;
	vec2 d = uv - 0.5;
	c *= 1.0 - vignette * smoothstep(0.25, 0.75, dot(d, d) * 2.0);
	return clamp(c, 0.0, 1.0);
}

void fragment() {
	vec2 px = TEXTURE_PIXEL_SIZE / max(render_scale, 0.25);
	vec3 c = texture(TEXTURE, UV).rgb;
	vec3 a = texture(TEXTURE, UV + vec2(0.0, -px.y)).rgb;
	vec3 b = texture(TEXTURE, UV + vec2(-px.x, 0.0)).rgb;
	vec3 d = texture(TEXTURE, UV + vec2(px.x, 0.0)).rgb;
	vec3 e = texture(TEXTURE, UV + vec2(0.0, px.y)).rgb;
	vec3 mn = min(c, min(min(a, b), min(d, e)));
	vec3 mx = max(c, max(max(a, b), max(d, e)));
	vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0));
	vec3 w = -amp / mix(8.0, 5.0, sharpness);
	vec3 sharp = (c + (a + b + d + e) * w) / (1.0 + 4.0 * w);
	COLOR = vec4(grade(clamp(sharp, 0.0, 1.0), UV), 1.0);
}
