class_name MapData
extends RefCounted
## Terreno do mapa: grade de tiles terra/água + cidades.
## `generate()` cria um mapa procedural (placeholder até existirem mapas de mods).

var size := Vector2i(320, 200)
var tile_px := 16
var land := PackedByteArray() ## 1 = terra, 0 = água
var terrain_image: Image
var cities: Array[Dictionary] = [] ## { name, tile }
var world_rect := Rect2()


func in_bounds(t: Vector2i) -> bool:
	return t.x >= 0 and t.y >= 0 and t.x < size.x and t.y < size.y


func is_land_tile(t: Vector2i) -> bool:
	return in_bounds(t) and land[t.y * size.x + t.x] == 1


func is_water_tile(t: Vector2i) -> bool:
	return in_bounds(t) and land[t.y * size.x + t.x] == 0


func is_land(world_pos: Vector2) -> bool:
	return is_land_tile(tile_of(world_pos))


func tile_of(world_pos: Vector2) -> Vector2i:
	return Vector2i(floori(world_pos.x / tile_px), floori(world_pos.y / tile_px))


func tile_center(t: Vector2i) -> Vector2:
	return (Vector2(t) + Vector2(0.5, 0.5)) * tile_px


## Terra com água vizinha (portos).
func is_coastal(t: Vector2i) -> bool:
	if not is_land_tile(t):
		return false
	for d in [Vector2i.LEFT, Vector2i.RIGHT, Vector2i.UP, Vector2i.DOWN]:
		if is_water_tile(t + d):
			return true
	return false


## Tile de água mais próximo (para navios saírem do porto).
func nearest_water(t: Vector2i, max_r: int = 6) -> Vector2i:
	for r in range(1, max_r + 1):
		for dy in range(-r, r + 1):
			for dx in range(-r, r + 1):
				if absi(dx) != r and absi(dy) != r:
					continue
				var c := t + Vector2i(dx, dy)
				if is_water_tile(c):
					return c
	return Vector2i(-1, -1)


## `shape`: "Supercontinente" (uma massa de terra grande, nações vizinhas por
## terra), "Continentes" ou "Arquipélago".
static func generate(map_size: Vector2i, tile: int, seed_value: int, city_count: int,
		shape: String = "Continentes") -> MapData:
	var m := MapData.new()
	m.size = map_size
	m.tile_px = tile
	m.world_rect = Rect2(Vector2.ZERO, Vector2(map_size * tile))
	m.land.resize(map_size.x * map_size.y)

	var noise := FastNoiseLite.new()
	noise.seed = seed_value
	noise.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	noise.fractal_octaves = 5
	noise.frequency = 0.012 * 320.0 / float(map_size.x)
	# Terra extra no centro (supercontinente) ou menos terra (arquipélago).
	var center_bias := 0.0
	var land_bias := 0.0
	match shape:
		"Supercontinente":
			center_bias = 0.34
			land_bias = -0.06
			noise.frequency *= 0.85
		"Arquipélago":
			land_bias = -0.05
			noise.frequency *= 1.6

	var w := map_size.x
	var h := map_size.y
	var img := Image.create(w, h, false, Image.FORMAT_RGBA8)
	for y in h:
		for x in w:
			# Afunda as bordas para o mapa ser cercado de oceano.
			var edge := minf(minf(x, w - 1 - x) / float(w), minf(y, h - 1 - y) / float(h))
			var v := noise.get_noise_2d(x, y) * 0.5 + 0.5 - (0.18 - minf(edge, 0.18)) * 2.0 + land_bias
			var lift := 0.0
			if center_bias > 0.0:
				var dx := (x / float(w) - 0.5) * 2.0
				var dy := (y / float(h) - 0.5) * 2.0
				lift = center_bias * maxf(0.0, 1.0 - sqrt(dx * dx * 0.8 + dy * dy * 1.1))
				v += lift
			# A elevação extra decide o que é terra, mas não vira montanha:
			# a cor usa o relevo original (mínimo de planície em terra).
			var shade := v if v <= 0.52 else maxf(0.53, v - lift * 0.6)
			img.set_pixel(x, y, _terrain_color(shade))
			m.land[y * w + x] = 1 if v > 0.5 else 0
	m.terrain_image = img
	m._place_cities(seed_value, city_count)
	return m


static func _terrain_color(v: float) -> Color:
	if v < 0.38: return Color("10263d") # oceano profundo
	if v < 0.47: return Color("173a5a") # oceano
	if v < 0.50: return Color("1f5076") # águas rasas
	if v < 0.52: return Color("c9b77c") # praia
	if v < 0.62: return Color("4c7f3b") # planície
	if v < 0.70: return Color("37612f") # floresta
	if v < 0.78: return Color("6d6553") # montanha
	return Color("d8dde2") # neve


func _place_cities(seed_value: int, count: int) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_value
	var names: Array = GameData.city_names.duplicate()
	var min_dist := maxf(10.0, sqrt(float(size.x * size.y) / maxf(count, 1)) * 0.55)
	var attempts := 0
	while cities.size() < count and attempts < 20000:
		attempts += 1
		var t := Vector2i(rng.randi_range(4, size.x - 5), rng.randi_range(4, size.y - 5))
		if not is_land_tile(t):
			continue
		# Evita cidades em ilhotas: exige terra em volta.
		var land_around := 0
		for dy in range(-3, 4):
			for dx in range(-3, 4):
				if is_land_tile(t + Vector2i(dx, dy)):
					land_around += 1
		if land_around < 40:
			continue
		var ok := true
		for c in cities:
			if Vector2(c.tile).distance_to(Vector2(t)) < min_dist:
				ok = false
				break
		if not ok:
			continue
		var city_name: String = names[cities.size() % names.size()] if not names.is_empty() else "Cidade %d" % cities.size()
		cities.append({ "name": city_name, "tile": t })
