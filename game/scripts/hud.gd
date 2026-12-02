extends CanvasLayer
## Objective panel, collectibles counter, pause button and toasts.

var _obj: PanelContainer
var _obj_box: VBoxContainer
var _toast: PanelContainer
var _toast_label: Label
var _toast_icon: TextureRect
var _toast_tw: Tween
var _scroll_label: Label
var _top_right: HBoxContainer
var _collapsed := false


func _ready() -> void:
	layer = 10
	add_to_group("hud")
	var root := Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)

	_obj = PanelContainer.new()
	_obj.add_theme_stylebox_override("panel", UIKit.style("res://assets/ui/panel.png", 8, 5))
	_obj.position = Vector2(6, 6)
	_obj.mouse_filter = Control.MOUSE_FILTER_STOP
	_obj.gui_input.connect(_on_obj_input)
	root.add_child(_obj)
	_obj_box = VBoxContainer.new()
	_obj_box.add_theme_constant_override("separation", 0)
	_obj.add_child(_obj_box)

	_top_right = HBoxContainer.new()
	_top_right.anchor_left = 1.0
	_top_right.anchor_right = 1.0
	_top_right.offset_left = -110
	_top_right.offset_right = -6
	_top_right.offset_top = 6
	_top_right.alignment = BoxContainer.ALIGNMENT_END
	_top_right.add_theme_constant_override("separation", 4)
	root.add_child(_top_right)
	var sc := PanelContainer.new()
	sc.add_theme_stylebox_override("panel", UIKit.style("res://assets/ui/panel.png", 8, 3))
	var hb := HBoxContainer.new()
	var ic := TextureRect.new()
	ic.texture = load("res://assets/icons/icon_scroll.png")
	ic.stretch_mode = TextureRect.STRETCH_KEEP_CENTERED
	hb.add_child(ic)
	_scroll_label = UIKit.label("0/5", UIKit.GOLD)
	hb.add_child(_scroll_label)
	sc.add_child(hb)
	_top_right.add_child(sc)
	var pause := TextureButton.new()
	pause.texture_normal = load("res://assets/ui/btn_pause.png")
	pause.focus_mode = Control.FOCUS_NONE
	pause.pressed.connect(func(): get_tree().call_group("pause_menu", "open"))
	_top_right.add_child(pause)

	_toast = PanelContainer.new()
	_toast.add_theme_stylebox_override("panel", UIKit.style("res://assets/ui/panel.png", 8, 6))
	_toast.anchor_left = 0.5
	_toast.anchor_right = 0.5
	_toast.anchor_top = 1.0
	_toast.anchor_bottom = 1.0
	_toast.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var th := HBoxContainer.new()
	th.add_theme_constant_override("separation", 6)
	_toast_icon = TextureRect.new()
	_toast_icon.stretch_mode = TextureRect.STRETCH_KEEP_CENTERED
	th.add_child(_toast_icon)
	_toast_label = UIKit.label("", UIKit.GOLD)
	th.add_child(_toast_label)
	_toast.add_child(th)
	_toast.modulate.a = 0.0
	root.add_child(_toast)

	Game.state_changed.connect(refresh)
	Game.toast.connect(show_toast)
	refresh()


func _on_obj_input(ev: InputEvent) -> void:
	if (ev is InputEventScreenTouch and ev.pressed) or (ev is InputEventMouseButton and ev.pressed):
		_collapsed = not _collapsed
		refresh()


func refresh() -> void:
	for c in _obj_box.get_children():
		_obj_box.remove_child(c)
		c.queue_free()
	var lines := Game.objective_lines()
	for i in lines.size():
		if _collapsed and i > 0:
			break
		var l := UIKit.label(lines[i], UIKit.GOLD if i == 0 else UIKit.CREAM)
		_obj_box.add_child(l)
	_obj.size = Vector2.ZERO
	_obj.call_deferred("reset_size")
	_scroll_label.text = "%d/5" % Game.scrolls_count()


func show_toast(text: String, icon := "") -> void:
	_toast_label.text = text
	_toast_icon.texture = UIKit.jutsu_icon(icon)
	_toast_icon.visible = _toast_icon.texture != null
	_toast.reset_size()
	var w := _toast.get_combined_minimum_size().x
	_toast.offset_left = -w / 2.0
	_toast.offset_right = w / 2.0
	var vp := get_viewport().get_visible_rect().size
	var y_end := vp.y - 128.0
	if _toast_tw:
		_toast_tw.kill()
	_toast.modulate.a = 0.0
	_toast.position.y = y_end + 12.0
	_toast_tw = create_tween()
	_toast_tw.tween_property(_toast, "modulate:a", 1.0, 0.2)
	_toast_tw.parallel().tween_property(_toast, "position:y", y_end, 0.25).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	_toast_tw.tween_interval(2.4)
	_toast_tw.tween_property(_toast, "modulate:a", 0.0, 0.5)


func _process(_delta: float) -> void:
	var show := not Game.in_cutscene
	if _obj.visible != show:
		_obj.visible = show
		_top_right.visible = show


func set_visible_all(v: bool) -> void:
	for c in get_children():
		c.visible = v
