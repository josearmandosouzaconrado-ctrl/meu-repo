extends Node2D
## DEMO: centenas de mísseis cruzando o mapa para exercitar a câmera e o culling.
## Pode ser removido quando os sistemas reais de combate existirem.
##
## A simulação roda para TODOS os mísseis, sempre (posição, impacto, alertas).
## O desenho, as explosões e os sons só acontecem para o que está na tela.

const EXPLOSION := preload("res://scenes/vfx/explosion.tscn")

@export var missile_count := 300
@export var speed_min := 90.0
@export var speed_max := 220.0
@export var alert_every_sec := 9.0

@onready var _map := get_parent()
@onready var _effects: Node = get_parent().get_node("Effects")

var _pos := PackedVector2Array()
var _target := PackedVector2Array()
var _speed := PackedFloat32Array()
var _rng := RandomNumberGenerator.new()
var _alert_timer := 0.0
var _drawn_last_frame := 0


func _ready() -> void:
	_rng.seed = 42
	await get_tree().process_frame # espera o mapa gerar as cidades
	_pos.resize(missile_count)
	_target.resize(missile_count)
	_speed.resize(missile_count)
	for i in missile_count:
		_respawn(i)


func _respawn(i: int) -> void:
	var cities: Array[Dictionary] = _map.cities
	if cities.size() < 2:
		return
	var a: Dictionary = cities[_rng.randi() % cities.size()]
	var b: Dictionary = cities[_rng.randi() % cities.size()]
	_pos[i] = a.position + Vector2(_rng.randf_range(-40, 40), _rng.randf_range(-40, 40))
	_target[i] = b.position + Vector2(_rng.randf_range(-24, 24), _rng.randf_range(-24, 24))
	_speed[i] = _rng.randf_range(speed_min, speed_max)


func _physics_process(delta: float) -> void:
	if _pos.is_empty():
		return
	for i in _pos.size():
		var to := _target[i] - _pos[i]
		var step := _speed[i] * delta
		if to.length_squared() <= step * step:
			_impact(_target[i])
			_respawn(i)
		else:
			_pos[i] += to.normalized() * step

	_alert_timer += delta
	if _alert_timer >= alert_every_sec:
		_alert_timer = 0.0
		_raise_random_alert()


func _process(_delta: float) -> void:
	queue_redraw()


func _impact(at: Vector2) -> void:
	# Fora da tela: nenhum nó é criado. Na tela: explosão (com teto por frame).
	ViewCulling.spawn_vfx(EXPLOSION, at, _effects)


func _draw() -> void:
	var px := 1.0 / maxf(ViewCulling.zoom, 0.0001)
	var full := ViewCulling.tactical
	var drawn := 0
	for i in _pos.size():
		var p := _pos[i]
		if not ViewCulling.is_visible(p, 8.0):
			continue
		drawn += 1
		if full:
			# Visão tática: corpo + rastro.
			var dir := (_target[i] - p).normalized()
			draw_line(p - dir * 14.0, p, Color(1, 1, 1, 0.35), 2.0 * px)
			draw_rect(Rect2(p - Vector2(2, 2), Vector2(4, 4)), Color("e04b3a"))
		else:
			# Visão estratégica: um ponto de tamanho fixo na tela.
			draw_rect(Rect2(p - Vector2(px, px) * 1.5, Vector2(px, px) * 3.0), Color("ff6a4d"))
	_drawn_last_frame = drawn


func get_debug_counts() -> Vector2i:
	return Vector2i(_drawn_last_frame, _pos.size())


func _raise_random_alert() -> void:
	var cities: Array[Dictionary] = _map.cities
	if cities.is_empty():
		return
	var c: Dictionary = cities[_rng.randi() % cities.size()]
	match _rng.randi() % 4:
		0:
			AlertSystem.raise(GameAlert.Type.SWARM_DETECTED, "Enxame de drones perto de %s" % c.name,
				c.position, GameAlert.Severity.WARNING)
		1:
			AlertSystem.raise(GameAlert.Type.CITY_UNDER_ATTACK, "%s sob ataque" % c.name,
				c.position, GameAlert.Severity.WARNING)
		2:
			AlertSystem.raise(GameAlert.Type.MISSILE_LAUNCH, "Lançamento de míssil detectado",
				c.position, GameAlert.Severity.INFO)
		3:
			AlertSystem.raise(GameAlert.Type.NUCLEAR_STRIKE, "ATAQUE NUCLEAR em %s" % c.name,
				c.position, GameAlert.Severity.CRITICAL)
