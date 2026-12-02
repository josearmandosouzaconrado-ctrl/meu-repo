extends CanvasLayer
## Mobile controls: floating joystick on the left half, A (interact),
## B (jutsu) and swap buttons on the right.  Multi-touch aware.

const JOY_R := 30.0

var _joy_base: TextureRect
var _joy_knob: TextureRect
var _a: TextureRect
var _b: TextureRect
var _b_icon: TextureRect
var _swap: TextureRect
var _joy_touch := -1
var _joy_center := Vector2.ZERO
var _btn_touch := {}
var _tex := {}
var _rest := Vector2.ZERO


func _ready() -> void:
	layer = 15
	process_mode = Node.PROCESS_MODE_ALWAYS
	add_to_group("touch_controls")
	for k in ["btn_a", "btn_a_pressed", "btn_b", "btn_b_pressed", "btn_swap", "joy_base", "joy_knob"]:
		_tex[k] = load("res://assets/ui/%s.png" % k)
	var root := Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)
	_joy_base = _rect(root, "joy_base")
	_joy_knob = _rect(root, "joy_knob")
	_a = _rect(root, "btn_a")
	_b = _rect(root, "btn_b")
	_swap = _rect(root, "btn_swap")
	_b_icon = TextureRect.new()
	_b_icon.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_b_icon.stretch_mode = TextureRect.STRETCH_KEEP_CENTERED
	_b.add_child(_b_icon)
	get_viewport().size_changed.connect(_layout)
	Game.jutsu_changed.connect(_refresh_jutsu)
	Game.state_changed.connect(_refresh_jutsu)
	_layout()
	_refresh_jutsu()


func _rect(parent: Control, key: String) -> TextureRect:
	var t := TextureRect.new()
	t.texture = _tex[key]
	t.mouse_filter = Control.MOUSE_FILTER_IGNORE
	t.size = _tex[key].get_size()
	parent.add_child(t)
	return t


func _layout() -> void:
	var vp := get_viewport().get_visible_rect().size
	_a.position = Vector2(vp.x - 62, vp.y - 66)
	_b.position = Vector2(vp.x - 112, vp.y - 50)
	_swap.position = Vector2(vp.x - 100, vp.y - 80)
	_b_icon.size = _b.size
	_rest = Vector2(58, vp.y - 62)
	_place_joy(_rest, Vector2.ZERO)
	_joy_base.modulate.a = 0.55
	_joy_knob.modulate.a = 0.55


func _place_joy(center: Vector2, knob: Vector2) -> void:
	_joy_base.position = center - _joy_base.size / 2.0
	_joy_knob.position = center + knob - _joy_knob.size / 2.0


func _refresh_jutsu() -> void:
	var j := Game.current_jutsu_id()
	_b_icon.texture = UIKit.jutsu_icon(j)
	_b.modulate.a = 1.0 if j != "" else 0.45
	_swap.visible = Game.jutsus.size() > 1


func _center(t: TextureRect) -> Vector2:
	return t.position + t.size / 2.0


func _button_at(p: Vector2) -> String:
	if p.distance_to(_center(_a)) < 30.0:
		return "interact"
	if p.distance_to(_center(_b)) < 26.0:
		return "jutsu"
	if _swap.visible and p.distance_to(_center(_swap)) < 15.0:
		return "swap_jutsu"
	return ""


func _set_pressed(action: String, on: bool) -> void:
	match action:
		"interact":
			_a.texture = _tex["btn_a_pressed"] if on else _tex["btn_a"]
		"jutsu":
			_b.texture = _tex["btn_b_pressed"] if on else _tex["btn_b"]
			_b_icon.position.y = 1.0 if on else 0.0


func _input(event: InputEvent) -> void:
	if not visible or get_tree().paused:
		return
	var vp := get_viewport().get_visible_rect().size
	if event is InputEventScreenTouch:
		if event.pressed:
			var hit := _button_at(event.position)
			if hit != "":
				_btn_touch[event.index] = hit
				Input.action_press(hit)
				_set_pressed(hit, true)
				get_viewport().set_input_as_handled()
				return
			if event.position.x < vp.x * 0.5 and event.position.y > 40 and _joy_touch == -1 and not Game.in_dialog and not Game.in_cutscene:
				_joy_touch = event.index
				_joy_center = event.position
				_place_joy(_joy_center, Vector2.ZERO)
				_joy_base.modulate.a = 0.9
				_joy_knob.modulate.a = 1.0
				get_viewport().set_input_as_handled()
		else:
			if _btn_touch.has(event.index):
				var a: String = _btn_touch[event.index]
				Input.action_release(a)
				_set_pressed(a, false)
				_btn_touch.erase(event.index)
			if event.index == _joy_touch:
				_release_joy()
	elif event is InputEventScreenDrag and event.index == _joy_touch:
		var d: Vector2 = event.position - _joy_center
		if d.length() > JOY_R * 1.6:
			_joy_center += d - d.normalized() * JOY_R * 1.6
			d = event.position - _joy_center
		Game.joy_vector = (d / JOY_R).limit_length(1.0)
		_place_joy(_joy_center, d.limit_length(JOY_R))
		get_viewport().set_input_as_handled()


func _release_joy() -> void:
	_joy_touch = -1
	Game.joy_vector = Vector2.ZERO
	_place_joy(_rest, Vector2.ZERO)
	_joy_base.modulate.a = 0.55
	_joy_knob.modulate.a = 0.55


func _process(_delta: float) -> void:
	var hide_joy := Game.in_dialog or Game.in_cutscene
	_joy_base.visible = not hide_joy
	_joy_knob.visible = not hide_joy
	_b.visible = not Game.in_cutscene
	if hide_joy and _joy_touch != -1:
		_release_joy()
