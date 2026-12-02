class_name Pathfinder
extends RefCounted
## Caminhos para unidades terrestres (só terra) e navais (só água),
## usando o AStarGrid2D nativo da Godot sobre a grade de tiles.

var map: MapData
var land_grid := AStarGrid2D.new()
var sea_grid := AStarGrid2D.new()


func _init(m: MapData) -> void:
	map = m
	for g in [land_grid, sea_grid]:
		g.region = Rect2i(Vector2i.ZERO, m.size)
		g.cell_size = Vector2(m.tile_px, m.tile_px)
		g.offset = Vector2(m.tile_px, m.tile_px) * 0.5
		g.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
		g.default_compute_heuristic = AStarGrid2D.HEURISTIC_OCTILE
		g.default_estimate_heuristic = AStarGrid2D.HEURISTIC_OCTILE
		g.update()
	for y in m.size.y:
		for x in m.size.x:
			var is_land := m.land[y * m.size.x + x] == 1
			land_grid.set_point_solid(Vector2i(x, y), not is_land)
			sea_grid.set_point_solid(Vector2i(x, y), is_land)


## Caminho em coordenadas do mundo. Se o destino é inalcançável, vai até o
## ponto alcançável mais próximo. Vazio se não há caminho nenhum.
func find_path(domain: String, from: Vector2, to: Vector2) -> PackedVector2Array:
	var g := land_grid if domain == "land" else sea_grid
	var a := _nearest_open(g, _clamp_tile(map.tile_of(from)))
	var b := _nearest_open(g, _clamp_tile(map.tile_of(to)))
	if a.x < 0 or b.x < 0:
		return PackedVector2Array()
	var raw := g.get_point_path(a, b, true)
	if raw.is_empty():
		return raw
	if b == map.tile_of(to):
		raw[raw.size() - 1] = to
	return _simplify(raw)


func is_open(domain: String, world_pos: Vector2) -> bool:
	var t := map.tile_of(world_pos)
	if not map.in_bounds(t):
		return false
	var g := land_grid if domain == "land" else sea_grid
	return not g.is_point_solid(t)


func _clamp_tile(t: Vector2i) -> Vector2i:
	return Vector2i(clampi(t.x, 0, map.size.x - 1), clampi(t.y, 0, map.size.y - 1))


func _nearest_open(g: AStarGrid2D, t: Vector2i) -> Vector2i:
	if not g.is_point_solid(t):
		return t
	for r in range(1, 16):
		for dy in range(-r, r + 1):
			for dx in range(-r, r + 1):
				if absi(dx) != r and absi(dy) != r:
					continue
				var c := t + Vector2i(dx, dy)
				if map.in_bounds(c) and not g.is_point_solid(c):
					return c
	return Vector2i(-1, -1)


## Remove pontos intermediários colineares (menos alvos para seguir).
func _simplify(p: PackedVector2Array) -> PackedVector2Array:
	if p.size() <= 2:
		return p
	var out := PackedVector2Array([p[0]])
	for i in range(1, p.size() - 1):
		var d1 := (p[i] - p[i - 1]).normalized()
		var d2 := (p[i + 1] - p[i]).normalized()
		if not d1.is_equal_approx(d2):
			out.append(p[i])
	out.append(p[p.size() - 1])
	return out
