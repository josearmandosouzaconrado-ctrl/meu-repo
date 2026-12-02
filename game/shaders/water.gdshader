shader_type canvas_item;
render_mode blend_add, unshaded;

// Animated pixel ripples + sparkles for the canal (drawn additively on the glow layer).
uniform vec4 tint : source_color = vec4(0.45, 0.65, 1.0, 1.0);
uniform float strength = 0.55;

varying vec2 wpos;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 0.0, 1.0)).xy;
}

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void fragment() {
	vec2 p = floor(wpos);
	float row = floor(p.y / 2.0);
	float wave = sin(p.x * 0.11 + TIME * 1.4 + row * 1.7) * sin(p.x * 0.031 - TIME * 0.6 + row * 0.9);
	float seg = step(0.45, hash(vec2(floor((p.x + TIME * 6.0) / 5.0), row)));
	float line = step(0.86, wave) * seg;
	float sparkle = step(0.9965, hash(p + vec2(floor(TIME * 2.5), 0.0)));
	float a = (line * 0.55 + sparkle) * strength;
	COLOR = vec4(tint.rgb * a, 1.0);
}
