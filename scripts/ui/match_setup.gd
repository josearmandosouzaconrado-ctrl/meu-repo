extends Control
## Tela de configuração da partida: regras globais antes de começar.
## Feita para toque: cada opção é um seletor ‹ valor › com botões grandes.

const AGGRESSION_NAMES := ["Passiva", "Normal", "Agressiva"]
const MONEY_OPTIONS := [1000, 2000, 5000, 10000, 25000]
const CAP_OPTIONS := [40, 60, 80, 120]

var _rows: GridContainer
var _labels: Dictionary = {}


func _ready() -> void:
	var bg := ColorRect.new()
	bg.color = Color("0d1b2a")
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(bg)

	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(center)
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 10)
	center.add_child(box)

	var title := Label.new()
	title.text = "SHADO"
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.add_theme_font_size_override("font_size", 52)
	box.add_child(title)
	var sub := Label.new()
	sub.text = "Configuração da partida"
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	sub.add_theme_font_size_override("font_size", 20)
	sub.add_theme_color_override("font_color", Color("9fb3c8"))
	box.add_child(sub)

	_rows = GridContainer.new()
	_rows.columns = 2
	_rows.add_theme_constant_override("h_separation", 36)
	_rows.add_theme_constant_override("v_separation", 6)
	box.add_child(_rows)

	var ms := MatchSettings
	_row("ai", "Nações inimigas (IA)", func(d: int) -> void: ms.ai_nations = clampi(ms.ai_nations + d, 1, 7))
	_row("aggr", "Agressividade da IA", func(d: int) -> void: ms.aggression = wrapi(ms.aggression + d, 0, 3))
	_row("money", "Dinheiro inicial", func(d: int) -> void:
		ms.starting_money = MONEY_OPTIONS[wrapi(MONEY_OPTIONS.find(ms.starting_money) + d, 0, MONEY_OPTIONS.size())])
	_row("map", "Tamanho do mapa", func(d: int) -> void:
		var keys := MatchSettings.MAP_SIZES.keys()
		ms.map_size_name = keys[wrapi(keys.find(ms.map_size_name) + d, 0, keys.size())])
	_row("shape", "Forma do mapa", func(d: int) -> void:
		var shapes := MatchSettings.MAP_SHAPES
		ms.map_shape = shapes[wrapi(shapes.find(ms.map_shape) + d, 0, shapes.size())])
	_row("peace", "Paz no início", func(d: int) -> void:
		var opts := MatchSettings.PEACE_OPTIONS
		ms.peace_minutes = opts[wrapi(opts.find(ms.peace_minutes) + d, 0, opts.size())])
	_row("cap", "Limite de unidades", func(d: int) -> void:
		ms.unit_cap = CAP_OPTIONS[wrapi(CAP_OPTIONS.find(ms.unit_cap) + d, 0, CAP_OPTIONS.size())])
	_row("sandbox", "Modo criativo (sandbox)", func(_d: int) -> void: ms.sandbox = not ms.sandbox)
	_row("seed", "Semente do mapa", func(d: int) -> void: ms.map_seed = maxi(1, ms.map_seed + d))

	var buttons := HBoxContainer.new()
	buttons.alignment = BoxContainer.ALIGNMENT_CENTER
	buttons.add_theme_constant_override("separation", 12)
	box.add_child(buttons)
	var reroll := func() -> void:
		MatchSettings.map_seed = randi_range(1, 99999)
		_update()
	var random := _button("Mapa aleatório", reroll)
	buttons.add_child(random)
	var begin := func() -> void: get_tree().change_scene_to_file("res://scenes/main/world_map.tscn")
	var start := _button("INICIAR PARTIDA", begin)
	start.add_theme_font_size_override("font_size", 24)
	start.custom_minimum_size = Vector2(300, 72)
	buttons.add_child(start)
	_update()


func _row(key: String, text: String, change: Callable) -> void:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 8)
	var name_label := Label.new()
	name_label.text = text
	name_label.custom_minimum_size = Vector2(230, 0)
	name_label.add_theme_font_size_override("font_size", 19)
	row.add_child(name_label)
	var dec := func() -> void:
		change.call(-1)
		_update()
	var inc := func() -> void:
		change.call(1)
		_update()
	row.add_child(_button("‹", dec, Vector2(60, 54)))
	var value := Label.new()
	value.custom_minimum_size = Vector2(170, 0)
	value.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	value.add_theme_font_size_override("font_size", 22)
	value.add_theme_color_override("font_color", Color("e8c547"))
	row.add_child(value)
	row.add_child(_button("›", inc, Vector2(60, 54)))
	_labels[key] = value
	_rows.add_child(row)


func _update() -> void:
	var ms := MatchSettings
	_labels.ai.text = str(ms.ai_nations)
	_labels.aggr.text = AGGRESSION_NAMES[ms.aggression]
	_labels.money.text = "$%d" % ms.starting_money
	_labels.map.text = ms.map_size_name
	_labels.cap.text = str(ms.unit_cap)
	_labels.shape.text = ms.map_shape
	_labels.peace.text = "%d min" % ms.peace_minutes if ms.peace_minutes > 0 else "Sem paz"
	_labels.sandbox.text = "Ligado" if ms.sandbox else "Desligado"
	_labels.seed.text = str(ms.map_seed)


func _button(text: String, action: Callable, min_size: Vector2 = Vector2(220, 64)) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = min_size
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_size_override("font_size", 22)
	b.pressed.connect(action)
	return b
