class_name SimEntity
extends RefCounted
## Base de tudo que existe no mapa: unidades, construções e projéteis.
## As entidades são dados puros (não são nós): a simulação roda sobre arrays
## e o desenho é feito em lote, o que aguenta centenas de objetos no celular.

enum Kind { UNIT, BUILDING, PROJECTILE }

var id := 0
var kind: Kind = Kind.UNIT
var def_id := ""
var def: Dictionary = {}
var nation: Nation
var pos := Vector2.ZERO
var heading := 0.0
var hp := 1.0
var max_hp := 1.0
var alive := true
var cat := 0
var sight := 0.0
var radar := false
## Se > 0, só é detectado a esta distância (submarinos).
var stealth := 0.0
## Bits das nações que detectam esta entidade agora.
var detected_mask := 0
## Bits das nações que já viram esta entidade (construções ficam conhecidas).
var known_mask := 0
var weapons: Array[WeaponSlot] = []
## Interceptadores/mísseis vindo nesta direção (evita desperdício de munição).
var incoming := 0
var last_damage_time := -100.0


## Inimigo = de outra nação com quem `n` está em guerra. Em paz, ninguém atira.
func is_enemy_of(n: Nation) -> bool:
	return nation != null and n != null and nation.at_war_with(n)


func hp_ratio() -> float:
	return clampf(hp / max_hp, 0.0, 1.0) if max_hp > 0.0 else 0.0


## Pode ser alvo de armas?
func is_targetable() -> bool:
	return alive


func visible_to(n: Nation) -> bool:
	if n == null or nation == n:
		return true
	return (detected_mask & n.bit) != 0


func setup_weapons(ids: Array) -> void:
	weapons.clear()
	for wid in ids:
		var wdef := GameData.weapon(wid)
		if not wdef.is_empty():
			weapons.append(WeaponSlot.new(wdef))


func max_weapon_range(mask: int = Cat.ALL) -> float:
	var r := 0.0
	for w in weapons:
		if w.targets & mask:
			r = maxf(r, w.max_range)
	return r
