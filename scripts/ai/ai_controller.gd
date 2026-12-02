class_name AIController
extends RefCounted
## IA de uma nação. Usa exatamente os mesmos comandos do jogador (World),
## então não "trapaceia": precisa de dinheiro, construções e reconhecimento.
##
## A cada ~1,5 s: reparos, produção, operações aéreas e navais, defesa.
## Em intervalos maiores: ofensiva terrestre, ataques estratégicos, obras.
## `aggression` (0 passiva, 1 normal, 2 agressiva) muda o tamanho mínimo do
## exército para atacar, a frequência dos ataques e o uso de armas nucleares.

## Composição desejada do arsenal (quantidade de cada tipo).
const WANT := {
	"infantry": 6, "tank": 4, "artillery": 2, "aa_battery": 2,
	"drone_recon": 1, "drone_kamikaze": 6, "fighter": 3, "bomber": 1,
	"destroyer": 2, "submarine": 1, "carrier": 0,
}
const OFFENSIVE := ["tank", "infantry", "drone_kamikaze", "artillery", "bomber"]
const LAND_ARMY := ["infantry", "tank", "artillery"]
const RESERVE := 250.0

var w: World
var n: Nation
var aggression := 1
var rng := RandomNumberGenerator.new()

var _think_in := 0.0
var _army_in := 0.0
var _strike_in := 0.0
var _build_in := 0.0
var _buf: Array = []


func _init(world: World, nation: Nation, aggr: int) -> void:
	w = world
	n = nation
	aggression = aggr
	rng.seed = world.rng.randi()
	_think_in = rng.randf() * 2.0
	_army_in = 25.0 - aggression * 8.0 + rng.randf() * 10.0
	_strike_in = 60.0 - aggression * 18.0 + rng.randf() * 20.0
	_build_in = 10.0 + rng.randf() * 10.0


func tick(dt: float) -> void:
	if not n.alive:
		return
	_think_in -= dt
	_army_in -= dt
	_strike_in -= dt
	_build_in -= dt
	if _think_in <= 0.0:
		_think_in = 1.5
		_repairs()
		_production()
		_defend()
		_air_ops()
		_naval_ops()
	if _army_in <= 0.0:
		_army_in = 28.0 - aggression * 8.0 + rng.randf() * 10.0
		_land_offensive()
	if _strike_in <= 0.0:
		_strike_in = 55.0 - aggression * 17.0 + rng.randf() * 20.0
		_strikes()
	if _build_in <= 0.0:
		_build_in = 20.0 + rng.randf() * 10.0
		_construction()


# ---------------------------------------------------------------- Economia

func _repairs() -> void:
	for b in w.buildings:
		if b.nation == n and b.needs_repair() and (b.ruined or b.hp_ratio() < 0.6):
			if n.money - b.repair_cost() > RESERVE:
				w.start_repair(b)


func _counts() -> Dictionary:
	var c := {}
	for u in w.units:
		if u.alive and u.nation == n:
			c[u.def_id] = int(c.get(u.def_id, 0)) + 1
	for b in w.buildings:
		if b.nation == n:
			for q in b.queue:
				c[q] = int(c.get(q, 0)) + 1
	return c


func _production() -> void:
	var counts := _counts()
	var scale := 0.8 + 0.35 * aggression
	for b in w.buildings:
		if b.nation != n or not b.functional() or b.produces == "" or b.queue.size() >= 2:
			continue
		var best := ""
		var best_need := 0.0
		for id in WANT:
			var def := GameData.unit(id)
			if def.get("domain", "") != b.produces:
				continue
			var want := float(WANT[id]) * (scale if id in OFFENSIVE else 1.0)
			var need := (want - float(counts.get(id, 0))) / maxf(want, 1.0)
			if need > best_need and n.money - float(def.get("cost", 0)) > RESERVE:
				best_need = need
				best = id
		# Arsenal completo e cofre cheio: reforça a ofensiva.
		if best == "" and n.money > 2500.0:
			for id in OFFENSIVE:
				if GameData.unit(id).get("domain", "") == b.produces:
					best = id
					break
		if best != "" and w.queue_unit(b, best) == "":
			counts[best] = int(counts.get(best, 0)) + 1


func _construction() -> void:
	if n.money < 1300.0 or n.capital == null:
		return
	var have := {}
	for b in w.buildings:
		if b.nation == n:
			have[b.def_id] = int(have.get(b.def_id, 0)) + 1
	var want := ""
	if n.power_capacity < n.power_use + 1:
		want = "power_plant"
	elif int(have.get("military_base", 0)) == 0:
		want = "military_base"
	elif int(have.get("airbase", 0)) == 0:
		want = "airbase"
	elif int(have.get("sam_site", 0)) < 3 + aggression:
		want = "sam_site"
	elif int(have.get("factory", 0)) < 3:
		want = "factory"
	elif int(have.get("radar", 0)) < 2:
		want = "radar"
	elif int(have.get("missile_silo", 0)) == 0:
		want = "missile_silo"
	elif n.money > 4000.0:
		want = ["factory", "sam_site", "city"][rng.randi() % 3]
	if want == "":
		return
	var cities := w.buildings_of(n, "city")
	var center: Vector2i = cities[rng.randi() % cities.size()].tile if not cities.is_empty() else n.capital.tile
	var t := w.find_build_tile(n, want, center, 12)
	if t.x >= 0:
		w.construct(n, want, w.map.tile_center(t))


# ---------------------------------------------------------------- Exército

func _idle(def_ids: Array) -> Array[Unit]:
	var out: Array[Unit] = []
	for u in w.units:
		if u.alive and u.nation == n and u.order == Unit.Order.IDLE and u.def_id in def_ids:
			out.append(u)
	return out


## Inimigos detectados dentro do próprio território: manda quem está parado.
func _defend() -> void:
	var threat: SimEntity = null
	for u in w.units:
		if u.nation != n and u.domain == "land" and (u.detected_mask & n.bit) \
				and w.territory.owner_at(u.pos) == n.id:
			threat = u
			break
	if threat == null:
		return
	var idle := _idle(LAND_ARMY + ["aa_battery"])
	var near: Array[Unit] = []
	for u in idle:
		if u.pos.distance_to(threat.pos) < 1500.0:
			near.append(u)
	if not near.is_empty():
		w.order_move(near, threat.pos)


func _land_offensive() -> void:
	var army := _idle(LAND_ARMY)
	var min_size := 8 - 2 * aggression
	if army.size() < min_size:
		return
	var center := Vector2.ZERO
	for u in army:
		center += u.pos
	center /= army.size()
	var target := _nearest_enemy_building(center, ["city"], 100000.0)
	if target == null:
		return
	w.order_move(army, target.pos)
	# Antiaérea móvel acompanha o exército.
	var aa := _idle(["aa_battery"])
	if not aa.is_empty():
		w.order_move(aa, center.lerp(target.pos, 0.5))


func _air_ops() -> void:
	var home := n.capital.pos if n.capital else Vector2.ZERO

	for f in _idle(["fighter"]):
		var threat := _enemy_air_near(home, 1400.0)
		if threat:
			w.order_attack([f], threat)
		elif f.pos.distance_to(home) > 500.0:
			w.order_move([f], home + Vector2(rng.randf_range(-200, 200), rng.randf_range(-200, 200)))

	var drones := _idle(["drone_kamikaze"])
	if drones.size() >= 3:
		for d in drones:
			var t: SimEntity = _nearest_enemy_unit(d.pos, Cat.LAND | Cat.SEA, 1800.0)
			if t == null:
				t = _nearest_enemy_building(d.pos, ["sam_site", "radar", "power_plant", "factory", "military_base"], 2600.0)
			if t:
				w.order_attack([d], t)

	for bmb in _idle(["bomber"]):
		if bmb.hp_ratio() < 0.6:
			continue
		var t := _nearest_enemy_building(bmb.pos, ["factory", "power_plant", "military_base", "airbase", "missile_silo"], 3500.0)
		if t:
			w.order_attack([bmb], t)

	for r in _idle(["drone_recon"]):
		var enemy_cities: Array[Building] = []
		for b in w.buildings:
			if b.def_id == "city" and b.is_enemy_of(n):
				enemy_cities.append(b)
		if not enemy_cities.is_empty():
			var c := enemy_cities[rng.randi() % enemy_cities.size()]
			w.order_move([r], c.pos + Vector2(rng.randf_range(-250, 250), rng.randf_range(-250, 250)))


func _naval_ops() -> void:
	var port := w.first_building(n, "port")
	for d in _idle(["destroyer", "carrier"]):
		if port and d.pos.distance_to(port.pos) > 700.0:
			w.order_move([d], w.spawn_point_for(port, "sea"))
	for s in _idle(["submarine"]):
		var t := _nearest_enemy_building(s.pos, ["city", "factory", "port"], 100000.0)
		if t == null:
			continue
		var water := w.map.nearest_water(t.tile, 30)
		if water.x >= 0:
			w.order_move([s], w.map.tile_center(water))


func _strikes() -> void:
	var options := ["cruise_strike", "rocket_swarm", "ballistic_strike"]
	if aggression == MatchSettings.Aggression.AGGRESSIVE and w.time > 600.0 \
			and n.money > 7000.0 and rng.randf() < 0.3:
		options = ["nuke"]
	var from := n.capital.pos if n.capital else Vector2.ZERO
	var target := _nearest_enemy_building(from, ["factory", "power_plant", "missile_silo", "military_base", "airbase", "sam_site"], 100000.0)
	if target == null:
		return
	options.shuffle()
	for s in options:
		var cost := float(GameData.strike(s).get("cost", 0))
		if n.money - cost > RESERVE and w.strike_error(n, s, target.pos) == "":
			w.launch_strike(n, s, target.pos)
			return


# ---------------------------------------------------------------- Busca

func _nearest_enemy_building(from: Vector2, types: Array, max_dist: float) -> Building:
	var best: Building = null
	var best_d := max_dist * max_dist
	for b in w.buildings:
		if not b.is_targetable() or b.nation == n or not (b.def_id in types):
			continue
		if (b.known_mask & n.bit) == 0:
			continue
		var d := b.pos.distance_squared_to(from)
		if d < best_d:
			best_d = d
			best = b
	return best


func _nearest_enemy_unit(from: Vector2, mask: int, max_dist: float) -> Unit:
	_buf.clear()
	w.query(from, max_dist, mask, _buf)
	var best: Unit = null
	var best_d := INF
	for e in _buf:
		if e is Unit and e.is_enemy_of(n) and (e.detected_mask & n.bit):
			var d: float = e.pos.distance_squared_to(from)
			if d < best_d:
				best_d = d
				best = e
	return best


func _enemy_air_near(from: Vector2, radius: float) -> Unit:
	return _nearest_enemy_unit(from, Cat.AIR, radius)
