extends Node2D
## Village root: night lighting, flickering lanterns with bloom halos, festival
## lantern strings, fireflies, canal shimmer, fireworks and sky lanterns.

const NIGHT := Color(0.38, 0.42, 0.70)
const FESTIVAL_NIGHT := Color(0.50, 0.46, 0.74)

@export var map_size := Vector2(1600, 1280)

@onready var night: CanvasModulate = $Night
@onready var glow: CanvasLayer = $Glow
@onready var world: Node2D = $World
@onready var overhead: Node2D = $Overhead

var _flick: Array = []
var _flies: Array = []
var _sky: Array = []
var _t := 0.0
var _festival := false
var _fw_t := 2.0
var _flash := 0.0
var _flash_col := Color.WHITE
var _base_col := NIGHT
var _add_mat: CanvasItemMaterial
var _glow_tex: Texture2D
var _glow_small: Texture2D


func _ready() -> void:
	add_to_group("village")
	_add_mat = CanvasItemMaterial.new()
	_add_mat.blend_mode = CanvasItemMaterial.BLEND_MODE_ADD
	_glow_tex = load("res://assets/fx/glow.png")
	_glow_small = load("res://assets/fx/glow_small.png")
	_base_col = FESTIVAL_NIGHT if Game.stage == Game.Stage.FESTIVAL else NIGHT
	night.color = _base_col
	night.visible = true
	for l in get_tree().get_nodes_in_group("flicker_light"):
		if not (l is PointLight2D) or not is_ancestor_of(l) or not l.enabled:
			continue
		var kind: String = l.get_meta("kind", "window")
		var halo: Sprite2D = null
		if kind == "lantern":
			halo = _make_halo(l.global_position, 0.75, l.color, 0.42)
		elif kind == "door":
			halo = _make_halo(l.global_position, 0.9, l.color, 0.16)
		elif kind == "sign":
			halo = _make_halo(l.global_position, 0.6, l.color, 0.18)
		_flick.append({"l": l, "e": l.energy, "p": randf() * TAU, "s": randf_range(5.0, 9.0), "h": halo,
				"ha": halo.modulate.a if halo else 0.0, "k": kind})
	_build_strings()
	_build_fireflies()
	_build_water()
	if Game.stage == Game.Stage.FESTIVAL:
		start_festival(false)


func _make_halo(pos: Vector2, scale_f: float, col: Color, alpha: float) -> Sprite2D:
	var s := Sprite2D.new()
	s.texture = _glow_tex
	s.material = _add_mat
	s.global_position = pos
	s.scale = Vector2(scale_f, scale_f)
	s.modulate = Color(col.r, col.g * 0.95, col.b * 0.85, alpha)
	glow.add_child(s)
	return s


func add_halo(light: PointLight2D, scale_f := 1.0) -> void:
	var h := _make_halo(light.global_position, 0.8 * scale_f, light.color, 0.5)
	_flick.append({"l": light, "e": light.energy, "p": randf() * TAU, "s": 7.0, "h": h, "ha": 0.5, "k": "lantern"})


# ------------------------------------------------------------------ decorations
func _build_strings() -> void:
	var top_l := Vector2(786, 368)
	var top_r := Vector2(814, 368)
	var ends := [[top_l, Vector2(606, 318)], [top_r, Vector2(994, 318)], [top_l, Vector2(598, 548)], [top_r, Vector2(1002, 548)],
			[Vector2(612, 552), Vector2(752, 586)], [Vector2(848, 586), Vector2(988, 552)]]
	var cols := ["rd", "au", "rd", "wh", "rd", "au"]
	var i := 0
	for e in ends:
		var a: Vector2 = e[0]
		var b: Vector2 = e[1]
		var line := Line2D.new()
		line.width = 1.0
		line.default_color = Color(0.1, 0.07, 0.08)
		var sag := 18.0
		var n := 16
		for k in n + 1:
			var t := float(k) / n
			line.add_point(a.lerp(b, t) + Vector2(0, sag * 4.0 * t * (1.0 - t)))
		overhead.add_child(line)
		var count := int(a.distance_to(b) / 26.0)
		for k in range(1, count):
			var t := float(k) / count
			var p := a.lerp(b, t) + Vector2(0, sag * 4.0 * t * (1.0 - t))
			var c: String = cols[(i + k) % cols.size()]
			var sp := Sprite2D.new()
			sp.texture = load("res://assets/fx/small_lantern_%s.png" % c)
			sp.position = p + Vector2(0, 6)
			overhead.add_child(sp)
			var hcol := Color(1.0, 0.55, 0.3) if c == "rd" else Color(1.0, 0.8, 0.45)
			var h := Sprite2D.new()
			h.texture = _glow_small
			h.material = _add_mat
			h.global_position = sp.global_position
			h.modulate = Color(hcol.r, hcol.g, hcol.b, 0.55)
			glow.add_child(h)
			_flick.append({"l": null, "e": 0.0, "p": randf() * TAU, "s": randf_range(4.0, 7.0), "h": h, "ha": 0.55, "k": "string"})
		i += 1


func _build_fireflies() -> void:
	var zones := [Rect2(100, 150, 200, 180), Rect2(50, 790, 150, 360), Rect2(560, 150, 480, 150), Rect2(0, 640, 1600, 60),
			Rect2(1100, 820, 400, 100), Rect2(1350, 460, 200, 90), Rect2(250, 1080, 1100, 140)]
	var counts := [10, 12, 10, 14, 6, 5, 10]
	for zi in zones.size():
		var z: Rect2 = zones[zi]
		for k in counts[zi]:
			var s := Sprite2D.new()
			s.texture = _glow_small
			s.material = _add_mat
			s.scale = Vector2(0.35, 0.35)
			var dot := Sprite2D.new()
			dot.texture = load("res://assets/fx/spark.png")
			dot.material = _add_mat
			dot.scale = Vector2(0.67, 0.67)
			s.add_child(dot)
			var base := Vector2(z.position.x + randf() * z.size.x, z.position.y + randf() * z.size.y)
			s.position = base
			glow.add_child(s)
			_flies.append({"s": s, "b": base, "p": randf() * TAU, "q": randf() * TAU, "f": randf_range(0.2, 0.5),
					"r": randf_range(8.0, 22.0), "c": Color(0.8, 1.0, 0.55) if randf() < 0.7 else Color(1.0, 0.9, 0.5)})


func _build_water() -> void:
	var lvl_canal := [700, 760]
	var shader: Shader = load("res://shaders/water.gdshader")
	var bridges := [[296, 340], [760, 840], [1240, 1284]]
	var xs := [0]
	for b in bridges:
		xs.append(b[0])
		xs.append(b[1])
	xs.append(int(map_size.x))
	for i in range(0, xs.size(), 2):
		var r := ColorRect.new()
		r.position = Vector2(xs[i], lvl_canal[0] + 9)
		r.size = Vector2(xs[i + 1] - xs[i], lvl_canal[1] - lvl_canal[0] - 10)
		r.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var m := ShaderMaterial.new()
		m.shader = shader
		r.material = m
		glow.add_child(r)


# ------------------------------------------------------------------ festival
func start_festival(animated: bool) -> void:
	_festival = true
	_base_col = FESTIVAL_NIGHT
	if animated:
		var tw := create_tween()
		tw.tween_property(night, "color", FESTIVAL_NIGHT, 3.0)
		for i in 26:
			get_tree().create_timer(i * 0.22).timeout.connect(_spawn_sky_lantern.bind(true))
		_fw_t = 1.5
	else:
		night.color = FESTIVAL_NIGHT
		for i in 18:
			_spawn_sky_lantern(false)


func _spawn_sky_lantern(from_plaza: bool) -> void:
	var s := Sprite2D.new()
	s.texture = load("res://assets/fx/sky_lantern.png")
	var h := Sprite2D.new()
	h.texture = _glow_small
	h.material = _add_mat
	h.modulate = Color(1.0, 0.65, 0.3, 0.7)
	s.add_child(h)
	var start := Vector2(randf_range(640, 960), randf_range(400, 520)) if from_plaza else Vector2(randf_range(0, map_size.x), randf_range(0, map_size.y))
	s.position = start
	glow.add_child(s)
	_sky.append({"s": s, "v": randf_range(9.0, 16.0), "p": randf() * TAU, "x": start.x, "life": randf_range(40.0, 70.0)})


func spawn_firework(pos := Vector2.INF) -> void:
	var cam := get_viewport().get_camera_2d()
	var center := cam.get_screen_center_position() if cam else map_size / 2.0
	if pos == Vector2.INF:
		pos = center + Vector2(randf_range(-260, 260), randf_range(-150, -50))
	var palette := [Color(1.0, 0.45, 0.35), Color(1.0, 0.85, 0.4), Color(0.55, 0.85, 1.0), Color(0.9, 0.55, 1.0), Color(0.6, 1.0, 0.6), Color(1.0, 0.65, 0.85)]
	var c1: Color = palette[randi() % palette.size()]
	var c2: Color = palette[randi() % palette.size()]
	# rocket
	var rocket := Sprite2D.new()
	rocket.texture = load("res://assets/fx/spark.png")
	rocket.material = _add_mat
	rocket.position = pos + Vector2(randf_range(-20, 20), 140)
	glow.add_child(rocket)
	var trail := CPUParticles2D.new()
	trail.amount = 16
	trail.lifetime = 0.4
	trail.texture = rocket.texture
	trail.gravity = Vector2(0, 30)
	trail.initial_velocity_max = 8.0
	trail.color = Color(1, 0.8, 0.5, 0.7)
	trail.local_coords = false
	rocket.add_child(trail)
	Audio.play_sfx("whistle", -10.0, randf_range(0.9, 1.15))
	var tw := rocket.create_tween()
	tw.tween_property(rocket, "position", pos, 0.75).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_QUAD)
	tw.tween_callback(func():
		_burst(pos, c1, 70, 70.0)
		_burst(pos, c2, 36, 38.0)
		_flash = 1.0
		_flash_col = c1
		Audio.play_sfx("boom", -4.0, randf_range(0.85, 1.1))
		rocket.queue_free())


func _burst(pos: Vector2, col: Color, amount: int, speed: float) -> void:
	var b := CPUParticles2D.new()
	b.position = pos
	b.one_shot = true
	b.explosiveness = 1.0
	b.amount = amount
	b.lifetime = 1.7
	b.texture = load("res://assets/fx/spark.png")
	b.material = _add_mat
	b.spread = 180.0
	b.initial_velocity_min = speed * 0.75
	b.initial_velocity_max = speed
	b.damping_min = 25.0
	b.damping_max = 40.0
	b.gravity = Vector2(0, 22)
	var g := Gradient.new()
	g.offsets = PackedFloat32Array([0.0, 0.12, 0.7, 1.0])
	g.colors = PackedColorArray([Color(1, 1, 1, 1), col, Color(col.r, col.g, col.b, 0.8), Color(col.r * 0.6, col.g * 0.6, col.b * 0.6, 0.0)])
	b.color_ramp = g
	b.emitting = true
	glow.add_child(b)
	get_tree().create_timer(2.2).timeout.connect(b.queue_free)


# ------------------------------------------------------------------ update
func _process(delta: float) -> void:
	_t += delta
	for f in _flick:
		var k: float = sin(_t * f["s"] + f["p"]) * 0.5 + sin(_t * f["s"] * 2.3 + f["p"] * 1.7) * 0.25
		var amt := 0.06 if f["k"] == "window" else 0.12
		if f["l"]:
			var l: PointLight2D = f["l"]
			if l.enabled:
				l.energy = f["e"] * (1.0 + k * amt) if f["e"] > 0.0 else l.energy
		if f["h"]:
			var h: Sprite2D = f["h"]
			h.modulate.a = f["ha"] * (1.0 + k * 0.25)
	for fl in _flies:
		var s: Sprite2D = fl["s"]
		var r: float = fl["r"]
		s.position = fl["b"] + Vector2(sin(_t * fl["f"] + fl["p"]) * r, sin(_t * fl["f"] * 1.3 + fl["q"]) * r * 0.6)
		var a := clampf(sin(_t * 1.7 + fl["p"] * 3.0) * 0.6 + 0.4, 0.0, 1.0)
		var c: Color = fl["c"]
		s.modulate = Color(c.r, c.g, c.b, a * 0.8)
	for i in range(_sky.size() - 1, -1, -1):
		var d: Dictionary = _sky[i]
		var s: Sprite2D = d["s"]
		d["life"] -= delta
		s.position.y -= d["v"] * delta
		s.position.x = d["x"] + sin(_t * 0.6 + d["p"]) * 6.0
		if d["life"] < 4.0:
			s.modulate.a = maxf(0.0, d["life"] / 4.0)
		if d["life"] <= 0.0 or s.position.y < -40:
			s.queue_free()
			_sky.remove_at(i)
			if _festival:
				_spawn_sky_lantern(false)
	if _festival:
		_fw_t -= delta
		if _fw_t <= 0.0:
			_fw_t = randf_range(0.9, 2.6)
			spawn_firework()
	if _flash > 0.0:
		_flash = maxf(0.0, _flash - delta * 2.2)
		var hi := Color(minf(1.0, _base_col.r + _flash_col.r * 0.25), minf(1.0, _base_col.g + _flash_col.g * 0.22), minf(1.0, _base_col.b + _flash_col.b * 0.18))
		night.color = _base_col.lerp(hi, _flash)
