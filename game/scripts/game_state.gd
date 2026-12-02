extends Node
## Global state (autoload "Game"): quests, jutsus, collectibles, save/load,
## input map and the shared touch-joystick vector.

signal state_changed
signal toast(text: String, icon: String)
signal jutsu_changed

const SAVE_PATH := "user://save.cfg"
enum Stage { START, HELP, LANTERNS, FESTIVAL }

const LANTERN_IDS := ["1", "2", "3", "4", "big"]
const JOURNEY_VILLAGES := 11
const WORLD_SEALS := 6
const SCROLL_COUNT := 5
const TARGET_COUNT := 3

var stage: int = Stage.START
var has_ramen := false
var ramen_delivered := false
var training_started := false
var targets_hit := {}
var training_done := false
var kitten_quest := false
var kitten_following := false
var kitten_returned := false
var lanterns_lit := {}
var scrolls := {}
var jutsus: Array = []
var current_jutsu := 0
var talked := {}
var player_pos := Vector2(-1, -1)
var music_on := true
var finale_seen := false
# global map journey
var journey_started := false
var journey_done := false
var delivered := {}
var discovered := {}
var world_seals := {}
var in_world := false
var world_pos := Vector2(-1, -1)

# runtime only
var joy_vector := Vector2.ZERO
var in_dialog := false
var in_cutscene := false
var paused := false
var pixel_font: FontFile


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	_setup_input()
	_setup_theme()


# ------------------------------------------------------------------ setup
func _setup_input() -> void:
	_add_keys("move_left", [KEY_A, KEY_LEFT])
	_add_keys("move_right", [KEY_D, KEY_RIGHT])
	_add_keys("move_up", [KEY_W, KEY_UP])
	_add_keys("move_down", [KEY_S, KEY_DOWN])
	_add_keys("interact", [KEY_Z, KEY_SPACE, KEY_ENTER, KEY_E])
	_add_keys("jutsu", [KEY_X, KEY_J, KEY_K])
	_add_keys("swap_jutsu", [KEY_C, KEY_TAB, KEY_Q])
	_add_keys("pause", [KEY_ESCAPE, KEY_P])
	_add_joy_button("interact", JOY_BUTTON_A)
	_add_joy_button("jutsu", JOY_BUTTON_B)
	_add_joy_button("swap_jutsu", JOY_BUTTON_Y)
	_add_joy_button("pause", JOY_BUTTON_START)
	_add_joy_axis("move_left", JOY_AXIS_LEFT_X, -1.0)
	_add_joy_axis("move_right", JOY_AXIS_LEFT_X, 1.0)
	_add_joy_axis("move_up", JOY_AXIS_LEFT_Y, -1.0)
	_add_joy_axis("move_down", JOY_AXIS_LEFT_Y, 1.0)


func _ensure(action: String) -> void:
	if not InputMap.has_action(action):
		InputMap.add_action(action, 0.25)


func _add_keys(action: String, keys: Array) -> void:
	_ensure(action)
	for k in keys:
		var ev := InputEventKey.new()
		ev.physical_keycode = k
		InputMap.action_add_event(action, ev)


func _add_joy_button(action: String, button: int) -> void:
	_ensure(action)
	var ev := InputEventJoypadButton.new()
	ev.button_index = button
	InputMap.action_add_event(action, ev)


func _add_joy_axis(action: String, axis: int, value: float) -> void:
	_ensure(action)
	var ev := InputEventJoypadMotion.new()
	ev.axis = axis
	ev.axis_value = value
	InputMap.action_add_event(action, ev)


func _setup_theme() -> void:
	pixel_font = load("res://assets/fonts/DotGothic16-Regular.ttf")
	pixel_font.antialiasing = TextServer.FONT_ANTIALIASING_NONE
	pixel_font.hinting = TextServer.HINTING_NONE
	pixel_font.subpixel_positioning = TextServer.SUBPIXEL_POSITIONING_DISABLED
	pixel_font.generate_mipmaps = false
	var theme := Theme.new()
	theme.default_font = pixel_font
	theme.default_font_size = 16
	get_tree().root.theme = theme


# ------------------------------------------------------------------ quests
func all_helped() -> bool:
	return ramen_delivered and training_done and kitten_returned


func targets_count() -> int:
	return targets_hit.size()


func lanterns_count() -> int:
	return lanterns_lit.size()


func scrolls_count() -> int:
	return scrolls.size()


func objective_lines() -> Array:
	var out: Array = []
	match stage:
		Stage.START:
			out.append("Missão: Noite das Lanternas")
			out.append("Fale com o Ancião Soun na praça.")
		Stage.HELP:
			out.append("Missão: Ajude a vila")
			if all_helped():
				out.append("Volte ao Ancião Soun na praça!")
			else:
				var r := "○ Lámen do Daichi"
				if ramen_delivered:
					r = "● Lámen entregue"
				elif has_ramen:
					r = "○ Leve o lámen ao Sensei (leste)"
				out.append(r)
				var t := "○ Treino com o Sensei"
				if training_done:
					t = "● Treino concluído"
				elif training_started and targets_count() >= TARGET_COUNT:
					t = "○ Fale com o Sensei Tetsuo"
				elif training_started:
					t = "○ Acerte os alvos (%d/%d)" % [targets_count(), TARGET_COUNT]
				out.append(t)
				var k := "○ Gatinho da Mikan"
				if kitten_returned:
					k = "● Mochi voltou para casa"
				elif kitten_following:
					k = "○ Leve o Mochi até a Mikan"
				elif kitten_quest:
					k = "○ Procure o Mochi no santuário"
				out.append(k)
		Stage.LANTERNS:
			out.append("Missão: Lanternas Sagradas")
			if lanterns_count() >= 4 and not lanterns_lit.has("big"):
				out.append("Acenda a Grande Lanterna da torre!")
			else:
				out.append("Acenda com o Katon (%d/5)" % lanterns_count())
		Stage.FESTIVAL:
			if journey_done:
				out.append("Viajante das Lanternas!")
				out.append("Selos do Mundo: %d/%d" % [world_seals.size(), WORLD_SEALS])
				if scrolls_count() < SCROLL_COUNT:
					out.append("Pergaminhos perdidos: %d/%d" % [scrolls_count(), SCROLL_COUNT])
			elif journey_started:
				out.append("Missão: Jornada das Lanternas")
				if delivered.size() >= JOURNEY_VILLAGES:
					out.append("Volte ao Ancião em Torogakure!")
				else:
					out.append("Vilas visitadas: %d/%d" % [delivered.size(), JOURNEY_VILLAGES])
					if not in_world:
						out.append("Saia pelo portão sul da vila")
					else:
						out.append("Mapa Global: menu de pausa")
			else:
				out.append("Festival das Lanternas!")
				out.append("Fale com o Ancião Soun na praça.")
				if scrolls_count() < SCROLL_COUNT:
					out.append("Pergaminhos perdidos: %d/%d" % [scrolls_count(), SCROLL_COUNT])
	return out


# ------------------------------------------------------------------ actions
func set_stage(s: int) -> void:
	stage = s
	_changed()


func give_jutsu(id: String) -> void:
	if id in jutsus:
		return
	jutsus.append(id)
	current_jutsu = jutsus.size() - 1
	var names := {"shuriken": "Shuriken", "dash": "Passo Sombrio", "fire": "Katon: Chama da Lanterna"}
	toast.emit("Nova técnica: %s!" % names.get(id, id), id)
	Audio.play_sfx("jingle")
	jutsu_changed.emit()
	_changed()


func current_jutsu_id() -> String:
	if jutsus.is_empty():
		return ""
	return jutsus[clampi(current_jutsu, 0, jutsus.size() - 1)]


func swap_jutsu() -> void:
	if jutsus.size() <= 1:
		return
	current_jutsu = (current_jutsu + 1) % jutsus.size()
	Audio.play_sfx("swap")
	jutsu_changed.emit()


func hit_target(id: int) -> void:
	if not training_started or targets_hit.has(str(id)):
		return
	targets_hit[str(id)] = true
	if targets_count() >= TARGET_COUNT:
		toast.emit("Todos os alvos! Fale com o Sensei.", "shuriken")
		Audio.play_sfx("jingle")
	_changed()


func light_lantern(id: String) -> void:
	if lanterns_lit.has(id):
		return
	lanterns_lit[id] = true
	_changed()


func collect_scroll(i: int) -> void:
	scrolls[str(i)] = true
	if scrolls_count() >= SCROLL_COUNT:
		toast.emit("Todos os pergaminhos! Guardião da História", "scroll")
	_changed()


func discover(id: String) -> void:
	if not discovered.has(id):
		discovered[id] = true


func deliver(id: String) -> void:
	if delivered.has(id):
		return
	delivered[id] = true
	if delivered.size() >= JOURNEY_VILLAGES:
		toast.emit("Todas as vilas visitadas! Volte a Torogakure.", "scroll")
	else:
		toast.emit("Lanterna entregue! (%d/%d)" % [delivered.size(), JOURNEY_VILLAGES], "fire")
	Audio.play_sfx("jingle")
	_changed()


func collect_seal(id: String) -> void:
	if world_seals.has(id):
		return
	world_seals[id] = true
	toast.emit("Selo do Mundo! (%d/%d)" % [world_seals.size(), WORLD_SEALS], "scroll")
	Audio.play_sfx("pickup")
	_changed()


func _changed() -> void:
	state_changed.emit()
	save_game()


# ------------------------------------------------------------------ save
func has_save() -> bool:
	return FileAccess.file_exists(SAVE_PATH)


func new_game() -> void:
	stage = Stage.START
	has_ramen = false
	ramen_delivered = false
	training_started = false
	targets_hit = {}
	training_done = false
	kitten_quest = false
	kitten_following = false
	kitten_returned = false
	lanterns_lit = {}
	scrolls = {}
	jutsus = []
	current_jutsu = 0
	talked = {}
	player_pos = Vector2(-1, -1)
	finale_seen = false
	journey_started = false
	journey_done = false
	delivered = {}
	discovered = {}
	world_seals = {}
	in_world = false
	world_pos = Vector2(-1, -1)
	in_dialog = false
	in_cutscene = false
	save_game()


func save_game() -> void:
	var c := ConfigFile.new()
	for k in ["stage", "has_ramen", "ramen_delivered", "training_started", "targets_hit", "training_done", "kitten_quest",
			"kitten_following", "kitten_returned", "lanterns_lit", "scrolls", "jutsus", "current_jutsu", "talked",
			"player_pos", "music_on", "finale_seen", "journey_started", "journey_done", "delivered", "discovered",
			"world_seals", "in_world", "world_pos"]:
		c.set_value("state", k, get(k))
	c.save(SAVE_PATH)


func load_game() -> bool:
	var c := ConfigFile.new()
	if c.load(SAVE_PATH) != OK:
		return false
	for k in c.get_section_keys("state"):
		set(k, c.get_value("state", k))
	in_dialog = false
	in_cutscene = false
	return true


func load_settings_only() -> void:
	var c := ConfigFile.new()
	if c.load(SAVE_PATH) == OK:
		music_on = c.get_value("state", "music_on", true)
