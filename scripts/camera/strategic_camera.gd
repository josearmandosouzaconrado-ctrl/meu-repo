class_name StrategicCamera
extends Camera2D
## Câmera do mapa-múndi para celular.
##
## - 1 dedo: arrasta o mapa (pan) 1:1 com o dedo e, ao soltar, desliza com inércia.
## - 2 dedos: pinça ajusta o `zoom`, ancorado no ponto entre os dedos (o que está
##   sob os dedos continua sob os dedos), e mover os dois dedos também arrasta.
## - Toque duplo: aproxima no ponto tocado. Toque simples: emite `tapped`.
## - Roda do mouse / gesto de trackpad: zoom animado (para testar no PC).
## - Limites: o centro é preso ao `map_rect` e o zoom mínimo é calculado para que
##   o mapa sempre cubra a tela, então nunca aparece o "vazio" fora do cenário.
## - `focus_on()`: voo suave até um ponto (usado pelos alertas), afastando o zoom
##   no meio do caminho quando o destino está longe.
## - Publica a área visível no ViewCulling a cada frame.
##
## Coordenadas: "tela" = pixels do viewport (já com o stretch aplicado),
## "mundo" = pixels do mapa. Godot 4: zoom maior = mais perto.

signal view_mode_changed(mode: ViewMode)
signal tapped(world_pos: Vector2)
signal double_tapped(world_pos: Vector2)

enum ViewMode { STRATEGIC, TACTICAL }

@export_group("Mapa")
## Área jogável em coordenadas do mundo. Atualize ao trocar de mapa.
@export var map_rect := Rect2(0, 0, 4096, 2560):
	set(value):
		map_rect = value
		if is_inside_tree():
			_apply_limits()

@export_group("Zoom")
@export_range(0.01, 4.0, 0.01) var min_zoom := 0.1
@export_range(0.5, 16.0, 0.1) var max_zoom := 4.0
## Acima deste zoom a câmera entra na visão tática.
@export var tactical_zoom_threshold := 1.25
## Faixa morta em volta do limiar para o modo não ficar piscando durante a pinça.
@export var view_mode_hysteresis := 0.1
@export var wheel_zoom_step := 1.2
@export var double_tap_zoom_factor := 2.0
## Velocidade das animações de zoom (roda, toque duplo, botões).
@export var zoom_anim_speed := 14.0

@export_group("Arrasto e inércia")
@export var inertia_enabled := true
## Quanto maior, mais rápido o deslize para depois de soltar o dedo.
@export var inertia_friction := 4.0
## Velocidades em pixels de tela por segundo.
@export var max_fling_speed := 5000.0
@export var min_fling_speed := 120.0
## Se o dedo parou por mais que isso antes de soltar, não há inércia.
@export var fling_release_window_ms := 80

@export_group("Toques")
## Distância máxima (px de tela) que o dedo pode andar e ainda contar como toque.
@export var tap_max_distance := 14.0
@export var tap_max_duration_ms := 280
@export var double_tap_interval_ms := 300

@export_group("Foco em alertas")
@export var focus_min_duration := 0.45
@export var focus_max_duration := 1.4

@export_group("Tremor")
@export var shake_max_offset := 24.0

var view_mode := ViewMode.STRATEGIC

var _z := 1.0 ## zoom escalar (zoom.x == zoom.y)

# Toques ativos: índice do dedo -> posição na tela.
var _touches: Dictionary = {}
var _gesture_moved := false
var _touch_start_pos := Vector2.ZERO
var _touch_start_msec := 0
var _last_tap_msec := -100000
var _last_tap_pos := Vector2.ZERO

var _pinch_prev_dist := 0.0
var _pinch_prev_mid := Vector2.ZERO

var _velocity := Vector2.ZERO ## mundo/segundo (inércia)
var _last_drag_usec := 0

enum _Anim { NONE, ZOOM_ANCHORED, FOCUS }
var _anim := _Anim.NONE
var _goal_zoom := 1.0
var _anchor_screen := Vector2.ZERO
var _anchor_world := Vector2.ZERO
# Voo até um ponto (focus_on)
var _fly_from_pos := Vector2.ZERO
var _fly_to_pos := Vector2.ZERO
var _fly_from_log_z := 0.0
var _fly_to_log_z := 0.0
var _fly_dip := 0.0
var _fly_t := 0.0
var _fly_duration := 1.0

var _shake_strength := 0.0
var _shake_decay := 0.0


func _ready() -> void:
	# A suavização é feita aqui (inércia + animações), não pelo Camera2D,
	# para o dedo ficar 1:1 e as contas de tela->mundo baterem.
	position_smoothing_enabled = false
	ignore_rotation = true
	anchor_mode = Camera2D.ANCHOR_MODE_DRAG_CENTER
	make_current()
	_z = zoom.x
	_apply_limits()
	get_viewport().size_changed.connect(_on_viewport_resized)
	EventBus.camera_focus_requested.connect(func(pos: Vector2, z: float) -> void: focus_on(pos, z))
	EventBus.camera_shake_requested.connect(shake)
	_publish_view()


# ---------------------------------------------------------------- API pública

## Converte um ponto da tela (ex.: posição do toque) para o mundo.
func screen_to_world(screen_pos: Vector2) -> Vector2:
	return global_position + (screen_pos - _viewport_size() * 0.5) / _z


func world_to_screen(world_pos: Vector2) -> Vector2:
	return (world_pos - global_position) * _z + _viewport_size() * 0.5


## Retângulo do mundo que está na tela agora.
func get_visible_world_rect() -> Rect2:
	var size := _viewport_size() / _z
	return Rect2(global_position - size * 0.5, size)


func get_zoom_level() -> float:
	return _z


## Menor zoom permitido agora: o maior entre `min_zoom` e o zoom em que o mapa
## cobre a tela inteira (depende do tamanho/orientação da tela).
func get_min_zoom() -> float:
	var vs := _viewport_size()
	var fit := 0.0
	if map_rect.size.x > 0.0 and map_rect.size.y > 0.0:
		fit = maxf(vs.x / map_rect.size.x, vs.y / map_rect.size.y)
	return minf(maxf(min_zoom, fit), max_zoom)


## Voa até `world_pos`. `target_zoom <= 0` mantém o zoom. `instant` pula a animação.
func focus_on(world_pos: Vector2, target_zoom: float = -1.0, instant: bool = false) -> void:
	_stop_motion()
	var z := clampf(target_zoom if target_zoom > 0.0 else _z, get_min_zoom(), max_zoom)
	var goal := _clamp_position(world_pos, z)
	if instant:
		_set_zoom(z)
		_set_position(goal)
		_publish_view()
		return

	var vs := _viewport_size()
	var dist_world := global_position.distance_to(goal)
	_fly_from_pos = global_position
	_fly_to_pos = goal
	_fly_from_log_z = log(_z)
	_fly_to_log_z = log(z)
	# No meio do voo, afasta o suficiente para origem e destino caberem na tela.
	var mid_z := clampf(minf(vs.x, vs.y) * 0.8 / maxf(dist_world, 1.0), get_min_zoom(), max_zoom)
	var mid_log := (_fly_from_log_z + _fly_to_log_z) * 0.5
	_fly_dip = minf(0.0, log(mid_z) - mid_log)
	var screens := dist_world * _z / maxf(vs.x, 1.0)
	_fly_duration = clampf(focus_min_duration + 0.3 * log(1.0 + screens) / log(2.0),
		focus_min_duration, focus_max_duration)
	_fly_t = 0.0
	_anim = _Anim.FOCUS


## Volta para a visão estratégica do mapa inteiro.
func recenter(instant: bool = false) -> void:
	focus_on(map_rect.get_center(), get_min_zoom(), instant)


## Zoom em torno de um ponto da tela. `factor > 1` aproxima.
func zoom_at(screen_pos: Vector2, factor: float, animated: bool = true) -> void:
	var base := _goal_zoom if _anim == _Anim.ZOOM_ANCHORED else _z
	var target := clampf(base * factor, get_min_zoom(), max_zoom)
	if animated:
		_velocity = Vector2.ZERO
		_anchor_screen = screen_pos
		_anchor_world = screen_to_world(screen_pos)
		_goal_zoom = target
		_anim = _Anim.ZOOM_ANCHORED
	else:
		_zoom_keeping_point(screen_pos, screen_pos, target)


## Zoom em torno do centro da tela (botões +/- da HUD).
func zoom_step(factor: float) -> void:
	zoom_at(_viewport_size() * 0.5, factor, true)


## Tremor de câmera. `intensity` em pixels de tela.
func shake(intensity: float, duration: float) -> void:
	_shake_strength = minf(maxf(_shake_strength, intensity), shake_max_offset)
	_shake_decay = _shake_strength / maxf(duration, 0.01)


# ---------------------------------------------------------------- Entrada

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		_on_screen_touch(event)
	elif event is InputEventScreenDrag:
		_on_screen_drag(event)
	elif event is InputEventMagnifyGesture:
		zoom_at(event.position, event.factor, false)
		get_viewport().set_input_as_handled()
	elif event is InputEventPanGesture:
		_stop_motion()
		_set_position(global_position + event.delta * 16.0 / _z)
		get_viewport().set_input_as_handled()
	elif event is InputEventMouseButton and event.pressed:
		match event.button_index:
			MOUSE_BUTTON_WHEEL_UP:
				zoom_at(event.position, wheel_zoom_step)
				get_viewport().set_input_as_handled()
			MOUSE_BUTTON_WHEEL_DOWN:
				zoom_at(event.position, 1.0 / wheel_zoom_step)
				get_viewport().set_input_as_handled()


func _on_screen_touch(event: InputEventScreenTouch) -> void:
	if event.pressed:
		_touches[event.index] = event.position
		_stop_motion()
		if _touches.size() == 1:
			_touch_start_pos = event.position
			_touch_start_msec = Time.get_ticks_msec()
			_gesture_moved = false
			_last_drag_usec = Time.get_ticks_usec()
		else:
			_gesture_moved = true # gesto com 2+ dedos nunca é toque simples
			_begin_pinch()
		get_viewport().set_input_as_handled()
		return

	if not _touches.has(event.index):
		return # o toque começou em cima da HUD
	_touches.erase(event.index)
	get_viewport().set_input_as_handled()

	if _touches.is_empty():
		var held_ms := Time.get_ticks_msec() - _touch_start_msec
		if not _gesture_moved and held_ms <= tap_max_duration_ms:
			_velocity = Vector2.ZERO
			_handle_tap(event.position)
		elif not inertia_enabled \
				or Time.get_ticks_usec() - _last_drag_usec > fling_release_window_ms * 1000 \
				or _velocity.length() * _z < min_fling_speed:
			_velocity = Vector2.ZERO
		else:
			_velocity = _velocity.limit_length(max_fling_speed / _z)
	elif _touches.size() == 1:
		# Saiu da pinça para 1 dedo: continua arrastando sem pulo, sem inércia herdada.
		_velocity = Vector2.ZERO
		_last_drag_usec = Time.get_ticks_usec()
	else:
		_begin_pinch()


func _on_screen_drag(event: InputEventScreenDrag) -> void:
	if not _touches.has(event.index):
		return
	_touches[event.index] = event.position
	get_viewport().set_input_as_handled()

	if _touches.size() == 1:
		if not _gesture_moved and event.position.distance_to(_touch_start_pos) > tap_max_distance:
			_gesture_moved = true
		var before := global_position
		_set_position(global_position - event.relative / _z)
		_track_velocity(global_position - before)
	else:
		_update_pinch()


func _handle_tap(screen_pos: Vector2) -> void:
	var now := Time.get_ticks_msec()
	var world := screen_to_world(screen_pos)
	if now - _last_tap_msec <= double_tap_interval_ms \
			and screen_pos.distance_to(_last_tap_pos) <= tap_max_distance * 3.0:
		_last_tap_msec = -100000
		double_tapped.emit(world)
		zoom_at(screen_pos, double_tap_zoom_factor)
		return
	_last_tap_msec = now
	_last_tap_pos = screen_pos
	tapped.emit(world)
	EventBus.map_tapped.emit(world)


func _track_velocity(world_delta: Vector2) -> void:
	var now := Time.get_ticks_usec()
	var dt := maxf((now - _last_drag_usec) / 1_000_000.0, 1.0 / 240.0)
	_last_drag_usec = now
	# Média móvel: suaviza o tremido do dedo sem atrasar a resposta.
	_velocity = _velocity.lerp(world_delta / dt, 0.4)


func _first_two_touches() -> PackedVector2Array:
	var points := PackedVector2Array()
	for idx in _touches:
		points.append(_touches[idx])
		if points.size() == 2:
			break
	return points


func _begin_pinch() -> void:
	var p := _first_two_touches()
	if p.size() < 2:
		return
	_pinch_prev_dist = maxf(p[0].distance_to(p[1]), 1.0)
	_pinch_prev_mid = (p[0] + p[1]) * 0.5
	_velocity = Vector2.ZERO


func _update_pinch() -> void:
	var p := _first_two_touches()
	if p.size() < 2:
		return
	var dist := maxf(p[0].distance_to(p[1]), 1.0)
	var mid := (p[0] + p[1]) * 0.5
	var target := clampf(_z * dist / _pinch_prev_dist, get_min_zoom(), max_zoom)
	# O ponto do mundo que estava entre os dedos vai para o novo ponto entre os
	# dedos: isso faz zoom ancorado e pan com dois dedos ao mesmo tempo.
	_zoom_keeping_point(_pinch_prev_mid, mid, target)
	_pinch_prev_dist = dist
	_pinch_prev_mid = mid


# ---------------------------------------------------------------- Frame

func _process(delta: float) -> void:
	match _anim:
		_Anim.ZOOM_ANCHORED:
			var t := 1.0 - exp(-zoom_anim_speed * delta)
			var z := exp(lerpf(log(_z), log(_goal_zoom), t))
			if absf(z - _goal_zoom) <= _goal_zoom * 0.002:
				z = _goal_zoom
				_anim = _Anim.NONE
			_set_zoom(z)
			_set_position(_anchor_world - (_anchor_screen - _viewport_size() * 0.5) / z)
		_Anim.FOCUS:
			_fly_t = minf(_fly_t + delta / _fly_duration, 1.0)
			var e := _fly_t * _fly_t * (3.0 - 2.0 * _fly_t) # smoothstep
			var log_z := lerpf(_fly_from_log_z, _fly_to_log_z, e) + _fly_dip * sin(PI * e)
			_set_zoom(clampf(exp(log_z), get_min_zoom(), max_zoom))
			_set_position(_fly_from_pos.lerp(_fly_to_pos, e))
			if _fly_t >= 1.0:
				_anim = _Anim.NONE
		_Anim.NONE:
			if _touches.is_empty() and _velocity != Vector2.ZERO:
				_apply_inertia(delta)

	_update_shake(delta)
	_publish_view()


func _apply_inertia(delta: float) -> void:
	var before := global_position
	var wanted := before + _velocity * delta
	_set_position(wanted)
	# Bateu na borda: zera a componente bloqueada em vez de "grudar".
	if not is_equal_approx(global_position.x, wanted.x):
		_velocity.x = 0.0
	if not is_equal_approx(global_position.y, wanted.y):
		_velocity.y = 0.0
	_velocity *= exp(-inertia_friction * delta)
	if _velocity.length() * _z < min_fling_speed * 0.2:
		_velocity = Vector2.ZERO


func _update_shake(delta: float) -> void:
	if _shake_strength <= 0.0:
		if offset != Vector2.ZERO:
			offset = Vector2.ZERO
		return
	_shake_strength = maxf(_shake_strength - _shake_decay * delta, 0.0)
	var dir := Vector2.from_angle(randf() * TAU)
	var wanted := global_position + dir * randf() * _shake_strength / _z
	# O offset não passa pelos limites do Camera2D: prende aqui para o tremor
	# nunca mostrar fora do mapa (no zoom mínimo ele simplesmente some).
	offset = _clamp_position(wanted, _z) - global_position


func _publish_view() -> void:
	var new_mode := view_mode
	if view_mode == ViewMode.STRATEGIC and _z >= tactical_zoom_threshold + view_mode_hysteresis:
		new_mode = ViewMode.TACTICAL
	elif view_mode == ViewMode.TACTICAL and _z <= tactical_zoom_threshold - view_mode_hysteresis:
		new_mode = ViewMode.STRATEGIC
	if new_mode != view_mode:
		view_mode = new_mode
		view_mode_changed.emit(view_mode)
		EventBus.camera_view_mode_changed.emit(view_mode)
	ViewCulling.update_view(get_visible_world_rect(), _z, view_mode == ViewMode.TACTICAL)


# ---------------------------------------------------------------- Internos

func _viewport_size() -> Vector2:
	return get_viewport_rect().size


func _stop_motion() -> void:
	_anim = _Anim.NONE
	_velocity = Vector2.ZERO


func _set_zoom(z: float) -> void:
	_z = z
	zoom = Vector2(z, z)


func _set_position(p: Vector2) -> void:
	global_position = _clamp_position(p, _z)


## Aplica `new_zoom` de forma que o ponto do mundo que estava em `from_screen`
## apareça em `to_screen`.
func _zoom_keeping_point(from_screen: Vector2, to_screen: Vector2, new_zoom: float) -> void:
	var world := screen_to_world(from_screen)
	_set_zoom(new_zoom)
	_set_position(world - (to_screen - _viewport_size() * 0.5) / new_zoom)


## Prende o centro da câmera para a tela nunca mostrar fora do `map_rect`.
## Se o mapa for menor que a tela num eixo, centraliza nesse eixo.
func _clamp_position(p: Vector2, z: float) -> Vector2:
	var half := _viewport_size() * 0.5 / z
	var r := map_rect
	var out := p
	if r.size.x <= half.x * 2.0:
		out.x = r.get_center().x
	else:
		out.x = clampf(p.x, r.position.x + half.x, r.end.x - half.x)
	if r.size.y <= half.y * 2.0:
		out.y = r.get_center().y
	else:
		out.y = clampf(p.y, r.position.y + half.y, r.end.y - half.y)
	return out


func _apply_limits() -> void:
	# Limites nativos do Camera2D como rede de segurança extra.
	limit_left = floori(map_rect.position.x)
	limit_top = floori(map_rect.position.y)
	limit_right = ceili(map_rect.end.x)
	limit_bottom = ceili(map_rect.end.y)
	limit_smoothed = false
	_set_zoom(clampf(_z, get_min_zoom(), max_zoom))
	_set_position(global_position)


func _on_viewport_resized() -> void:
	# Rotação da tela / redimensionamento: o zoom mínimo e os limites mudam.
	_apply_limits()
	_publish_view()
