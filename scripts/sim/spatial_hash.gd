class_name SpatialHash
extends RefCounted
## Grade espacial para consultas "o que está a até R deste ponto".

var cell_size := 256.0
var _cells: Dictionary = {}


func _init(size: float = 256.0) -> void:
	cell_size = size


func clear() -> void:
	# Mantém os arrays alocados: só esvazia (evita alocação a cada frame).
	for arr in _cells.values():
		arr.clear()


func insert(e: SimEntity) -> void:
	var k := _key(floori(e.pos.x / cell_size), floori(e.pos.y / cell_size))
	var arr = _cells.get(k)
	if arr == null:
		arr = []
		_cells[k] = arr
	arr.append(e)


func remove(e: SimEntity) -> void:
	var arr = _cells.get(_key(floori(e.pos.x / cell_size), floori(e.pos.y / cell_size)))
	if arr != null:
		arr.erase(e)


func query(center: Vector2, radius: float, cat_mask: int, out: Array) -> void:
	var r2 := radius * radius
	var x0 := floori((center.x - radius) / cell_size)
	var x1 := floori((center.x + radius) / cell_size)
	var y0 := floori((center.y - radius) / cell_size)
	var y1 := floori((center.y + radius) / cell_size)
	for cy in range(y0, y1 + 1):
		for cx in range(x0, x1 + 1):
			var arr = _cells.get(_key(cx, cy))
			if arr == null:
				continue
			for e in arr:
				if (e.cat & cat_mask) != 0 and e.alive and e.pos.distance_squared_to(center) <= r2:
					out.append(e)


static func _key(cx: int, cy: int) -> int:
	return (cx + 32768) | ((cy + 32768) << 16)
