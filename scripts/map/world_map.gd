extends Node2D
## Cena principal do mapa-múndi. Gera um terreno pixel art procedural
## (placeholder até existirem mapas reais / de mods) e configura a câmera
## com os limites do mapa.

@export var map_size_tiles := Vector2i(320, 200)
@export var tile_px := 16
@export var terrain_seed := 1337
@export var city_count := 28

@onready var terrain: Sprite2D = $Terrain
@onready var overlay: MapOverlay = $Overlay
@onready var camera: StrategicCamera = $StrategicCamera

var map_rect: Rect2
var cities: Array[Dictionary] = [] ## { name, position (mundo), capital }

var _height: Image


func _ready() -> void:
	map_rect = Rect2(Vector2.ZERO, Vector2(map_size_tiles * tile_px))
	_generate_terrain()
	_place_cities()
	overlay.setup(map_rect, tile_px, cities)

	camera.map_rect = map_rect
	camera.recenter(true)
	camera.tapped.connect(_on_map_tapped)


func is_land(world_pos: Vector2) -> bool:
	var t := Vector2i(world_pos / tile_px)
	if t.x < 0 or t.y < 0 or t.x >= map_size_tiles.x or t.y >= map_size_tiles.y:
		return false
	return _height.get_pixel(t.x, t.y).r > 0.5


func _generate_terrain() -> void:
	var noise := FastNoiseLite.new()
	noise.seed = terrain_seed
	noise.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	noise.fractal_octaves = 5
	noise.frequency = 0.012

	var w := map_size_tiles.x
	var h := map_size_tiles.y
	var img := Image.create(w, h, false, Image.FORMAT_RGBA8)
	_height = Image.create(w, h, false, Image.FORMAT_L8)
	for y in h:
		for x in w:
			# Afunda as bordas para o mapa ficar cercado de oceano.
			var edge := minf(minf(x, w - 1 - x) / float(w), minf(y, h - 1 - y) / float(h))
			var v := noise.get_noise_2d(x, y) * 0.5 + 0.5 - (0.18 - minf(edge, 0.18)) * 2.0
			img.set_pixel(x, y, _terrain_color(v))
			_height.set_pixel(x, y, Color(1, 1, 1) if v > 0.5 else Color(0, 0, 0))

	terrain.texture = ImageTexture.create_from_image(img)
	terrain.centered = false
	terrain.scale = Vector2(tile_px, tile_px)
	terrain.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST


func _terrain_color(v: float) -> Color:
	if v < 0.38: return Color("10263d") # oceano profundo
	if v < 0.47: return Color("173a5a") # oceano
	if v < 0.50: return Color("1f5076") # águas rasas
	if v < 0.52: return Color("c9b77c") # praia
	if v < 0.62: return Color("4c7f3b") # planície
	if v < 0.70: return Color("37612f") # floresta
	if v < 0.78: return Color("6d6553") # montanha
	return Color("d8dde2") # neve


func _place_cities() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = terrain_seed
	var attempts := 0
	while cities.size() < city_count and attempts < 5000:
		attempts += 1
		var p := Vector2(rng.randf_range(0, map_rect.size.x), rng.randf_range(0, map_rect.size.y))
		if not is_land(p):
			continue
		var too_close := false
		for c in cities:
			if c.position.distance_to(p) < tile_px * 14:
				too_close = true
				break
		if too_close:
			continue
		cities.append({
			"name": "Cidade %d" % (cities.size() + 1),
			"position": p.snapped(Vector2(tile_px, tile_px)),
			"capital": cities.size() % 7 == 0,
		})


func _on_map_tapped(world_pos: Vector2) -> void:
	overlay.set_selection(world_pos)
