extends CanvasLayer
## Pause menu: quest log, lost scrolls, jutsus, music toggle, back to title.

var _root: Control
var _body: VBoxContainer
var _music_btn: Button


func _ready() -> void:
	layer = 30
	process_mode = Node.PROCESS_MODE_ALWAYS
	add_to_group("pause_menu")
	_root = Control.new()
	_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(_root)
	var dim := ColorRect.new()
	dim.color = Color(0.02, 0.02, 0.06, 0.72)
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	_root.add_child(dim)
	var frame := UIKit.nine("res://assets/ui/dialog_frame.png", 12)
	frame.anchor_left = 0.5
	frame.anchor_right = 0.5
	frame.anchor_top = 0.5
	frame.anchor_bottom = 0.5
	frame.offset_left = -230
	frame.offset_right = 230
	frame.offset_top = -160
	frame.offset_bottom = 160
	_root.add_child(frame)
	var margin := MarginContainer.new()
	margin.set_anchors_preset(Control.PRESET_FULL_RECT)
	for s in ["left", "right", "top", "bottom"]:
		margin.add_theme_constant_override("margin_" + s, 16)
	frame.add_child(margin)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 4)
	margin.add_child(v)
	var title := UIKit.label("Pausa  ・  灯籠隠れの里", Color("b8322a"))
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(title)
	_body = VBoxContainer.new()
	_body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_body.add_theme_constant_override("separation", 0)
	v.add_child(_body)
	var row := HBoxContainer.new()
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	row.add_theme_constant_override("separation", 8)
	v.add_child(row)
	var b1 := UIKit.button("Continuar")
	b1.pressed.connect(close)
	row.add_child(b1)
	var bm := UIKit.button("Mapa")
	bm.pressed.connect(func():
		close()
		get_tree().call_group("map_screen", "open"))
	row.add_child(bm)
	_music_btn = UIKit.button("Música: Sim")
	_music_btn.pressed.connect(func():
		Audio.set_music_enabled(not Game.music_on)
		_refresh())
	row.add_child(_music_btn)
	var b3 := UIKit.button("Menu inicial")
	b3.pressed.connect(func():
		close()
		get_tree().call_group("main", "save_position")
		get_tree().change_scene_to_file("res://scenes/title.tscn"))
	row.add_child(b3)
	_root.visible = false


func open() -> void:
	if Game.in_cutscene:
		return
	_refresh()
	_root.visible = true
	Game.paused = true
	get_tree().paused = true
	Audio.play_sfx("blip", -6.0, 0.7)


func close() -> void:
	_root.visible = false
	Game.paused = false
	get_tree().paused = false


func _refresh() -> void:
	for c in _body.get_children():
		_body.remove_child(c)
		c.queue_free()
	for i in Game.objective_lines().size():
		var t: String = Game.objective_lines()[i]
		_body.add_child(UIKit.label(t, Color("b8322a") if i == 0 else UIKit.INK))
	_body.add_child(UIKit.label(" ", UIKit.INK))
	_body.add_child(UIKit.label("Pergaminhos perdidos (%d/5):" % Game.scrolls_count(), Color("82201e")))
	for i in 5:
		var found := Game.scrolls.has(str(i))
		var name: String = Dialogs.SCROLL_TEXTS[i][0] if found else "??????"
		_body.add_child(UIKit.label(("● " if found else "○ ") + name, UIKit.INK))
	var names := {"shuriken": "Shuriken", "dash": "Passo Sombrio", "fire": "Katon"}
	var js: Array = []
	for j in Game.jutsus:
		js.append(names.get(j, j))
	_body.add_child(UIKit.label("Técnicas: " + (", ".join(js) if not js.is_empty() else "nenhuma ainda"), Color("82201e")))
	_music_btn.text = "Música: Sim" if Game.music_on else "Música: Não"


func _process(_delta: float) -> void:
	if Input.is_action_just_pressed("pause"):
		if _root.visible:
			close()
		else:
			open()
