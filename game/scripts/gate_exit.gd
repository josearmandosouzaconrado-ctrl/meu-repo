extends Node2D
## South gate of Torogakure: after the festival it leads to the global map.

var interact_radius := 30.0


func _ready() -> void:
	add_to_group("interactable")
	visible = true


func get_hint_pos() -> Vector2:
	return global_position + Vector2(0, -40)


func interact(_player: Node) -> void:
	var menu := get_tree().get_first_node_in_group("choice_menu")
	if not Game.journey_started:
		var box := get_tree().get_first_node_in_group("dialog_box")
		box.show_dialog([{"who": "guard1", "text": "O portão fica fechado durante o festival. Ordens do Ancião!"}], Callable())
		return
	menu.open("Sair de Torogakure para o mundo?", ["Partir em jornada"], func(i):
		if i == 0:
			get_tree().call_group("main", "leave_to_world"))
