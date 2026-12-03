class_name CaptureSystem
extends RefCounted
## Ocupação de território: infantaria e blindados que estão em terra de uma
## nação EM GUERRA com a sua (ou neutra) e não estão em combate tomam os tiles
## em volta, desde que não haja defesa armada do dono por perto. Em paz,
## tropas podem atravessar a fronteira, mas não ocupam nada. Construções nos tiles tomados mudam
## de dono. Perder a capital move a capital para outra cidade; perder todas
## as cidades elimina a nação.

const INTERVAL := 0.5
const RADIUS_TILES := 2
const DEFENSE_RADIUS := 140.0
## Ao tomar uma cidade, os tiles do antigo dono neste raio vêm junto.
const CITY_DISTRICT_TILES := 7

var w: World
var _t := 0.0
var _buf: Array = []


func _init(world: World) -> void:
	w = world


func tick(dt: float) -> void:
	_t -= dt
	if _t > 0.0:
		return
	_t = INTERVAL
	var city_changed := false
	for u in w.units:
		if not u.alive or not u.can_capture or u.engaged:
			continue
		var tile := w.map.tile_of(u.pos)
		var owner := w.territory.owner_at_tile(tile)
		if owner == u.nation.id or not _hostile(u.nation, owner):
			continue
		if owner != Territory.NONE and _defended(u.pos, owner):
			continue
		for dy in range(-RADIUS_TILES, RADIUS_TILES + 1):
			for dx in range(-RADIUS_TILES, RADIUS_TILES + 1):
				if dx * dx + dy * dy > RADIUS_TILES * RADIUS_TILES:
					continue
				var t := tile + Vector2i(dx, dy)
				var to := w.territory.owner_at_tile(t)
				if not w.map.is_land_tile(t) or to == u.nation.id or not _hostile(u.nation, to):
					continue
				w.territory.set_owner(t, u.nation.id)
				var b := w.building_at_tile(t)
				if b != null and b.nation != u.nation:
					if b.def_id == "city":
						city_changed = true
					_take(b, u.nation)
	if city_changed:
		w.check_elimination()


## Terra que pode ser ocupada: neutra ou de uma nação em guerra com `n`.
func _hostile(n: Nation, owner_id: int) -> bool:
	if owner_id == Territory.NONE:
		return true
	return owner_id < w.nations.size() and n.at_war_with(w.nations[owner_id])


func _defended(pos: Vector2, owner_id: int) -> bool:
	_buf.clear()
	w.query(pos, DEFENSE_RADIUS, Cat.LAND | Cat.BUILDING, _buf)
	for e in _buf:
		if e.nation == null or e.nation.id != owner_id or e.weapons.is_empty():
			continue
		if e is Building and not e.functional():
			continue
		return true
	return false


func _take(b: Building, new_owner: Nation) -> void:
	var old := b.nation
	var was_capital := b.is_capital
	b.nation = new_owner
	b.queue.clear()
	b.build_progress = 0.0
	b.repairing = false
	b.known_mask |= new_owner.bit
	for slot in b.weapons:
		slot.target = null
	if b.is_capital:
		b.is_capital = false
		if old != null:
			old.capital = null
			for other in w.buildings:
				if other.nation == old and other.def_id == "city" and other.alive:
					other.is_capital = true
					old.capital = other
					break
	if b.def_id == "city":
		_take_district(b.tile, old, new_owner)
	w.building_captured.emit(b, old, new_owner)
	if was_capital:
		w.capital_fallen.emit(b, old, new_owner)


func _take_district(center: Vector2i, old: Nation, new_owner: Nation) -> void:
	var old_id := old.id if old else Territory.NONE
	var r := CITY_DISTRICT_TILES
	for dy in range(-r, r + 1):
		for dx in range(-r, r + 1):
			if dx * dx + dy * dy > r * r:
				continue
			var t := center + Vector2i(dx, dy)
			if w.territory.owner_at_tile(t) != old_id:
				continue
			w.territory.set_owner(t, new_owner.id)
			var other := w.building_at_tile(t)
			if other != null and other.nation == old and other.def_id != "city":
				_take(other, new_owner)
