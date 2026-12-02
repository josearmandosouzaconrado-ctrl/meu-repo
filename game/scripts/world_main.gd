extends Node2D
## Gameplay root of the global map: spawns mini Ren, handles villages, landmarks,
## ferries, nation banners and the way back into Torogakure.

@onready var map: Node2D = $WorldMap
var player: Node2D
var _nation := ""
var _save_t := 0.0
var _fade: ColorRect
var _banner_layer: CanvasLayer


func _ready() -> void:
	add_to_group("main")
	get_tree().paused = false
	Game.paused = false
	Game.in_world = true
	Game.in_dialog = false
	Game.in_cutscene = false
	player = Node2D.new()
	player.set_script(load("res://scripts/overworld_player.gd"))
	player.name = "Ren"
	var start: Vector2 = map.get_node("PlayerStart").position
	if Game.world_pos.x >= 0.0:
		start = Game.world_pos
	map.get_node("Locations").add_child(player)
	player.position = map.find_walkable_near(start)
	player.setup(map)
	var fl := CanvasLayer.new()
	fl.layer = 40
	add_child(fl)
	_fade = ColorRect.new()
	_fade.color = Color(0, 0, 0, 1)
	_fade.set_anchors_preset(Control.PRESET_FULL_RECT)
	_fade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	fl.add_child(_fade)
	create_tween().tween_property(_fade, "color:a", 0.0, 0.6)
	Audio.play_music("journey")
	Game.save_game()
	await get_tree().process_frame
	_nation = map.nation_at(player.position)
	if _nation != "":
		_show_banner(_nation)
	if not Game.talked.has("world_intro"):
		Game.talked["world_intro"] = true
		$Dialog.show_dialog([
			{"who": "ren", "text": "Então este é o mundo de Akari... Daqui de fora, Torogakure parece tão pequena!"},
			{"who": "sign", "text": "Vilas com \"!\" esperam uma lanterna. Toque no botão de pausa e em \"Mapa\" para ver o Mapa Global."},
			{"who": "sign", "text": "Estradas deixam você mais rápido; florestas e arrozais, mais lento. O botão azul usa o Passo Sombrio para correr."},
		], Callable())


func _process(delta: float) -> void:
	if player == null:
		return
	_save_t += delta
	if _save_t > 5.0:
		_save_t = 0.0
		save_position()
	var n: String = map.nation_at(player.position)
	if n != "" and n != _nation:
		_nation = n
		_show_banner(n)


func save_position() -> void:
	if player:
		Game.world_pos = player.position
		Game.save_game()


func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_PAUSED or what == NOTIFICATION_WM_CLOSE_REQUEST:
		save_position()


func _show_banner(nid: String) -> void:
	if _banner_layer:
		_banner_layer.queue_free()
	var info: Dictionary = WorldData.NATIONS.get(nid, {})
	if info.is_empty():
		return
	_banner_layer = CanvasLayer.new()
	_banner_layer.layer = 12
	add_child(_banner_layer)
	var box := VBoxContainer.new()
	box.anchor_left = 0.5
	box.anchor_right = 0.5
	box.offset_left = -220
	box.offset_right = 220
	box.offset_top = 46
	box.alignment = BoxContainer.ALIGNMENT_CENTER
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_banner_layer.add_child(box)
	var jp := UIKit.label(String(info["jp"]), UIKit.GOLD, 16)
	var pt := UIKit.label(String(info["name"]), UIKit.CREAM, 16)
	for lb in [jp, pt]:
		lb.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		lb.add_theme_color_override("font_outline_color", Color("1a1016"))
		lb.add_theme_constant_override("outline_size", 4)
		box.add_child(lb)
	box.modulate.a = 0.0
	var tw := create_tween()
	tw.tween_property(box, "modulate:a", 1.0, 0.5)
	tw.tween_interval(2.2)
	tw.tween_property(box, "modulate:a", 0.0, 0.8)


func _dialog() -> Node:
	return $Dialog


func on_location(loc: Node) -> void:
	match String(loc.kind):
		"village":
			if loc.loc_id == "torogakure":
				$Choice.open("Torogakure — entrar na vila?", ["Entrar"], func(i):
					if i == 0:
						enter_village())
			else:
				Audio.play_sfx("blip", -6.0)
				var d: Dictionary = Dialogs.village_talk(loc.loc_id)
				var lines: Array = [{"who": "sign", "text": "%s — %s" % [loc.display_name, loc.desc]}]
				lines.append_array(d["lines"])
				_dialog().show_dialog(lines, d["end"])
		"landmark":
			var t: String = Dialogs.LANDMARK_TEXT.get(loc.loc_id, loc.desc)
			_dialog().show_dialog([
				{"who": "sign", "text": loc.display_name + ": " + loc.desc},
				{"who": "sign", "text": t},
			], func(): Game.collect_seal(loc.loc_id))
		"pier":
			var names: Array = []
			var ids: Array = []
			for dest in loc.destinations:
				for l in WorldData.LOCATIONS:
					if l["id"] == dest:
						names.append("Barco para " + String(l["name"]))
						ids.append(dest)
			$Choice.open(String(loc.display_name), names, func(i):
				if i >= 0:
					_sail_to(ids[i]))


func _sail_to(dest_id: String) -> void:
	var target: Node2D = null
	for n in get_tree().get_nodes_in_group("location"):
		if n.loc_id == dest_id:
			target = n
	if target == null:
		return
	Game.in_cutscene = true
	Audio.play_sfx("whistle", -6.0, 0.6)
	var tw := create_tween()
	tw.tween_property(_fade, "color:a", 1.0, 0.6)
	await tw.finished
	player.position = map.find_walkable_near(target.position + Vector2(0, -12), 96.0)
	player.cam.reset_smoothing()
	await get_tree().create_timer(0.6).timeout
	var tw2 := create_tween()
	tw2.tween_property(_fade, "color:a", 0.0, 0.6)
	await tw2.finished
	Game.in_cutscene = false
	Game.toast.emit("Você desembarcou em %s." % target.display_name, "")
	save_position()


func enter_village() -> void:
	Game.world_pos = player.position
	Game.in_world = false
	Game.player_pos = Vector2(800, 1206)
	Game.save_game()
	Game.in_cutscene = true
	var tw := create_tween()
	tw.tween_property(_fade, "color:a", 1.0, 0.5)
	await tw.finished
	Game.in_cutscene = false
	get_tree().change_scene_to_file("res://scenes/main.tscn")
