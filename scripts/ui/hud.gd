extends CanvasLayer
## HUD para toque.
##   topo-esquerda: nação, dinheiro e renda, modo de visão
##   topo-centro:   velocidade (pausa, 1×, 2×, 4×) e avisos
##   topo-direita:  alertas clicáveis (centralizam a câmera)
##   baixo-esquerda: CommandPanel (contexto)
##   baixo-direita: zoom +/−, recentralizar
## O fundo deixa os toques passarem para o mapa; só os controles consomem.

const BUTTON_MIN := Vector2(64, 64)

var _camera: StrategicCamera
var _world: World
var _pc: PlayerController

var _money: Label
var _status: Label
var _swatch: ColorRect
var _alerts_box: VBoxContainer
var _alert_buttons: Dictionary = {} # id -> Button
var _toast: Label
var _toast_t := 0.0
var _speed_buttons: Array[Button] = []
var _root: Control


func setup(world: World, camera: StrategicCamera, controller: PlayerController) -> void:
	_world = world
	_camera = camera
	_pc = controller
	_build()
	_pc.message.connect(show_toast)
	_world.match_over.connect(_on_match_over)
	EventBus.alert_raised.connect(_on_alert_raised)
	EventBus.alert_dismissed.connect(_on_alert_dismissed)


func _build() -> void:
	_root = Control.new()
	_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_root)

	var margin := MarginContainer.new()
	margin.set_anchors_preset(Control.PRESET_FULL_RECT)
	margin.mouse_filter = Control.MOUSE_FILTER_IGNORE
	for side in ["left", "top", "right", "bottom"]:
		margin.add_theme_constant_override("margin_" + side, 14)
	_root.add_child(margin)

	# Topo-esquerda: nação e economia.
	var top_left := VBoxContainer.new()
	top_left.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	top_left.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	top_left.mouse_filter = Control.MOUSE_FILTER_IGNORE
	margin.add_child(top_left)
	var row := HBoxContainer.new()
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top_left.add_child(row)
	_swatch = ColorRect.new()
	_swatch.custom_minimum_size = Vector2(18, 18)
	_swatch.color = _world.player.color
	_swatch.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_swatch.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_child(_swatch)
	_money = _label(24)
	row.add_child(_money)
	_status = _label(15)
	top_left.add_child(_status)

	# Topo-centro: velocidade + aviso.
	var top_center := VBoxContainer.new()
	top_center.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	top_center.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	top_center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top_center.alignment = BoxContainer.ALIGNMENT_BEGIN
	margin.add_child(top_center)
	var speeds := HBoxContainer.new()
	speeds.alignment = BoxContainer.ALIGNMENT_CENTER
	speeds.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top_center.add_child(speeds)
	for spec in [["❚❚", 0.0], ["1×", 1.0], ["2×", 2.0], ["4×", 4.0]]:
		var b := _make_button(spec[0], _set_speed.bind(spec[1]), Vector2(56, 48), 18)
		b.toggle_mode = true
		speeds.add_child(b)
		_speed_buttons.append(b)
	_toast = _label(18)
	_toast.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_toast.modulate.a = 0.0
	top_center.add_child(_toast)

	# Topo-direita: alertas.
	_alerts_box = VBoxContainer.new()
	_alerts_box.size_flags_horizontal = Control.SIZE_SHRINK_END
	_alerts_box.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	_alerts_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_alerts_box.add_theme_constant_override("separation", 6)
	margin.add_child(_alerts_box)

	# Baixo-esquerda: painel de comando.
	var panel := CommandPanel.new()
	margin.add_child(panel)
	panel.setup(_world, _pc)

	# Baixo-direita: câmera.
	var controls := VBoxContainer.new()
	controls.size_flags_horizontal = Control.SIZE_SHRINK_END
	controls.size_flags_vertical = Control.SIZE_SHRINK_END
	controls.mouse_filter = Control.MOUSE_FILTER_IGNORE
	controls.add_theme_constant_override("separation", 8)
	margin.add_child(controls)
	controls.add_child(_make_button("+", func() -> void: _camera.zoom_step(1.6)))
	controls.add_child(_make_button("−", func() -> void: _camera.zoom_step(1.0 / 1.6)))
	controls.add_child(_make_button("⌂", func() -> void: _camera.recenter()))
	controls.add_child(_make_button("★", _focus_capital))

	_set_speed(1.0)


func _process(delta: float) -> void:
	if _world == null:
		return
	var p := _world.player
	_money.text = " %s   $%s  (+%.0f/s)" % [p.name, _thousands(int(p.money)), p.income] if not _world.sandbox \
		else " %s   $∞  (modo criativo)" % p.name
	var mode := "TÁTICO" if _camera.view_mode == StrategicCamera.ViewMode.TACTICAL else "ESTRATÉGICO"
	_status.text = "%s · %s · zoom %.2fx · %d FPS · %d unidades" % [
		_diplomacy_status(), mode, _camera.get_zoom_level(), Engine.get_frames_per_second(), p.unit_count]
	if _toast_t > 0.0:
		_toast_t -= delta
		_toast.modulate.a = clampf(_toast_t / 0.4, 0.0, 1.0)


func _diplomacy_status() -> String:
	var p := _world.player
	var enemies := _world.diplomacy.enemies_of(p)
	if not enemies.is_empty():
		var names := []
		for e in enemies:
			names.append(e.name)
		return "EM GUERRA: " + ", ".join(names)
	var left := _world.diplomacy.peace_left()
	if left > 0.0:
		return "PAZ (%d:%02d)" % [int(left) / 60, int(left) % 60]
	return "Em paz"


func show_toast(text: String, is_error: bool = false) -> void:
	_toast.text = text
	_toast.add_theme_color_override("font_color", Color("ff8a7a") if is_error else Color("f2efe6"))
	_toast_t = 2.5
	_toast.modulate.a = 1.0


func _set_speed(value: float) -> void:
	_world.paused = value == 0.0
	if value > 0.0:
		_world.speed = value
	var values := [0.0, 1.0, 2.0, 4.0]
	for i in _speed_buttons.size():
		_speed_buttons[i].set_pressed_no_signal(values[i] == value)


func _focus_capital() -> void:
	var cap := _world.player.capital
	if cap:
		_camera.focus_on(cap.pos, 1.6)


func _on_match_over(winner: Nation) -> void:
	var overlay := PanelContainer.new()
	overlay.set_anchors_preset(Control.PRESET_CENTER)
	var style := StyleBoxFlat.new()
	style.bg_color = Color(0.05, 0.07, 0.1, 0.92)
	style.set_corner_radius_all(8)
	style.set_content_margin_all(24)
	overlay.add_theme_stylebox_override("panel", style)
	var box := VBoxContainer.new()
	box.alignment = BoxContainer.ALIGNMENT_CENTER
	box.add_theme_constant_override("separation", 16)
	overlay.add_child(box)
	var title := _label(36)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	if winner == _world.player:
		title.text = "VITÓRIA"
	elif winner != null:
		title.text = "DERROTA\n%s venceu" % winner.name
	else:
		title.text = "DERROTA"
	box.add_child(title)
	var to_menu := func() -> void: get_tree().change_scene_to_file("res://scenes/main/match_setup.tscn")
	box.add_child(_make_button("Voltar ao menu", to_menu, Vector2(260, 64), 22))
	_root.add_child(overlay)
	overlay.position = (_root.size - overlay.get_combined_minimum_size()) * 0.5


func _on_alert_raised(alert: GameAlert) -> void:
	var b := _make_button(alert.title, func() -> void: AlertSystem.focus(alert.id), Vector2(300, 50), 16)
	b.alignment = HORIZONTAL_ALIGNMENT_LEFT
	var color := Color("f2efe6")
	match alert.severity:
		GameAlert.Severity.CRITICAL:
			color = Color("ff5a4a")
		GameAlert.Severity.WARNING:
			color = Color("ffc94a")
	b.add_theme_color_override("font_color", color)
	b.add_theme_color_override("font_hover_color", color)
	_alerts_box.add_child(b)
	_alerts_box.move_child(b, 0)
	_alert_buttons[alert.id] = b


func _on_alert_dismissed(alert_id: int) -> void:
	var b: Button = _alert_buttons.get(alert_id)
	if b:
		b.queue_free()
		_alert_buttons.erase(alert_id)


func _label(font_size: int) -> Label:
	var l := Label.new()
	l.add_theme_font_size_override("font_size", font_size)
	l.add_theme_color_override("font_outline_color", Color.BLACK)
	l.add_theme_constant_override("outline_size", 6)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l


func _make_button(text: String, action: Callable, min_size: Vector2 = BUTTON_MIN, font_size: int = 28) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = min_size
	b.add_theme_font_size_override("font_size", font_size)
	b.focus_mode = Control.FOCUS_NONE
	b.pressed.connect(action)
	return b


func _thousands(v: int) -> String:
	var s := str(absi(v))
	var out := ""
	while s.length() > 3:
		out = "." + s.substr(s.length() - 3) + out
		s = s.substr(0, s.length() - 3)
	return ("-" if v < 0 else "") + s + out
