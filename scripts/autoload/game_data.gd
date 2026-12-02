extends Node
## Catálogo de definições do jogo, lido de `res://data/*.json`.
## Tudo que é balanceamento (custos, vida, alcance, velocidade) mora nos JSON,
## para que mods possam sobrescrever ou adicionar entradas com `merge()`.

var units: Dictionary = {}
var buildings: Dictionary = {}
var weapons: Dictionary = {}
var projectiles: Dictionary = {}
var strikes: Dictionary = {}
var nation_presets: Array = []
var city_names: Array = []


func _ready() -> void:
	reload()


func reload() -> void:
	units = _tag(_load("res://data/units.json"))
	buildings = _tag(_load("res://data/buildings.json"))
	var w := _load("res://data/weapons.json")
	weapons = _tag(w.get("weapons", {}))
	projectiles = _tag(w.get("projectiles", {}))
	strikes = _tag(w.get("strikes", {}))
	var n := _load("res://data/nations.json")
	nation_presets = n.get("nations", [])
	city_names = n.get("city_names", [])


## Mescla definições de um mod (ex.: `merge("units", {"tank": {"hp": 500}})`).
## Campos existentes são sobrescritos; entradas novas são adicionadas.
func merge(section: String, data: Dictionary) -> void:
	var target: Dictionary = get(section)
	for key in data:
		if target.has(key) and target[key] is Dictionary and data[key] is Dictionary:
			target[key].merge(data[key], true)
		else:
			target[key] = data[key]
		target[key]["id"] = key


func unit(id: String) -> Dictionary:
	return units.get(id, {})


func building(id: String) -> Dictionary:
	return buildings.get(id, {})


func weapon(id: String) -> Dictionary:
	return weapons.get(id, {})


func projectile(id: String) -> Dictionary:
	return projectiles.get(id, {})


func strike(id: String) -> Dictionary:
	return strikes.get(id, {})


func _tag(d: Dictionary) -> Dictionary:
	for key in d:
		d[key]["id"] = key
	return d


func _load(path: String) -> Dictionary:
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		push_error("GameData: não foi possível abrir %s" % path)
		return {}
	var parsed = JSON.parse_string(f.get_as_text())
	if parsed is Dictionary:
		return parsed
	push_error("GameData: JSON inválido em %s" % path)
	return {}
