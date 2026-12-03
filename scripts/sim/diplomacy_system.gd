class_name DiplomacySystem
extends RefCounted
## Paz e guerra entre nações. Toda partida começa em PAZ: ninguém atira,
## ocupa território nem lança mísseis contra quem não está em guerra.
##
## - `declare_war` / `make_peace` / `propose_peace`: usados pelo jogador e pela IA.
## - Depois de um tratado de paz há uma trégua (não dá para atacar de novo logo).
## - A IA só declara guerra depois de `peace_time` segundos de partida.
## - Fronteiras terrestres entre cada par de nações são recalculadas aos poucos
##   (algumas linhas do mapa por tick), para a IA saber onde fica a frente.

const TRUCE := 150.0
const STRENGTH_INTERVAL := 2.0
## Uma varredura completa das fronteiras a cada N segundos.
const FRONTIER_SCAN_SECONDS := 3.0
const FRONTIER_SAMPLES := 96

var w: World
## Segundos de paz garantida no início (a IA não declara guerra antes disso).
var peace_time := 300.0
var _war_since: Dictionary = {} # par -> hora do início da guerra
var _truce_until: Dictionary = {} # par -> hora
## Propostas de paz pendentes para o jogador: id da nação -> hora.
var proposals: Dictionary = {}

## Fronteira: "a>b" -> { count, tiles: Array[Vector2i] (tiles de `a` encostados em `b`) }
var frontier: Dictionary = {}
var _scan: Dictionary = {}
var _scan_row := 0
var _strength_in := 0.0
var _rng := RandomNumberGenerator.new()


func _init(world: World) -> void:
	w = world
	_rng.seed = 4242


static func pair(a: Nation, b: Nation) -> int:
	return mini(a.id, b.id) * 64 + maxi(a.id, b.id)


# ---------------------------------------------------------------- Guerra e paz

## Declara guerra. Retorna "" ou o motivo de não poder.
func declare_war(a: Nation, b: Nation) -> String:
	if a == null or b == null or a == b or not a.alive or not b.alive:
		return "Nação inválida"
	if a.at_war_with(b):
		return "Já em guerra com %s" % b.name
	var truce := truce_left(a, b)
	if truce > 0.0:
		return "Trégua com %s por mais %ds" % [b.name, ceili(truce)]
	a.wars |= b.bit
	b.wars |= a.bit
	_war_since[pair(a, b)] = w.time
	proposals.erase(a.id)
	proposals.erase(b.id)
	w.war_declared.emit(a, b)
	return ""


func make_peace(a: Nation, b: Nation) -> void:
	if not a.at_war_with(b):
		return
	a.wars &= ~b.bit
	b.wars &= ~a.bit
	_war_since.erase(pair(a, b))
	_truce_until[pair(a, b)] = w.time + TRUCE
	proposals.erase(a.id)
	proposals.erase(b.id)
	# Cancela ataques em andamento entre os dois.
	for u in w.units:
		if not u.alive or u.order_target == null or u.order_target.nation == null:
			continue
		var other := u.order_target.nation
		if (u.nation == a and other == b) or (u.nation == b and other == a):
			u.order_target = null
			u.chase = null
			if u.is_air():
				u.order = Unit.Order.RETURN_BASE
			else:
				u.order = Unit.Order.IDLE
				u.order_pos = u.pos
	w.peace_made.emit(a, b)


## `from` propõe paz a `to`. A IA decide na hora; o jogador recebe um aviso
## e aceita pelo painel de diplomacia. Retorna "" se aceita/enviada.
func propose_peace(from: Nation, to: Nation) -> String:
	if not from.at_war_with(to):
		return "Vocês não estão em guerra"
	if to.ai != null:
		if to.ai.accepts_peace(from):
			make_peace(from, to)
			return ""
		return "%s recusou a paz" % to.name
	if to == w.player:
		proposals[from.id] = w.time
		w.peace_proposed.emit(from, to)
		return ""
	make_peace(from, to)
	return ""


func accept_peace(n: Nation, from: Nation) -> String:
	if not proposals.has(from.id):
		return "Sem proposta de %s" % from.name
	make_peace(n, from)
	return ""


func war_time(a: Nation, b: Nation) -> float:
	if not a.at_war_with(b):
		return 0.0
	return w.time - float(_war_since.get(pair(a, b), w.time))


func truce_left(a: Nation, b: Nation) -> float:
	return maxf(0.0, float(_truce_until.get(pair(a, b), 0.0)) - w.time)


func peace_left() -> float:
	return maxf(0.0, peace_time - w.time)


func enemies_of(n: Nation) -> Array[Nation]:
	var out: Array[Nation] = []
	for o in w.nations:
		if o.alive and n.at_war_with(o):
			out.append(o)
	return out


## Coloca todos em guerra contra todos (testes e modo "guerra total").
func set_all_at_war() -> void:
	for a in w.nations:
		for b in w.nations:
			if a != b:
				a.wars |= b.bit
				_war_since[pair(a, b)] = w.time


# ---------------------------------------------------------------- Fronteiras

func neighbors_of(n: Nation) -> Array[Nation]:
	var out: Array[Nation] = []
	for o in w.nations:
		if o != n and o.alive and frontier.has("%d>%d" % [n.id, o.id]):
			out.append(o)
	return out


## Tiles de `a` encostados no território de `b` (amostra).
func frontier_tiles(a: Nation, b: Nation) -> Array:
	var f: Dictionary = frontier.get("%d>%d" % [a.id, b.id], {})
	return f.get("tiles", [])


func frontier_length(a: Nation, b: Nation) -> int:
	var f: Dictionary = frontier.get("%d>%d" % [a.id, b.id], {})
	return int(f.get("count", 0))


## Recalcula a fronteira inteira de uma vez (início de partida e testes).
func rebuild_frontier() -> void:
	_scan.clear()
	_scan_row = 0
	# +1: a última chamada publica o resultado e recomeça do zero.
	_scan_rows(w.map.size.y + 1)


# ---------------------------------------------------------------- Tick

func tick(dt: float) -> void:
	var rows := ceili(w.map.size.y * dt / FRONTIER_SCAN_SECONDS)
	_scan_rows(maxi(rows, 1))
	_strength_in -= dt
	if _strength_in <= 0.0:
		_strength_in = STRENGTH_INTERVAL
		_update_strength()


func _update_strength() -> void:
	for n in w.nations:
		n.strength = 0.0
	for u in w.units:
		if u.alive and u.nation:
			u.nation.strength += float(u.def.get("cost", 100)) * (0.5 + 0.5 * u.hp_ratio())
	for b in w.buildings:
		if b.nation and b.functional() and not b.weapons.is_empty():
			b.nation.strength += float(b.def.get("cost", 500)) * 0.5


func _scan_rows(count: int) -> void:
	var sx := w.map.size.x
	var sy := w.map.size.y
	var owner := w.territory.owner
	var none := Territory.NONE
	for k in count:
		if _scan_row >= sy:
			frontier = _scan
			_scan = {}
			_scan_row = 0
			return
		var y := _scan_row
		var row := y * sx
		for x in sx:
			var o := owner[row + x]
			if o == none:
				continue
			if x + 1 < sx:
				var r := owner[row + x + 1]
				if r != none and r != o:
					_record(o, r, Vector2i(x, y))
					_record(r, o, Vector2i(x + 1, y))
			if y + 1 < sy:
				var d := owner[row + sx + x]
				if d != none and d != o:
					_record(o, d, Vector2i(x, y))
					_record(d, o, Vector2i(x, y + 1))
		_scan_row += 1


func _record(a: int, b: int, t: Vector2i) -> void:
	var key := "%d>%d" % [a, b]
	var f: Dictionary = _scan.get(key, {})
	if f.is_empty():
		f = { "count": 0, "tiles": [] }
		_scan[key] = f
	f.count += 1
	var tiles: Array = f.tiles
	if tiles.size() < FRONTIER_SAMPLES:
		tiles.append(t)
	else:
		# Amostragem uniforme ao longo de toda a fronteira.
		var i := _rng.randi() % int(f.count)
		if i < FRONTIER_SAMPLES:
			tiles[i] = t
