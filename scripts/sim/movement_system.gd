class_name MovementSystem
extends RefCounted
## Deslocamento de unidades.
## Terrestres e navais seguem caminhos do Pathfinder (terra / água) e param
## quando estão lutando. Aeronaves voam direto com taxa de curva limitada,
## orbitam o destino, e drones kamikaze/caças caçam alvos sozinhos.

const ARRIVE := 4.0
const AUTO_TARGET_INTERVAL := 0.7

var w: World
var _buf: Array = []


func _init(world: World) -> void:
	w = world


func plan_path(u: Unit) -> void:
	u.path_index = 0
	u.repath_in = 2.0
	if u.is_air():
		u.path = PackedVector2Array()
		return
	u.path = w.pathfinder.find_path(u.domain, u.pos, u.order_pos)


func tick(dt: float) -> void:
	for u in w.units:
		if not u.alive:
			continue
		if u.is_air():
			_air(u, dt)
		else:
			_surface(u, dt)


# ---------------------------------------------------------------- Terra / mar

func _surface(u: Unit, dt: float) -> void:
	match u.order:
		Unit.Order.ATTACK:
			var t := u.order_target
			if t == null or not t.is_targetable():
				_go_idle(u)
				return
			var reach := u.max_weapon_range(t.cat) * 0.85
			if reach <= 0.0:
				reach = 30.0
			if u.pos.distance_to(t.pos) <= reach:
				return
			u.repath_in -= dt
			if u.path_index >= u.path.size() or (u.repath_in <= 0.0 and t.pos.distance_to(u.order_pos) > 48.0):
				u.order_pos = t.pos
				plan_path(u)
			if _follow(u, dt):
				_go_idle(u)
		Unit.Order.MOVE:
			if u.engaged:
				return
			if _follow(u, dt):
				_go_idle(u)


func _go_idle(u: Unit) -> void:
	u.order = Unit.Order.IDLE
	u.order_target = null
	u.order_pos = u.pos
	u.path = PackedVector2Array()
	u.path_index = 0


## Anda pelo caminho. Retorna true quando chegou ao fim.
func _follow(u: Unit, dt: float) -> bool:
	if u.path_index >= u.path.size():
		return true
	var target := u.path[u.path_index]
	var to := target - u.pos
	var d := to.length()
	var step := u.speed * dt
	if d <= maxf(step, ARRIVE):
		u.pos = target
		u.path_index += 1
		return u.path_index >= u.path.size()
	u.pos += to / d * step
	u.heading = lerp_angle(u.heading, to.angle(), minf(1.0, dt * 6.0))
	return false


# ---------------------------------------------------------------- Ar

func _air(u: Unit, dt: float) -> void:
	var goal := u.order_pos
	var orbit := true

	match u.order:
		Unit.Order.ATTACK:
			var t := u.order_target
			if t == null or not t.is_targetable():
				u.order_target = null
				if u.role == "bomber":
					u.order = Unit.Order.RETURN_BASE
				else:
					u.order = Unit.Order.IDLE
					u.order_pos = u.pos
				return
			goal = t.pos
			orbit = u.role == "recon"
			if not u.kamikaze.is_empty() and u.pos.distance_to(t.pos) <= 16.0:
				_detonate(u, t.pos)
				return
		Unit.Order.RETURN_BASE:
			if u.home == null or not u.home.alive or (u.home is Building and not u.home.functional()):
				u.home = w._nearest_airfield(u.nation, u.pos)
			if u.home == null:
				u.order = Unit.Order.IDLE
				u.order_pos = u.pos
			else:
				goal = u.home.pos
				orbit = false
				if u.pos.distance_to(goal) < 40.0:
					u.order = Unit.Order.IDLE
					u.order_pos = goal
		Unit.Order.IDLE:
			# Na base: reabastece e conserta aos poucos.
			if u.home != null and u.home.alive and u.pos.distance_to(u.home.pos) < 120.0:
				u.hp = minf(u.hp + u.max_hp * 0.03 * dt, u.max_hp)

	_auto_target(u, dt)
	if u.chase != null:
		if u.chase.alive and u.chase.visible_to(u.nation) and u.pos.distance_to(u.order_pos) < 1400.0:
			goal = u.chase.pos
			orbit = false
		else:
			u.chase = null

	_fly(u, goal, orbit, dt)


## Caças perseguem aeronaves inimigas por perto; kamikazes ociosos atacam
## inimigos em terra/mar por perto (munição de espera / "loitering").
func _auto_target(u: Unit, dt: float) -> void:
	u.repath_in -= dt
	if u.repath_in > 0.0:
		return
	u.repath_in = AUTO_TARGET_INTERVAL
	if u.role == "fighter" and u.chase == null and u.order != Unit.Order.RETURN_BASE:
		u.chase = _nearest_enemy(u, u.sight, Cat.AIR)
	elif not u.kamikaze.is_empty() and u.order == Unit.Order.IDLE:
		var t := _nearest_enemy(u, u.sight, Cat.LAND | Cat.SEA)
		if t:
			u.order = Unit.Order.ATTACK
			u.order_target = t


func _nearest_enemy(u: Unit, radius: float, mask: int) -> SimEntity:
	_buf.clear()
	w.query(u.pos, radius, mask, _buf)
	var best: SimEntity = null
	var best_d := INF
	for e in _buf:
		if e.is_enemy_of(u.nation) and e.visible_to(u.nation) and e.is_targetable():
			var d: float = e.pos.distance_squared_to(u.pos)
			if d < best_d:
				best_d = d
				best = e
	return best


## O drone mergulha no alvo: a explosão é centrada nele.
func _detonate(u: Unit, at: Vector2) -> void:
	w.explode(at, float(u.kamikaze.get("radius", 20)), float(u.kamikaze.get("damage", 80)),
		u.nation, Cat.SURFACE)
	u.alive = false


func _fly(u: Unit, goal: Vector2, orbit: bool, dt: float) -> void:
	var orbit_r := maxf(60.0, u.speed / maxf(u.turn_rate, 0.1) * 1.15)
	var to := goal - u.pos
	var dist := to.length()
	var desired := to.angle()
	if orbit and dist < orbit_r * 1.4:
		# Tangente ao círculo, corrigindo para manter o raio.
		var radial := (u.pos - goal).angle()
		desired = radial + PI * 0.5 - clampf((dist - orbit_r) / orbit_r, -1.0, 1.0) * 0.9
	var diff := wrapf(desired - u.heading, -PI, PI)
	u.heading += clampf(diff, -u.turn_rate * dt, u.turn_rate * dt)
	u.pos += Vector2.from_angle(u.heading) * u.speed * dt
	var r := w.map.world_rect
	u.pos = u.pos.clamp(r.position, r.end)
