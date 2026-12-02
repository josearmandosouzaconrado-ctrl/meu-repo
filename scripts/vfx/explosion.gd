extends Node2D
## Explosão pixel art barata (sem partículas): anel que expande e some.
## Instanciada só via ViewCulling.spawn_vfx, ou seja, só quando está na tela.

@export var duration := 0.45
@export var max_radius := 18.0

var _t := 0.0


func _process(delta: float) -> void:
	_t += delta
	if _t >= duration:
		queue_free()
		return
	queue_redraw()


func _draw() -> void:
	var k := _t / duration
	var r := max_radius * (0.3 + 0.7 * k)
	var a := 1.0 - k
	draw_circle(Vector2.ZERO, r * 0.55 * (1.0 - k), Color(1.0, 0.95, 0.6, a))
	draw_arc(Vector2.ZERO, r, 0.0, TAU, 12, Color(1.0, 0.45, 0.1, a), 3.0)
