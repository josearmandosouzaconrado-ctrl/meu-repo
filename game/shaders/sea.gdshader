shader_type canvas_item;

// Open sea of the global map: smooth depth bands from a distance-to-land field
// (sampled per world pixel so contours stay crisp), plus animated wave glints.
uniform sampler2D dist_tex : filter_linear;
uniform vec2 world_size = vec2(4096.0, 3584.0);
uniform vec4 c_shallow : source_color = vec4(0.290, 0.627, 0.847, 1.0);
uniform vec4 c_mid : source_color = vec4(0.200, 0.502, 0.761, 1.0);
uniform vec4 c_deep : source_color = vec4(0.165, 0.408, 0.671, 1.0);
uniform vec4 c_abyss : source_color = vec4(0.137, 0.353, 0.596, 1.0);
uniform vec4 c_line : source_color = vec4(0.424, 0.722, 0.902, 1.0);

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void fragment() {
	vec2 px = floor(UV * world_size) + 0.5;
	float d = texture(dist_tex, px / world_size).r * 12.0;
	vec3 col = c_abyss.rgb;
	if (d < 6.0) col = c_deep.rgb;
	if (d < 3.2) col = c_mid.rgb;
	if (d < 1.4) col = c_shallow.rgb;
	if (d > 1.25 && d < 1.42) col = c_line.rgb;
	float row = floor(px.y / 3.0);
	float wave = sin(px.x * 0.09 + TIME * 1.1 + row * 1.9) * sin(px.x * 0.027 - TIME * 0.45 + row * 0.7);
	float seg = step(0.5, hash(vec2(floor((px.x + TIME * 5.0) / 6.0), row)));
	col += step(0.9, wave) * seg * 0.10;
	col += step(0.9975, hash(px + vec2(floor(TIME * 2.0), 0.0))) * 0.25;
	COLOR = vec4(col, 1.0);
}
