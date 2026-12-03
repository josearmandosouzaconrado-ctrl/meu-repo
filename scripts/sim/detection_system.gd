class_name DetectionSystem
extends RefCounted
## Quem vê o quê. Cada unidade/construção detecta em volta (`sight`).
## Radares veem aeronaves e mísseis muito longe, mas pouco no solo.
## Submarinos (`stealth`) só são detectados de perto.
## Construções vistas uma vez ficam "conhecidas" (alvos revelados).

const INTERVAL := 0.4
const RADAR_GROUND_RANGE := 300.0

var w: World
var _t := 0.0
var _buf: Array = []
var _swarm_cooldown := 0.0


func _init(world: World) -> void:
	w = world


func tick(dt: float) -> void:
	_swarm_cooldown -= dt
	_t -= dt
	if _t > 0.0:
		return
	_t = INTERVAL

	for u in w.units:
		u.detected_mask = u.nation.bit
	for b in w.buildings:
		b.detected_mask = b.nation.bit if b.nation else 0
	for p in w.projectiles:
		p.detected_mask = p.nation.bit if p.nation else 0

	for u in w.units:
		if u.alive:
			_sense(u)
	for b in w.buildings:
		if b.functional() and b.nation != null:
			_sense(b)

	_player_alerts()


func _sense(s: SimEntity) -> void:
	_buf.clear()
	w.query(s.pos, s.sight, Cat.ALL, _buf)
	var bit := s.nation.bit
	var ground_r2 := RADAR_GROUND_RANGE * RADAR_GROUND_RANGE
	for e in _buf:
		if e.nation == s.nation:
			continue
		var d2: float = e.pos.distance_squared_to(s.pos)
		if e.stealth > 0.0 and d2 > e.stealth * e.stealth:
			continue
		if s.radar and (e.cat & (Cat.AIR | Cat.MISSILE)) == 0 and d2 > ground_r2:
			continue
		e.detected_mask |= bit
		if e is Building:
			e.known_mask |= bit


## Alertas para o jogador: enxame de drones e mísseis balísticos detectados.
func _player_alerts() -> void:
	var player := w.player
	if player == null or not player.alive:
		return
	var drones := 0
	var centroid := Vector2.ZERO
	for u in w.units:
		if u.is_enemy_of(player) and u.role == "kamikaze" and (u.detected_mask & player.bit):
			if w.territory.owner_at(u.pos) == player.id or _near_player(u.pos):
				drones += 1
				centroid += u.pos
	if drones >= 5 and _swarm_cooldown <= 0.0:
		_swarm_cooldown = 30.0
		w.swarm_detected.emit(centroid / drones, drones)

	for p in w.projectiles:
		if p.nation != player and not p.alerted and (p.def_id == "ballistic" or p.def_id == "nuke") \
				and (p.detected_mask & player.bit):
			p.alerted = true
			w.missile_detected.emit(p)


func _near_player(pos: Vector2) -> bool:
	_buf.clear()
	w.static_hash.query(pos, 500.0, Cat.BUILDING, _buf)
	for b in _buf:
		if b.nation == w.player:
			return true
	return false
