extends CanvasLayer
## HUD para toque: modo de visão + zoom, lista de alertas clicáveis e botões
## de zoom/recentralizar. Montada em código para não depender de assets.
## O fundo deixa os toques passarem para o mapa (mouse_filter IGNORE);
## só os botões consomem o toque.

const BUTTON_MIN := Vector2(64, 64) # alvo de toque confortável

@export var camera_path: NodePath
@export var traffic_path: NodePath

var _camera: StrategicCamera
var _traffic: Node
var _status: Label
var _alerts_box: VBoxContainer
var _alert_buttons: Dictionary = {} # id -> Button


func _ready() -> void:
	_camera = get_node(camera_path)
	_traffic = get_node_or_null(traffic_path)

	var root := Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)

	var margin := MarginContainer.new()
	margin.set_anchors_preset(Control.PRESET_FULL_RECT)
	margin.mouse_filter = Control.MOUSE_FILTER_IGNORE
	for side in ["left", "top", "right", "bottom"]:
		margin.add_theme_constant_override("margin_" + side, 16)
	root.add_child(margin)

	# Status (canto superior esquerdo)
	_status = Label.new()
	_status.add_theme_font_size_override("font_size", 20)
	_status.add_theme_color_override("font_outline_color", Color.BLACK)
	_status.add_theme_constant_override("outline_size", 6)
	_status.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	_status.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	_status.mouse_filter = Control.MOUSE_FILTER_IGNORE
	margin.add_child(_status)

	# Alertas (canto superior direito)
	_alerts_box = VBoxContainer.new()
	_alerts_box.size_flags_horizontal = Control.SIZE_SHRINK_END
	_alerts_box.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	_alerts_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_alerts_box.add_theme_constant_override("separation", 8)
	margin.add_child(_alerts_box)

	# Controles de câmera (canto inferior direito)
	var controls := VBoxContainer.new()
	controls.size_flags_horizontal = Control.SIZE_SHRINK_END
	controls.size_flags_vertical = Control.SIZE_SHRINK_END
	controls.mouse_filter = Control.MOUSE_FILTER_IGNORE
	controls.add_theme_constant_override("separation", 8)
	margin.add_child(controls)
	controls.add_child(_make_button("+", func() -> void: _camera.zoom_step(1.6)))
	controls.add_child(_make_button("−", func() -> void: _camera.zoom_step(1.0 / 1.6)))
	controls.add_child(_make_button("⌂", func() -> void: _camera.recenter()))

	EventBus.alert_raised.connect(_on_alert_raised)
	EventBus.alert_dismissed.connect(_on_alert_dismissed)


func _process(_delta: float) -> void:
	var mode := "TÁTICO" if _camera.view_mode == StrategicCamera.ViewMode.TACTICAL else "ESTRATÉGICO"
	var text := "%s  ·  zoom %.2fx  ·  %d FPS" % [mode, _camera.get_zoom_level(), Engine.get_frames_per_second()]
	if _traffic and _traffic.has_method("get_debug_counts"):
		var c: Vector2i = _traffic.get_debug_counts()
		text += "\nmísseis desenhados: %d / %d" % [c.x, c.y]
	_status.text = text


func _make_button(text: String, action: Callable) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = BUTTON_MIN
	b.add_theme_font_size_override("font_size", 28)
	b.focus_mode = Control.FOCUS_NONE
	b.pressed.connect(action)
	return b


func _on_alert_raised(alert: GameAlert) -> void:
	var b := Button.new()
	b.text = alert.title
	b.custom_minimum_size = Vector2(320, 56)
	b.alignment = HORIZONTAL_ALIGNMENT_LEFT
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_size_override("font_size", 18)
	var color := Color("f2efe6")
	match alert.severity:
		GameAlert.Severity.CRITICAL:
			color = Color("ff5a4a")
		GameAlert.Severity.WARNING:
			color = Color("ffc94a")
	b.add_theme_color_override("font_color", color)
	b.add_theme_color_override("font_hover_color", color)
	var id := alert.id
	b.pressed.connect(func() -> void: AlertSystem.focus(id))
	_alerts_box.add_child(b)
	_alerts_box.move_child(b, 0)
	_alert_buttons[id] = b


func _on_alert_dismissed(alert_id: int) -> void:
	var b: Button = _alert_buttons.get(alert_id)
	if b:
		b.queue_free()
		_alert_buttons.erase(alert_id)
