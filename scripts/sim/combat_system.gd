class_name CombatSystem
extends RefCounted
## Armas e projéteis.
##
## - "direct": tiro instantâneo com chance de acerto (fuzis, canhões, CIWS).
## - "projectile": lança míssil/foguete. Guiados (interceptador, ar-ar)
##   perseguem o alvo; os demais voam até o ponto e explodem em área.
## - "bomb": bombardeiro solta a carga quando passa sobre o alvo da ordem.
##
## Defesa antiaérea (PWO): armas com alvo "missile" abatem foguetes e mísseis
## em voo. Prioridade para mísseis, e no máximo 2 interceptadores por alvo.

const RETARGET_DELAY := 0.3
const MAX_INTERCEPTORS_PER_TARGET := 2

## Peso de prioridade (menor = preferido) para alvos de mísseis de cruzeiro.
const STRATEGIC_VALUE := {
	"missile_silo": 0.3, "power_plant": 0.4, "factory": 0.45, "sam_site": 0.5,
	"radar": 0.5, "airbase": 0.6, "military_base": 0.6, "port": 0.7, "city": 0.9,
}

var w: World
var _buf: Array = []


func _init(world: World) -> void:
	w = world


func tick(dt: float) -> void:
	for u in w.units:
		u.engaged = false
	for u in w.units:
		if u.alive and not u.weapons.is_empty():
			_arm(u, dt)
	for b in w.buildings:
		if b.functional() and b.nation != null and not b.weapons.is_empty():
			_arm(b, dt)
	_projectiles(dt)


func _arm(e: SimEntity, dt: float) -> void:
	for slot in e.weapons:
		slot.cooldown -= dt
		var fire: String = slot.def.get("fire", "direct")
		if fire == "bomb":
			_bomb(e, slot)
			continue
		if slot.target != null and not _valid(e, slot, slot.target):
			slot.target = null
		if slot.target == null and slot.cooldown <= 0.0:
			slot.target = _find_target(e, slot)
			if slot.target == null:
				slot.cooldown = RETARGET_DELAY
				continue
		if slot.target == null:
			continue
		if e is Unit and not e.is_air() and (slot.target.cat & Cat.SURFACE):
			e.engaged = true
		if slot.cooldown <= 0.0:
			_fire(e, slot, slot.target)
			slot.cooldown = float(slot.def.get("cooldown", 1.0))


func _valid(e: SimEntity, slot: WeaponSlot, t: SimEntity) -> bool:
	if not t.is_targetable() or (t.cat & slot.targets) == 0 or not t.is_enemy_of(e.nation):
		return false
	if t is Building:
		if (t.known_mask & e.nation.bit) == 0:
			return false
	elif (t.detected_mask & e.nation.bit) == 0:
		return false
	var d2 := e.pos.distance_squared_to(t.pos)
	return d2 <= slot.max_range * slot.max_range and d2 >= slot.min_range * slot.min_range


func _find_target(e: SimEntity, slot: WeaponSlot) -> SimEntity:
	if e is Unit and e.order == Unit.Order.ATTACK and e.order_target != null \
			and _valid(e, slot, e.order_target):
		return e.order_target
	_buf.clear()
	w.query(e.pos, slot.max_range, slot.targets, _buf)
	var homing := bool(GameData.projectile(slot.def.get("projectile", "")).get("homing", false))
	var known_only: bool = slot.def.get("known_targets_only", false)
	var direct: bool = slot.def.get("fire", "direct") == "direct"
	var best: SimEntity = null
	var best_score := INF
	for t in _buf:
		if not _valid(e, slot, t):
			continue
		if homing and t.incoming >= MAX_INTERCEPTORS_PER_TARGET:
			continue
		# Tiro direto não arrasa infraestrutura civil sozinho: o exército
		# ocupa cidades e fábricas; só derruba defesas armadas.
		if direct and t is Building and t.weapons.is_empty():
			continue
		if known_only and not (t is Building):
			# Mísseis de cruzeiro em navios só se estiverem detectados agora.
			if (t.detected_mask & e.nation.bit) == 0:
				continue
		var score: float = e.pos.distance_squared_to(t.pos)
		if t is Projectile:
			score *= 0.05 # defesa antiaérea: mísseis primeiro
		elif t is Building:
			score *= float(STRATEGIC_VALUE.get(t.def_id, 1.0)) if known_only else 3.0
		if score < best_score:
			best_score = score
			best = t
	return best


func _fire(e: SimEntity, slot: WeaponSlot, t: SimEntity) -> void:
	var d := slot.def
	var fire: String = d.get("fire", "direct")
	var dmg := float(d.get("damage", 10))
	var chance := float(d.get("hit_chance", 1.0))
	if fire == "direct":
		if t is Projectile:
			chance *= 1.0 - t.evasion
		var hit := w.rng.randf() < chance
		w.direct_fire.emit(e.pos, t.pos, hit)
		if hit:
			w.damage(t, dmg, e.nation)
		return

	var pid: String = d.get("projectile", "rocket")
	var pd := GameData.projectile(pid)
	if pd.get("homing", false):
		w.launch_projectile(pid, e.nation, e.pos, t.pos, t, dmg, 0.0, chance, t.cat)
		return
	var salvo := int(d.get("salvo", 1))
	var spread := float(d.get("spread", 0.0))
	for k in salvo:
		var aim := t.pos
		if spread > 0.0:
			aim += Vector2.from_angle(w.rng.randf() * TAU) * w.rng.randf() * spread
		w.launch_projectile(pid, e.nation, e.pos, aim, null, dmg, float(d.get("splash", 20)), 1.0, Cat.SURFACE)


func _bomb(e: SimEntity, slot: WeaponSlot) -> void:
	if not (e is Unit) or e.order != Unit.Order.ATTACK or slot.cooldown > 0.0:
		return
	var t: SimEntity = e.order_target
	if t == null or not t.is_targetable() or e.pos.distance_to(t.pos) > slot.max_range:
		return
	var d := slot.def
	for k in int(d.get("salvo", 1)):
		var aim := t.pos + Vector2.from_angle(w.rng.randf() * TAU) * w.rng.randf() * float(d.get("spread", 0.0))
		w.explode(aim, float(d.get("splash", 40)), float(d.get("damage", 50)), e.nation, Cat.SURFACE)
	slot.cooldown = float(d.get("cooldown", 5))
	e.order = Unit.Order.RETURN_BASE
	e.order_target = null


func _projectiles(dt: float) -> void:
	for p in w.projectiles:
		if not p.alive:
			continue
		var step := p.speed * dt
		p.traveled += step
		if p.homing:
			var t := p.target
			if t == null or not t.is_targetable() or p.traveled > 5000.0:
				p.alive = false
				continue
			var to := t.pos - p.pos
			var dist := to.length()
			p.heading = to.angle()
			if dist <= step + 4.0:
				var chance := p.hit_chance
				if t is Projectile:
					chance *= 1.0 - t.evasion
				if w.rng.randf() < chance:
					w.damage(t, p.damage, p.nation)
				p.alive = false
			else:
				p.pos += to / dist * step
		else:
			var k := p.progress()
			p.pos = p.origin.lerp(p.target_pos, k)
			p.height = minf(p.arc * p.total, 500.0) * sin(PI * k)
			if k >= 1.0:
				p.alive = false
				w.explode(p.target_pos, p.splash, p.damage, p.nation, p.hit_mask, p.nuclear)
