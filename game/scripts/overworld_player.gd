extends Node2D
## Mini Ren travelling on the global map (tile-based collision, no physics).

const SPEED := 70.0
const DIR_ROW := {"down": 0, "left": 1, "right": 2, "up": 3}
const DIR_VEC := {"down": Vector2.DOWN, "left": Vector2.LEFT, "right": Vector2.RIGHT, "up": Vector2.UP}
const Poof := preload("res://scripts/poof.gd")

var world: Node  # overworld.gd
var facing := "down"
var focus: Node = null
var _anim := 0.0
var _dash_t := 0.0
var _dash_cd := 0.0
var _step_t := 0.0
var _sprite: Sprite2D
var _hint: Sprite2D
var cam: Camera2D


func _ready() -> void:
	add_to_group("player")
	var sh := Sprite2D.new()
	sh.texture = load("res://assets/fx/shadow.png")
	sh.scale = Vector2(0.8, 0.8)
	sh.position = Vector2(0, -1)
	add_child(sh)
	_sprite = Sprite2D.new()
	_sprite.texture = load("res://assets/overworld/ren_mini.png")
	_sprite.hframes = 2
	_sprite.vframes = 4
	_sprite.offset = Vector2(0, -10)
	add_child(_sprite)
	cam = Camera2D.new()
	cam.position = Vector2(0, -8)
	cam.position_smoothing_enabled = true
	cam.position_smoothing_speed = 6.0
	add_child(cam)
	_hint = Sprite2D.new()
	_hint.texture = load("res://assets/fx/marker_talk.png")
	_hint.top_level = true
	_hint.z_index = 40
	_hint.visible = false
	add_child(_hint)


func setup(w: Node) -> void:
	world = w
	var ms: Vector2 = w.map_size
	cam.limit_left = 0
	cam.limit_top = 0
	cam.limit_right = int(ms.x)
	cam.limit_bottom = int(ms.y)
	cam.make_current()
	cam.reset_smoothing()


func can_act() -> bool:
	return not (Game.in_dialog or Game.in_cutscene or Game.paused)


func _physics_process(delta: float) -> void:
	if world == null:
		return
	var input := Vector2.ZERO
	if can_act():
		input = Input.get_vector("move_left", "move_right", "move_up", "move_down")
		if Game.joy_vector.length() > 0.12:
			input = Game.joy_vector
	_dash_cd -= delta
	var moving := false
	if _dash_t > 0.0:
		_dash_t -= delta
		input = DIR_VEC[facing] if input.length() < 0.2 else input
	if input.length() > 0.1:
		var mult := 1.0
		match world.walk_at(position):
			2:
				mult = 0.6
			3:
				mult = 1.3
		if _dash_t > 0.0:
			mult *= 2.6
		var step := input.normalized() * SPEED * clampf(input.length(), 0.35, 1.0) * mult * delta
		var np := position + step
		if world.walk_at(np) > 0:
			position = np
			moving = true
		elif absf(step.x) > 0.01 and world.walk_at(Vector2(np.x, position.y)) > 0:
			position.x = np.x
			moving = true
		elif absf(step.y) > 0.01 and world.walk_at(Vector2(position.x, np.y)) > 0:
			position.y = np.y
			moving = true
		if absf(input.x) > absf(input.y) * 1.1:
			facing = "right" if input.x > 0 else "left"
		elif absf(input.y) > absf(input.x) * 1.1:
			facing = "down" if input.y > 0 else "up"
	if moving:
		_anim += delta * (12.0 if _dash_t > 0.0 else 6.0)
		_step_t -= delta
		if _step_t <= 0.0:
			_step_t = 0.4
			Audio.play_sfx("step", -20.0, randf_range(0.9, 1.1))
	else:
		_anim = 0.0
	_sprite.frame = DIR_ROW[facing] * 2 + (int(_anim) % 2 if moving else 0)
	_update_focus()


func _update_focus() -> void:
	var best: Node = null
	var bd := 1e9
	for n in get_tree().get_nodes_in_group("location"):
		var d: float = n.global_position.distance_to(global_position)
		if n.has_method("set_near"):
			n.set_near(d < 70.0)
		if d < 70.0:
			Game.discover(n.loc_id)
		if d < n.interact_radius and d < bd:
			best = n
			bd = d
	focus = best
	if focus and can_act():
		_hint.global_position = focus.get_hint_pos() + Vector2(0, sin(Time.get_ticks_msec() / 160.0) * 1.5)
		_hint.visible = true
	else:
		_hint.visible = false


func _process(_delta: float) -> void:
	if not can_act():
		return
	if Input.is_action_just_pressed("interact") and focus:
		get_tree().call_group("main", "on_location", focus)
	elif Input.is_action_just_pressed("jutsu"):
		if "dash" in Game.jutsus:
			if _dash_cd <= 0.0:
				_dash_cd = 0.5
				_dash_t = 0.35
				Poof.spawn(get_parent(), global_position + Vector2(0, -4), 0.6)
				Audio.play_sfx("dash", -4.0)
		else:
			get_tree().call_group("hud", "show_toast", "Aprenda o Passo Sombrio para correr!", "dash")
	elif Input.is_action_just_pressed("swap_jutsu"):
		Game.swap_jutsu()
