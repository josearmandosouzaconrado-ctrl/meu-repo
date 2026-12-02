extends Node2D
## Mochi, the lost kitten.  Hides near the shrine, follows Ren when found and
## stays next to Dona Mikan once returned.

var interact_radius := 20.0
var _t := 0.0
var _anim := 0.0
var _vel := Vector2.ZERO
var _face_right := false
var _hop := 0.0

@onready var sprite: Sprite2D = $Sprite
@onready var marker: Sprite2D = $Marker


func _ready() -> void:
	add_to_group("interactable")
	Game.state_changed.connect(_sync)
	_sync()


func _sync() -> void:
	marker.visible = Game.kitten_quest and not Game.kitten_following and not Game.kitten_returned
	if Game.kitten_returned:
		var mikan := _find_npc("mikan")
		if mikan:
			global_position = mikan.global_position + Vector2(16, 6)
			_face_right = false


func _find_npc(id: String) -> Node2D:
	for n in get_tree().get_nodes_in_group("npc"):
		if n.npc_id == id:
			return n
	return null


func get_hint_pos() -> Vector2:
	return global_position + Vector2(0, -24)


func _physics_process(delta: float) -> void:
	_t += delta
	marker.position.y = -22.0 + sin(_t * 4.0) * 1.5
	var moving := false
	if Game.kitten_following:
		var p := get_tree().get_first_node_in_group("player") as Node2D
		if p:
			var goal := p.global_position + Vector2(-14 if _face_right else 14, 6)
			var to := goal - global_position
			if to.length() > 6.0:
				_vel = _vel.lerp(to.normalized() * minf(140.0, to.length() * 3.0), 0.2)
				global_position += _vel * delta
				moving = true
				if absf(to.x) > 2.0:
					_face_right = to.x > 0
	if moving:
		_anim += delta * 10.0
		_hop = absf(sin(_anim)) * 1.0
	else:
		_anim += delta * 1.5
		_hop = 0.0
	sprite.frame = (1 if _face_right else 0) * 2 + (int(_anim) % 2 if moving else 0)
	sprite.position.y = -5.0 - _hop
	# leave little paw sparkles behind when following
	if not moving and not Game.kitten_following and int(_t * 2.0) % 6 == 0:
		_face_right = int(_t / 3.0) % 2 == 0


func interact(player: Node) -> void:
	Audio.play_sfx("meow")
	var box := get_tree().get_first_node_in_group("dialog_box")
	var lines: Array = []
	if Game.kitten_returned:
		lines = [{"who": "mochi", "text": "Prrr... (Mochi ronrona no colo da Dona Mikan.)"}]
	elif Game.kitten_following:
		lines = [{"who": "mochi", "text": "Miau! (Mochi está te seguindo, feliz.)"}]
	elif Game.kitten_quest:
		lines = [{"who": "mochi", "text": "Miau?"}, {"who": "ren", "text": "Achei você, Mochi! A Dona Mikan está preocupada. Vem comigo!"}]
	else:
		lines = [{"who": "mochi", "text": "Miau?"}, {"who": "ren", "text": "Um gatinho branco com manchas laranja... Parece perdido."}]
	box.show_dialog(lines, func():
		if Game.kitten_quest and not Game.kitten_following and not Game.kitten_returned:
			Game.kitten_following = true
			Game.toast.emit("Mochi está te seguindo!", "scroll")
			Game._changed())
