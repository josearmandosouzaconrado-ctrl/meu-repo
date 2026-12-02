extends Node2D
## Title screen: the living village at night as background, logo and menu.

@onready var cam: Camera2D = $Camera
var _ui: Control
var _press: Label
var _menu: VBoxContainer
var _t := 0.0
var _path := [Vector2(470, 470), Vector2(800, 430), Vector2(1150, 470), Vector2(800, 760), Vector2(300, 640)]
var _pi := 0
var _ready_for_input := false


func _ready() -> void:
	get_tree().paused = false
	Game.paused = false
	Game.in_dialog = false
	Game.in_cutscene = true
	cam.global_position = _path[0]
	cam.make_current()
	_next_pan()
	Audio.play_music("title", 1.5)
	var layer := CanvasLayer.new()
	layer.layer = 10
	add_child(layer)
	_ui = Control.new()
	_ui.set_anchors_preset(Control.PRESET_FULL_RECT)
	layer.add_child(_ui)
	for top in [true, false]:
		var g := TextureRect.new()
		var gt := GradientTexture2D.new()
		var grad := Gradient.new()
		grad.set_color(0, Color(0.03, 0.03, 0.08, 0.85 if top else 0.0))
		grad.set_color(1, Color(0.03, 0.03, 0.08, 0.0 if top else 0.85))
		gt.gradient = grad
		gt.fill_from = Vector2(0, 0)
		gt.fill_to = Vector2(0, 1)
		gt.width = 4
		gt.height = 64
		g.texture = gt
		g.stretch_mode = TextureRect.STRETCH_SCALE
		g.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		g.anchor_right = 1.0
		if top:
			g.offset_bottom = 150
		else:
			g.anchor_top = 1.0
			g.anchor_bottom = 1.0
			g.offset_top = -110
		g.mouse_filter = Control.MOUSE_FILTER_IGNORE
		_ui.add_child(g)
	var logo := TextureRect.new()
	logo.texture = load("res://assets/ui/logo.png")
	logo.anchor_left = 0.5
	logo.anchor_right = 0.5
	logo.offset_left = -logo.texture.get_width() / 2.0
	logo.offset_top = 14
	logo.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_ui.add_child(logo)
	logo.modulate.a = 0.0
	create_tween().tween_property(logo, "modulate:a", 1.0, 1.5)

	_press = UIKit.label("Toque para começar", UIKit.GOLD)
	_press.add_theme_color_override("font_outline_color", Color("1a1016"))
	_press.add_theme_constant_override("outline_size", 4)
	_press.anchor_left = 0.5
	_press.anchor_right = 0.5
	_press.anchor_top = 1.0
	_press.anchor_bottom = 1.0
	_press.offset_left = -100
	_press.offset_right = 100
	_press.offset_top = -64
	_press.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_ui.add_child(_press)

	_menu = VBoxContainer.new()
	_menu.anchor_left = 0.5
	_menu.anchor_right = 0.5
	_menu.anchor_top = 1.0
	_menu.anchor_bottom = 1.0
	_menu.offset_left = -80
	_menu.offset_right = 80
	_menu.offset_top = -120
	_menu.offset_bottom = -30
	_menu.add_theme_constant_override("separation", 6)
	_menu.visible = false
	_ui.add_child(_menu)
	if Game.has_save():
		var cont := UIKit.button("Continuar")
		cont.pressed.connect(_continue)
		_menu.add_child(cont)
	var nb := UIKit.button("Novo jogo")
	nb.pressed.connect(_new_game)
	_menu.add_child(nb)

	var credit := UIKit.label("Arte, música e código originais  ・  Godot + Blender", Color(0.85, 0.82, 0.75, 0.8))
	credit.anchor_left = 0.0
	credit.anchor_right = 1.0
	credit.anchor_top = 1.0
	credit.anchor_bottom = 1.0
	credit.offset_top = -20
	credit.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	credit.add_theme_font_size_override("font_size", 16)
	_ui.add_child(credit)
	await get_tree().create_timer(0.6).timeout
	_ready_for_input = true


func _next_pan() -> void:
	_pi = (_pi + 1) % _path.size()
	var tw := create_tween()
	tw.tween_property(cam, "global_position", _path[_pi], 9.0).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	tw.tween_callback(_next_pan)


func _process(delta: float) -> void:
	_t += delta
	_press.modulate.a = 0.55 + sin(_t * 3.0) * 0.45


func _unhandled_input(event: InputEvent) -> void:
	if not _ready_for_input or _menu.visible:
		return
	var go := false
	if event is InputEventScreenTouch and event.pressed:
		go = true
	elif event is InputEventMouseButton and event.pressed:
		go = true
	elif event is InputEventKey and event.pressed and not event.echo:
		go = true
	elif event is InputEventJoypadButton and event.pressed:
		go = true
	if go:
		Audio.play_sfx("gong", -6.0)
		_press.visible = false
		_menu.visible = true
		get_viewport().set_input_as_handled()


func _start() -> void:
	Game.in_cutscene = false
	Audio.play_sfx("jingle", -4.0)
	get_tree().change_scene_to_file("res://scenes/world.tscn" if Game.in_world else "res://scenes/main.tscn")


func _new_game() -> void:
	Game.new_game()
	_start()


func _continue() -> void:
	Game.load_game()
	_start()
