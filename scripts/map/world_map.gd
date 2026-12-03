extends Node2D
## Cena da partida: gera o mapa, monta a simulação (World) com as regras do
## MatchSettings e liga câmera, desenho, controles, HUD, efeitos e alertas.

const EXPLOSION := preload("res://scenes/vfx/explosion.tscn")
const TILE_PX := 16
const CITY_ALERT_COOLDOWN := 25.0

@onready var terrain: Sprite2D = $Terrain
@onready var territory_sprite: Sprite2D = $Territory
@onready var overlay: MapOverlay = $Overlay
@onready var world: World = $World
@onready var renderer: EntityRenderer = $Entities
@onready var effects: Node2D = $Effects
@onready var camera: StrategicCamera = $StrategicCamera
@onready var controller: PlayerController = $PlayerController
@onready var hud = $HUD

var _attack_alerts: Dictionary = {} # id da construção -> hora do último alerta


func _ready() -> void:
	var ms := MatchSettings
	var nation_count := 1 + ms.ai_nations
	var size := ms.map_size()
	# Mais cidades em mapas maiores (Médio = referência).
	var area_k := clampf(float(size.x * size.y) / 64000.0, 1.0, 3.5)
	var cities := int((nation_count * 5 + 4) * area_k)
	var map := MapData.generate(size, TILE_PX, ms.map_seed, cities, ms.map_shape)

	terrain.texture = ImageTexture.create_from_image(map.terrain_image)
	terrain.scale = Vector2(TILE_PX, TILE_PX)
	overlay.setup(map.world_rect, TILE_PX)

	world.setup(map, nation_count, ms.starting_money, ms.aggression, ms.sandbox, ms.map_seed)
	world.unit_cap = ms.unit_cap
	world.diplomacy.peace_time = ms.peace_minutes * 60.0
	territory_sprite.texture = world.territory.texture
	territory_sprite.scale = Vector2(TILE_PX, TILE_PX)

	camera.map_rect = map.world_rect
	controller.setup(world, camera)
	renderer.setup(world, controller)
	hud.setup(world, camera, controller)
	if world.player.capital:
		camera.focus_on(world.player.capital.pos, 0.7, true)
	else:
		camera.recenter(true)

	world.exploded.connect(_on_exploded)
	world.intercepted.connect(_on_intercepted)
	world.entity_destroyed.connect(_on_destroyed)
	world.entity_damaged.connect(_on_damaged)
	world.capital_fallen.connect(_on_capital_fallen)
	world.building_captured.connect(_on_building_captured)
	world.nation_eliminated.connect(_on_nation_eliminated)
	world.swarm_detected.connect(_on_swarm)
	world.missile_detected.connect(_on_missile_detected)
	world.war_declared.connect(_on_war_declared)
	world.peace_made.connect(_on_peace_made)
	world.peace_proposed.connect(_on_peace_proposed)
	EventBus.camera_view_mode_changed.connect(_on_view_mode_changed)


## De perto, o território fica mais transparente para não esconder o terreno.
func _on_view_mode_changed(mode: int) -> void:
	territory_sprite.modulate.a = 0.45 if mode == StrategicCamera.ViewMode.TACTICAL else 1.0


# ---------------------------------------------------------------- Efeitos

func _on_exploded(pos: Vector2, radius: float, nuclear: bool) -> void:
	if nuclear:
		AlertSystem.raise(GameAlert.Type.NUCLEAR_STRIKE, "ATAQUE NUCLEAR", pos, GameAlert.Severity.CRITICAL)
	var fx := ViewCulling.spawn_vfx(EXPLOSION, pos, effects)
	if fx:
		fx.max_radius = radius
		fx.nuclear = nuclear
		if nuclear:
			fx._ready()


func _on_intercepted(pos: Vector2) -> void:
	var fx := ViewCulling.spawn_vfx(EXPLOSION, pos, effects)
	if fx:
		fx.max_radius = 10.0
		fx.small = true


func _on_destroyed(e: SimEntity) -> void:
	if e is Unit:
		var fx := ViewCulling.spawn_vfx(EXPLOSION, e.pos, effects)
		if fx:
			fx.max_radius = 14.0 if e.is_air() else 20.0


# ---------------------------------------------------------------- Alertas

func _on_damaged(e: SimEntity, _attacker: Nation) -> void:
	if not (e is Building) or e.nation != world.player or e.def.get("fortification", false):
		return
	var last := float(_attack_alerts.get(e.id, -1000.0))
	if world.time - last < CITY_ALERT_COOLDOWN:
		return
	_attack_alerts[e.id] = world.time
	AlertSystem.raise(GameAlert.Type.CITY_UNDER_ATTACK, "%s sob ataque" % e.display_name, e.pos,
		GameAlert.Severity.CRITICAL if e.is_capital else GameAlert.Severity.WARNING)


func _on_capital_fallen(b: Building, old_owner: Nation, new_owner: Nation) -> void:
	if old_owner == world.player:
		AlertSystem.raise(GameAlert.Type.CAPITAL_FALLEN, "NOSSA CAPITAL CAIU: %s" % b.display_name,
			b.pos, GameAlert.Severity.CRITICAL)
	elif new_owner == world.player:
		AlertSystem.raise(GameAlert.Type.CAPITAL_FALLEN, "Tomamos a capital de %s" % (old_owner.name if old_owner else "?"),
			b.pos, GameAlert.Severity.INFO)
	else:
		AlertSystem.raise(GameAlert.Type.CAPITAL_FALLEN, "Capital de %s caiu" % (old_owner.name if old_owner else "?"),
			b.pos, GameAlert.Severity.WARNING)


func _on_building_captured(b: Building, old_owner: Nation, _new_owner: Nation) -> void:
	if old_owner == world.player and b.def_id == "city" and not b.is_capital:
		AlertSystem.raise(GameAlert.Type.CITY_UNDER_ATTACK, "Perdemos %s" % b.display_name, b.pos,
			GameAlert.Severity.WARNING)


func _on_nation_eliminated(n: Nation) -> void:
	if n != world.player:
		var pos: Vector2 = n.capital.pos if n.capital else camera.global_position
		AlertSystem.raise(GameAlert.Type.GENERIC, "%s foi eliminada" % n.name, pos, GameAlert.Severity.INFO)


func _on_swarm(pos: Vector2, count: int) -> void:
	AlertSystem.raise(GameAlert.Type.SWARM_DETECTED, "Enxame de %d drones detectado" % count, pos,
		GameAlert.Severity.WARNING)


func _on_missile_detected(p: Projectile) -> void:
	if p.nuclear:
		AlertSystem.raise(GameAlert.Type.MISSILE_LAUNCH, "OGIVA NUCLEAR A CAMINHO", p.target_pos,
			GameAlert.Severity.CRITICAL, 0.8)
	else:
		AlertSystem.raise(GameAlert.Type.MISSILE_LAUNCH, "Míssil balístico detectado", p.target_pos,
			GameAlert.Severity.WARNING, 0.8)


# ---------------------------------------------------------------- Diplomacia

func _border_point(a: Nation, b: Nation) -> Vector2:
	var tiles := world.diplomacy.frontier_tiles(a, b)
	if not tiles.is_empty():
		return world.map.tile_center(tiles[tiles.size() / 2])
	return a.capital.pos if a.capital else camera.global_position


func _on_war_declared(by: Nation, against: Nation) -> void:
	if against == world.player:
		AlertSystem.raise(GameAlert.Type.WAR_DECLARED, "%s DECLAROU GUERRA contra nós!" % by.name,
			_border_point(world.player, by), GameAlert.Severity.CRITICAL)
		EventBus.camera_shake_requested.emit(6.0, 0.4)
	elif by == world.player:
		AlertSystem.raise(GameAlert.Type.WAR_DECLARED, "Em guerra com %s" % against.name,
			_border_point(world.player, against), GameAlert.Severity.WARNING)
	else:
		AlertSystem.raise(GameAlert.Type.WAR_DECLARED, "%s declarou guerra a %s" % [by.name, against.name],
			_border_point(by, against), GameAlert.Severity.INFO)


func _on_peace_made(a: Nation, b: Nation) -> void:
	var other := b if a == world.player else a
	if a == world.player or b == world.player:
		AlertSystem.raise(GameAlert.Type.GENERIC, "Paz assinada com %s" % other.name,
			_border_point(world.player, other), GameAlert.Severity.INFO)
	else:
		AlertSystem.raise(GameAlert.Type.GENERIC, "%s e %s fizeram as pazes" % [a.name, b.name],
			_border_point(a, b), GameAlert.Severity.INFO)


func _on_peace_proposed(from: Nation, _to: Nation) -> void:
	AlertSystem.raise(GameAlert.Type.GENERIC, "%s propõe paz (Diplomacia ›)" % from.name,
		_border_point(world.player, from), GameAlert.Severity.WARNING)
