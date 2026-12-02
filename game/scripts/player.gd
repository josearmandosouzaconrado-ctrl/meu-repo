extends CharacterBody2D
## Ren, the player: 8-way movement, 4-direction sprite animation, interaction
## and jutsus (shuriken, Katon fire, Passo Sombrio dash).

const SPEED := 84.0
const DASH_SPEED := 250.0
const DASH_TIME := 0.2
const DASH_COOLDOWN := 0.5
const DIR_ROW := {"down": 0, "left": 1, "right": 2, "up": 3}
const DIR_VEC := {"down": Vector2.DOWN, "left": Vector2.LEFT, "right": Vector2.RIGHT, "up": Vector2.UP}
const WALK := [0, 1, 2, 1]

const Projectile := preload("res://scripts/projectile.gd")
const Poof := preload("res://scripts/poof.gd")

@onready var sprite: Sprite2D = $Sprite
@onready var cam: Camera2D = $Camera
@onready var hint: Sprite2D = $Hint
@onready var aura: PointLight2D = $Aura

var facing := "down"
var anim_t := 0.0
var dash_t := 0.0
var dash_cd := 0.0
var dash_dir := Vector2.ZERO
var jutsu_cd := 0.0
var step_t := 0.0
var focus: Node = null
var _after_t := 0.0


func _ready() -> void:
	add_to_group("player")
	hint.top_level = true
	hint.visible = false


func set_camera_limits(size: Vector2) -> void:
	cam.limit_left = 0
	cam.limit_top = 0
	cam.limit_right = int(size.x)
	cam.limit_bottom = int(size.y)


func can_act() -> bool:
	return not (Game.in_dialog or Game.in_cutscene or Game.paused)


func _physics_process(delta: float) -> void:
	var input := Vector2.ZERO
	if can_act():
		input = Input.get_vector("move_left", "move_right", "move_up", "move_down")
		if Game.joy_vector.length() > 0.12:
			input = Game.joy_vector
	if dash_t > 0.0:
		dash_t -= delta
		velocity = dash_dir * DASH_SPEED
		_after_t -= delta
		if _after_t <= 0.0:
			_after_t = 0.04
			_afterimage()
	elif input.length() > 0.1:
		var mag := clampf(input.length(), 0.35, 1.0)
		velocity = input.normalized() * SPEED * mag
	else:
		velocity = Vector2.ZERO
	move_and_slide()

	if velocity.length() > 4.0 and dash_t <= 0.0:
		if absf(velocity.x) > absf(velocity.y) * 1.15:
			facing = "right" if velocity.x > 0 else "left"
		elif absf(velocity.y) > absf(velocity.x) * 1.15:
			facing = "down" if velocity.y > 0 else "up"
	_animate(delta)
	dash_cd -= delta
	jutsu_cd -= delta
	_update_focus()
	_check_pickups()


func _process(delta: float) -> void:
	if not can_act():
		hint.visible = false
		return
	if Input.is_action_just_pressed("interact"):
		_interact()
	elif Input.is_action_just_pressed("jutsu"):
		use_jutsu()
	elif Input.is_action_just_pressed("swap_jutsu"):
		Game.swap_jutsu()


func _animate(delta: float) -> void:
	var moving := velocity.length() > 4.0
	var col := 1
	if moving:
		anim_t += delta * (12.0 if dash_t > 0 else 7.5 * clampf(velocity.length() / SPEED, 0.6, 1.2))
		col = WALK[int(anim_t) % 4]
		step_t -= delta
		if step_t <= 0.0 and dash_t <= 0.0:
			step_t = 0.36
			Audio.play_sfx("step", -16.0, randf_range(0.9, 1.1))
	else:
		anim_t = 0.0
	sprite.frame = DIR_ROW[facing] * 3 + col


func _afterimage() -> void:
	var g := Sprite2D.new()
	g.texture = sprite.texture
	g.hframes = sprite.hframes
	g.vframes = sprite.vframes
	g.frame = sprite.frame
	g.offset = sprite.offset
	g.global_position = global_position
	g.modulate = Color(0.55, 0.7, 1.0, 0.55)
	g.z_index = -1
	get_parent().add_child(g)
	var tw := g.create_tween()
	tw.tween_property(g, "modulate:a", 0.0, 0.25)
	tw.tween_callback(g.queue_free)


# ------------------------------------------------------------------ interaction
func _probe() -> Vector2:
	return global_position + DIR_VEC[facing] * 14.0


func _update_focus() -> void:
	var best: Node = null
	var best_d := 1e9
	var probe := _probe()
	for n in get_tree().get_nodes_in_group("interactable"):
		if not (n is Node2D) or not n.is_visible_in_tree():
			continue
		var p: Vector2 = n.get_interact_pos() if n.has_method("get_interact_pos") else n.global_position
		var d := p.distance_to(probe)
		var d2 := p.distance_to(global_position)
		var r: float = n.interact_radius if "interact_radius" in n else 20.0
		if (d < r or d2 < r * 0.8) and d < best_d:
			best = n
			best_d = d
	focus = best
	if focus and can_act():
		var hp: Vector2 = focus.get_hint_pos() if focus.has_method("get_hint_pos") else (focus.global_position + Vector2(0, -56))
		hint.global_position = hp + Vector2(0, sin(Time.get_ticks_msec() / 160.0) * 1.5)
		hint.visible = true
	else:
		hint.visible = false


func _interact() -> void:
	if focus and focus.has_method("interact"):
		focus.interact(self)


func face_towards(p: Vector2) -> void:
	var d := p - global_position
	if absf(d.x) > absf(d.y):
		facing = "right" if d.x > 0 else "left"
	else:
		facing = "down" if d.y > 0 else "up"
	sprite.frame = DIR_ROW[facing] * 3 + 1


func _check_pickups() -> void:
	for n in get_tree().get_nodes_in_group("pickup"):
		if n.global_position.distance_to(global_position) < 16.0 and n.has_method("collect"):
			n.collect(self)


# ------------------------------------------------------------------ jutsus
func use_jutsu() -> void:
	var j := Game.current_jutsu_id()
	if j == "":
		get_tree().call_group("hud", "show_toast", "Você ainda não aprendeu técnicas.", "")
		return
	match j:
		"shuriken":
			if jutsu_cd > 0.0:
				return
			jutsu_cd = 0.32
			_throw("shuriken")
		"fire":
			if jutsu_cd > 0.0:
				return
			jutsu_cd = 0.55
			_throw("fire")
		"dash":
			if dash_cd > 0.0:
				return
			dash_cd = DASH_COOLDOWN
			dash_t = DASH_TIME
			var v := Input.get_vector("move_left", "move_right", "move_up", "move_down")
			if Game.joy_vector.length() > 0.12:
				v = Game.joy_vector
			dash_dir = v.normalized() if v.length() > 0.2 else DIR_VEC[facing]
			Poof.spawn(get_parent(), global_position + Vector2(0, -6))
			Audio.play_sfx("dash")


func _throw(kind: String) -> void:
	var p := Projectile.new()
	p.kind = kind
	p.dir = DIR_VEC[facing]
	p.position = global_position + p.dir * 8.0
	get_parent().add_child(p)
	Audio.play_sfx("throw" if kind == "shuriken" else "fire", -2.0, randf_range(0.95, 1.05))
