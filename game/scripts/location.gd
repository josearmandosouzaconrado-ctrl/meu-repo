extends Node2D
## A village, landmark or ferry pier on the global map.

@export var loc_id := ""
@export var kind := "village"
@export var display_name := ""
@export var nation := ""
@export_multiline var desc := ""
@export var icon: Texture2D
@export var destinations: PackedStringArray

var interact_radius := 24.0
var _label: Label
var _marker: Sprite2D
var _sprite: Sprite2D
var _t := 0.0


func _ready() -> void:
	add_to_group("location")
	_sprite = Sprite2D.new()
	_sprite.texture = icon
	if icon:
		_sprite.offset = Vector2(0, -icon.get_height() * 0.5 + 4)
	add_child(_sprite)
	var shadow := Sprite2D.new()
	shadow.texture = load("res://assets/fx/shadow_big.png")
	shadow.scale = Vector2(1.6, 1.0)
	shadow.position = Vector2(0, 2)
	shadow.show_behind_parent = true
	add_child(shadow)
	_label = Label.new()
	_label.text = display_name
	_label.add_theme_color_override("font_color", Color("fff4d6"))
	_label.add_theme_color_override("font_outline_color", Color("1a1016"))
	_label.add_theme_constant_override("outline_size", 4)
	_label.z_index = 30
	_label.visible = false
	add_child(_label)
	var w := _label.get_minimum_size().x
	var top := -(icon.get_height() if icon else 16) - 20
	_label.position = Vector2(-w / 2.0, top)
	_marker = Sprite2D.new()
	_marker.texture = load("res://assets/fx/marker_quest.png")
	_marker.position = Vector2(0, top - 10)
	_marker.z_index = 30
	add_child(_marker)
	Game.state_changed.connect(_refresh)
	_refresh()


func _refresh() -> void:
	var target := kind == "village" and loc_id != "torogakure" and Game.journey_started and not Game.delivered.has(loc_id)
	if loc_id == "torogakure":
		target = Game.journey_started and Game.delivered.size() >= Game.JOURNEY_VILLAGES and not Game.journey_done
	_marker.visible = target


func get_interact_pos() -> Vector2:
	return global_position


func get_hint_pos() -> Vector2:
	var extra := 16.0 if _marker.visible else 0.0
	return global_position + Vector2(0, -(icon.get_height() if icon else 16) - 34 - extra)


func set_near(v: bool) -> void:
	_label.visible = v


func _process(delta: float) -> void:
	_t += delta
	if _marker.visible:
		_marker.position.y = -(icon.get_height() if icon else 16) - 30 + sin(_t * 4.0) * 1.5
