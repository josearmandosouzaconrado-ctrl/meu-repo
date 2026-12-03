class_name Nation
extends RefCounted
## Uma nação (jogador ou IA).

var id := 0
var bit := 1
var name := ""
var color := Color.WHITE
var money := 0.0
var income := 0.0
var is_player := false
var alive := true
var capital: Building
var power_capacity := 0
var power_use := 0
var production_mult := 1.0
var unit_count := 0
## strike_id -> segundos até poder lançar de novo.
var strike_cooldowns: Dictionary = {}
var ai: AIController
## Bits das nações com quem está em guerra (todas começam em paz).
var wars := 0
## Força militar estimada (valor das unidades vivas), atualizada pela diplomacia.
var strength := 0.0


func at_war_with(o: Nation) -> bool:
	return o != null and o != self and (wars & o.bit) != 0


func at_war() -> bool:
	return wars != 0


func can_afford(cost: float, sandbox: bool) -> bool:
	return sandbox or money >= cost


func spend(cost: float, sandbox: bool) -> bool:
	if sandbox:
		return true
	if money < cost:
		return false
	money -= cost
	return true
