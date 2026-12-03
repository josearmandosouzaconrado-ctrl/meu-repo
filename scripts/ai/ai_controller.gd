class_name AIController
extends RefCounted
## IA de uma nação. Usa exatamente os mesmos comandos do jogador (World),
## então não "trapaceia": precisa de dinheiro, construções e reconhecimento.
##
## Diplomacia: a partida começa em paz. Durante a paz a IA cresce (economia,
## exército, expansão para cidades neutras) e fortifica a fronteira com
## trincheiras. Depois da paz inicial, avalia a força dos vizinhos e declara
## guerra quando está mais forte (depende da agressividade). Perdendo uma
## guerra longa, propõe paz.
##
## Guerra terrestre em operações:
##   STAGING  junta o exército num ponto de partida no próprio lado da fronteira
##   BOMBARD  artilharia se posiciona e bombardeia, drones e mísseis amaciam
##            as defesas do objetivo (uma cidade inimiga)
##   ADVANCE  blindados e infantaria avançam; reforços seguem em ondas;
##            feridos recuam para tratar; perdas pesadas -> recuo ordenado
## Ao tomar o objetivo, cava trincheiras na nova frente e escolhe o próximo.
## Uma guarnição de infantaria fica nas trincheiras da fronteira.

## Composição desejada do arsenal (quantidade de cada tipo).
const WANT := {
	"infantry": 8, "tank": 4, "artillery": 3, "aa_battery": 2,
	"drone_recon": 1, "drone_kamikaze": 6, "fighter": 3, "bomber": 1,
	"destroyer": 2, "submarine": 1, "carrier": 0,
}
const OFFENSIVE := ["tank", "infantry", "drone_kamikaze", "artillery", "bomber"]
const LAND_ARMY := ["infantry", "tank", "artillery"]
const RESERVE := 250.0

enum Op { NONE, STAGING, BOMBARD, ADVANCE }

var w: World
var n: Nation
var aggression := 1
var rng := RandomNumberGenerator.new()

var _think_in := 0.0
var _ops_in := 0.0
var _strike_in := 0.0
var _build_in := 0.0
var _diplo_in := 0.0
var _expand_in := 0.0
## Cidades neutras sem caminho por terra (não tenta de novo).
var _unreachable: Dictionary = {}
var _buf: Array = []

# Operação terrestre em andamento.
var op: Op = Op.NONE
var op_enemy: Nation
var objective: Building
var staging := Vector2.ZERO
var _op_t := 0.0
var _op_cooldown := 0.0
var _army_start := 0.0
## id da unidade -> papel ("army", "garrison", "expand", "medevac").
var _role: Dictionary = {}
## Estatísticas (testes / depuração).
var stats := { "ops": 0, "advances": 0, "objectives": 0, "retreats": 0, "trenches": 0, "wars": 0 }


func _init(world: World, nation: Nation, aggr: int) -> void:
	w = world
	n = nation
	aggression = aggr
	rng.seed = world.rng.randi()
	_think_in = rng.randf() * 2.0
	_ops_in = 3.0 + rng.randf() * 3.0
	_strike_in = 40.0 + rng.randf() * 20.0
	_build_in = 8.0 + rng.randf() * 8.0
	_diplo_in = 10.0 + rng.randf() * 10.0


func tick(dt: float) -> void:
	if not n.alive:
		return
	_think_in -= dt
	_ops_in -= dt
	_strike_in -= dt
	_build_in -= dt
	_diplo_in -= dt
	_op_t += dt
	_op_cooldown -= dt
	_expand_in -= dt
	if _think_in <= 0.0:
		_think_in = 1.5
		_repairs()
		_production()
		_defend()
		_air_ops()
		_naval_ops()
		_medevac()
	if _ops_in <= 0.0:
		_ops_in = 3.0
		_land_ops()
	if _strike_in <= 0.0:
		_strike_in = 50.0 - aggression * 15.0 + rng.randf() * 20.0
		_strikes()
	if _build_in <= 0.0:
		_build_in = 15.0 + rng.randf() * 8.0
		_construction()
		_fortify()
	if _diplo_in <= 0.0:
		_diplo_in = 8.0 + rng.randf() * 6.0
		_diplomacy()


# ---------------------------------------------------------------- Diplomacia

func _ratio(o: Nation) -> float:
	return n.strength / maxf(o.strength, 1.0)


func _diplomacy() -> void:
	var d := w.diplomacy
	# Guerra longa e perdida: pede paz.
	for e in d.enemies_of(n):
		var wt := d.war_time(n, e)
		var losing := _ratio(e) < 0.55 or (n.capital == null)
		if wt > 150.0 and losing and not d.proposals.has(n.id) and rng.randf() < 0.5:
			d.propose_peace(n, e)
	if d.peace_left() > 0.0 or aggression == MatchSettings.Aggression.PASSIVE:
		return
	var max_wars := 1 if aggression == MatchSettings.Aggression.NORMAL else 2
	if d.enemies_of(n).size() >= max_wars:
		return
	if rng.randf() > (0.3 if aggression == MatchSettings.Aggression.NORMAL else 0.6):
		return
	var need := 1.25 if aggression == MatchSettings.Aggression.NORMAL else 0.85
	var neighbors := d.neighbors_of(n)
	var candidates: Array[Nation] = []
	candidates.assign(neighbors)
	if candidates.is_empty():
		for o in w.nations:
			if o != n and o.alive:
				candidates.append(o)
	var best: Nation = null
	var best_score := 0.0
	for o in candidates:
		if n.at_war_with(o) or d.truce_left(n, o) > 0.0:
			continue
		var r := _ratio(o)
		if r < need:
			continue
		var score := r * (1.0 + float(d.frontier_length(n, o)) / 200.0)
		if score > best_score:
			best_score = score
			best = o
	if best and d.declare_war(n, best) == "":
		stats.wars += 1


## Aceita a paz proposta por `from`? (chamado pela diplomacia)
func accepts_peace(from: Nation) -> bool:
	var wt := w.diplomacy.war_time(n, from)
	if wt < 90.0:
		return false
	var r := _ratio(from)
	match aggression:
		MatchSettings.Aggression.PASSIVE:
			return r < 2.0
		MatchSettings.Aggression.NORMAL:
			return r < 1.0 or wt > 600.0
		_:
			return r < 0.6 or (wt > 900.0 and r < 1.2)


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
	var scale := 0.8 + 0.35 * aggression + (0.4 if n.at_war() else 0.0)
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
	elif int(have.get("military_base", 0)) < 2 and n.money > 2500.0:
		want = "military_base"
	elif n.money > 4000.0:
		want = ["factory", "sam_site", "city"][rng.randi() % 3]
	if want == "":
		return
	var cities := w.buildings_of(n, "city")
	var center: Vector2i = cities[rng.randi() % cities.size()].tile if not cities.is_empty() else n.capital.tile
	var t := w.find_build_tile(n, want, center, 12)
	if t.x >= 0:
		w.construct(n, want, w.map.tile_center(t))


## Trincheiras na fronteira com quem ameaça (inimigos ou o vizinho mais forte).
func _fortify() -> void:
	var cost := float(GameData.building("trench").get("cost", 120))
	var threats := w.diplomacy.enemies_of(n)
	if threats.is_empty():
		var strongest := _strongest_neighbor()
		if strongest == null or w.diplomacy.peace_left() > 150.0:
			return
		threats.append(strongest)
	var per_front := 3 + aggression * 2 if n.at_war() else 2 + aggression
	for e in threats:
		if n.money - cost < RESERVE + 200.0:
			return
		var tiles := w.diplomacy.frontier_tiles(n, e)
		if tiles.is_empty():
			continue
		var t: Vector2i = tiles[rng.randi() % tiles.size()]
		var spot := _pull_back(t, 3)
		if _count_near(n, "trench", w.map.tile_center(spot), 420.0) >= per_front:
			continue
		var bt := w.find_build_tile(n, "trench", spot, 3)
		if bt.x >= 0 and w.construct(n, "trench", w.map.tile_center(bt)) == "":
			stats.trenches += 1


## Tile `k` passos para dentro do próprio território (em direção à capital).
func _pull_back(t: Vector2i, k: int) -> Vector2i:
	if n.capital == null:
		return t
	var dir := (Vector2(n.capital.tile) - Vector2(t)).normalized()
	return t + Vector2i(roundi(dir.x * k), roundi(dir.y * k))


func _count_near(owner: Nation, def_id: String, at: Vector2, radius: float) -> int:
	_buf.clear()
	w.static_hash.query(at, radius, Cat.BUILDING, _buf)
	var c := 0
	for b in _buf:
		if b.nation == owner and b.def_id == def_id:
			c += 1
	return c


func _strongest_neighbor() -> Nation:
	var best: Nation = null
	for o in w.diplomacy.neighbors_of(n):
		if best == null or o.strength > best.strength:
			best = o
	return best


# ---------------------------------------------------------------- Exército: auxiliares

func _is_free(u: Unit) -> bool:
	return not _role.has(u.id)


## Unidades paradas e sem papel atribuído.
func _idle(def_ids: Array, free_only: bool = true) -> Array[Unit]:
	var out: Array[Unit] = []
	for u in w.units:
		if u.alive and u.nation == n and u.order == Unit.Order.IDLE and u.def_id in def_ids:
			if not free_only or _is_free(u):
				out.append(u)
	return out


func _members(role: String) -> Array[Unit]:
	var out: Array[Unit] = []
	for u in w.units:
		if u.alive and u.nation == n and _role.get(u.id, "") == role:
			out.append(u)
	return out


func _prune_roles() -> void:
	var alive := {}
	for u in w.units:
		if u.alive and u.nation == n:
			alive[u.id] = true
	for id in _role.keys():
		if not alive.has(id):
			_role.erase(id)


func _value(units: Array[Unit]) -> float:
	var v := 0.0
	for u in units:
		v += float(u.def.get("cost", 100)) * u.hp_ratio()
	return v


func _centroid(units: Array[Unit]) -> Vector2:
	var c := Vector2.ZERO
	for u in units:
		c += u.pos
	return c / maxf(units.size(), 1)


# ---------------------------------------------------------------- Exército: operações

func _land_ops() -> void:
	_prune_roles()
	var enemies := w.diplomacy.enemies_of(n)
	if enemies.is_empty():
		if op != Op.NONE:
			_end_op(false)
		_peace_posture()
		return
	if op != Op.NONE and (objective == null or op_enemy == null or not n.at_war_with(op_enemy)):
		_end_op(false)
	match op:
		Op.NONE:
			if _op_cooldown <= 0.0:
				_plan_op(enemies)
		Op.STAGING:
			_staging_step()
		Op.BOMBARD:
			_bombard_step()
		Op.ADVANCE:
			_advance_step()
	_garrison(enemies)
	_expand()


func _min_army() -> int:
	return 8 - 2 * aggression


func _plan_op(enemies: Array[Nation]) -> void:
	var free := _idle(LAND_ARMY + ["aa_battery"])
	var fighters := 0
	for u in free:
		if u.def_id != "aa_battery":
			fighters += 1
	if fighters < _min_army():
		return
	# Inimigo com a maior fronteira com a gente (ou o mais perto).
	var enemy: Nation = null
	var best := -1.0
	for e in enemies:
		var score := float(w.diplomacy.frontier_length(n, e)) * 10.0
		if e.capital and n.capital:
			score += 100000.0 / maxf(e.capital.pos.distance_to(n.capital.pos), 1.0)
		if score > best:
			best = score
			enemy = e
	if enemy == null:
		return
	var anchor := _front_anchor(enemy)
	var target := _choose_objective(enemy, anchor)
	if target == null:
		_op_cooldown = 20.0
		return
	if w.pathfinder.find_path("land", anchor, target.pos).is_empty():
		_op_cooldown = 45.0 # sem caminho por terra: guerra aérea/naval
		return
	op_enemy = enemy
	objective = target
	staging = _staging_point(enemy, target, anchor)
	for u in free:
		_role[u.id] = "army"
	w.order_move(free, staging)
	_army_start = _value(free)
	op = Op.STAGING
	_op_t = 0.0
	stats.ops += 1


## Centro da nossa fronteira com `enemy` (ou nossa capital).
func _front_anchor(enemy: Nation) -> Vector2:
	var tiles := w.diplomacy.frontier_tiles(n, enemy)
	if tiles.is_empty():
		return n.capital.pos if n.capital else _centroid(_members("army"))
	var c := Vector2.ZERO
	for t in tiles:
		c += w.map.tile_center(t)
	return c / tiles.size()


func _choose_objective(enemy: Nation, from: Vector2) -> Building:
	var best: Building = null
	var best_score := INF
	for b in w.buildings:
		if b.def_id != "city" or b.nation != enemy or not b.alive:
			continue
		var score := b.pos.distance_to(from)
		if b.is_capital:
			score *= 1.25 # capital é mais defendida
		_buf.clear()
		w.static_hash.query(b.pos, 320.0, Cat.BUILDING, _buf)
		for d in _buf:
			if d.nation == enemy and d.functional() and not d.weapons.is_empty():
				score += 180.0
		if score < best_score:
			best_score = score
			best = b
	return best


## Ponto de partida: nosso tile de fronteira mais perto do objetivo, recuado.
func _staging_point(enemy: Nation, target: Building, anchor: Vector2) -> Vector2:
	var tiles := w.diplomacy.frontier_tiles(n, enemy)
	var best := Vector2i(-1, -1)
	var best_d := INF
	for t in tiles:
		var d := w.map.tile_center(t).distance_squared_to(target.pos)
		if d < best_d:
			best_d = d
			best = t
	if best.x < 0:
		return anchor.lerp(target.pos, 0.35)
	var back := _pull_back(best, 4)
	return w.map.tile_center(back) if w.map.is_land_tile(back) else w.map.tile_center(best)


func _staging_step() -> void:
	var army := _members("army")
	if army.is_empty():
		_end_op(false)
		return
	# Reforços que ficaram prontos vão para o ponto de partida.
	var fresh := _idle(LAND_ARMY + ["aa_battery"])
	for u in fresh:
		_role[u.id] = "army"
	if not fresh.is_empty():
		w.order_move(fresh, staging)
		army.append_array(fresh)
	var ready := 0
	for u in army:
		if u.pos.distance_to(staging) < 240.0:
			ready += 1
	if ready >= int(army.size() * 0.75) or _op_t > 75.0:
		_start_bombardment(army)


func _start_bombardment(army: Array[Unit]) -> void:
	var dir := (staging - objective.pos).normalized()
	var arty: Array[Unit] = []
	for u in army:
		if u.def_id == "artillery":
			arty.append(u)
	for a in arty:
		var reach := a.max_weapon_range(Cat.SURFACE) * 0.8
		w.order_move([a], objective.pos + dir * reach)
	# Drones e mísseis amaciam as defesas do objetivo.
	for r in _idle(["drone_recon"]):
		w.order_move([r], objective.pos)
	var defense := _defense_near(objective.pos, 400.0)
	if defense:
		for d in _idle(["drone_kamikaze"]):
			w.order_attack([d], defense)
		_strike_at(defense, ["cruise_strike", "rocket_swarm"])
	op = Op.BOMBARD
	_op_t = 0.0 if not arty.is_empty() else 22.0


func _bombard_step() -> void:
	if _op_t < 25.0:
		return
	var army := _members("army")
	var main: Array[Unit] = []
	var aa: Array[Unit] = []
	for u in army:
		if u.def_id == "aa_battery":
			aa.append(u)
		elif u.def_id != "artillery":
			main.append(u)
	if main.is_empty():
		_end_op(true)
		return
	w.order_move(main, objective.pos)
	if not aa.is_empty():
		w.order_move(aa, staging.lerp(objective.pos, 0.55))
	op = Op.ADVANCE
	_op_t = 0.0
	stats.advances += 1


func _advance_step() -> void:
	var army := _members("army")
	if objective.nation == n:
		stats.objectives += 1
		_consolidate(army)
		return
	if not objective.alive or not n.at_war_with(objective.nation if objective.nation else op_enemy):
		_end_op(false)
		return
	# Perdas pesadas: recuo ordenado para o ponto de partida.
	if army.is_empty() or _value(army) < _army_start * 0.35:
		stats.retreats += 1
		w.order_move(army, staging)
		_end_op(true)
		return
	if _op_t > 220.0:
		w.order_move(army, staging)
		_end_op(true)
		return
	# Reforços em ondas.
	var fresh := _idle(["infantry", "tank"])
	for u in fresh:
		_role[u.id] = "army"
	if not fresh.is_empty():
		w.order_move(fresh, objective.pos)
	# Quem chegou e parou: ataca defensores por perto ou insiste no objetivo.
	for u in army:
		if u.order != Unit.Order.IDLE:
			continue
		if u.def_id == "artillery":
			var reach := u.max_weapon_range(Cat.SURFACE) * 0.8
			if u.pos.distance_to(objective.pos) > reach * 1.2:
				w.order_move([u], objective.pos + (staging - objective.pos).normalized() * reach)
			continue
		var t := _nearest_enemy_unit(objective.pos, Cat.LAND, 420.0)
		if t and u.def_id != "aa_battery":
			w.order_attack([u], t)
		elif u.def_id != "aa_battery":
			var defense := _defense_near(objective.pos, 260.0)
			if defense:
				w.order_attack([u], defense)
			else:
				w.order_move([u], objective.pos + Vector2(rng.randf_range(-30, 30), rng.randf_range(-30, 30)))


## Objetivo tomado: trincheiras na nova frente e próximo alvo.
func _consolidate(army: Array[Unit]) -> void:
	var taken := objective
	var cost := float(GameData.building("trench").get("cost", 120))
	for i in 2:
		if n.money - cost < RESERVE:
			break
		var t := w.find_build_tile(n, "trench", taken.tile + Vector2i(rng.randi_range(-4, 4), rng.randi_range(-4, 4)), 4)
		if t.x >= 0 and w.construct(n, "trench", w.map.tile_center(t)) == "":
			stats.trenches += 1
	var next: Building = null
	if op_enemy and op_enemy.alive and n.at_war_with(op_enemy):
		next = _choose_objective(op_enemy, taken.pos)
	if next and _value(army) > _army_start * 0.5:
		objective = next
		staging = taken.pos
		w.order_move(army, staging)
		op = Op.STAGING
		_op_t = 0.0
	else:
		# Fica segurando a cidade tomada.
		w.order_move(army, taken.pos)
		_end_op(false)


func _end_op(retreat: bool) -> void:
	op = Op.NONE
	objective = null
	op_enemy = null
	_op_cooldown = (45.0 if retreat else 20.0) - aggression * 6.0
	for id in _role.keys():
		if _role[id] == "army":
			_role.erase(id)


## Defensores armados do inimigo perto de um ponto (SAM, base militar...).
func _defense_near(at: Vector2, radius: float) -> Building:
	_buf.clear()
	w.static_hash.query(at, radius, Cat.BUILDING, _buf)
	var best: Building = null
	var best_d := INF
	for b in _buf:
		if b.is_enemy_of(n) and b.is_targetable() and not b.weapons.is_empty() and (b.known_mask & n.bit):
			var d: float = b.pos.distance_squared_to(at)
			if d < best_d:
				best_d = d
				best = b
	return best


## Guarnição de infantaria nas trincheiras da fronteira.
func _garrison(threats: Array[Nation]) -> void:
	var want := 2 + aggression if not threats.is_empty() else 2
	var members := _members("garrison")
	if members.size() < want:
		for u in _idle(["infantry"]):
			if members.size() >= want:
				break
			_role[u.id] = "garrison"
			members.append(u)
	var trenches: Array[Building] = []
	for b in w.buildings:
		if b.nation == n and b.def_id == "trench" and b.functional():
			trenches.append(b)
	if trenches.is_empty():
		return
	var i := 0
	for u in members:
		if u.order != Unit.Order.IDLE or u.in_trench:
			continue
		var tr := trenches[(u.id + i) % trenches.size()]
		i += 1
		w.order_move([u], tr.pos + Vector2(rng.randf_range(-10, 10), rng.randf_range(-6, 6)))


## Paz: guarnição nas trincheiras e o grosso do exército perto da fronteira
## com o vizinho mais forte (sem cruzar).
func _peace_posture() -> void:
	var empty: Array[Nation] = []
	_garrison(empty)
	_expand()
	var neighbor := _strongest_neighbor()
	if neighbor == null:
		return
	var tiles := w.diplomacy.frontier_tiles(n, neighbor)
	if tiles.is_empty():
		return
	var post := w.map.tile_center(_pull_back(tiles[tiles.size() / 2], 6))
	if not w.map.is_land(post) or w.territory.owner_at(post) != n.id:
		return
	var far: Array[Unit] = []
	for u in _idle(LAND_ARMY + ["aa_battery"]):
		if u.pos.distance_to(post) > 450.0:
			far.append(u)
	if far.size() >= 3:
		w.order_move(far, post)


## Expansão: pequenos destacamentos tomam cidades neutras próximas.
func _expand() -> void:
	var members := _members("expand")
	if not members.is_empty() or n.capital == null:
		for u in members:
			if u.order == Unit.Order.IDLE:
				_role.erase(u.id) # chegou: volta ao exército
		return
	if _expand_in > 0.0:
		return
	_expand_in = 12.0
	var target: Building = null
	var best_d := 2600.0 * 2600.0
	for b in w.buildings:
		if b.def_id != "city" or b.nation != null or not b.alive or _unreachable.has(b.id):
			continue
		var d := b.pos.distance_squared_to(n.capital.pos)
		if d < best_d:
			best_d = d
			target = b
	if target == null:
		return
	var squad: Array[Unit] = []
	for u in _idle(["infantry", "tank"]):
		if squad.size() >= 3:
			break
		squad.append(u)
	if squad.size() < 2:
		return
	if w.pathfinder.find_path("land", squad[0].pos, target.pos).is_empty():
		_unreachable[target.id] = true
		return
	for u in squad:
		_role[u.id] = "expand"
	w.order_move(squad, target.pos)


## Feridos voltam para a base militar ou cidade mais próxima para tratar.
func _medevac() -> void:
	if not n.at_war():
		return
	for u in w.units:
		if not u.alive or u.nation != n or u.domain != "land" or u.hp_ratio() > 0.3:
			continue
		if _role.get(u.id, "") == "medevac":
			if u.hp_ratio() > 0.85:
				_role.erase(u.id)
			continue
		var haven := _nearest_own(u.pos, ["military_base", "city"])
		if haven and haven.pos.distance_to(u.pos) > 140.0:
			_role[u.id] = "medevac"
			w.order_move([u], haven.pos + Vector2(rng.randf_range(-40, 40), rng.randf_range(-40, 40)))


func _nearest_own(from: Vector2, types: Array) -> Building:
	var best: Building = null
	var best_d := INF
	for b in w.buildings:
		if b.nation != n or not b.functional() or not (b.def_id in types):
			continue
		var d := b.pos.distance_squared_to(from)
		if d < best_d:
			best_d = d
			best = b
	return best


## Inimigos detectados dentro do próprio território: manda quem está livre.
func _defend() -> void:
	var threat: SimEntity = null
	for u in w.units:
		if u.domain == "land" and u.is_enemy_of(n) and (u.detected_mask & n.bit) \
				and w.territory.owner_at(u.pos) == n.id:
			threat = u
			break
	if threat == null:
		return
	var near: Array[Unit] = []
	for u in _idle(LAND_ARMY + ["aa_battery"], false):
		var role: String = _role.get(u.id, "")
		if role == "army" or role == "medevac":
			continue
		if u.pos.distance_to(threat.pos) < 1500.0:
			near.append(u)
	if not near.is_empty():
		w.order_move(near, threat.pos)


# ---------------------------------------------------------------- Ar e mar

func _air_ops() -> void:
	var home := n.capital.pos if n.capital else Vector2.ZERO

	for f in _idle(["fighter"]):
		var threat := _enemy_air_near(home, 1400.0)
		if threat == null and objective:
			threat = _enemy_air_near(objective.pos, 900.0)
		if threat:
			w.order_attack([f], threat)
		elif op == Op.ADVANCE and objective and f.hp_ratio() > 0.5:
			# Cobertura aérea sobre o avanço.
			w.order_move([f], objective.pos.lerp(staging, 0.5))
		elif f.pos.distance_to(home) > 500.0:
			w.order_move([f], home + Vector2(rng.randf_range(-200, 200), rng.randf_range(-200, 200)))

	if n.at_war():
		var drones := _idle(["drone_kamikaze"])
		if drones.size() >= 3:
			for d in drones:
				var from := objective.pos if objective else d.pos
				var t: SimEntity = _nearest_enemy_unit(from, Cat.LAND | Cat.SEA, 1800.0)
				if t == null:
					t = _nearest_enemy_building(from, ["sam_site", "radar", "power_plant", "factory", "military_base"], 2600.0)
				if t:
					w.order_attack([d], t)

		for bmb in _idle(["bomber"]):
			if bmb.hp_ratio() < 0.6:
				continue
			var t: Building = _defense_near(objective.pos, 500.0) if objective else null
			if t == null:
				t = _nearest_enemy_building(bmb.pos, ["factory", "power_plant", "military_base", "airbase", "missile_silo"], 3500.0)
			if t:
				w.order_attack([bmb], t)

	# Reconhecimento: sobre o objetivo; na paz, espiona as cidades vizinhas.
	for r in _idle(["drone_recon"]):
		var cities: Array[Building] = []
		for b in w.buildings:
			if b.def_id == "city" and b.nation != null and b.nation != n:
				if b.is_enemy_of(n) or not n.at_war():
					cities.append(b)
		if objective:
			w.order_move([r], objective.pos)
		elif not cities.is_empty():
			var c := cities[rng.randi() % cities.size()]
			w.order_move([r], c.pos + Vector2(rng.randf_range(-250, 250), rng.randf_range(-250, 250)))


func _naval_ops() -> void:
	var port := w.first_building(n, "port")
	for d in _idle(["destroyer", "carrier"]):
		if port and d.pos.distance_to(port.pos) > 700.0:
			w.order_move([d], w.spawn_point_for(port, "sea"))
	if not n.at_war():
		return
	for s in _idle(["submarine"]):
		var t := _nearest_enemy_building(s.pos, ["city", "factory", "port"], 100000.0)
		if t == null:
			continue
		var water := w.map.nearest_water(t.tile, 30)
		if water.x >= 0:
			w.order_move([s], w.map.tile_center(water))


func _strikes() -> void:
	if not n.at_war():
		return
	var options := ["cruise_strike", "rocket_swarm", "ballistic_strike"]
	if aggression == MatchSettings.Aggression.AGGRESSIVE and w.time > 600.0 \
			and n.money > 7000.0 and rng.randf() < 0.3:
		options = ["nuke"]
	var target: Building = _defense_near(objective.pos, 500.0) if objective else null
	if target == null:
		var from := n.capital.pos if n.capital else Vector2.ZERO
		target = _nearest_enemy_building(from, ["factory", "power_plant", "missile_silo", "military_base", "airbase", "sam_site"], 100000.0)
	if target:
		_strike_at(target, options)


func _strike_at(target: Building, options: Array) -> void:
	options = options.duplicate()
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
		if not b.is_targetable() or not b.is_enemy_of(n) or not (b.def_id in types):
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
