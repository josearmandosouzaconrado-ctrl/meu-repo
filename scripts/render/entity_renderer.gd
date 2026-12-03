class_name EntityRenderer
extends Node2D
## Desenha construções, unidades, projéteis e tiros num único nó, em lote.
##
## - Culling: só o que está em ViewCulling.expanded_rect é desenhado.
## - Névoa de guerra: unidades inimigas só aparecem se o jogador as detecta;
##   construções inimigas, depois de vistas uma vez.
## - Visão estratégica: ícones com tamanho mínimo fixo na tela, rotas de
##   mísseis de longo alcance e cobertura dos radares.
## - Visão tática: sprites em escala real, sombras de aeronaves, rastros,
##   barras de vida e tiros traçantes.

const ICON_MIN_SCREEN_PX := 14.0
## Tamanho mínimo na tela (visão estratégica) para os sprites do Blender.
const UNIT_MIN_SCREEN_PX := 18.0
const BUILDING_MIN_SCREEN_PX := 22.0
const MAX_TRACERS := 200
const TRACER_LIFE := 0.09

var w: World
var controller: PlayerController
var _tex: Dictionary = {} # id da nação (-1 = neutro) -> { sprite -> textura } (reserva)
var _lib: SpriteLibrary
const NEUTRAL := Color("9a9a9a")
var _tracers: Array = [] # [from, to, idade, acerto]
var _font: Font


func setup(world: World, player_controller: PlayerController) -> void:
	w = world
	controller = player_controller
	_font = ThemeDB.fallback_font
	for n in w.nations:
		_tex[n.id] = PixelSprites.build_set(n.color)
	_tex[-1] = PixelSprites.build_set(NEUTRAL)
	_lib = SpriteLibrary.new()
	w.direct_fire.connect(_on_direct_fire)


func _on_direct_fire(from: Vector2, to: Vector2, hit: bool) -> void:
	if _tracers.size() < MAX_TRACERS and ViewCulling.tactical and ViewCulling.is_visible(to):
		_tracers.append([from, to, 0.0, hit])


func _process(delta: float) -> void:
	var i := _tracers.size() - 1
	while i >= 0:
		_tracers[i][2] += delta
		if _tracers[i][2] > TRACER_LIFE:
			_tracers.remove_at(i)
		i -= 1
	queue_redraw()


func _draw() -> void:
	if w == null:
		return
	var zoom := maxf(ViewCulling.zoom, 0.0001)
	var px := 1.0 / zoom
	var tactical := ViewCulling.tactical
	var viewer := w.player
	# De perto: pixels nítidos. De longe: mipmaps evitam serrilhado nos ícones.
	texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST if tactical \
		else CanvasItem.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS

	if not tactical:
		_draw_radar_coverage(viewer, px)
	_draw_buildings(viewer, zoom, px, tactical)
	_draw_units(viewer, zoom, px, tactical, false)
	_draw_projectiles(viewer, px, tactical)
	_draw_units(viewer, zoom, px, tactical, true)
	for t in _tracers:
		var a: float = 1.0 - t[2] / TRACER_LIFE
		draw_line(t[0], t[1], Color(1.0, 0.95, 0.6, a) if t[3] else Color(1, 1, 1, a * 0.4), 1.5 * px)
	_draw_selection(px, tactical)
	draw_set_transform(Vector2.ZERO)


# ---------------------------------------------------------------- Camadas

func _draw_radar_coverage(viewer: Nation, px: float) -> void:
	for b in w.buildings:
		if b.nation == viewer and b.radar and b.functional() \
				and ViewCulling.is_visible(b.pos, b.sight):
			draw_circle(b.pos, b.sight, Color(viewer.color, 0.05))
			draw_arc(b.pos, b.sight, 0.0, TAU, 64, Color(viewer.color, 0.35), 1.5 * px)


func _draw_buildings(viewer: Nation, zoom: float, px: float, tactical: bool) -> void:
	for b in w.buildings:
		if not ViewCulling.is_visible(b.pos, 32.0):
			continue
		if b.nation != viewer and (b.known_mask & viewer.bit) == 0:
			continue
		var sprite_id: String = "ruins" if b.ruined else b.def.get("sprite", "city")
		var mod := Color(1, 1, 1, 0.55) if b.constructing else Color.WHITE
		# Trincheiras não poluem a visão estratégica: ícone mínimo menor.
		var min_px := 10.0 if b.def.get("fortification", false) else BUILDING_MIN_SCREEN_PX
		var half := _draw_entity(sprite_id, b.nation, b.pos, 0.0, zoom, min_px, mod)
		if b.is_capital:
			var star: Texture2D = _set_for(b.nation)["star"]
			var ss := maxf(1.0, 10.0 / (star.get_width() * zoom))
			_sprite(star, b.pos + Vector2(0, -half * 0.75 - star.get_height() * ss * 0.5), 0.0, ss, Color.WHITE)
		var s := half / 8.0
		if b.constructing:
			_bar(b.pos + Vector2(0, half * 0.6 + 3 * px), 16.0 * s, b.construct_progress, Color("8fd3ff"), px)
		elif not b.queue.is_empty() and b.nation == viewer:
			_bar(b.pos + Vector2(0, half * 0.6 + 3 * px), 16.0 * s, b.build_progress, Color("e8c547"), px)
		if tactical and b.hp < b.max_hp and not b.ruined:
			_bar(b.pos + Vector2(0, -half * 0.7 - 4 * px), 16.0 * s, b.hp_ratio(), _hp_color(b.hp_ratio()), px)
		if tactical and b.def_id == "city":
			draw_set_transform(b.pos + Vector2(half * 0.85 + 2 * px, 0), 0.0, Vector2(px, px))
			draw_string_outline(_font, Vector2.ZERO, b.display_name, HORIZONTAL_ALIGNMENT_LEFT, -1, 13, 4, Color.BLACK)
			draw_string(_font, Vector2.ZERO, b.display_name, HORIZONTAL_ALIGNMENT_LEFT, -1, 13, Color.WHITE)
			draw_set_transform(Vector2.ZERO)


func _draw_units(viewer: Nation, zoom: float, px: float, tactical: bool, air_layer: bool) -> void:
	for u in w.units:
		if u.is_air() != air_layer or not ViewCulling.is_visible(u.pos, 24.0):
			continue
		if not u.visible_to(viewer):
			continue
		var sprite_id: String = u.def.get("sprite", "infantry")
		if air_layer and tactical:
			_draw_entity(sprite_id, u.nation, u.pos + Vector2(6, 12), u.heading, zoom, UNIT_MIN_SCREEN_PX,
				Color(0, 0, 0, 0.3), true)
		var mod := Color.WHITE
		if w.time - u.last_damage_time < 0.12:
			mod = Color(3, 3, 3) # pisca ao levar dano
		if u.def_id == "submarine" and u.nation == viewer:
			mod.a = 0.6
		if tactical and u.domain == "land" and u.dig > 0.4:
			_draw_dug_in(u, zoom)
		var half := _draw_entity(sprite_id, u.nation, u.pos, u.heading, zoom, UNIT_MIN_SCREEN_PX, mod)
		if tactical and u.hp < u.max_hp:
			_bar(u.pos + Vector2(0, -half * 0.6 - 3 * px), half, u.hp_ratio(), _hp_color(u.hp_ratio()), px)


func _draw_projectiles(viewer: Nation, px: float, tactical: bool) -> void:
	for p in w.projectiles:
		if not p.alive:
			continue
		var own := p.nation == viewer
		if not own and (p.detected_mask & viewer.bit) == 0:
			continue
		var long_range := p.def_id == "cruise" or p.def_id == "ballistic" or p.def_id == "nuke"
		# Rotas de mísseis de longo alcance (visão estratégica).
		if long_range and not tactical and (ViewCulling.is_visible(p.pos, 64.0) or ViewCulling.is_visible(p.target_pos, 64.0)):
			var route := Color(p.nation.color if own else Color("ff4d4d"), 0.55)
			draw_dashed_line(p.pos, p.target_pos, route, 1.5 * px, 10.0 * px)
			draw_arc(p.target_pos, 10.0 * px, 0.0, TAU, 16, route, 1.5 * px)
		if not ViewCulling.is_visible(p.pos, 64.0):
			continue
		var at := p.pos + Vector2(0, -p.height)
		var dir := Vector2.from_angle(p.heading)
		if not p.homing:
			var nxt := p.origin.lerp(p.target_pos, minf(p.progress() + 0.01, 1.0))
			var nk := minf(p.progress() + 0.01, 1.0)
			var nh := minf(p.arc * p.total, 500.0) * sin(PI * nk)
			var d := (nxt + Vector2(0, -nh)) - at
			if d.length_squared() > 0.0001:
				dir = d.normalized()
		if tactical:
			var trail := 18.0 if p.homing else 26.0
			draw_line(at - dir * trail, at, Color(1, 1, 1, 0.35), 2.0 * px)
			draw_line(at - dir * 4.0, at, p.color, 3.0 * px)
			if p.height > 2.0:
				draw_circle(p.pos, 2.0 * px, Color(0, 0, 0, 0.3))
		else:
			var r := (4.0 if p.nuclear else 2.0) * px
			draw_rect(Rect2(at - Vector2(r, r), Vector2(r, r) * 2.0), p.color)


func _draw_selection(px: float, tactical: bool) -> void:
	if controller == null:
		return
	for u in controller.selected:
		if not u.alive:
			continue
		var r := maxf(12.0, 10.0 * px)
		draw_arc(u.pos, r, 0.0, TAU, 20, Color(1, 1, 1, 0.9), 2.0 * px)
		if u.order != Unit.Order.IDLE and tactical:
			var goal := u.order_target.pos if u.order_target != null else u.order_pos
			draw_dashed_line(u.pos, goal, Color(1, 1, 1, 0.35), 1.0 * px, 6.0 * px)
	var b := controller.selected_building
	if b != null and b.alive:
		var half := maxf(12.0, 12.0 * px)
		draw_rect(Rect2(b.pos - Vector2(half, half), Vector2(half, half) * 2.0), Color.WHITE, false, 2.0 * px)
		for slot in b.weapons:
			draw_arc(b.pos, slot.max_range, 0.0, TAU, 64, Color(1, 0.4, 0.3, 0.5), 1.5 * px)
		if b.radar:
			draw_arc(b.pos, b.sight, 0.0, TAU, 64, Color(0.5, 0.8, 1.0, 0.6), 1.5 * px)


# ---------------------------------------------------------------- Auxiliares

const SANDBAG := Color("8c7a58")
const SANDBAG_DARK := Color("4a3f2c")

## Sacos de areia em volta da tropa entrincheirada: o arco fecha com `dig`.
func _draw_dug_in(u: Unit, zoom: float) -> void:
	var e := _lib.entry(u.def.get("sprite", ""))
	var size := maxf(float(e.get("world_size", 20.0)), UNIT_MIN_SCREEN_PX / zoom)
	var r := size * 0.4
	var arc := TAU * clampf((u.dig - 0.3) / 0.7, 0.0, 1.0)
	var width := maxf(1.2 / zoom, size * 0.055)
	# Meia-lua de sacos de areia na frente da tropa (para onde ela olha).
	var start := u.heading - arc * 0.5
	draw_arc(u.pos, r, start, start + arc, 18, SANDBAG_DARK, width * 1.8)
	draw_arc(u.pos, r, start, start + arc, 18, SANDBAG, width)

## Desenha um sprite (camada da nação tingida + camada base) e devolve metade
## do tamanho desenhado, em unidades do mundo. `silhouette` desenha as duas
## camadas com a mesma cor (sombra de aeronave).
func _draw_entity(sprite_id: String, n: Nation, at: Vector2, rot: float, zoom: float,
		min_screen_px: float, mod: Color, silhouette: bool = false) -> float:
	var e := _lib.entry(sprite_id)
	if e.is_empty():
		var tex: Texture2D = _set_for(n)[sprite_id] if _set_for(n).has(sprite_id) else _set_for(n)["infantry"]
		var sc := _icon_scale(tex, zoom)
		_sprite(tex, at, rot, sc, mod)
		return tex.get_width() * sc * 0.5
	var base: Texture2D = e.base
	var size := maxf(float(e.world_size), min_screen_px / zoom)
	var sc := size / base.get_width()
	draw_set_transform(at, rot, Vector2(sc, sc))
	var origin := -base.get_size() * 0.5
	if e.team:
		var tint := mod if silhouette else (n.color if n else NEUTRAL) * mod
		tint.a = mod.a
		draw_texture(e.team, origin, tint)
	draw_texture(base, origin, mod)
	draw_set_transform(Vector2.ZERO)
	return size * 0.5


func _set_for(n: Nation) -> Dictionary:
	return _tex[n.id if n else -1]


## Escala do sprite: tamanho real quando de perto, mínimo fixo na tela de longe.
func _icon_scale(tex: Texture2D, zoom: float) -> float:
	var size := float(maxi(tex.get_width(), tex.get_height()))
	return maxf(1.0, ICON_MIN_SCREEN_PX / (size * zoom))


func _sprite(tex: Texture2D, at: Vector2, rot: float, s: float, mod: Color) -> void:
	draw_set_transform(at, rot, Vector2(s, s))
	draw_texture(tex, -tex.get_size() * 0.5, mod)
	draw_set_transform(Vector2.ZERO)


func _bar(center: Vector2, width: float, ratio: float, color: Color, px: float) -> void:
	var h := 3.0 * px
	var r := Rect2(center - Vector2(width * 0.5, h * 0.5), Vector2(width, h))
	draw_rect(r, Color(0, 0, 0, 0.7))
	draw_rect(Rect2(r.position, Vector2(width * clampf(ratio, 0.0, 1.0), h)), color)


func _hp_color(r: float) -> Color:
	return Color("e04b3a") if r < 0.35 else (Color("e8c547") if r < 0.7 else Color("6fd36f"))
