extends Node2D
## Testes headless da StrategicCamera. Rodar:
##   godot --headless --path . res://tests/test_camera.tscn
## Sai com código 0 se tudo passar, 1 se algo falhar.

var _failures := 0
var cam: StrategicCamera


func _ready() -> void:
	cam = StrategicCamera.new()
	cam.map_rect = Rect2(0, 0, 4000, 3000)
	add_child(cam)
	await get_tree().process_frame
	var vs := cam.get_viewport_rect().size
	print("viewport: ", vs)

	# Zoom mínimo cobre a tela: nunca mostra fora do mapa.
	var fit := maxf(vs.x / 4000.0, vs.y / 3000.0)
	cam.focus_on(Vector2(2000, 1500), 0.0001, true)
	_check(is_equal_approx(cam.get_zoom_level(), maxf(cam.min_zoom, fit)), "zoom mínimo = cobre a tela")
	_check(Rect2(0, 0, 4000, 3000).grow(0.5).encloses(cam.get_visible_world_rect()), "visão dentro do mapa no zoom mínimo")

	# Limites: pedir um ponto fora do mapa prende na borda.
	cam.focus_on(Vector2(-5000, -5000), 1.0, true)
	var r := cam.get_visible_world_rect()
	_check(r.position.is_equal_approx(Vector2.ZERO), "limite superior-esquerdo")
	cam.focus_on(Vector2(99999, 99999), 1.0, true)
	r = cam.get_visible_world_rect()
	_check(r.end.is_equal_approx(Vector2(4000, 3000)), "limite inferior-direito")

	# Pan com 1 dedo: arrastar 100px para a direita move a câmera 100/zoom para a esquerda.
	cam.focus_on(Vector2(2000, 1500), 2.0, true)
	_touch(0, vs * 0.5, true)
	_drag(0, vs * 0.5 + Vector2(100, 0), Vector2(100, 0))
	_check(cam.global_position.is_equal_approx(Vector2(2000 - 50, 1500)), "pan 1:1 com o dedo")
	_touch(0, vs * 0.5 + Vector2(100, 0), false)

	# Pinça: o ponto do mundo sob o meio dos dedos permanece sob eles.
	cam.focus_on(Vector2(2000, 1500), 1.0, true)
	var a := vs * 0.5 + Vector2(-100, 40)
	var b := vs * 0.5 + Vector2(100, 40)
	var mid := (a + b) * 0.5
	var world_mid := cam.screen_to_world(mid)
	_touch(0, a, true)
	_touch(1, b, true)
	_drag(1, b + Vector2(200, 0), Vector2(200, 0)) # distância 200 -> 400
	var new_mid := (a + b + Vector2(200, 0)) * 0.5
	_check(is_equal_approx(cam.get_zoom_level(), 2.0), "pinça dobra o zoom (%.3f)" % cam.get_zoom_level())
	_check(cam.screen_to_world(new_mid).distance_to(world_mid) < 0.01, "pinça ancorada no ponto entre os dedos")
	_touch(1, b + Vector2(200, 0), false)
	_touch(0, a, false)

	# Zoom máximo respeitado.
	_touch(0, a, true)
	_touch(1, b, true)
	_drag(1, b + Vector2(5000, 0), Vector2(5000, 0))
	_check(is_equal_approx(cam.get_zoom_level(), cam.max_zoom), "pinça respeita zoom máximo")
	_touch(1, b, false)
	_touch(0, a, false)

	# Modo de visão muda com histerese.
	cam.focus_on(Vector2(2000, 1500), 2.0, true)
	_check(cam.view_mode == StrategicCamera.ViewMode.TACTICAL, "zoom alto = tático")
	cam.focus_on(Vector2(2000, 1500), cam.tactical_zoom_threshold, true)
	_check(cam.view_mode == StrategicCamera.ViewMode.TACTICAL, "histerese mantém tático no limiar")
	cam.focus_on(Vector2(2000, 1500), 0.5, true)
	_check(cam.view_mode == StrategicCamera.ViewMode.STRATEGIC, "zoom baixo = estratégico")

	# Toque simples emite tapped com a posição do mundo correta.
	cam.focus_on(Vector2(2000, 1500), 1.0, true)
	var got := [Vector2.INF]
	cam.tapped.connect(func(p: Vector2) -> void: got[0] = p)
	var tp := vs * 0.5 + Vector2(30, -20)
	_touch(0, tp, true)
	_touch(0, tp, false)
	_check(got[0].is_equal_approx(Vector2(2030, 1480)), "tap -> posição do mundo (%s)" % got[0])

	# Inércia: soltar o dedo em movimento continua deslizando e para sozinho.
	cam.focus_on(Vector2(2000, 1500), 1.0, true)
	_touch(0, vs * 0.5, true)
	for i in 5:
		_drag(0, vs * 0.5 + Vector2(-20 * (i + 1), 0), Vector2(-20, 0))
		OS.delay_msec(8)
	var before := cam.global_position.x
	_touch(0, vs * 0.5 + Vector2(-100, 0), false)
	for i in 10:
		await get_tree().process_frame
	_check(cam.global_position.x > before + 1.0, "inércia continua o deslize (%.1f -> %.1f)" % [before, cam.global_position.x])

	# Foco animado em alerta chega ao destino.
	cam.focus_on(Vector2(500, 500), 2.5)
	var t := 0.0
	while t < 2.0:
		await get_tree().process_frame
		t += get_process_delta_time()
	_check(cam.global_position.distance_to(Vector2(500, 500)) < 0.5, "focus_on chega ao destino (%s)" % cam.global_position)
	_check(is_equal_approx(cam.get_zoom_level(), 2.5), "focus_on chega ao zoom pedido")

	# Tremor (ataque nuclear) nunca mostra fora do mapa, nem na borda.
	cam.focus_on(Vector2(-999, -999), 0.0001, true)
	cam.shake(24.0, 1.0)
	var inside := true
	for i in 20:
		await get_tree().process_frame
		var vr := cam.get_visible_world_rect()
		vr.position += cam.offset
		inside = inside and Rect2(0, 0, 4000, 3000).grow(0.5).encloses(vr)
	_check(inside, "tremor fica dentro do mapa")

	# Culling recebe a área visível.
	cam.focus_on(Vector2(500, 500), 2.5, true)
	_check(ViewCulling.visible_rect.has_point(Vector2(500, 500)), "ViewCulling recebe a área visível")
	_check(not ViewCulling.is_visible(Vector2(3900, 2900)), "ViewCulling descarta ponto fora da tela")

	print("\n%s (%d falha(s))" % ["OK" if _failures == 0 else "FALHOU", _failures])
	get_tree().quit(1 if _failures else 0)


func _touch(index: int, pos: Vector2, pressed: bool) -> void:
	var e := InputEventScreenTouch.new()
	e.index = index
	e.position = pos
	e.pressed = pressed
	cam._unhandled_input(e)


func _drag(index: int, pos: Vector2, rel: Vector2) -> void:
	var e := InputEventScreenDrag.new()
	e.index = index
	e.position = pos
	e.relative = rel
	cam._unhandled_input(e)


func _check(ok: bool, label: String) -> void:
	print(("  [ok]   " if ok else "  [FAIL] ") + label)
	if not ok:
		_failures += 1
