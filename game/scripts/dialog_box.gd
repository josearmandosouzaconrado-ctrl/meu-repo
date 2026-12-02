extends CanvasLayer
## Bottom dialogue box with portrait, name plate and typewriter text.

const CPS := 48.0

var _root: Control
var _panel: NinePatchRect
var _portrait_bg: NinePatchRect
var _portrait: TextureRect
var _name_bg: NinePatchRect
var _name: Label
var _text: Label
var _arrow: Label
var _lines: Array = []
var _idx := 0
var _on_end := Callable()
var _shown := 0.0
var _open_t := 0.0
var _blip := 0
var _t := 0.0


func _ready() -> void:
	layer = 20
	process_mode = Node.PROCESS_MODE_ALWAYS
	add_to_group("dialog_box")
	_root = Control.new()
	_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_root)

	_panel = UIKit.nine("res://assets/ui/dialog_frame.png", 12)
	_panel.anchor_left = 0.0
	_panel.anchor_right = 1.0
	_panel.anchor_top = 1.0
	_panel.anchor_bottom = 1.0
	_panel.offset_left = 10
	_panel.offset_right = -10
	_panel.offset_top = -94
	_panel.offset_bottom = -8
	_panel.mouse_filter = Control.MOUSE_FILTER_STOP
	_panel.gui_input.connect(_on_panel_input)
	_root.add_child(_panel)

	_portrait_bg = UIKit.nine("res://assets/ui/panel.png", 8)
	_portrait_bg.position = Vector2(10, 12)
	_portrait_bg.size = Vector2(60, 62)
	_portrait_bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_panel.add_child(_portrait_bg)
	_portrait = TextureRect.new()
	_portrait.position = Vector2(6, 5)
	_portrait.size = Vector2(48, 52)
	_portrait.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_portrait.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	_portrait.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_portrait_bg.add_child(_portrait)

	_text = UIKit.label("", UIKit.INK)
	_text.position = Vector2(78, 12)
	_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_text.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_panel.add_child(_text)

	_arrow = UIKit.label("▼", Color("b8322a"))
	_arrow.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_panel.add_child(_arrow)

	_name_bg = UIKit.nine("res://assets/ui/name_plate.png", 4)
	_name_bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_name_bg)
	_name = UIKit.label("", UIKit.CREAM)
	_name.position = Vector2(8, 1)
	_name_bg.add_child(_name)
	_root.visible = false


func is_open() -> bool:
	return _root.visible


func show_dialog(lines: Array, on_end: Callable) -> void:
	if lines.is_empty():
		if on_end.is_valid():
			on_end.call()
		return
	_lines = lines
	_idx = 0
	_on_end = on_end
	_open_t = 0.0
	Game.in_dialog = true
	Game.joy_vector = Vector2.ZERO
	_root.visible = true
	_show_line()


func _show_line() -> void:
	var line: Dictionary = _lines[_idx]
	var who: String = line.get("who", "")
	_text.text = line.get("text", "")
	_text.visible_characters = 0
	_shown = 0.0
	var nm: String = Dialogs.NAMES.get(who, "")
	_name.text = nm
	_name_bg.visible = nm != ""
	var pr: Array = Dialogs.portrait(who)
	if pr.is_empty():
		_portrait_bg.visible = false
		_text.position.x = 16
	else:
		_portrait_bg.visible = true
		var at := AtlasTexture.new()
		at.atlas = load(pr[0])
		at.region = pr[1]
		_portrait.texture = at
		_text.position.x = 78
	_layout()


func _layout() -> void:
	var w := _panel.size.x
	_text.size = Vector2(w - _text.position.x - 18, 64)
	_arrow.position = Vector2(w - 22, _panel.size.y - 26)
	var vp := get_viewport().get_visible_rect().size
	var nm_w := _name.get_minimum_size().x + 16
	_name_bg.size = Vector2(nm_w, 18)
	_name_bg.position = Vector2(22, vp.y - 94 - 13)


func _process(delta: float) -> void:
	if not _root.visible:
		return
	_open_t += delta
	_t += delta
	var total := _text.get_total_character_count()
	if _shown < total:
		_shown = minf(total, _shown + CPS * delta)
		var n := int(_shown)
		if n != _text.visible_characters:
			_text.visible_characters = n
			_blip += 1
			if _blip % 3 == 0:
				Audio.play_sfx("blip", -14.0, randf_range(0.95, 1.08))
		_arrow.visible = false
	else:
		_arrow.visible = int(_t * 3.0) % 2 == 0
	if _open_t > 0.15 and Input.is_action_just_pressed("interact"):
		_advance()


func _on_panel_input(ev: InputEvent) -> void:
	var pressed := false
	if ev is InputEventScreenTouch and ev.pressed:
		pressed = true
	elif ev is InputEventMouseButton and ev.pressed and ev.button_index == MOUSE_BUTTON_LEFT:
		pressed = true
	if pressed and _open_t > 0.15:
		_advance()
		get_viewport().set_input_as_handled()


func _advance() -> void:
	var total := _text.get_total_character_count()
	if _shown < total:
		_shown = total
		_text.visible_characters = -1
		return
	_idx += 1
	if _idx < _lines.size():
		_show_line()
		Audio.play_sfx("blip", -10.0, 0.8)
		return
	_root.visible = false
	var cb := _on_end
	_on_end = Callable()
	await get_tree().create_timer(0.12).timeout
	Game.in_dialog = false
	if cb.is_valid():
		cb.call()
