extends Node
## Editor-time builder for the global map.
##   godot --headless --path game res://tools/build_overworld.tscn
## Reads data/world/cells.json + world.json (written by tools/art/overworld_tiles.py),
## creates assets/overworld/tileset.tres and scenes/world_map.tscn (TileMapLayers you
## can keep painting in the Godot editor).

const T := 16


func _ready() -> void:
	var tex: Texture2D = load("res://assets/overworld/tiles.png")
	var ts := TileSet.new()
	ts.tile_size = Vector2i(T, T)
	var src := TileSetAtlasSource.new()
	src.texture = tex
	src.texture_region_size = Vector2i(T, T)
	var cols := tex.get_width() / T
	var rows := tex.get_height() / T
	for y in rows:
		for x in cols:
			src.create_tile(Vector2i(x, y))
	ts.add_source(src, 0)
	var err := ResourceSaver.save(ts, "res://assets/overworld/tileset.tres")
	if err != OK:
		push_error("tileset save failed %d" % err)
		get_tree().quit(1)
		return
	ts = load("res://assets/overworld/tileset.tres")

	var cells: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/world/cells.json"))
	var world: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://data/world/world.json"))
	var w: int = cells["w"]
	var h: int = cells["h"]
	var acols: int = cells["cols"]

	var root := Node2D.new()
	root.name = "WorldMap"
	root.set_script(load("res://scripts/overworld.gd"))

	var sea := ColorRect.new()
	sea.name = "Sea"
	sea.size = Vector2(w * T, h * T)
	sea.mouse_filter = Control.MOUSE_FILTER_IGNORE
	sea.z_index = -20
	var mat := ShaderMaterial.new()
	mat.shader = load("res://shaders/sea.gdshader")
	mat.set_shader_parameter("dist_tex", load("res://assets/overworld/sea_dist.png"))
	mat.set_shader_parameter("world_size", Vector2(w * T, h * T))
	sea.material = mat
	_add(root, sea)

	var layers := {}
	for lname in ["Ground", "Decor"]:
		var layer := TileMapLayer.new()
		layer.name = lname
		layer.tile_set = ts
		layer.z_index = -10 if lname == "Ground" else -9
		_add(root, layer)
		layers[lname] = layer
	var gnd: Array = cells["ground"]
	var dec: Array = cells["decor"]
	var placed := 0
	for i in gnd.size():
		var c := Vector2i(i % w, i / w)
		var gv := int(gnd[i])
		if gv >= 0:
			layers["Ground"].set_cell(c, 0, Vector2i(gv % acols, gv / acols))
			placed += 1
		var dv := int(dec[i])
		if dv >= 0:
			layers["Decor"].set_cell(c, 0, Vector2i(dv % acols, dv / acols))
			placed += 1

	var locs := Node2D.new()
	locs.name = "Locations"
	locs.y_sort_enabled = true
	_add(root, locs)
	var loc_script: Script = load("res://scripts/location.gd")
	for l in world["locations"]:
		var n := Node2D.new()
		n.set_script(loc_script)
		n.name = "loc_" + String(l["id"])
		var p: Array = l["pos"]
		n.position = Vector2(p[0] * T + T / 2, p[1] * T + T - 2)
		n.set("loc_id", l["id"])
		n.set("kind", l["kind"])
		n.set("display_name", l["name"])
		n.set("nation", l.get("nation", ""))
		n.set("desc", l.get("desc", ""))
		n.set("icon", load("res://assets/overworld/icons/%s.png" % l["icon"]))
		var dest := PackedStringArray()
		for d in l.get("to", []):
			dest.append(d)
		n.set("destinations", dest)
		_add(locs, n)
	var spawn := Marker2D.new()
	spawn.name = "PlayerStart"
	for l in world["locations"]:
		if l["id"] == "torogakure":
			spawn.position = Vector2(l["pos"][0] * T + T / 2, (l["pos"][1] + 2) * T)
	_add(root, spawn)
	_set_owner(root, root)
	var ps := PackedScene.new()
	ps.pack(root)
	err = ResourceSaver.save(ps, "res://scenes/world_map.tscn")
	print("world_map.tscn saved: err=", err, " cells placed=", placed, " locations=", locs.get_child_count())
	get_tree().quit(0 if err == OK else 1)


func _add(parent: Node, child: Node) -> void:
	parent.add_child(child)


func _set_owner(n: Node, owner_node: Node) -> void:
	for c in n.get_children():
		c.owner = owner_node
		_set_owner(c, owner_node)
