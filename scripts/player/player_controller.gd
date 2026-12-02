class_name PlayerController
extends Node
## Comandos do jogador por toque.
##
## Modo normal:
##   - tocar numa unidade sua: seleciona (com "Adicionar" ligado, soma/remove);
##   - com unidades selecionadas, tocar no mapa: mover (ataque em movimento);
##     tocar num inimigo visível: atacar;
##   - tocar numa construção (sem unidades selecionadas): abre o painel dela.
## Modo ataque: o próximo toque é o alvo do míssil/foguete escolhido.
## Modo construção: o próximo toque é o local da obra (no seu território).

signal selection_changed
signal mode_changed
signal message(text: String, is_error: bool)

enum Mode { NORMAL, STRIKE, BUILD }

const PICK_RADIUS_PX := 26.0

var w: World
var camera: StrategicCamera
var selected: Array[Unit] = []
var selected_building: Building
var mode: Mode = Mode.NORMAL
var pending_id := ""
## Toques em unidades somam à seleção em vez de substituir.
var additive := false

var _prune_in := 0.0


func setup(world: World, cam: StrategicCamera) -> void:
	w = world
	camera = cam
	camera.tapped.connect(_on_tap)
	w.match_over.connect(func(_winner: Nation) -> void: clear_selection())


func _process(delta: float) -> void:
	if w == null:
		return
	_prune_in -= delta
	if _prune_in > 0.0:
		return
	_prune_in = 0.3
	var before := selected.size()
	selected.assign(selected.filter(func(u: Unit) -> bool: return u.alive and u.nation == w.player))
	var lost_building := selected_building != null and not selected_building.alive
	if lost_building:
		selected_building = null
	if selected.size() != before or lost_building:
		selection_changed.emit()


func set_mode(m: Mode, id: String = "") -> void:
	mode = m
	pending_id = id
	mode_changed.emit()


func clear_selection() -> void:
	selected.clear()
	selected_building = null
	selection_changed.emit()


## Seleciona as unidades do jogador de um domínio ("land", "air", "sea") que
## estão na tela; se nenhuma estiver na tela, todas desse domínio.
func select_group(domain: String) -> void:
	var on_screen: Array[Unit] = []
	var all: Array[Unit] = []
	for u in w.units_of(w.player, domain):
		all.append(u)
		if ViewCulling.visible_rect.has_point(u.pos):
			on_screen.append(u)
	selected = on_screen if not on_screen.is_empty() else all
	selected_building = null
	selection_changed.emit()
	if selected.is_empty():
		message.emit("Nenhuma unidade desse tipo", true)


func order_return() -> void:
	w.order_return(selected)
	message.emit("Aeronaves voltando à base", false)


func order_stop() -> void:
	for u in selected:
		w.movement._go_idle(u)
		u.chase = null


func _on_tap(pos: Vector2) -> void:
	if w == null or w.over or not w.player.alive:
		return
	match mode:
		Mode.STRIKE:
			var err := w.launch_strike(w.player, pending_id, pos)
			if err == "":
				message.emit("%s lançado!" % GameData.strike(pending_id).get("name", ""), false)
				set_mode(Mode.NORMAL)
			else:
				message.emit(err, true)
		Mode.BUILD:
			var err := w.construct(w.player, pending_id, pos)
			if err == "":
				message.emit("Obra iniciada: %s" % GameData.building(pending_id).get("name", ""), false)
				set_mode(Mode.NORMAL)
			else:
				message.emit(err, true)
		Mode.NORMAL:
			_normal_tap(pos)


func _normal_tap(pos: Vector2) -> void:
	var radius := maxf(PICK_RADIUS_PX / camera.get_zoom_level(), 12.0)
	var e := w.pick(pos, radius, w.player)

	if e is Unit and e.nation == w.player:
		if additive:
			if e in selected:
				selected.erase(e)
			else:
				selected.append(e)
		else:
			selected.clear()
			selected.append(e)
		selected_building = null
		selection_changed.emit()
		return

	if not selected.is_empty():
		if e != null and e.is_enemy_of(w.player):
			w.order_attack(selected, e)
			message.emit("Atacar: %s" % _name_of(e), false)
		else:
			w.order_move(selected, pos)
		return

	if e is Building:
		selected_building = e
		selection_changed.emit()
		return
	if selected_building != null:
		selected_building = null
		selection_changed.emit()


func _name_of(e: SimEntity) -> String:
	if e is Building:
		return e.display_name
	return e.def.get("name", e.def_id)
