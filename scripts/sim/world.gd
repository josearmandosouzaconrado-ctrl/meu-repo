class_name World
extends Node
## Simulação da partida. Guarda nações, unidades, construções e projéteis e
## roda os sistemas em ordem fixa a cada tick de física. Não desenha nada:
## o EntityRenderer lê o estado daqui.
##
## Comandos (usados pelo jogador e pela IA, com as mesmas regras):
##   order_move, order_attack, order_return, queue_unit, start_repair,
##   construct, launch_strike.

signal entity_destroyed(e: SimEntity)
signal entity_damaged(e: SimEntity, attacker: Nation)
signal building_captured(b: Building, old_owner: Nation, new_owner: Nation)
signal capital_fallen(b: Building, old_owner: Nation, new_owner: Nation)
signal nation_eliminated(n: Nation)
signal match_over(winner: Nation)
signal exploded(pos: Vector2, radius: float, nuclear: bool)
signal intercepted(pos: Vector2)
signal direct_fire(from: Vector2, to: Vector2, hit: bool)
signal swarm_detected(pos: Vector2, count: int)
signal missile_detected(p: Projectile)
signal unit_spawned(u: Unit)
signal war_declared(by: Nation, against: Nation)
signal peace_made(a: Nation, b: Nation)
signal peace_proposed(from: Nation, to: Nation)

const NO_NATION := 255

var map: MapData
var territory: Territory
var pathfinder: Pathfinder
var nations: Array[Nation] = []
var player: Nation
var units: Array[Unit] = []
var buildings: Array[Building] = []
var projectiles: Array[Projectile] = []

var static_hash := SpatialHash.new(256.0)
var dynamic_hash := SpatialHash.new(256.0)

var sandbox := false
var unit_cap := 80
var speed := 1.0
var paused := false
var over := false
var time := 0.0
var rng := RandomNumberGenerator.new()

var economy: EconomySystem
var detection: DetectionSystem
var movement: MovementSystem
var combat: CombatSystem
var capture: CaptureSystem
var diplomacy: DiplomacySystem
var fortification: FortificationSystem
var ais: Array[AIController] = []

var _next_id := 1
var _query_buf: Array = []
var _tile_index: Dictionary = {} # Vector2i -> Building


# ---------------------------------------------------------------- Montagem

## Cria nações, território, construções iniciais e exércitos.
## `nation_count` inclui o jogador (nação 0).
func setup(map_data: MapData, nation_count: int, starting_money: float,
		aggression: int, sandbox_mode: bool, seed_value: int, with_forces: bool = true) -> void:
	map = map_data
	sandbox = sandbox_mode
	rng.seed = seed_value
	territory = Territory.new(map)
	pathfinder = Pathfinder.new(map)
	economy = EconomySystem.new(self)
	detection = DetectionSystem.new(self)
	movement = MovementSystem.new(self)
	combat = CombatSystem.new(self)
	capture = CaptureSystem.new(self)
	diplomacy = DiplomacySystem.new(self)
	fortification = FortificationSystem.new(self)

	var capitals := _choose_capitals(nation_count)
	nation_count = capitals.size()
	for i in nation_count:
		var n := Nation.new()
		n.id = i
		n.bit = 1 << i
		var preset: Dictionary = GameData.nation_presets[i % GameData.nation_presets.size()]
		n.name = preset.get("name", "Nação %d" % (i + 1))
		n.color = Color(preset.get("color", "#ffffff"))
		n.money = starting_money
		n.is_player = i == 0
		nations.append(n)
		territory.colors.append(n.color)
	player = nations[0]

	territory.assign_initial(capitals)

	# Cidades: pertencem ao dono do território; uma por nação é a capital.
	for c in map.cities:
		var t: Vector2i = c.tile
		var o := territory.owner_at_tile(t)
		var b := spawn_building("city", nations[o] if o != Territory.NONE else null, t)
		b.display_name = c.name
		b.known_mask = _all_bits() # cidades são conhecidas por todos
		if t in capitals:
			b.is_capital = true
			b.max_hp *= 1.5
			b.hp = b.max_hp
			b.nation.capital = b

	for n in nations:
		if with_forces:
			_place_starting_base(n)
		if not n.is_player and with_forces:
			var ai := AIController.new(self, n, aggression)
			n.ai = ai
			ais.append(ai)
	economy.recompute_all()
	detection.tick(1.0)
	diplomacy.rebuild_frontier()
	diplomacy.tick(0.0)


func _all_bits() -> int:
	var mask := 0
	for n in nations:
		mask |= n.bit
	return mask


## Capitais bem espalhadas: começa por uma cidade e escolhe sempre a mais
## distante das já escolhidas.
func _choose_capitals(count: int) -> Array[Vector2i]:
	var out: Array[Vector2i] = []
	if map.cities.is_empty():
		return out
	out.append(map.cities[rng.randi() % map.cities.size()].tile)
	while out.size() < mini(count, map.cities.size()):
		var best := Vector2i.ZERO
		var best_d := -1.0
		for c in map.cities:
			var t: Vector2i = c.tile
			var d := INF
			for o in out:
				d = minf(d, Vector2(o).distance_to(Vector2(t)))
			if d > best_d:
				best_d = d
				best = t
		out.append(best)
	return out


func _place_starting_base(n: Nation) -> void:
	if n.capital == null:
		return
	var center := n.capital.tile
	var plan := ["factory", "factory", "power_plant", "military_base", "airbase",
		"radar", "sam_site", "sam_site", "missile_silo"]
	for def_id in plan:
		var t := find_build_tile(n, def_id, center, 14)
		if t.x >= 0:
			spawn_building(def_id, n, t)
	var port_tile := find_build_tile(n, "port", center, 40)
	if port_tile.x >= 0:
		spawn_building("port", n, port_tile)

	# Exército inicial.
	var base := first_building(n, "military_base")
	if base:
		for id in ["infantry", "infantry", "infantry", "infantry", "tank", "tank", "artillery", "aa_battery"]:
			spawn_unit(id, n, spawn_point_for(base, "land"))
	var airbase := first_building(n, "airbase")
	if airbase:
		for id in ["fighter", "fighter", "drone_recon", "drone_kamikaze", "drone_kamikaze"]:
			spawn_unit(id, n, spawn_point_for(airbase, "air"))
	var port := first_building(n, "port")
	if port:
		spawn_unit("destroyer", n, spawn_point_for(port, "sea"))


# ---------------------------------------------------------------- Tick

## Entidades se referenciam (nação <-> capital, IA <-> nação, alvos...):
## quebra os ciclos para o RefCounted liberar a memória ao sair da partida.
func _exit_tree() -> void:
	for n in nations:
		n.ai = null
		n.capital = null
	for e in units + buildings + projectiles:
		e.nation = null
		for slot in e.weapons:
			slot.target = null
	for u in units:
		u.order_target = null
		u.chase = null
		u.home = null
	for p in projectiles:
		p.target = null
	ais.clear()
	units.clear()
	buildings.clear()
	projectiles.clear()
	nations.clear()
	player = null
	_tile_index.clear()


func _physics_process(delta: float) -> void:
	if paused or over or map == null:
		return
	step(delta * speed)


func step(dt: float) -> void:
	time += dt
	_rebuild_dynamic_hash()
	economy.tick(dt)
	detection.tick(dt)
	movement.tick(dt)
	combat.tick(dt)
	capture.tick(dt)
	fortification.tick(dt)
	diplomacy.tick(dt)
	for ai in ais:
		ai.tick(dt)
	_cleanup()
	territory.flush()


func _rebuild_dynamic_hash() -> void:
	dynamic_hash.clear()
	for u in units:
		if u.alive:
			dynamic_hash.insert(u)
	for p in projectiles:
		if p.alive and p.interceptable:
			dynamic_hash.insert(p)


func _cleanup() -> void:
	var i := units.size() - 1
	while i >= 0:
		var u := units[i]
		if not u.alive:
			if u.nation:
				u.nation.unit_count -= 1
			_release(u)
			units.remove_at(i)
		i -= 1
	i = projectiles.size() - 1
	while i >= 0:
		var p := projectiles[i]
		if not p.alive:
			if p.homing and p.target != null:
				p.target.incoming = maxi(p.target.incoming - 1, 0)
			p.target = null
			projectiles.remove_at(i)
		i -= 1
	i = buildings.size() - 1
	while i >= 0:
		if not buildings[i].alive:
			static_hash.remove(buildings[i])
			_tile_index.erase(buildings[i].tile)
			_release(buildings[i])
			buildings.remove_at(i)
		i -= 1


## Solta as referências de uma entidade que saiu da simulação.
func _release(e: SimEntity) -> void:
	for slot in e.weapons:
		slot.target = null
	if e is Unit:
		e.order_target = null
		e.chase = null
		e.home = null


# ---------------------------------------------------------------- Consultas

## Entidades vivas a até `radius` de `center` com categoria em `mask`.
func query(center: Vector2, radius: float, mask: int, out: Array) -> void:
	if mask & Cat.BUILDING:
		static_hash.query(center, radius, Cat.BUILDING, out)
	if mask & ~Cat.BUILDING:
		dynamic_hash.query(center, radius, mask & ~Cat.BUILDING, out)


## Entidade mais próxima de um toque, visível para `viewer`.
func pick(world_pos: Vector2, radius: float, viewer: Nation) -> SimEntity:
	_query_buf.clear()
	query(world_pos, radius, Cat.LAND | Cat.AIR | Cat.SEA | Cat.BUILDING, _query_buf)
	var best: SimEntity = null
	var best_d := INF
	for e in _query_buf:
		if e.nation != viewer:
			if e is Building and (e.known_mask & viewer.bit) == 0:
				continue
			if not (e is Building) and not e.visible_to(viewer):
				continue
		var d: float = e.pos.distance_squared_to(world_pos)
		# Unidades têm prioridade sobre construções no mesmo lugar.
		if e is Building:
			d += radius * radius * 0.25
		if d < best_d:
			best_d = d
			best = e
	return best


func first_building(n: Nation, def_id: String) -> Building:
	for b in buildings:
		if b.nation == n and b.def_id == def_id and b.alive:
			return b
	return null


func buildings_of(n: Nation, def_id: String = "", functional_only: bool = false) -> Array[Building]:
	var out: Array[Building] = []
	for b in buildings:
		if b.nation == n and (def_id == "" or b.def_id == def_id):
			if not functional_only or b.functional():
				out.append(b)
	return out


func units_of(n: Nation, domain: String = "") -> Array[Unit]:
	var out: Array[Unit] = []
	for u in units:
		if u.alive and u.nation == n and (domain == "" or u.domain == domain):
			out.append(u)
	return out


func building_at_tile(t: Vector2i) -> Building:
	return _tile_index.get(t)


## Local de construção válido: terra do próprio território, longe de outras
## construções (e no litoral, para portos). Busca em volta de `center`.
func find_build_tile(n: Nation, def_id: String, center: Vector2i, radius: int) -> Vector2i:
	var best := Vector2i(-1, -1)
	var best_d := INF
	for attempt in 300:
		var t := center + Vector2i(rng.randi_range(-radius, radius), rng.randi_range(-radius, radius))
		if not can_build_at(n, def_id, t):
			continue
		var d := Vector2(t).distance_squared_to(Vector2(center))
		# Um pouco de distância mínima da capital, para não empilhar tudo.
		if d < 9.0:
			continue
		if d < best_d:
			best_d = d
			best = t
	return best


func can_build_at(n: Nation, def_id: String, t: Vector2i) -> bool:
	if not map.is_land_tile(t) or territory.owner_at_tile(t) != n.id:
		return false
	var def := GameData.building(def_id)
	if def.get("coastal", false) and not map.is_coastal(t):
		return false
	var p := map.tile_center(t)
	_query_buf.clear()
	# Trincheiras podem formar linhas: espaçamento menor.
	var spacing := 1.9 if def.get("fortification", false) else 2.6
	static_hash.query(p, map.tile_px * spacing, Cat.BUILDING, _query_buf)
	return _query_buf.is_empty()


## Onde uma unidade nova aparece ao sair de uma construção.
func spawn_point_for(b: SimEntity, domain: String) -> Vector2:
	var jitter := Vector2(rng.randf_range(-20, 20), rng.randf_range(-20, 20))
	if domain == "sea":
		var tile := map.tile_of(b.pos)
		var w := map.nearest_water(tile, 8)
		if w.x >= 0:
			return map.tile_center(w)
		return b.pos
	if domain == "land":
		var p := b.pos + jitter
		return p if map.is_land(p) else b.pos
	return b.pos + jitter


# ---------------------------------------------------------------- Criação

func spawn_unit(def_id: String, n: Nation, at: Vector2) -> Unit:
	var def := GameData.unit(def_id)
	if def.is_empty():
		push_error("Unidade desconhecida: %s" % def_id)
		return null
	var u := Unit.new()
	u.id = _next_id
	_next_id += 1
	u.kind = SimEntity.Kind.UNIT
	u.def_id = def_id
	u.def = def
	u.nation = n
	u.pos = at
	u.domain = def.get("domain", "land")
	u.cat = Cat.of_domain(u.domain)
	u.max_hp = float(def.get("hp", 100))
	u.hp = u.max_hp
	u.speed = float(def.get("speed", 10))
	u.sight = float(def.get("sight", 200))
	u.stealth = float(def.get("stealth", 0))
	u.turn_rate = float(def.get("turn_rate", 3.0))
	u.role = def.get("role", "")
	u.kamikaze = def.get("kamikaze", {})
	u.can_capture = def.get("capture", false)
	u.heading = rng.randf() * TAU
	u.order_pos = at
	u.setup_weapons(def.get("weapons", []))
	u.detected_mask = n.bit
	if u.is_air():
		u.home = _nearest_airfield(n, at)
	units.append(u)
	n.unit_count += 1
	unit_spawned.emit(u)
	return u


func spawn_building(def_id: String, n: Nation, t: Vector2i, under_construction: bool = false) -> Building:
	var def := GameData.building(def_id)
	var b := Building.new()
	b.id = _next_id
	_next_id += 1
	b.kind = SimEntity.Kind.BUILDING
	b.def_id = def_id
	b.def = def
	b.nation = n
	b.tile = t
	b.pos = map.tile_center(t)
	b.cat = Cat.BUILDING
	b.max_hp = float(def.get("hp", 500))
	b.hp = b.max_hp
	b.sight = float(def.get("sight", 160))
	b.radar = def.get("radar", false)
	b.produces = def.get("produces", "")
	b.display_name = def.get("name", def_id)
	b.setup_weapons(def.get("weapons", []))
	if n:
		b.known_mask = n.bit
		b.detected_mask = n.bit
	if under_construction and not sandbox:
		b.constructing = true
		b.construct_progress = 0.0
		b.hp = b.max_hp * 0.1
	buildings.append(b)
	static_hash.insert(b)
	_tile_index[t] = b
	return b


func launch_projectile(proj_id: String, n: Nation, origin: Vector2, target_pos: Vector2,
		target: SimEntity, damage: float, splash: float, hit_chance: float, hit_mask: int,
		nuclear: bool = false) -> Projectile:
	var pd := GameData.projectile(proj_id)
	var p := Projectile.new()
	p.id = _next_id
	_next_id += 1
	p.kind = SimEntity.Kind.PROJECTILE
	p.def_id = proj_id
	p.pdef = pd
	p.nation = n
	p.pos = origin
	p.origin = origin
	p.target_pos = target_pos
	p.target = target
	p.speed = float(pd.get("speed", 300))
	p.arc = float(pd.get("arc", 0.0))
	p.homing = pd.get("homing", false)
	p.interceptable = pd.get("interceptable", false)
	p.evasion = float(pd.get("evasion", 0.0))
	p.color = Color(pd.get("color", "#ffffff"))
	p.damage = damage
	p.splash = splash
	p.hit_chance = hit_chance
	p.hit_mask = hit_mask
	p.nuclear = nuclear
	p.total = maxf(origin.distance_to(target_pos), 1.0)
	p.heading = (target_pos - origin).angle()
	p.cat = Cat.MISSILE
	p.max_hp = 1.0
	p.hp = 1.0
	p.detected_mask = n.bit if n else 0
	if target:
		target.incoming += 1
	projectiles.append(p)
	return p


func _nearest_airfield(n: Nation, at: Vector2) -> SimEntity:
	var best: SimEntity = null
	var best_d := INF
	for b in buildings:
		if b.nation == n and b.def_id == "airbase" and b.functional():
			var d := b.pos.distance_squared_to(at)
			if d < best_d:
				best_d = d
				best = b
	for u in units:
		if u.alive and u.nation == n and u.def.get("airfield", false):
			var d := u.pos.distance_squared_to(at)
			if d < best_d:
				best_d = d
				best = u
	return best


# ---------------------------------------------------------------- Dano

func damage(e: SimEntity, amount: float, attacker: Nation) -> void:
	if not e.alive or amount <= 0.0:
		return
	if e is Building and e.ruined:
		return
	if e is Unit and e.cover > 0.0:
		amount *= 1.0 - e.cover # trincheira / tropa entrincheirada
	e.hp -= amount
	e.last_damage_time = time
	entity_damaged.emit(e, attacker)
	if e.hp > 0.0:
		return
	e.hp = 0.0
	if e is Building:
		var b := e as Building
		if b.constructing:
			b.alive = false # obra destruída some
		else:
			b.ruined = true # vira ruína: precisa de reconstrução
			b.queue.clear()
			b.build_progress = 0.0
			b.repairing = false
	else:
		e.alive = false
		if e is Projectile:
			intercepted.emit(e.pos)
			return
	entity_destroyed.emit(e)


## Explosão com dano em área (cai até 50% na borda). Só fere quem está em
## guerra com o atacante (e construções neutras).
func explode(at: Vector2, radius: float, amount: float, attacker: Nation, mask: int,
		nuclear: bool = false) -> void:
	if radius <= 0.0:
		radius = 6.0
	var hits: Array = []
	query(at, radius, mask, hits)
	for e in hits:
		if attacker != null and e.nation != null and not e.nation.at_war_with(attacker):
			continue
		var falloff: float = 1.0 - 0.5 * (e.pos.distance_to(at) / radius)
		damage(e, amount * falloff, attacker)
	exploded.emit(at, radius, nuclear)


# ---------------------------------------------------------------- Comandos

## Move (em "ataque em movimento": param para lutar no caminho) em formação.
func order_move(group: Array, target: Vector2) -> void:
	var slots := _formation(group.size(), 30.0)
	var i := 0
	for u in group:
		if not (u is Unit) or not u.alive:
			continue
		var dest := target + slots[i]
		i += 1
		u.order = Unit.Order.MOVE
		u.order_target = null
		u.chase = null
		u.order_pos = dest
		movement.plan_path(u)


func order_attack(group: Array, target: SimEntity) -> void:
	for u in group:
		if not (u is Unit) or not u.alive:
			continue
		u.order = Unit.Order.ATTACK
		u.order_target = target
		u.order_pos = target.pos
		u.chase = null
		movement.plan_path(u)


func order_return(group: Array) -> void:
	for u in group:
		if u is Unit and u.alive and u.is_air():
			u.order = Unit.Order.RETURN_BASE
			u.order_target = null


func _formation(count: int, spacing: float) -> Array[Vector2]:
	var out: Array[Vector2] = []
	var side := ceili(sqrt(float(count)))
	for k in count:
		var gx := k % side
		var gy := k / side
		out.append(Vector2(gx - (side - 1) * 0.5, gy - (side - 1) * 0.5) * spacing)
	return out


## Coloca uma unidade na fila de uma construção. Retorna "" ou o motivo da recusa.
func queue_unit(b: Building, unit_id: String) -> String:
	var def := GameData.unit(unit_id)
	if def.is_empty() or b == null:
		return "Unidade inválida"
	if not b.functional():
		return "Construção fora de operação"
	if b.produces != def.get("domain", ""):
		return "Esta construção não produz %s" % def.get("name", unit_id)
	if b.nation.unit_count + _queued_count(b.nation) >= unit_cap:
		return "Limite de %d unidades atingido" % unit_cap
	if b.queue.size() >= 5:
		return "Fila cheia"
	if not b.nation.spend(float(def.get("cost", 0)), sandbox):
		return "Dinheiro insuficiente"
	b.queue.append(unit_id)
	return ""


func _queued_count(n: Nation) -> int:
	var c := 0
	for b in buildings:
		if b.nation == n:
			c += b.queue.size()
	return c


func start_repair(b: Building) -> String:
	if b == null or not b.needs_repair():
		return "Nada para reparar"
	if not b.nation.spend(b.repair_cost(), sandbox):
		return "Dinheiro insuficiente"
	b.repairing = true
	if sandbox:
		b.hp = b.max_hp
		b.ruined = false
		b.repairing = false
	return ""


func construct(n: Nation, def_id: String, world_pos: Vector2) -> String:
	var def := GameData.building(def_id)
	if def.is_empty():
		return "Construção inválida"
	var t := map.tile_of(world_pos)
	if not map.is_land_tile(t):
		return "Precisa ser em terra"
	if territory.owner_at_tile(t) != n.id:
		return "Fora do seu território"
	if def.get("coastal", false) and not map.is_coastal(t):
		return "Portos precisam ficar no litoral"
	if not can_build_at(n, def_id, t):
		return "Muito perto de outra construção"
	if not n.spend(float(def.get("cost", 0)), sandbox):
		return "Dinheiro insuficiente"
	var b := spawn_building(def_id, n, t, true)
	if def_id == "city":
		var names: Array = GameData.city_names
		b.display_name = "Nova %s" % names[rng.randi() % names.size()] if not names.is_empty() else "Cidade"
	return ""


## Ataque estratégico (míssil de cruzeiro, balístico, enxame de foguetes, nuclear).
func strike_error(n: Nation, strike_id: String, target: Vector2 = Vector2.INF) -> String:
	var s := GameData.strike(strike_id)
	if s.is_empty():
		return "Ataque inválido"
	if not sandbox and float(n.strike_cooldowns.get(strike_id, 0.0)) > 0.0:
		return "Recarregando (%ds)" % ceili(n.strike_cooldowns[strike_id])
	if not n.can_afford(float(s.get("cost", 0)), sandbox):
		return "Dinheiro insuficiente"
	if target != Vector2.INF:
		var o := territory.owner_at(target)
		if o != n.id and o != Territory.NONE and o < nations.size() and not n.at_war_with(nations[o]):
			return "Em paz com %s — declare guerra antes" % nations[o].name
	if _strike_launcher(n, s, target) == null:
		var kinds: Array = s.get("launch_from", [])
		var names := []
		for k in kinds:
			names.append(GameData.building(k).get("name", k))
		if target == Vector2.INF:
			return "Precisa de: %s" % " ou ".join(names)
		return "Fora de alcance de %s" % " ou ".join(names)
	return ""


func launch_strike(n: Nation, strike_id: String, target: Vector2) -> String:
	var err := strike_error(n, strike_id, target)
	if err != "":
		return err
	var s := GameData.strike(strike_id)
	var launcher := _strike_launcher(n, s, target)
	n.spend(float(s.get("cost", 0)), sandbox)
	n.strike_cooldowns[strike_id] = 0.0 if sandbox else float(s.get("cooldown", 10))
	var salvo := int(s.get("salvo", 1))
	var spread := float(s.get("spread", 0.0))
	for k in salvo:
		var aim := target
		if salvo > 1:
			aim += Vector2.from_angle(rng.randf() * TAU) * rng.randf() * spread
		launch_projectile(s.get("projectile", "cruise"), n, launcher.pos, aim, null,
			float(s.get("damage", 100)), float(s.get("splash", 30)), 1.0, Cat.SURFACE,
			s.get("nuclear", false))
	return ""


func _strike_launcher(n: Nation, s: Dictionary, target: Vector2) -> Building:
	var kinds: Array = s.get("launch_from", [])
	var reach := float(s.get("range", 1000))
	var best: Building = null
	var best_d := INF
	for b in buildings:
		if b.nation != n or not b.functional() or not (b.def_id in kinds):
			continue
		var d := 0.0 if target == Vector2.INF else b.pos.distance_to(target)
		if d <= reach and d < best_d:
			best_d = d
			best = b
	return best


# ---------------------------------------------------------------- Fim de jogo

func check_elimination() -> void:
	for n in nations:
		if not n.alive:
			continue
		var has_city := false
		for b in buildings:
			if b.nation == n and b.def_id == "city":
				has_city = true
				break
		if not has_city:
			_eliminate(n)
	var alive_nations := nations.filter(func(x: Nation) -> bool: return x.alive)
	if not player.alive or alive_nations.size() <= 1:
		over = true
		match_over.emit(alive_nations[0] if alive_nations.size() == 1 else null)


func _eliminate(n: Nation) -> void:
	n.alive = false
	for u in units:
		if u.nation == n:
			u.alive = false
	for b in buildings:
		if b.nation == n:
			b.nation = null
			b.queue.clear()
	for i in territory.owner.size():
		if territory.owner[i] == n.id:
			territory.set_owner(Vector2i(i % map.size.x, i / map.size.x), Territory.NONE)
	nation_eliminated.emit(n)
