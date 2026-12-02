extends StaticBody2D
## Training target for the shuriken lesson.

@export var target_id := 1
@export var tex: Texture2D
@export var tex_hit: Texture2D

var hit_radius := 12.0
var interact_radius := 18.0

@onready var sprite: Sprite2D = $Sprite


func _ready() -> void:
	add_to_group("hittable")
	add_to_group("interactable")
	_sync()
	Game.state_changed.connect(_sync)


func _sync() -> void:
	sprite.texture = tex_hit if Game.targets_hit.has(str(target_id)) else tex


func get_hint_pos() -> Vector2:
	return global_position + Vector2(0, -44)


func hit_by(kind: String) -> bool:
	if kind == "fire":
		Audio.play_sfx("fizzle", -4.0)
		return true
	if Game.targets_hit.has(str(target_id)):
		Audio.play_sfx("thunk", -6.0, 1.2)
		return true
	Audio.play_sfx("thunk")
	var tw := create_tween()
	sprite.position.x = 2
	tw.tween_property(sprite, "position:x", -2.0, 0.05)
	tw.tween_property(sprite, "position:x", 1.0, 0.05)
	tw.tween_property(sprite, "position:x", 0.0, 0.05)
	if Game.training_started:
		Game.hit_target(target_id)
		if Game.targets_count() < Game.TARGET_COUNT:
			get_tree().call_group("hud", "show_toast", "Na mosca! (%d/%d)" % [Game.targets_count(), Game.TARGET_COUNT], "shuriken")
	return true


func interact(_player: Node) -> void:
	var box := get_tree().get_first_node_in_group("dialog_box")
	var t := "Um alvo de palha do campo de treino."
	if Game.training_started and not Game.targets_hit.has(str(target_id)):
		t = "Fique de frente para o alvo e lance uma shuriken (botão azul)!"
	elif Game.targets_hit.has(str(target_id)):
		t = "Uma shuriken cravada bem no centro. Perfeito!"
	box.show_dialog([{"who": "sign", "text": t}], Callable())
