class_name Building
extends SimEntity
## Construção fixa: cidade, fábrica, usina, bases, radar, SAM, silo...

var tile := Vector2i.ZERO
var display_name := ""
var is_capital := false
var ruined := false
var constructing := false
var construct_progress := 0.0
var repairing := false
## Fila de produção (ids de unidades) e progresso do item atual (0..1).
var queue: Array[String] = []
var build_progress := 0.0
var produces := ""


## Em funcionamento (rende dinheiro, produz, atira, detecta).
func functional() -> bool:
	return alive and not ruined and not constructing


func is_targetable() -> bool:
	return alive and not ruined


func needs_repair() -> bool:
	return alive and not constructing and not repairing and hp < max_hp - 0.5


func repair_cost() -> int:
	var base := float(def.get("cost", 800))
	var missing := 1.0 - hp_ratio()
	return int(ceil(base * 0.6 * missing))
