extends CharacterBody2D
## Villager NPC: idle or wandering, faces the player and opens its dialogue.

const DIR_ROW := {"down": 0, "left": 1, "right": 2, "up": 3}
const WALK := [0, 1, 2, 1]

@export var npc_id := ""
@export var sheet: Texture2D
@export var facing := "down"
@export var wander_radius := 0.0

var interact_radius := 22.0
var home := Vector2.ZERO
var target := Vector2.ZERO
var wait_t := 0.0
var anim_t := 0.0
var _t := 0.0
var _talking := false
var _scripted := false

@onready var sprite: Sprite2D = $Sprite
@onready var marker: Sprite2D = $Marker


func _ready() -> void:
	add_to_group("interactable")
	add_to_group("npc")
	if sheet:
		sprite.texture = sheet
	home = global_position
	target = home
	wait_t = randf_range(0.5, 3.0)
	_t = randf() * 10.0
	sprite.frame = DIR_ROW[facing] * 3 + 1
	Game.state_changed.connect(_refresh_marker)
	_refresh_marker()


func _refresh_marker() -> void:
	marker.visible = Dialogs.has_quest(npc_id)


func get_hint_pos() -> Vector2:
	return global_position + Vector2(0, -60 if not marker.visible else -72)


func _physics_process(delta: float) -> void:
	_t += delta
	marker.position.y = -58.0 + sin(_t * 4.0) * 1.5
	if _talking or _scripted or Game.in_cutscene:
		velocity = Vector2.ZERO
		_animate(delta, false)
		return
	if wander_radius > 0.0:
		if wait_t > 0.0:
			wait_t -= delta
			velocity = Vector2.ZERO
		else:
			var to := target - global_position
			if to.length() < 3.0:
				wait_t = randf_range(1.5, 4.5)
				var a := randf() * TAU
				target = home + Vector2(cos(a), sin(a) * 0.6) * randf_range(0.3, 1.0) * wander_radius
				velocity = Vector2.ZERO
			else:
				velocity = to.normalized() * 28.0
				if absf(to.x) > absf(to.y):
					facing = "right" if to.x > 0 else "left"
				else:
					facing = "down" if to.y > 0 else "up"
		var before := global_position
		move_and_slide()
		if velocity.length() > 1.0 and global_position.distance_to(before) < 0.1:
			wait_t = randf_range(0.5, 1.5)
			target = home
	_animate(delta, velocity.length() > 1.0)


func _animate(delta: float, moving: bool) -> void:
	var col := 1
	if moving:
		anim_t += delta * 6.0
		col = WALK[int(anim_t) % 4]
	sprite.frame = DIR_ROW[facing] * 3 + col


func face_towards(p: Vector2) -> void:
	var d := p - global_position
	if absf(d.x) > absf(d.y):
		facing = "right" if d.x > 0 else "left"
	else:
		facing = "down" if d.y > 0 else "up"
	sprite.frame = DIR_ROW[facing] * 3 + 1


func walk_to(p: Vector2, speed := 40.0) -> void:
	_scripted = true
	var dist := global_position.distance_to(p)
	face_towards(p)
	var tw := create_tween()
	tw.tween_method(func(v: Vector2):
		global_position = v
		_animate(0.016, true), global_position, p, maxf(0.2, dist / speed))
	tw.tween_callback(func():
		home = p
		target = p
		face_towards(p + Vector2(0, -10)))


func interact(player: Node) -> void:
	face_towards(player.global_position)
	if player.has_method("face_towards"):
		player.face_towards(global_position)
	if npc_id == "mikan" or npc_id == "mochi":
		Audio.play_sfx("meow", -4.0)
	var d: Dictionary = Dialogs.talk(npc_id)
	_talking = true
	var box := get_tree().get_first_node_in_group("dialog_box")
	if box:
		box.show_dialog(d["lines"], func():
			_talking = false
			if d["end"].is_valid():
				d["end"].call()
			_refresh_marker())
