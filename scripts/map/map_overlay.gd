class_name MapOverlay
extends Node2D
## Grade de tiles, desenhada só na visão tática e só na área visível.

var _map_rect: Rect2
var _tile_px := 16
var _tactical := false
var _last_view := Rect2()


func setup(map_rect: Rect2, tile_px: int) -> void:
	_map_rect = map_rect
	_tile_px = tile_px


func _ready() -> void:
	EventBus.camera_view_mode_changed.connect(func(mode: int) -> void:
		_tactical = mode == StrategicCamera.ViewMode.TACTICAL
		queue_redraw())


func _process(_delta: float) -> void:
	if _tactical and ViewCulling.visible_rect != _last_view:
		_last_view = ViewCulling.visible_rect
		queue_redraw()


func _draw() -> void:
	if not _tactical:
		return
	var view := ViewCulling.expanded_rect.intersection(_map_rect)
	if view.size == Vector2.ZERO:
		return
	var px := 1.0 / maxf(ViewCulling.zoom, 0.0001)
	var color := Color(0, 0, 0, 0.15)
	var x := floorf(view.position.x / _tile_px) * _tile_px
	while x <= view.end.x:
		draw_line(Vector2(x, view.position.y), Vector2(x, view.end.y), color, px)
		x += _tile_px
	var y := floorf(view.position.y / _tile_px) * _tile_px
	while y <= view.end.y:
		draw_line(Vector2(view.position.x, y), Vector2(view.end.x, y), color, px)
		y += _tile_px
