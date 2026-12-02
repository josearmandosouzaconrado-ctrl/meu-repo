class_name MapOverlay
extends Node2D
## Camada desenhada por cima do terreno: grade (só na visão tática), cidades e
## seleção. Desenha apenas o que está dentro da área visível da câmera.

var _map_rect: Rect2
var _tile_px := 16
var _cities: Array[Dictionary] = []
var _selection := Vector2.INF
var _tactical := false
var _last_view := Rect2()
var _font: Font


func setup(map_rect: Rect2, tile_px: int, cities: Array[Dictionary]) -> void:
	_map_rect = map_rect
	_tile_px = tile_px
	_cities = cities
	queue_redraw()


func set_selection(world_pos: Vector2) -> void:
	_selection = world_pos.snapped(Vector2(_tile_px, _tile_px)) - Vector2(_tile_px, _tile_px) * 0.5
	queue_redraw()


func _ready() -> void:
	_font = ThemeDB.fallback_font
	EventBus.camera_view_mode_changed.connect(func(mode: int) -> void:
		_tactical = mode == StrategicCamera.ViewMode.TACTICAL
		queue_redraw())


func _process(_delta: float) -> void:
	# Só redesenha quando a câmera mexeu.
	if ViewCulling.visible_rect != _last_view:
		_last_view = ViewCulling.visible_rect
		queue_redraw()


func _draw() -> void:
	var view := ViewCulling.expanded_rect.intersection(_map_rect)
	if view.size == Vector2.ZERO:
		return
	var px := 1.0 / maxf(ViewCulling.zoom, 0.0001) # 1 pixel de tela em unidades do mundo

	if _tactical:
		var grid_color := Color(0, 0, 0, 0.18)
		var x0 := floorf(view.position.x / _tile_px) * _tile_px
		var y0 := floorf(view.position.y / _tile_px) * _tile_px
		var x := x0
		while x <= view.end.x:
			draw_line(Vector2(x, view.position.y), Vector2(x, view.end.y), grid_color, px)
			x += _tile_px
		var y := y0
		while y <= view.end.y:
			draw_line(Vector2(view.position.x, y), Vector2(view.end.x, y), grid_color, px)
			y += _tile_px

	# Cidades: tamanho constante na tela, rótulo só quando cabe.
	var font_size := 14
	for c in _cities:
		var p: Vector2 = c.position
		if not view.has_point(p):
			continue
		var s := (10.0 if c.capital else 6.0) * px
		var col := Color("e8c547") if c.capital else Color("f2efe6")
		draw_rect(Rect2(p - Vector2(s, s) * 0.5, Vector2(s, s)), Color.BLACK)
		draw_rect(Rect2(p - Vector2(s, s) * 0.5 + Vector2(px, px), Vector2(s, s) - Vector2(px, px) * 2), col)
		if c.capital or _tactical:
			draw_set_transform(p + Vector2(s, -s), 0.0, Vector2(px, px))
			draw_string_outline(_font, Vector2.ZERO, c.name, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, 4, Color.BLACK)
			draw_string(_font, Vector2.ZERO, c.name, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, col)
			draw_set_transform(Vector2.ZERO)

	if _selection != Vector2.INF and view.grow(_tile_px).has_point(_selection):
		draw_rect(Rect2(_selection, Vector2(_tile_px, _tile_px)), Color("ffffff"), false, 2.0 * px)
