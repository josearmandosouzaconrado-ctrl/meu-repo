extends Node2D
## Global map root: walkability lookups, nation lookup and drifting cloud shadows.

const T := 16
const WALK_STEP := 60.0  # walk.png stores value * 60

var map_size := Vector2(4096, 3584)
var _walk: Image
var _corners: Image
var _owner: Image
var _clouds: Array = []
var _t := 0.0


func _ready() -> void:
	add_to_group("overworld")
	_walk = (load("res://assets/overworld/walk.png") as Texture2D).get_image()
	_corners = (load("res://assets/overworld/corners.png") as Texture2D).get_image()
	_owner = (load("res://assets/overworld/owner.png") as Texture2D).get_image()
	for img in [_walk, _corners, _owner]:
		if img.is_compressed():
			img.decompress()
	map_size = Vector2(_walk.get_width() * T, _walk.get_height() * T)
	_spawn_clouds()


func _code(img: Image, x: int, y: int) -> int:
	return int(round(img.get_pixel(x, y).r * 255.0))


func walk_at(p: Vector2) -> int:
	## 0 blocked, 1 walk, 2 slow (forest, paddy), 3 road
	var tx := int(floor(p.x / T))
	var ty := int(floor(p.y / T))
	if tx < 0 or ty < 0 or tx >= _walk.get_width() or ty >= _walk.get_height():
		return 0
	var v := int(round(_code(_walk, tx, ty) / WALK_STEP))
	if v == 4:
		var u := p.x / T - tx
		var w := p.y / T - ty
		var tl := _code(_corners, tx, ty) / 255.0
		var tr := _code(_corners, tx + 1, ty) / 255.0
		var bl := _code(_corners, tx, ty + 1) / 255.0
		var br := _code(_corners, tx + 1, ty + 1) / 255.0
		var val := tl * (1 - u) * (1 - w) + tr * u * (1 - w) + bl * (1 - u) * w + br * u * w
		return 1 if val > 0.56 else 0
	return v


func nation_at(p: Vector2) -> String:
	var tx := clampi(int(p.x / T), 0, _owner.get_width() - 1)
	var ty := clampi(int(p.y / T), 0, _owner.get_height() - 1)
	var i := _code(_owner, tx, ty) - 1
	if i < 0 or i >= WorldData.NATION_IDS.size():
		return ""
	return WorldData.NATION_IDS[i]


func find_walkable_near(p: Vector2, radius := 64.0) -> Vector2:
	if walk_at(p) > 0:
		return p
	for r in range(8, int(radius), 6):
		for k in 16:
			var a := TAU * k / 16.0
			var q := p + Vector2(cos(a), sin(a)) * r
			if walk_at(q) > 0:
				return q
	return p


func _spawn_clouds() -> void:
	var gt := GradientTexture2D.new()
	gt.width = 96
	gt.height = 96
	gt.fill = GradientTexture2D.FILL_RADIAL
	gt.fill_from = Vector2(0.5, 0.5)
	gt.fill_to = Vector2(1.0, 0.5)
	var g := Gradient.new()
	g.set_color(0, Color(0.05, 0.05, 0.15, 0.22))
	g.set_color(1, Color(0.05, 0.05, 0.15, 0.0))
	gt.gradient = g
	var rng := RandomNumberGenerator.new()
	rng.seed = 7
	for i in 14:
		var s := Sprite2D.new()
		s.texture = gt
		s.scale = Vector2(rng.randf_range(3.0, 5.5), rng.randf_range(1.6, 2.6))
		s.position = Vector2(rng.randf() * map_size.x, rng.randf() * map_size.y)
		s.z_index = 20
		add_child(s)
		_clouds.append({"s": s, "v": rng.randf_range(6.0, 12.0)})


func _process(delta: float) -> void:
	for c in _clouds:
		var s: Sprite2D = c["s"]
		s.position.x += c["v"] * delta
		if s.position.x > map_size.x + 300:
			s.position.x = -300
