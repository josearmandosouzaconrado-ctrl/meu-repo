extends Node
## Automated screenshot + smoke test runner.
## godot --path . res://tests/shots.tscn -- <out_dir> <scenario>

var out := "user://shots"
var scenario := "tour"
var main: Node


func _ready() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() > 0:
		out = args[0]
	if args.size() > 1:
		scenario = args[1]
	DirAccess.make_dir_recursive_absolute(out)
	call_deferred("_run")


func _shot(name: String) -> void:
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	img.save_png(out.path_join(name + ".png"))
	print("shot ", name, " ", img.get_size())


func _wait(sec: float) -> void:
	await get_tree().create_timer(sec).timeout


func _load_main() -> void:
	main = load("res://scenes/main.tscn").instantiate()
	add_child(main)
	await _wait(0.6)


func _player() -> Node2D:
	return get_tree().get_first_node_in_group("player")


func _teleport(p: Vector2, facing := "down") -> void:
	var pl := _player()
	pl.global_position = p
	pl.facing = facing
	pl.cam.reset_smoothing()
	await _wait(0.4)


func _close_dialogs() -> void:
	var box := get_tree().get_first_node_in_group("dialog_box")
	for i in 40:
		if not box.is_open():
			break
		box._advance()
		box._advance()
		await _wait(0.05)
	await _wait(0.25)


func _talk(id: String) -> void:
	for n in get_tree().get_nodes_in_group("npc"):
		if n.npc_id == id:
			await _teleport(n.global_position + Vector2(0, 18), "up")
			n.interact(_player())
			await _wait(0.5)
			return


func _run() -> void:
	if scenario == "title":
		var t = load("res://scenes/title.tscn").instantiate()
		add_child(t)
		await _wait(2.5)
		await _shot("title")
		get_tree().quit()
		return
	if scenario == "world":
		await _run_world()
		get_tree().quit()
		return
	if scenario == "journey":
		Game.new_game()
		Game.talked["intro"] = true
		Game.stage = Game.Stage.FESTIVAL
		Game.finale_seen = true
		Game.jutsus = ["shuriken", "dash", "fire"]
		await _load_main()
		await _talk("elder")
		await _close_dialogs()
		print("journey_started: ", Game.journey_started)
		await _teleport(Vector2(800, 1206), "down")
		var gate := get_tree().get_root().find_child("GateExit", true, false)
		print("gate exists: ", gate != null)
		gate.interact(_player())
		await _wait(0.4)
		var menu := get_tree().get_first_node_in_group("choice_menu")
		print("choice open: ", menu._root.visible)
		await _shot("j1_portao")
		menu._pick(-1)
		await _wait(0.3)
		get_tree().call_group("map_screen", "open")
		await _wait(0.4)
		await _shot("j2_mapa_vila")
		get_tree().call_group("map_screen", "close_map")
		print("JOURNEY OK")
		get_tree().quit()
		return
	Game.new_game()
	Game.talked["intro"] = true
	await _load_main()
	if scenario == "tour":
		await _teleport(Vector2(470, 620))
		await _shot("01_ryokan_street")
		await _teleport(Vector2(800, 520), "up")
		await _shot("02_plaza")
		await _teleport(Vector2(300, 600))
		await _shot("03_ramen")
		await _teleport(Vector2(1180, 640))
		await _shot("04_east_street")
		await _teleport(Vector2(200, 380), "up")
		await _shot("05_shrine")
		await _teleport(Vector2(800, 740))
		await _shot("06_canal")
		await _teleport(Vector2(1440, 470), "up")
		await _shot("07_training")
		await _teleport(Vector2(800, 1100))
		await _shot("08_south")
		await _talk("elder")
		await _wait(1.2)
		await _shot("09_dialog")
		await _close_dialogs()
		await _shot("10_after_elder")
	elif scenario == "touch":
		var pl := _player()
		await _teleport(Vector2(800, 620))
		var start := pl.global_position
		var t := InputEventScreenTouch.new()
		t.index = 0
		t.pressed = true
		t.position = Vector2(80, 290)
		Input.parse_input_event(t)
		await _wait(0.1)
		var d := InputEventScreenDrag.new()
		d.index = 0
		d.position = Vector2(115, 290)
		d.relative = Vector2(35, 0)
		Input.parse_input_event(d)
		await _wait(0.8)
		await _shot("touch_move")
		print("joy: ", Game.joy_vector, " moved: ", pl.global_position - start, " facing: ", pl.facing)
		t = InputEventScreenTouch.new()
		t.index = 0
		t.pressed = false
		t.position = Vector2(115, 290)
		Input.parse_input_event(t)
		await _wait(0.2)
		print("after release joy: ", Game.joy_vector)
		# walk next to the elder and press A with a second finger
		for n in get_tree().get_nodes_in_group("npc"):
			if n.npc_id == "elder":
				await _teleport(n.global_position + Vector2(0, 16), "up")
		var vp := get_viewport().get_visible_rect().size
		var k := Vector2(DisplayServer.window_get_size()) / vp
		var a := InputEventScreenTouch.new()
		a.index = 1
		a.pressed = true
		a.position = Vector2(vp.x - 62 + 23, vp.y - 66 + 23) * k
		Input.parse_input_event(a)
		await _wait(0.15)
		a = a.duplicate()
		a.pressed = false
		Input.parse_input_event(a)
		await _wait(0.6)
		var box := get_tree().get_first_node_in_group("dialog_box")
		print("dialog open after A: ", box.is_open(), " in_dialog: ", Game.in_dialog)
		await _shot("touch_dialog")
		# tap on the dialog panel to advance
		var tap := InputEventScreenTouch.new()
		tap.index = 2
		tap.pressed = true
		tap.position = Vector2(vp.x / 2, vp.y - 40) * k
		Input.parse_input_event(tap)
		await _wait(0.1)
		print("TOUCH OK")
	elif scenario == "quest":
		# full quest walkthrough through the real game logic
		await _talk("elder")
		await _close_dialogs()
		assert(Game.stage == Game.Stage.HELP)
		await _talk("chef")
		await _close_dialogs()
		assert(Game.has_ramen)
		await _talk("sensei")
		await _close_dialogs()
		assert("shuriken" in Game.jutsus)
		for t in get_tree().get_nodes_in_group("hittable"):
			if t.has_method("hit_by") and "target_id" in t:
				await _teleport(t.global_position + Vector2(-40, 0), "right")
				_player().use_jutsu()
				await _wait(0.6)
		print("targets hit: ", Game.targets_count())
		await _shot("q1_training")
		await _talk("sensei")
		await _close_dialogs()
		assert("dash" in Game.jutsus)
		await _talk("mikan")
		await _close_dialogs()
		var kitten := get_tree().get_root().find_child("Mochi", true, false)
		await _teleport(kitten.global_position + Vector2(0, 14), "up")
		kitten.interact(_player())
		await _wait(0.3)
		await _close_dialogs()
		assert(Game.kitten_following)
		await _teleport(Vector2(470, 600), "up")
		await _wait(1.0)
		await _shot("q2_kitten")
		await _talk("mikan")
		await _close_dialogs()
		assert(Game.kitten_returned)
		await _talk("elder")
		await _close_dialogs()
		assert(Game.stage == Game.Stage.LANTERNS)
		Game.current_jutsu = Game.jutsus.find("fire")
		var lanterns := get_tree().get_nodes_in_group("sacred_lantern")
		lanterns.sort_custom(func(a, b): return a.is_big == false and b.is_big == true)
		for l in lanterns:
			if l.is_big:
				await _teleport(l.global_position + Vector2(0, 96), "up")
			else:
				await _teleport(l.global_position + Vector2(-40, 0), "right")
			_player().use_jutsu()
			await _wait(1.1)
			print("lanterns lit: ", Game.lanterns_count())
			if Game.lanterns_count() == 2:
				await _shot("q3_lanterns")
		await _wait(5.0)
		await _shot("q4_finale")
		await _wait(6.0)
		await _shot("q5_festival")
		await _close_dialogs()
		print("stage: ", Game.stage, " scrolls: ", Game.scrolls_count())
		# scroll pickup
		var sc := get_tree().get_root().find_child("Scroll2", true, false)
		if sc:
			await _teleport(sc.global_position)
			await _wait(0.5)
			await _shot("q6_scroll")
			await _close_dialogs()
		print("scrolls: ", Game.scrolls_count())
		print("QUEST OK")
	get_tree().quit()


func _loc(id: String) -> Node2D:
	for n in get_tree().get_nodes_in_group("location"):
		if n.loc_id == id:
			return n
	return null


func _run_world() -> void:
	Game.new_game()
	Game.stage = Game.Stage.FESTIVAL
	Game.finale_seen = true
	Game.jutsus = ["shuriken", "dash", "fire"]
	Game.journey_started = true
	Game.in_world = true
	Game.talked["world_intro"] = true
	var w = load("res://scenes/world.tscn").instantiate()
	add_child(w)
	await _wait(1.2)
	var pl := _player()
	print("spawn at ", pl.global_position, " walk=", w.map.walk_at(pl.global_position), " nation=", w.map.nation_at(pl.global_position))
	await _shot("w1_torogakure")
	# walk east along the road for a second using the joystick vector
	Game.joy_vector = Vector2(1, 0)
	await _wait(1.0)
	Game.joy_vector = Vector2.ZERO
	print("after walk ", pl.global_position)
	var spots := [["miragem", "w2_deserto"], ["yukimine", "w3_neve"], ["kitsune", "w4_raposas"], ["libelulas", "w5_pantano"], ["forja", "w6_vulcao"], ["corujas", "w7_corujas"]]
	for sp in spots:
		var l := _loc(sp[0])
		pl.global_position = w.map.find_walkable_near(l.global_position + Vector2(0, 14))
		pl.cam.reset_smoothing()
		await _wait(0.5)
		await _shot(sp[1])
	# deliver at a village through the real interaction path
	var mir := _loc("miragem")
	pl.global_position = w.map.find_walkable_near(mir.global_position + Vector2(0, 6))
	await _wait(0.3)
	w.on_location(mir)
	await _wait(0.5)
	await _shot("w8_dialogo_vila")
	await _close_dialogs()
	print("delivered: ", Game.delivered)
	# ferry
	var pier := _loc("porto_leste")
	pl.global_position = w.map.find_walkable_near(pier.global_position)
	await _wait(0.3)
	w._sail_to("porto_farol")
	await _wait(2.4)
	print("after ferry ", pl.global_position, " near farol: ", pl.global_position.distance_to(_loc("porto_farol").global_position))
	await _shot("w9_ilhas")
	# map screen
	get_tree().call_group("map_screen", "open")
	await _wait(0.5)
	await _shot("w10_mapa")
	get_tree().call_group("map_screen", "_toggle_zoom")
	await _wait(0.3)
	await _shot("w11_mapa_zoom")
	get_tree().call_group("map_screen", "close_map")
	await _wait(0.2)
	print("WORLD OK")
