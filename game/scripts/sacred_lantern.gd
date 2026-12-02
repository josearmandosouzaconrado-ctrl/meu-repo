extends StaticBody2D
## Sacred festival lantern: lit by the Katon fire jutsu.

@export var lantern_id := "1"
@export var tex_on: Texture2D
@export var tex_off: Texture2D
@export var is_big := false

var hit_radius := 16.0
var interact_radius := 22.0
var lit := false

@onready var sprite: Sprite2D = $Sprite
@onready var light: PointLight2D = $Light
@onready var flame: CPUParticles2D = $Flame


func _ready() -> void:
	add_to_group("hittable")
	add_to_group("interactable")
	add_to_group("sacred_lantern")
	if is_big:
		hit_radius = 30.0
		interact_radius = 40.0
		sprite.position = Vector2(-14, -36)
		light.position = Vector2(0, -18)
		light.texture_scale = 0.95
		flame.position = Vector2(0, -12)
	_set_lit(Game.lanterns_lit.has(lantern_id), false)


func get_hint_pos() -> Vector2:
	return global_position + Vector2(0, -46 if is_big else -54)


func get_interact_pos() -> Vector2:
	# the big lantern hangs on the yagura: talk to it from the front of the tower
	return global_position + Vector2(0, 74) if is_big else global_position


func _set_lit(v: bool, animated: bool) -> void:
	lit = v
	sprite.texture = tex_on if v else tex_off
	light.enabled = v
	flame.emitting = v
	if v and animated:
		light.energy = 0.0
		var tw := create_tween()
		tw.tween_property(light, "energy", 2.2, 0.25)
		tw.tween_property(light, "energy", 1.25, 0.6)
		sprite.scale = Vector2(1.15, 0.9)
		var tw2 := create_tween()
		tw2.tween_property(sprite, "scale", Vector2.ONE, 0.35).set_trans(Tween.TRANS_ELASTIC).set_ease(Tween.EASE_OUT)
	elif v:
		light.energy = 1.25
	var village := get_tree().get_first_node_in_group("village")
	if village and v:
		village.add_halo(light, 1.4 if is_big else 1.0)


func hit_by(kind: String) -> bool:
	if lit:
		return false
	if kind != "fire":
		Audio.play_sfx("tink", -6.0)
		return true
	if Game.stage != Game.Stage.LANTERNS:
		return true
	if is_big and Game.lanterns_count() < 4:
		get_tree().call_group("hud", "show_toast", "Primeiro as quatro lanternas de pedra!", "fire")
		Audio.play_sfx("fizzle")
		return true
	_set_lit(true, true)
	Audio.play_sfx("ignite")
	Game.light_lantern(lantern_id)
	var n := Game.lanterns_count()
	if n < 5:
		get_tree().call_group("hud", "show_toast", "Lanterna sagrada acesa! (%d/5)" % n, "fire")
	return true


func interact(_player: Node) -> void:
	var box := get_tree().get_first_node_in_group("dialog_box")
	var t := ""
	if lit:
		t = "A chama sagrada brilha, quente e serena."
	elif Game.stage == Game.Stage.LANTERNS:
		t = "Use o Katon! Fique de frente para a lanterna e toque no botão azul de técnica."
		if is_big and Game.lanterns_count() < 4:
			t = "A Grande Lanterna só aceita a chama depois que as quatro lanternas de pedra estiverem acesas."
	elif is_big:
		t = "A Grande Lanterna do festival. Ela será a última a ser acesa."
	else:
		t = "Uma lanterna sagrada de pedra. Está apagada... por enquanto."
	box.show_dialog([{"who": "lantern", "text": t}], Callable())
