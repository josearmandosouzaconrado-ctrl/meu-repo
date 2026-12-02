extends Node2D
## Shuriken / fireball projectile.  Flies at a visual height, hits "hittable"
## nodes first, then stops on tall solids (physics layer 1).

var kind := "shuriken"
var dir := Vector2.RIGHT
var speed := 250.0
var life := 0.62
var height := 14.0
var _sprite: Sprite2D
var _light: PointLight2D
var _trail: CPUParticles2D
var _anim := 0.0


func _ready() -> void:
	_sprite = Sprite2D.new()
	_sprite.position = Vector2(0, -height)
	add_child(_sprite)
	if kind == "fire":
		speed = 190.0
		life = 0.95
		_sprite.texture = load("res://assets/fx/fireball.png")
		_sprite.hframes = 4
		_light = PointLight2D.new()
		_light.texture = load("res://assets/fx/light.png")
		_light.texture_scale = 0.45
		_light.energy = 1.4
		_light.color = Color(1.0, 0.55, 0.25)
		_light.position = Vector2(0, -height)
		add_child(_light)
		_trail = CPUParticles2D.new()
		_trail.position = Vector2(0, -height)
		_trail.amount = 24
		_trail.lifetime = 0.35
		_trail.texture = load("res://assets/fx/spark.png")
		_trail.direction = -dir
		_trail.spread = 25.0
		_trail.initial_velocity_min = 10.0
		_trail.initial_velocity_max = 30.0
		_trail.gravity = Vector2(0, -20)
		var g := Gradient.new()
		g.set_color(0, Color(1.0, 0.9, 0.5, 1))
		g.set_color(1, Color(1.0, 0.3, 0.1, 0))
		_trail.color_ramp = g
		_trail.local_coords = false
		add_child(_trail)
	else:
		_sprite.texture = load("res://assets/fx/shuriken.png")


func _physics_process(delta: float) -> void:
	position += dir * speed * delta
	life -= delta
	_anim += delta
	if kind == "shuriken":
		_sprite.rotation += 22.0 * delta
	else:
		_sprite.frame = int(_anim * 14.0) % 4
		_light.energy = 1.3 + sin(_anim * 30.0) * 0.15
	for h in get_tree().get_nodes_in_group("hittable"):
		var r: float = h.hit_radius if "hit_radius" in h else 12.0
		if h.global_position.distance_to(global_position) < r:
			if h.hit_by(kind):
				_end(true)
				return
	var q := PhysicsPointQueryParameters2D.new()
	q.position = global_position
	q.collision_mask = 1
	q.collide_with_bodies = true
	q.collide_with_areas = false
	if not get_world_2d().direct_space_state.intersect_point(q, 1).is_empty():
		_end(false)
		return
	if life <= 0.0:
		_end(false)


func _end(hit: bool) -> void:
	set_physics_process(false)
	if kind == "fire":
		var b := CPUParticles2D.new()
		b.position = position + Vector2(0, -height)
		b.one_shot = true
		b.explosiveness = 1.0
		b.amount = 18
		b.lifetime = 0.45
		b.texture = load("res://assets/fx/spark.png")
		b.spread = 180.0
		b.initial_velocity_min = 20.0
		b.initial_velocity_max = 60.0
		var g := Gradient.new()
		g.set_color(0, Color(1.0, 0.85, 0.4, 1))
		g.set_color(1, Color(1.0, 0.25, 0.1, 0))
		b.color_ramp = g
		b.emitting = true
		get_parent().add_child(b)
		get_tree().create_timer(1.0).timeout.connect(b.queue_free)
		if not hit:
			Audio.play_sfx("fizzle", -6.0)
	elif not hit:
		Audio.play_sfx("tink", -8.0)
	queue_free()
