extends CanvasLayer
## "Mapa Global": the illustrated world map with the player position, visited
## villages and landmarks.  Drag to pan, button to zoom.

const MAP_SCALE := 3.0  # worldmap.png pixels per tile

var _root: Control
var _clip: Control
var _map: TextureRect
var _markers: Control
var _player_dot: ColorRect
var _zoom := 0.5
var _drag := false
var _offset := Vector2.ZERO
var _t := 0.0
var _zoom_btn: Button
var _legend: Label


func _ready() -> void:
	layer = 31
	process_mode = Node.PROCESS_MODE_ALWAYS
	add_to_group("map_screen")
	_root = Control.new()
	_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(_root)
	var bg := ColorRect.new()
	bg.color = Color(0.04, 0.05, 0.1, 0.94)
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	_root.add_child(bg)
	_clip = Control.new()
	_clip.clip_contents = true
	_clip.set_anchors_preset(Control.PRESET_FULL_RECT)
	_clip.offset_left = 8
	_clip.offset_top = 30
	_clip.offset_right = -8
	_clip.offset_bottom = -8
	_clip.mouse_filter = Control.MOUSE_FILTER_STOP
	_clip.gui_input.connect(_on_input)
	_root.add_child(_clip)
	_map = TextureRect.new()
	_map.texture = load("res://assets/overworld/worldmap.png")
	_map.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_map.stretch_mode = TextureRect.STRETCH_SCALE
	_map.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_clip.add_child(_map)
	_markers = Control.new()
	_markers.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_map.add_child(_markers)
	_player_dot = ColorRect.new()
	_player_dot.color = Color("ff3b30")
	_player_dot.size = Vector2(5, 5)
	_player_dot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_map.add_child(_player_dot)
	var bar := HBoxContainer.new()
	bar.set_anchors_preset(Control.PRESET_TOP_WIDE)
	bar.offset_left = 8
	bar.offset_right = -8
	bar.offset_top = 4
	bar.add_theme_constant_override("separation", 8)
	_root.add_child(bar)
	var title := UIKit.label("Mapa Global  ・  Mundo de Akari", UIKit.GOLD)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bar.add_child(title)
	var lp := PanelContainer.new()
	lp.add_theme_stylebox_override("panel", UIKit.style("res://assets/ui/panel.png", 8, 4))
	lp.anchor_top = 1.0
	lp.anchor_bottom = 1.0
	lp.offset_left = 14
	lp.offset_top = -34
	lp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(lp)
	_legend = UIKit.label("", UIKit.CREAM)
	lp.add_child(_legend)
	_zoom_btn = UIKit.button("Zoom +")
	_zoom_btn.pressed.connect(_toggle_zoom)
	bar.add_child(_zoom_btn)
	var close := UIKit.button("Fechar")
	close.pressed.connect(close_map)
	bar.add_child(close)
	_root.visible = false


func is_open() -> bool:
	return _root.visible


func open() -> void:
	_build_markers()
	_root.visible = true
	Game.in_dialog = true
	get_tree().paused = true
	_apply_zoom(_zoom, true)
	Audio.play_sfx("swap", -6.0)


func close_map() -> void:
	_root.visible = false
	get_tree().paused = Game.paused
	Game.in_dialog = false


func _player_world_pos() -> Vector2:
	if Game.in_world:
		var p := get_tree().get_first_node_in_group("player") as Node2D
		if p:
			return p.global_position
		return Game.world_pos
	for l in WorldData.LOCATIONS:
		if l["id"] == "torogakure":
			return Vector2(l["pos"][0] * 16 + 8, l["pos"][1] * 16 + 8)
	return Vector2.ZERO


func _build_markers() -> void:
	for c in _markers.get_children():
		_markers.remove_child(c)
		c.queue_free()
	var visited := 0
	for l in WorldData.LOCATIONS:
		var id: String = l["id"]
		var kind: String = l["kind"]
		if kind == "pier":
			continue
		var p := Vector2(l["pos"][0], l["pos"][1]) * MAP_SCALE + Vector2(1, 1)
		var known: bool = Game.discovered.has(id) or id == "torogakure"
		var m := ColorRect.new()
		m.mouse_filter = Control.MOUSE_FILTER_IGNORE
		if kind == "village":
			m.size = Vector2(7, 7)
			if id == "torogakure":
				m.color = Color("ffd27a")
			elif Game.delivered.has(id):
				m.color = Color("f4f0e8")
				visited += 1
			else:
				m.color = Color("d8442f") if known else Color(0.2, 0.2, 0.25, 0.9)
		else:
			m.size = Vector2(5, 5)
			m.color = Color("8cd0ff") if Game.world_seals.has(id) else (Color("f7c25a") if known else Color(0.2, 0.2, 0.25, 0.9))
		m.position = p - m.size / 2.0
		_markers.add_child(m)
		var frame := ReferenceRect.new()
		frame.border_color = Color("1a1016")
		frame.border_width = 1.0
		frame.editor_only = false
		frame.size = m.size + Vector2(2, 2)
		frame.position = m.position - Vector2(1, 1)
		frame.mouse_filter = Control.MOUSE_FILTER_IGNORE
		_markers.add_child(frame)
		if known and kind == "village":
			var lb := UIKit.label(String(l["name"]), Color("fff4d6"), 16)
			lb.add_theme_color_override("font_outline_color", Color("1a1016"))
			lb.add_theme_constant_override("outline_size", 4)
			lb.position = p + Vector2(6, -9)
			lb.mouse_filter = Control.MOUSE_FILTER_IGNORE
			lb.visible = _zoom >= 1.0
			lb.add_to_group("map_label")
			_markers.add_child(lb)
	_legend.text = "Lanternas: %d/11   Selos: %d/6   ■ você" % [Game.delivered.size(), Game.world_seals.size()]


func _apply_zoom(z: float, center_on_player := false) -> void:
	_zoom = z
	var tex_size := _map.texture.get_size()
	_map.size = tex_size
	_map.scale = Vector2(z, z)
	_zoom_btn.text = "Zoom -" if z >= 1.0 else "Zoom +"
	for lb in get_tree().get_nodes_in_group("map_label"):
		lb.visible = z >= 1.0
	if center_on_player:
		var pp := _player_world_pos() / 16.0 * MAP_SCALE
		var view := _clip.size
		_offset = view / 2.0 - pp * z
	_clamp_offset()


func _toggle_zoom() -> void:
	_apply_zoom(1.0 if _zoom < 1.0 else 0.5, true)


func _clamp_offset() -> void:
	var view := _clip.size
	var sz := _map.texture.get_size() * _zoom
	if sz.x <= view.x:
		_offset.x = (view.x - sz.x) / 2.0
	else:
		_offset.x = clampf(_offset.x, view.x - sz.x, 0.0)
	if sz.y <= view.y:
		_offset.y = (view.y - sz.y) / 2.0
	else:
		_offset.y = clampf(_offset.y, view.y - sz.y, 0.0)
	_map.position = _offset


func _on_input(ev: InputEvent) -> void:
	if ev is InputEventScreenDrag:
		_offset += ev.relative
		_clamp_offset()
	elif ev is InputEventMouseMotion and (ev.button_mask & MOUSE_BUTTON_MASK_LEFT):
		_offset += ev.relative
		_clamp_offset()


func _process(delta: float) -> void:
	if not _root.visible:
		return
	_t += delta
	var pp := _player_world_pos() / 16.0 * MAP_SCALE
	_player_dot.position = pp - Vector2(2.5, 2.5)
	_player_dot.visible = int(_t * 4.0) % 2 == 0
	if Input.is_action_just_pressed("pause"):
		close_map()
