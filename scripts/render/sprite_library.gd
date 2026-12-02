class_name SpriteLibrary
extends RefCounted
## Sprites gerados no Blender (art/blender) e reduzidos a pixel art
## (art/tools/pixelize.py). Cada sprite tem duas camadas:
##   <id>.png       cores fixas, contorno e sombra
##   <id>_team.png  partes da nação em tons de cinza (o jogo tinge com a cor)
## `world_size` (manifest.json) é a largura do sprite no mapa, em pixels do mundo.

const DIR := "res://assets/sprites/"

var _entries: Dictionary = {} # id -> { base, team, world_size }


func _init() -> void:
	var f := FileAccess.open(DIR + "manifest.json", FileAccess.READ)
	if f == null:
		push_warning("SpriteLibrary: sem manifest.json; usando sprites simples")
		return
	var manifest = JSON.parse_string(f.get_as_text())
	if not (manifest is Dictionary):
		return
	for id in manifest:
		var base_path: String = DIR + id + ".png"
		if not ResourceLoader.exists(base_path):
			continue
		var team_path: String = DIR + id + "_team.png"
		_entries[id] = {
			"base": load(base_path),
			"team": load(team_path) if ResourceLoader.exists(team_path) else null,
			"world_size": float(manifest[id].get("world_size", 16)),
		}


func has(id: String) -> bool:
	return _entries.has(id)


func entry(id: String) -> Dictionary:
	return _entries.get(id, {})
