class_name EconomySystem
extends RefCounted
## Dinheiro, energia, produção de unidades, obras e reparos.
##
## Renda = cidades + fábricas, proporcional à integridade (HP) de cada uma.
## Fábricas consomem energia das usinas; sem energia suficiente rendem e
## aceleram a produção só na proporção da energia disponível.
## Construções em ruínas não rendem nem produzem até serem reconstruídas.

const REPAIR_SECONDS := 20.0
const BASE_INCOME := 2.0

var w: World
var _recompute_in := 0.0


func _init(world: World) -> void:
	w = world


func tick(dt: float) -> void:
	_recompute_in -= dt
	if _recompute_in <= 0.0:
		_recompute_in = 1.0
		recompute_all()

	for n in w.nations:
		if not n.alive:
			continue
		n.money += n.income * dt
		for k in n.strike_cooldowns.keys():
			n.strike_cooldowns[k] = maxf(float(n.strike_cooldowns[k]) - dt, 0.0)

	for b in w.buildings:
		if not b.alive or b.nation == null:
			continue
		if b.constructing:
			_tick_construction(b, dt)
		elif b.repairing:
			_tick_repair(b, dt)
		elif b.functional() and not b.queue.is_empty():
			_tick_production(b, dt)


func recompute_all() -> void:
	for n in w.nations:
		n.power_capacity = 0
		n.power_use = 0
	var factories: Dictionary = {}
	for b in w.buildings:
		if b.nation == null or not b.functional():
			continue
		b.nation.power_capacity += int(b.def.get("power", 0))
		var use := int(b.def.get("power_use", 0))
		if use > 0:
			b.nation.power_use += use
			factories[b.nation] = factories.get(b.nation, 0.0) + b.hp_ratio()
	for n in w.nations:
		var powered := 1.0 if n.power_use == 0 else minf(1.0, float(n.power_capacity) / n.power_use)
		var income := BASE_INCOME
		for b in w.buildings:
			if b.nation != n or not b.functional():
				continue
			var inc := float(b.def.get("income", 0))
			if inc <= 0.0:
				continue
			if int(b.def.get("power_use", 0)) > 0:
				inc *= powered
			if b.is_capital:
				inc *= 2.0
			income += inc * b.hp_ratio()
		n.income = income
		var bonus := float(GameData.building("factory").get("production_bonus", 0.25))
		n.production_mult = 1.0 + bonus * float(factories.get(n, 0.0)) * powered


func _tick_production(b: Building, dt: float) -> void:
	var def := GameData.unit(b.queue[0])
	var build_time := maxf(float(def.get("build_time", 5)), 0.1)
	if w.sandbox:
		b.build_progress = 1.0
	else:
		b.build_progress += dt * b.nation.production_mult / build_time
	if b.build_progress >= 1.0:
		b.build_progress = 0.0
		var id: String = b.queue.pop_front()
		var u := w.spawn_unit(id, b.nation, w.spawn_point_for(b, def.get("domain", "land")))
		if u and u.is_air():
			u.home = b


func _tick_construction(b: Building, dt: float) -> void:
	var t := maxf(float(b.def.get("build_time", 20)), 0.1)
	b.construct_progress = minf(b.construct_progress + dt / t, 1.0)
	b.hp = maxf(b.hp, b.max_hp * (0.1 + 0.9 * b.construct_progress))
	if b.construct_progress >= 1.0:
		b.constructing = false
		b.hp = b.max_hp


func _tick_repair(b: Building, dt: float) -> void:
	b.hp = minf(b.hp + b.max_hp / REPAIR_SECONDS * dt, b.max_hp)
	# Volta a funcionar com 30% de integridade; o reparo segue até 100%.
	if b.ruined and b.hp >= b.max_hp * 0.3:
		b.ruined = false
	if b.hp >= b.max_hp:
		b.repairing = false
