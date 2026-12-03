class_name FortificationSystem
extends RefCounted
## Trincheiras e entrincheiramento das tropas terrestres.
##
## - Tropa parada cava: `dig` sobe de 0 a 1 (infantaria em ~12 s, veículos em
##   ~20 s; o dobro da velocidade dentro de trincheira). Andar desfaz.
## - Trincheira (construção barata) protege as tropas da própria nação num
##   raio curto. Proteção total: 1 - (1 - dig·proteção) · (1 - cobertura).
##   Infantaria entrincheirada numa trincheira leva ~25% do dano.
## - Tropas paradas perto de uma base militar ou cidade própria, fora de
##   combate, recuperam vida aos poucos (recuo para reparo).

const INTERVAL := 0.5
const TRENCH_RADIUS := 46.0
const HEAL_RADIUS := 170.0
const HEAL_PER_SEC := 0.02
const OUT_OF_COMBAT := 8.0
const MAX_COVER := 0.8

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
	for u in w.units:
		if not u.alive or u.domain != "land":
			continue
		var moved := u.last_pos != Vector2.INF and u.pos.distance_squared_to(u.last_pos) > 4.0
		u.last_pos = u.pos

		var near_heal := false
		u.in_trench = false
		_buf.clear()
		w.static_hash.query(u.pos, HEAL_RADIUS, Cat.BUILDING, _buf)
		for b in _buf:
			if b.nation != u.nation or not b.functional():
				continue
			if b.def.get("fortification", false):
				if b.pos.distance_squared_to(u.pos) <= TRENCH_RADIUS * TRENCH_RADIUS:
					u.in_trench = true
			elif b.def_id == "military_base" or b.def_id == "city":
				near_heal = true

		if moved:
			u.dig = maxf(0.0, u.dig - INTERVAL * 0.5)
		else:
			var dig_time := float(u.def.get("dig_time", 20.0))
			u.dig = minf(1.0, u.dig + INTERVAL / dig_time * (2.0 if u.in_trench else 1.0))

		var protection := float(u.def.get("dig_protection", 0.3))
		var trench := float(u.def.get("trench_cover", 0.3)) if u.in_trench else 0.0
		u.cover = minf(MAX_COVER, 1.0 - (1.0 - u.dig * protection) * (1.0 - trench))

		if near_heal and not moved and w.time - u.last_damage_time > OUT_OF_COMBAT:
			u.hp = minf(u.max_hp, u.hp + u.max_hp * HEAL_PER_SEC * INTERVAL)
