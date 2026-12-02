extends Node2D
## Lost lore scroll (collectible).

@export var scroll_index := 0

var _t := 0.0
@onready var sprite: Sprite2D = $Sprite
@onready var glow: Sprite2D = $Glow


func _ready() -> void:
	if Game.scrolls.has(str(scroll_index)):
		queue_free()
		return
	add_to_group("pickup")
	_t = randf() * 6.0


func _process(delta: float) -> void:
	_t += delta
	sprite.position.y = -10.0 + sin(_t * 3.0) * 2.0
	glow.modulate.a = 0.45 + sin(_t * 4.0) * 0.2


func collect(_player: Node) -> void:
	remove_from_group("pickup")
	Game.collect_scroll(scroll_index)
	Audio.play_sfx("pickup")
	var data: Array = Dialogs.SCROLL_TEXTS[scroll_index]
	var box := get_tree().get_first_node_in_group("dialog_box")
	box.show_dialog([
		{"who": "sign", "text": "Você encontrou o %s! (%d/5)" % [data[0], Game.scrolls_count()]},
		{"who": "sign", "text": data[1]},
	], Callable())
	var tw := create_tween()
	tw.tween_property(self, "scale", Vector2(1.6, 1.6), 0.2)
	tw.parallel().tween_property(self, "modulate:a", 0.0, 0.2)
	tw.tween_callback(queue_free)
