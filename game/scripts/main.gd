extends Node2D
## Gameplay root: spawns Ren in the village, runs the festival finale.

const GATHER := {
	"kenta": Vector2(720, 506), "aiko": Vector2(880, 506), "yui": Vector2(706, 432), "chef": Vector2(896, 432),
	"hikari": Vector2(752, 528), "fuji": Vector2(848, 528), "villager_f": Vector2(676, 470), "monk": Vector2(924, 470),
}

@onready var village: Node2D = $Village
var player: CharacterBody2D
var _save_t := 0.0
var _banner: Control


func _ready() -> void:
	add_to_group("main")
	player = load("res://scenes/player.tscn").instantiate()
	var start: Vector2 = village.get_node("PlayerStart").position
	if Game.player_pos.x >= 0.0:
		start = Game.player_pos
	player.position = start
	village.get_node("World").add_child(player)
	player.set_camera_limits(village.map_size)
	player.cam.make_current()
	player.cam.reset_smoothing()
	Game.in_world = false
	var gate := Node2D.new()
	gate.set_script(load("res://scripts/gate_exit.gd"))
	gate.name = "GateExit"
	gate.position = Vector2(800, 1226)
	village.get_node("World").add_child(gate)
	Game.state_changed.connect(_on_state)
	if Game.stage == Game.Stage.FESTIVAL:
		Audio.play_music("festival")
		_gather_npcs(false)
	else:
		Audio.play_music("village")
	if Game.stage == Game.Stage.START and not Game.talked.has("intro"):
		Game.talked["intro"] = true
		await get_tree().create_timer(0.6).timeout
		$Dialog.show_dialog([
			{"who": "ren", "text": "Finalmente, a noite do Festival das Lanternas! A vila inteira está iluminada..."},
			{"who": "ren", "text": "O Ancião Soun pediu para eu encontrá-lo na praça do festival, ao norte da rua principal."},
			{"who": "sign", "text": "Use o joystick (lado esquerdo) para andar e o botão A para falar e interagir."},
		], Callable())


func _process(delta: float) -> void:
	_save_t += delta
	if _save_t > 6.0:
		_save_t = 0.0
		save_position()


func leave_to_world() -> void:
	Game.player_pos = Vector2(800, 1190)
	Game.in_world = true
	Game.save_game()
	Game.in_cutscene = true
	var layer := CanvasLayer.new()
	layer.layer = 40
	add_child(layer)
	var fade := ColorRect.new()
	fade.color = Color(0, 0, 0, 0)
	fade.set_anchors_preset(Control.PRESET_FULL_RECT)
	layer.add_child(fade)
	var tw := create_tween()
	tw.tween_property(fade, "color:a", 1.0, 0.6)
	await tw.finished
	Game.in_cutscene = false
	get_tree().change_scene_to_file("res://scenes/world.tscn")


func save_position() -> void:
	if player and not Game.in_cutscene:
		Game.player_pos = player.global_position
		Game.save_game()


func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_PAUSED or what == NOTIFICATION_WM_CLOSE_REQUEST:
		save_position()


func _on_state() -> void:
	if Game.stage == Game.Stage.LANTERNS and Game.lanterns_count() >= 5 and not Game.finale_seen and not Game.in_cutscene:
		_finale()


func _find_npc(id: String) -> Node:
	for n in get_tree().get_nodes_in_group("npc"):
		if n.npc_id == id:
			return n
	return null


func _gather_npcs(animated: bool) -> void:
	for id in GATHER:
		var n := _find_npc(id)
		if n == null:
			continue
		n.wander_radius = 0.0
		if animated:
			n.walk_to(GATHER[id], 70.0)
		else:
			n.global_position = GATHER[id]
			n.home = GATHER[id]
			n.face_towards(Vector2(800, 440))


func _finale() -> void:
	Game.in_cutscene = true
	Game.joy_vector = Vector2.ZERO
	await get_tree().create_timer(1.0).timeout
	var cam: Camera2D = player.cam
	var from := cam.get_screen_center_position()
	cam.top_level = true
	cam.global_position = from
	cam.position_smoothing_enabled = false
	var tw := create_tween()
	tw.tween_property(cam, "global_position", Vector2(800, 410), 2.0).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	Audio.stop_music(1.0)
	Audio.play_sfx("gong")
	await tw.finished
	village.start_festival(true)
	Audio.play_music("festival", 0.5)
	_gather_npcs(true)
	_show_banner()
	await get_tree().create_timer(8.0).timeout
	var back := create_tween()
	back.tween_property(cam, "global_position", player.global_position, 1.6).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	await back.finished
	cam.top_level = false
	cam.position = Vector2.ZERO
	cam.position_smoothing_enabled = true
	cam.reset_smoothing()
	Game.in_cutscene = false
	Game.finale_seen = true
	Game.set_stage(Game.Stage.FESTIVAL)
	$Dialog.show_dialog([
		{"who": "elder", "text": "Olhe para o céu, Ren... As cinco lanternas sagradas guiaram nossos ancestrais para casa."},
		{"who": "elder", "text": "A partir de hoje, toda criança de Torogakure vai ouvir a história do genin que acendeu o Festival das Lanternas."},
		{"who": "ren", "text": "Hehe... Isso quer dizer que eu ganho lámen grátis pelo resto da vida?"},
		{"who": "elder", "text": "Hohoho! Pergunte ao Daichi. Agora vá aproveitar o festival!"},
		{"who": "sign", "text": "Obrigado por jogar Lanterna Shinobi! Explore a vila em festa e procure os pergaminhos perdidos que faltam."},
	], Callable())


func _show_banner() -> void:
	var layer := CanvasLayer.new()
	layer.layer = 25
	add_child(layer)
	var box := VBoxContainer.new()
	box.anchor_left = 0.5
	box.anchor_right = 0.5
	box.anchor_top = 0.0
	box.offset_left = -200
	box.offset_right = 200
	box.offset_top = 40
	box.alignment = BoxContainer.ALIGNMENT_CENTER
	layer.add_child(box)
	var jp := UIKit.label("灯 籠 祭", UIKit.GOLD, 32)
	jp.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	jp.add_theme_color_override("font_outline_color", Color("3e0f12"))
	jp.add_theme_constant_override("outline_size", 6)
	box.add_child(jp)
	var pt := UIKit.label("Festival das Lanternas!", UIKit.CREAM, 16)
	pt.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	pt.add_theme_color_override("font_outline_color", Color("1a1016"))
	pt.add_theme_constant_override("outline_size", 4)
	box.add_child(pt)
	box.modulate.a = 0.0
	var tw := create_tween()
	tw.tween_property(box, "modulate:a", 1.0, 1.0)
	tw.tween_interval(5.0)
	tw.tween_property(box, "modulate:a", 0.0, 1.2)
	tw.tween_callback(layer.queue_free)
