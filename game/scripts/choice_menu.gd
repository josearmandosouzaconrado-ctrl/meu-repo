extends CanvasLayer
## Modal list of choices (ferry destinations, "enter the village?", ...).

var _root: Control
var _title: Label
var _list: VBoxContainer
var _cb := Callable()


func _ready() -> void:
	layer = 26
	process_mode = Node.PROCESS_MODE_ALWAYS
	add_to_group("choice_menu")
	_root = Control.new()
	_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(_root)
	var dim := ColorRect.new()
	dim.color = Color(0.02, 0.02, 0.06, 0.55)
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	_root.add_child(dim)
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", UIKit.style("res://assets/ui/dialog_frame.png", 12, 10))
	panel.anchor_left = 0.5
	panel.anchor_right = 0.5
	panel.anchor_top = 0.5
	panel.anchor_bottom = 0.5
	panel.grow_horizontal = Control.GROW_DIRECTION_BOTH
	panel.grow_vertical = Control.GROW_DIRECTION_BOTH
	_root.add_child(panel)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 6)
	panel.add_child(v)
	_title = UIKit.label("", Color("82201e"))
	_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(_title)
	_list = VBoxContainer.new()
	_list.add_theme_constant_override("separation", 4)
	v.add_child(_list)
	_root.visible = false


func open(title: String, options: Array, cb: Callable, cancel_text := "Cancelar") -> void:
	for c in _list.get_children():
		_list.remove_child(c)
		c.queue_free()
	_title.text = title
	_cb = cb
	for i in options.size():
		var b := UIKit.button(String(options[i]))
		b.pressed.connect(_pick.bind(i))
		_list.add_child(b)
	if cancel_text != "":
		var c := UIKit.button(cancel_text)
		c.pressed.connect(_pick.bind(-1))
		_list.add_child(c)
	_root.visible = true
	Game.in_dialog = true
	Game.joy_vector = Vector2.ZERO
	Audio.play_sfx("blip", -8.0, 0.8)


func _pick(i: int) -> void:
	_root.visible = false
	Audio.play_sfx("blip", -8.0, 1.1)
	await get_tree().create_timer(0.1).timeout
	Game.in_dialog = false
	if _cb.is_valid():
		_cb.call(i)
