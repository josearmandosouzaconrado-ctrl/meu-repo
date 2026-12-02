class_name Territory
extends RefCounted
## Dono de cada tile de terra (id da nação, 255 = ninguém) e a textura
## semitransparente com as fronteiras, atualizada só nos tiles que mudaram.

const NONE := 255

var map: MapData
var owner := PackedByteArray()
var image: Image
var texture: ImageTexture
var colors: Array[Color] = []
var _dirty: Dictionary = {} # índice do tile -> true
var changed_this_tick := false


func _init(m: MapData) -> void:
	map = m
	owner.resize(m.size.x * m.size.y)
	owner.fill(NONE)
	image = Image.create(m.size.x, m.size.y, false, Image.FORMAT_RGBA8)


func owner_at_tile(t: Vector2i) -> int:
	if not map.in_bounds(t):
		return NONE
	return owner[t.y * map.size.x + t.x]


func owner_at(world_pos: Vector2) -> int:
	return owner_at_tile(map.tile_of(world_pos))


func set_owner(t: Vector2i, nation_id: int) -> void:
	if not map.is_land_tile(t):
		return
	var i := t.y * map.size.x + t.x
	if owner[i] == nation_id:
		return
	owner[i] = nation_id
	changed_this_tick = true
	for d in [Vector2i.ZERO, Vector2i.LEFT, Vector2i.RIGHT, Vector2i.UP, Vector2i.DOWN]:
		var n: Vector2i = t + d
		if map.in_bounds(n):
			_dirty[n.y * map.size.x + n.x] = true


## Divide a terra entre as capitais: inundação a partir de cada capital
## (territórios contíguos); ilhas que a inundação não alcança vão para a
## capital mais próxima em linha reta.
func assign_initial(capital_tiles: Array[Vector2i]) -> void:
	var w := map.size.x
	var frontier: Array[Vector2i] = []
	for i in capital_tiles.size():
		var t := capital_tiles[i]
		owner[t.y * w + t.x] = i
		frontier.append(t)
	var head := 0
	while head < frontier.size():
		var t := frontier[head]
		head += 1
		var o := owner[t.y * w + t.x]
		for d in [Vector2i.LEFT, Vector2i.RIGHT, Vector2i.UP, Vector2i.DOWN]:
			var n: Vector2i = t + d
			if map.is_land_tile(n) and owner[n.y * w + n.x] == NONE:
				owner[n.y * w + n.x] = o
				frontier.append(n)
	for y in map.size.y:
		for x in w:
			var i := y * w + x
			if map.land[i] == 1 and owner[i] == NONE:
				var best := 0
				var best_d := INF
				for c in capital_tiles.size():
					var dd := Vector2(capital_tiles[c]).distance_squared_to(Vector2(x, y))
					if dd < best_d:
						best_d = dd
						best = c
				owner[i] = best
	rebuild_texture()


func rebuild_texture() -> void:
	for y in map.size.y:
		for x in map.size.x:
			image.set_pixel(x, y, _pixel(Vector2i(x, y)))
	_dirty.clear()
	if texture == null:
		texture = ImageTexture.create_from_image(image)
	else:
		texture.update(image)


## Envia para a GPU só os tiles alterados desde a última chamada.
func flush() -> void:
	if _dirty.is_empty():
		return
	var w := map.size.x
	for i in _dirty:
		var t := Vector2i(i % w, i / w)
		image.set_pixelv(t, _pixel(t))
	_dirty.clear()
	texture.update(image)


func _pixel(t: Vector2i) -> Color:
	var o := owner_at_tile(t)
	if o == NONE or o >= colors.size():
		return Color(0, 0, 0, 0)
	var c := colors[o]
	var border := false
	for d in [Vector2i.LEFT, Vector2i.RIGHT, Vector2i.UP, Vector2i.DOWN]:
		var n: Vector2i = t + d
		if map.is_land_tile(n) and owner_at_tile(n) != o:
			border = true
			break
	c.a = 0.6 if border else 0.18
	return c


func tiles_of(nation_id: int) -> int:
	var count := 0
	for o in owner:
		if o == nation_id:
			count += 1
	return count
