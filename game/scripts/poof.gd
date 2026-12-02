extends Sprite2D
## Smoke puff that plays once (6 frames) and frees itself.

var _t := 0.0


static func spawn(parent: Node, pos: Vector2, scale_f := 1.0) -> void:
	var p: Sprite2D = (load("res://scripts/poof.gd") as GDScript).new()
	p.position = pos
	p.scale = Vector2(scale_f, scale_f)
	parent.add_child(p)


func _ready() -> void:
	texture = load("res://assets/fx/smoke.png")
	hframes = 6
	frame = 0
	z_index = 5


func _process(delta: float) -> void:
	_t += delta * 16.0
	if int(_t) >= 6:
		queue_free()
		return
	frame = int(_t)
