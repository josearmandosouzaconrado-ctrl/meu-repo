extends Node2D
## Explosão pixel art barata (sem partículas): clarão + anel que expande.
## Instanciada só via ViewCulling.spawn_vfx, ou seja, só quando está na tela.

@export var duration := 0.45
@export var max_radius := 18.0
@export var nuclear := false
@export var small := false

var _t := 0.0


func _ready() -> void:
	if nuclear:
		duration = 2.2
		z_index = 20


func _process(delta: float) -> void:
	_t += delta
	if _t >= duration:
		queue_free()
		return
	queue_redraw()


func _draw() -> void:
	var k := _t / duration
	var a := 1.0 - k
	if nuclear:
		# Clarão, bola de fogo e onda de choque.
		draw_circle(Vector2.ZERO, max_radius * 1.6, Color(1, 1, 0.9, maxf(0.0, 0.6 - k * 2.5)))
		draw_circle(Vector2.ZERO, max_radius * (0.25 + 0.35 * k), Color(1.0, 0.55 + 0.3 * a, 0.2, a))
		draw_circle(Vector2.ZERO, max_radius * (0.12 + 0.2 * k), Color(1, 1, 0.8, a))
		draw_arc(Vector2.ZERO, max_radius * (0.2 + 1.1 * k), 0.0, TAU, 48, Color(1, 0.9, 0.7, a * 0.8), max_radius * 0.05)
		return
	var r := max_radius * (0.3 + 0.7 * k)
	if small:
		draw_circle(Vector2.ZERO, r * 0.6, Color(1, 1, 1, a))
		return
	draw_circle(Vector2.ZERO, r * 0.55 * (1.0 - k), Color(1.0, 0.95, 0.6, a))
	draw_arc(Vector2.ZERO, r, 0.0, TAU, 16, Color(1.0, 0.45, 0.1, a), maxf(2.0, max_radius * 0.12))
