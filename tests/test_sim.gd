extends Node
## Testes headless da simulação. Rodar:
##   godot --headless --path . res://tests/test_sim.tscn

var _failures := 0


func _ready() -> void:
	await _test_generated_match()
	_test_production_and_economy()
	_test_land_path_and_capture()
	_test_air_defense()
	_test_kamikaze_and_repair()
	_test_strikes()
	_test_bomber()
	_test_peace_and_war()
	_test_trenches()
	_test_frontier()
	await _test_ai_battle()
	print("\n%s (%d falha(s))" % ["OK" if _failures == 0 else "FALHOU", _failures])
	get_tree().quit(1 if _failures else 0)


# Mapa sintético: tudo terra, com um mar na faixa de baixo.
func _flat_map(w: int = 80, h: int = 50) -> MapData:
	var m := MapData.new()
	m.size = Vector2i(w, h)
	m.tile_px = 16
	m.world_rect = Rect2(Vector2.ZERO, Vector2(w, h) * 16)
	m.land.resize(w * h)
	for y in h:
		for x in w:
			m.land[y * w + x] = 1 if y < h - 10 else 0
	m.cities = [{ "name": "A", "tile": Vector2i(10, 15) }, { "name": "B", "tile": Vector2i(70, 15) }]
	return m


func _new_world(m: MapData, nations: int = 2, forces: bool = false, money: float = 5000.0,
		at_war: bool = true) -> World:
	var w := World.new()
	add_child(w)
	w.set_physics_process(false) # os testes chamam step() manualmente
	w.setup(m, nations, money, 1, false, 7, forces)
	if at_war:
		w.diplomacy.set_all_at_war()
	return w


func _run(w: World, seconds: float, dt: float = 1.0 / 30.0) -> void:
	var t := 0.0
	while t < seconds and not w.over:
		w.step(dt)
		t += dt


func _test_generated_match() -> void:
	print("Partida gerada")
	var m := MapData.generate(Vector2i(240, 150), 16, 1337, 20)
	_check(m.cities.size() >= 8, "mapa tem cidades (%d)" % m.cities.size())
	var w := _new_world(m, 4, true, 2000.0)
	_check(w.nations.size() == 4, "4 nações")
	for n in w.nations:
		_check(n.capital != null and n.capital.nation == n, "%s tem capital" % n.name)
		_check(w.territory.tiles_of(n.id) > 200, "%s tem território (%d tiles)" % [n.name, w.territory.tiles_of(n.id)])
		_check(w.first_building(n, "military_base") != null, "%s tem base militar" % n.name)
		_check(w.units_of(n).size() >= 8, "%s tem exército inicial (%d)" % [n.name, w.units_of(n).size()])
	_check(w.ais.size() == 3, "3 IAs")
	w.queue_free()
	await get_tree().process_frame


func _test_production_and_economy() -> void:
	print("Economia e produção")
	var w := _new_world(_flat_map())
	var p := w.player
	var base := w.spawn_building("military_base", p, Vector2i(14, 15))
	w.economy.recompute_all()
	var money0 := p.money
	_check(p.income > 2.0, "cidade gera renda (%.1f/s)" % p.income)
	_check(w.queue_unit(base, "tank") == "", "pode encomendar blindado")
	_check(is_equal_approx(p.money, money0 - 260.0), "custo debitado")
	_check(w.queue_unit(base, "fighter") != "", "base terrestre não produz caça")
	_run(w, 10.0)
	_check(w.units_of(p, "land").size() == 1, "blindado produzido")
	_check(p.money > money0 - 260.0, "dinheiro voltou a subir com a renda")
	# Fábrica sem energia rende menos que com usina.
	var f := w.spawn_building("factory", p, Vector2i(18, 18))
	w.economy.recompute_all()
	var no_power := p.income
	w.spawn_building("power_plant", p, Vector2i(22, 18))
	w.economy.recompute_all()
	_check(p.income > no_power, "usina aumenta a renda da fábrica (%.1f -> %.1f)" % [no_power, p.income])
	_check(p.production_mult > 1.0, "fábrica acelera produção (x%.2f)" % p.production_mult)
	w.queue_free()


func _test_land_path_and_capture() -> void:
	print("Movimento e captura")
	var w := _new_world(_flat_map())
	var p := w.player
	var enemy := w.nations[1]
	var tank := w.spawn_unit("tank", enemy, w.map.tile_center(Vector2i(40, 15)))
	var dest := w.map.tile_center(Vector2i(40, 36)) # perto da água
	w.order_move([tank], dest)
	_check(not tank.path.is_empty(), "caminho terrestre encontrado")
	_run(w, 30.0)
	_check(tank.pos.distance_to(dest) < 2.0, "blindado chegou ao destino")
	var sea := w.map.tile_center(Vector2i(40, 45))
	w.order_move([tank], sea)
	_run(w, 15.0)
	_check(w.map.is_land(tank.pos), "blindado não entra no mar")

	# Cidade A (jogador) sem defesa: o blindado inimigo ocupa e elimina o jogador.
	var city := p.capital
	_check(city != null and city.def_id == "city", "jogador tem capital")
	var over := [false]
	w.match_over.connect(func(_winner: Nation) -> void: over[0] = true)
	w.order_move([tank], city.pos)
	_run(w, 80.0)
	_check(city.nation == enemy, "capital capturada")
	_check(not p.alive and over[0], "jogador eliminado ao perder todas as cidades")
	w.queue_free()


func _test_air_defense() -> void:
	print("Defesa antiaérea")
	var w := _new_world(_flat_map())
	var p := w.player
	var enemy := w.nations[1]
	w.spawn_building("radar", p, Vector2i(20, 20))
	w.spawn_building("sam_site", p, Vector2i(24, 20))
	var target := w.spawn_building("factory", p, Vector2i(24, 24))
	var intercepted := [0]
	w.intercepted.connect(func(_pos: Vector2) -> void: intercepted[0] += 1)
	# Mísseis chegando um a um: a defesa dá conta da maioria.
	for i in 6:
		w.launch_projectile("cruise", enemy, w.map.tile_center(Vector2i(75, 5 + i)), target.pos,
			null, 200.0, 40.0, 1.0, Cat.SURFACE)
		_run(w, 2.5)
	_run(w, 5.0)
	_check(intercepted[0] >= 4, "SAM abate mísseis em sequência (%d/6)" % intercepted[0])
	# Enxame simultâneo satura a defesa: parte passa.
	intercepted[0] = 0
	var hp0 := target.hp
	for i in 12:
		w.launch_projectile("cruise", enemy, w.map.tile_center(Vector2i(75, 2 + i)), target.pos,
			null, 200.0, 40.0, 1.0, Cat.SURFACE)
	_run(w, 8.0)
	_check(intercepted[0] < 12 and target.hp < hp0, "enxame satura a defesa (%d/12 abatidos)" % intercepted[0])
	var radar := w.building_at_tile(Vector2i(20, 20))
	var drone := w.spawn_unit("drone_kamikaze", enemy, w.map.tile_center(Vector2i(60, 20)))
	radar.known_mask |= enemy.bit
	w.order_attack([drone], radar)
	_run(w, 10.0)
	_check(not drone.alive, "drone kamikaze abatido ou detonado")
	w.queue_free()


func _test_kamikaze_and_repair() -> void:
	print("Kamikaze e reconstrução")
	var w := _new_world(_flat_map())
	var p := w.player
	var enemy := w.nations[1]
	var factory := w.spawn_building("factory", p, Vector2i(30, 10))
	w.spawn_building("power_plant", p, Vector2i(26, 10))
	for i in 8:
		var d := w.spawn_unit("drone_kamikaze", enemy, w.map.tile_center(Vector2i(55, 5 + i)))
		w.order_attack([d], factory)
	_run(w, 15.0)
	_check(factory.ruined, "8 drones kamikaze arruinaram a fábrica (hp %.0f)" % factory.hp)
	w.economy.recompute_all()
	var income_ruined := p.income
	p.money = 5000.0
	_check(w.start_repair(factory) == "", "reparo iniciado")
	_check(p.money < 5000.0, "reparo custa dinheiro")
	_run(w, 21.0)
	_check(factory.functional() and factory.hp >= factory.max_hp - 0.1, "fábrica reconstruída")
	w.economy.recompute_all()
	_check(p.income > income_ruined, "renda volta após reconstrução")
	w.queue_free()


func _test_strikes() -> void:
	print("Ataques estratégicos")
	var w := _new_world(_flat_map())
	var p := w.player
	var enemy := w.nations[1]
	_check(w.strike_error(p, "ballistic_strike") != "", "sem silo não lança balístico")
	w.spawn_building("missile_silo", p, Vector2i(12, 20))
	var target := w.spawn_building("factory", enemy, Vector2i(68, 20))
	_check(w.launch_strike(p, "ballistic_strike", target.pos) == "", "balístico lançado")
	_check(w.strike_error(p, "ballistic_strike", target.pos).begins_with("Recarregando"), "recarga após lançamento")
	_run(w, 6.0)
	_check(target.hp < target.max_hp, "balístico causou dano (hp %.0f)" % target.hp)
	var boom := [false]
	w.exploded.connect(func(_p: Vector2, _r: float, nuclear: bool) -> void: boom[0] = boom[0] or nuclear)
	p.money = 10000.0
	_check(w.launch_strike(p, "nuke", target.pos) == "", "nuclear lançado")
	_run(w, 6.0)
	_check(boom[0] and target.ruined, "explosão nuclear arruinou o alvo")
	w.queue_free()


func _test_bomber() -> void:
	print("Bombardeiro")
	var w := _new_world(_flat_map())
	var p := w.player
	var enemy := w.nations[1]
	var airbase := w.spawn_building("airbase", p, Vector2i(14, 20))
	var bomber := w.spawn_unit("bomber", p, airbase.pos)
	var target := w.spawn_building("power_plant", enemy, Vector2i(66, 22))
	target.known_mask |= p.bit
	w.order_attack([bomber], target)
	_run(w, 20.0)
	_check(target.hp < target.max_hp, "bombardeio causou dano (hp %.0f)" % target.hp)
	_check(bomber.order == Unit.Order.RETURN_BASE or bomber.order == Unit.Order.IDLE, "bombardeiro volta para a base")
	w.queue_free()


func _test_peace_and_war() -> void:
	print("Paz e guerra")
	var w := _new_world(_flat_map(), 2, false, 5000.0, false)
	var p := w.player
	var enemy := w.nations[1]
	_check(not p.at_war_with(enemy), "partida começa em paz")
	# Em paz: tanque inimigo na capital do jogador não atira nem ocupa.
	var tank := w.spawn_unit("tank", enemy, p.capital.pos + Vector2(30, 0))
	var inf := w.spawn_unit("infantry", p, p.capital.pos + Vector2(40, 0))
	w.spawn_building("missile_silo", p, Vector2i(12, 20))
	_run(w, 15.0)
	_check(inf.hp == inf.max_hp and tank.hp == tank.max_hp, "em paz ninguém atira")
	_check(p.capital.nation == p, "em paz não ocupa território")
	_check(w.strike_error(p, "ballistic_strike", enemy.capital.pos).begins_with("Em paz"), "em paz não lança mísseis")
	var declared := [0]
	w.war_declared.connect(func(_a: Nation, _b: Nation) -> void: declared[0] += 1)
	_check(w.diplomacy.declare_war(p, enemy) == "", "jogador declara guerra")
	_check(declared[0] == 1 and enemy.at_war_with(p), "guerra vale para os dois lados")
	_run(w, 8.0)
	_check(tank.hp < tank.max_hp or inf.hp < inf.max_hp, "em guerra há combate")
	# Paz: a IA aceita se estiver perdendo; depois há trégua.
	w.diplomacy._war_since[DiplomacySystem.pair(p, enemy)] = w.time - 200.0
	enemy.ai = AIController.new(w, enemy, 1)
	p.strength = 5000.0
	enemy.strength = 100.0
	_check(w.diplomacy.propose_peace(p, enemy) == "", "IA perdendo aceita a paz")
	_check(not p.at_war_with(enemy), "paz assinada")
	_check(w.diplomacy.declare_war(p, enemy).begins_with("Trégua"), "trégua impede nova guerra imediata")
	enemy.ai = null
	w.queue_free()


func _test_trenches() -> void:
	print("Trincheiras")
	var w := _new_world(_flat_map())
	var p := w.player
	var enemy := w.nations[1]
	var trench_tile := p.capital.tile + Vector2i(0, 7)
	_check(w.construct(p, "trench", w.map.tile_center(trench_tile)) == "", "trincheira em construção")
	_check(w.construct(p, "trench", w.map.tile_center(trench_tile + Vector2i(2, 0))) == "", "trincheiras podem formar linha")
	_run(w, 9.0)
	var trench := w.building_at_tile(trench_tile)
	_check(trench != null and trench.functional(), "trincheira pronta")
	var dug := w.spawn_unit("infantry", p, trench.pos)
	var open := w.spawn_unit("infantry", p, w.map.tile_center(p.capital.tile + Vector2i(6, 14)))
	_run(w, 14.0)
	_check(dug.in_trench and dug.dig > 0.99, "infantaria entrincheirada (dig %.2f)" % dug.dig)
	_check(open.dig > 0.9 and not open.in_trench, "tropa parada cava sozinha")
	_check(dug.cover > open.cover and dug.cover >= 0.7, "trincheira protege mais (%.2f vs %.2f)" % [dug.cover, open.cover])
	w.damage(dug, 100.0, enemy)
	w.damage(open, 100.0, enemy)
	_check(dug.hp > open.hp, "dano menor na trincheira (%.0f vs %.0f)" % [dug.hp, open.hp])
	w.order_move([open], w.map.tile_center(p.capital.tile + Vector2i(-6, 14)))
	_run(w, 3.0)
	_check(open.dig < 0.5, "andar desfaz o entrincheiramento")
	# Recuperação perto de base militar, fora de combate.
	var base := w.spawn_building("military_base", p, p.capital.tile + Vector2i(8, -6))
	var hurt := w.spawn_unit("tank", p, base.pos + Vector2(40, 0))
	hurt.hp = hurt.max_hp * 0.3
	_run(w, 20.0)
	_check(hurt.hp > hurt.max_hp * 0.55, "tropa se recupera perto da base (%.0f%%)" % (hurt.hp_ratio() * 100))
	w.queue_free()


func _test_frontier() -> void:
	print("Fronteiras")
	var w := _new_world(_flat_map(), 2, false, 5000.0, false)
	var a := w.player
	var b := w.nations[1]
	# Junta os dois territórios para criar fronteira.
	for x in range(0, 80):
		for y in range(0, 40):
			w.territory.set_owner(Vector2i(x, y), a.id if x < 40 else b.id)
	w.territory.flush()
	w.diplomacy.rebuild_frontier()
	_check(b in w.diplomacy.neighbors_of(a), "vizinhos detectados")
	var tiles := w.diplomacy.frontier_tiles(a, b)
	var in_band := tiles.filter(func(t: Vector2i) -> bool: return t.y >= 2 and t.y < 38)
	_check(not in_band.is_empty() and in_band.all(func(t: Vector2i) -> bool: return t.x == 39),
		"fronteira no lugar certo (%d tiles)" % w.diplomacy.frontier_length(a, b))
	w.queue_free()


func _test_ai_battle() -> void:
	print("Batalha entre IAs (paz inicial de 60 s + guerra; 6 min simulados)")
	var m := MapData.generate(Vector2i(240, 150), 16, 99, 20)
	var w := World.new()
	add_child(w)
	w.set_physics_process(false)
	w.setup(m, 4, 3000.0, MatchSettings.Aggression.AGGRESSIVE, false, 99, true)
	w.diplomacy.peace_time = 60.0
	# Jogador também vira IA para o teste.
	var ai := AIController.new(w, w.player, 2)
	w.player.ai = ai
	w.ais.append(ai)
	var wars := [0]
	var first_war := [-1.0]
	w.war_declared.connect(func(_a: Nation, _b: Nation) -> void:
		wars[0] += 1
		if first_war[0] < 0.0:
			first_war[0] = w.time)
	var stats := { "destroyed": 0, "explosions": 0, "intercepted": 0, "captured": 0 }
	w.entity_destroyed.connect(func(_e: SimEntity) -> void: stats.destroyed += 1)
	w.exploded.connect(func(_p: Vector2, _r: float, _n: bool) -> void: stats.explosions += 1)
	w.intercepted.connect(func(_p: Vector2) -> void: stats.intercepted += 1)
	w.building_captured.connect(func(_b: Building, _o: Nation, _n: Nation) -> void: stats.captured += 1)
	var t0 := Time.get_ticks_msec()
	var peak := 0
	for i in 360 * 20:
		w.step(1.0 / 20.0)
		peak = maxi(peak, w.units.size() + w.projectiles.size())
		if w.over:
			break
	var ms := Time.get_ticks_msec() - t0
	print("    %s | %.0f ms por minuto simulado | pico de %d entidades" % [stats, ms / (w.time / 60.0), peak])
	for n in w.nations:
		print("    %-22s vivo=%s unidades=%d tiles=%d dinheiro=%.0f" % [n.name, n.alive, n.unit_count, w.territory.tiles_of(n.id), n.money])
	var totals := {}
	for c in w.ais:
		for k in c.stats:
			totals[k] = int(totals.get(k, 0)) + int(c.stats[k])
	print("    IA: %s" % totals)
	_check(wars[0] > 0 and first_war[0] >= 60.0, "IA declarou guerra depois da paz inicial (%d guerras, 1ª aos %.0fs)" % [wars[0], first_war[0]])
	_check(int(totals.get("trenches", 0)) > 0, "IA cavou trincheiras (%d)" % int(totals.get("trenches", 0)))
	_check(int(totals.get("ops", 0)) > 0 and int(totals.get("advances", 0)) > 0, "IA planejou operações e avançou")
	_check(stats.destroyed > 10, "houve combate (destruídos: %d)" % stats.destroyed)
	_check(stats.explosions > 10, "houve explosões (%d)" % stats.explosions)
	_check(stats.intercepted > 0, "houve interceptações (%d)" % stats.intercepted)
	w.queue_free()
	await get_tree().process_frame


func _check(ok: bool, label: String) -> void:
	print(("  [ok]   " if ok else "  [FAIL] ") + label)
	if not ok:
		_failures += 1
