class_name CommandPanel
extends PanelContainer
## Painel de contexto (canto inferior esquerdo), feito para o dedo:
##   nada selecionado  -> grupos de unidades, Construir, Ataques
##   unidades          -> composição, Adicionar, Parar, Voltar à base
##   sua construção    -> vida/estado, fila de produção, Reparar, mísseis
##   construção alheia -> informações e "Atacar com mísseis"
##   modo alvo/obra    -> instrução e Cancelar
##   diplomacia        -> cada nação: paz/guerra, força, declarar guerra, propor/aceitar paz

const BUILDABLE := ["trench", "factory", "power_plant", "military_base", "airbase", "port",
	"radar", "sam_site", "missile_silo", "city"]
const STRIKES := ["cruise_strike", "rocket_swarm", "ballistic_strike", "nuke"]

var w: World
var pc: PlayerController

var _title: Label
var _info: Label
var _buttons: HFlowContainer
var _submenu := "" # "", "build", "strike"
var _signature := ""
var _refresh_in := 0.0


func setup(world: World, controller: PlayerController) -> void:
	w = world
	pc = controller
	pc.selection_changed.connect(_on_context_changed)
	pc.mode_changed.connect(_on_context_changed)


func _ready() -> void:
	custom_minimum_size = Vector2(380, 0)
	size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	size_flags_vertical = Control.SIZE_SHRINK_END
	var style := StyleBoxFlat.new()
	style.bg_color = Color(0.06, 0.08, 0.11, 0.86)
	style.set_corner_radius_all(6)
	style.set_content_margin_all(10)
	add_theme_stylebox_override("panel", style)

	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 6)
	add_child(box)
	_title = Label.new()
	_title.add_theme_font_size_override("font_size", 20)
	box.add_child(_title)
	_info = Label.new()
	_info.add_theme_font_size_override("font_size", 15)
	_info.add_theme_color_override("font_color", Color("c8ccd2"))
	_info.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_info.custom_minimum_size = Vector2(360, 0)
	box.add_child(_info)
	_buttons = HFlowContainer.new()
	_buttons.add_theme_constant_override("h_separation", 6)
	_buttons.add_theme_constant_override("v_separation", 6)
	_buttons.custom_minimum_size = Vector2(360, 0)
	box.add_child(_buttons)


func _on_context_changed() -> void:
	if pc.mode == PlayerController.Mode.NORMAL and (not pc.selected.is_empty() or pc.selected_building != null):
		_submenu = ""
	_refresh(true)


func _process(delta: float) -> void:
	if w == null:
		return
	_refresh_in -= delta
	if _refresh_in <= 0.0:
		_refresh_in = 0.25
		_refresh(false)


# ---------------------------------------------------------------- Conteúdo

func _refresh(force: bool) -> void:
	var sig := _state_signature()
	var rebuild := force or sig != _signature
	_signature = sig
	if rebuild:
		for c in _buttons.get_children():
			c.queue_free()

	var p := w.player
	if pc.mode == PlayerController.Mode.STRIKE:
		_title.text = "Toque no alvo"
		_info.text = "%s — o lançamento sai do silo/base mais próximo." % GameData.strike(pc.pending_id).get("name", "")
		if rebuild:
			_button("Cancelar", func() -> void: pc.set_mode(PlayerController.Mode.NORMAL))
	elif pc.mode == PlayerController.Mode.BUILD:
		_title.text = "Toque no seu território"
		_info.text = "Construir %s." % GameData.building(pc.pending_id).get("name", "")
		if rebuild:
			_button("Cancelar", func() -> void: pc.set_mode(PlayerController.Mode.NORMAL))
	elif not pc.selected.is_empty():
		_units_panel(rebuild)
	elif pc.selected_building != null:
		_building_panel(pc.selected_building, rebuild)
	elif _submenu == "build":
		_title.text = "Construir"
		_info.text = "Escolha e toque num local do seu território."
		if rebuild:
			for id in BUILDABLE:
				var def := GameData.building(id)
				_button("%s  $%d" % [def.get("name", id), int(def.get("cost", 0))],
					func() -> void: pc.set_mode(PlayerController.Mode.BUILD, id),
					not p.can_afford(float(def.get("cost", 0)), w.sandbox))
			_button("‹ Voltar", func() -> void: _open(""))
	elif _submenu == "diplo":
		_diplomacy_panel(rebuild)
	elif _submenu == "strike":
		_title.text = "Ataques estratégicos"
		_info.text = "Mísseis podem ser abatidos pela defesa antiaérea inimiga."
		if rebuild:
			_strike_buttons(Vector2.INF)
			_button("‹ Voltar", func() -> void: _open(""))
	else:
		_title.text = p.name
		var land := w.units_of(p, "land").size()
		var air := w.units_of(p, "air").size()
		var sea := w.units_of(p, "sea").size()
		_info.text = "Toque numa unidade ou construção.\nExército: %d terrestres · %d aéreas · %d navais" % [land, air, sea]
		if rebuild:
			_button("Terrestres", func() -> void: pc.select_group("land"))
			_button("Aéreos", func() -> void: pc.select_group("air"))
			_button("Navais", func() -> void: pc.select_group("sea"))
			_button("Construir ›", func() -> void: _open("build"))
			_button("Ataques ›", func() -> void: _open("strike"))
			_button("Diplomacia ›", func() -> void: _open("diplo"))


func _diplomacy_panel(rebuild: bool) -> void:
	var p := w.player
	var d := w.diplomacy
	_title.text = "Diplomacia"
	var lines := []
	var peace := d.peace_left()
	if peace > 0.0:
		lines.append("Paz geral garantida por mais %d:%02d" % [int(peace) / 60, int(peace) % 60])
	var neighbors := d.neighbors_of(p)
	for o in w.nations:
		if o == p or not o.alive:
			continue
		var status := "GUERRA" if p.at_war_with(o) else "paz"
		var extra := ""
		if p.at_war_with(o):
			extra = " · %d min" % int(d.war_time(p, o) / 60.0)
		elif d.truce_left(p, o) > 0.0:
			extra = " · trégua %ds" % ceili(d.truce_left(p, o))
		if d.proposals.has(o.id):
			extra += " · PROPÕE PAZ"
		lines.append("%s — %s%s · força %s%s" % [o.name, status, extra, _strength_word(p, o),
			" · vizinho" if o in neighbors else ""])
	_info.text = "\n".join(lines)
	if not rebuild:
		return
	for o in w.nations:
		if o == p or not o.alive:
			continue
		if p.at_war_with(o):
			if d.proposals.has(o.id):
				var accept := func() -> void:
					d.accept_peace(p, o)
					_refresh(true)
				_button("Aceitar paz: %s" % o.name, accept)
			else:
				var propose := func() -> void:
					var err := d.propose_peace(p, o)
					pc.message.emit(err if err != "" else "%s aceitou a paz" % o.name, err != "")
					_refresh(true)
				_button("Propor paz: %s" % o.name, propose)
		else:
			var declare := func() -> void:
				var err := d.declare_war(p, o)
				pc.message.emit(err if err != "" else "Guerra declarada a %s!" % o.name, err != "")
				_refresh(true)
			_button("Declarar guerra: %s" % o.name, declare, d.truce_left(p, o) > 0.0)
	_button("‹ Voltar", func() -> void: _open(""))


func _strength_word(p: Nation, o: Nation) -> String:
	var r := o.strength / maxf(p.strength, 1.0)
	if r < 0.6:
		return "fraca"
	if r < 0.9:
		return "menor"
	if r < 1.15:
		return "parecida"
	if r < 1.6:
		return "maior"
	return "muito maior"


func _units_panel(rebuild: bool) -> void:
	var counts := {}
	var any_air := false
	for u in pc.selected:
		var nm: String = u.def.get("name", u.def_id)
		counts[nm] = int(counts.get(nm, 0)) + 1
		any_air = any_air or u.is_air()
	var parts := []
	for k in counts:
		parts.append("%d× %s" % [counts[k], k])
	_title.text = "%d unidade%s" % [pc.selected.size(), "" if pc.selected.size() == 1 else "s"]
	var text := ", ".join(parts)
	if pc.selected.size() == 1:
		var u := pc.selected[0]
		text += "\nVida %d/%d" % [int(u.hp), int(u.max_hp)]
	text += "\nToque no mapa para mover · num inimigo para atacar"
	_info.text = text
	if rebuild:
		var toggle := func() -> void:
			pc.additive = not pc.additive
			_refresh(true)
		_button("Adicionar: %s" % ("SIM" if pc.additive else "não"), toggle)
		_button("Parar", pc.order_stop)
		var has_inf := pc.selected.any(func(u: Unit) -> bool: return u.def_id == "infantry")
		if has_inf:
			var cost := int(GameData.building("trench").get("cost", 120))
			_button("Cavar trincheira  $%d" % cost, _dig_trench, not w.player.can_afford(cost, w.sandbox))
		if any_air:
			_button("Voltar à base", pc.order_return)
		_button("Limpar", pc.clear_selection)


## Trincheira no meio da infantaria selecionada (ou o lugar livre mais perto).
func _dig_trench() -> void:
	var c := Vector2.ZERO
	var k := 0
	for u in pc.selected:
		if u.def_id == "infantry":
			c += u.pos
			k += 1
	c /= maxf(k, 1)
	var t := w.map.tile_of(c)
	if not w.can_build_at(w.player, "trench", t):
		t = w.find_build_tile(w.player, "trench", t, 3)
	if t.x < 0:
		pc.message.emit("Sem lugar para trincheira aqui (precisa ser no seu território)", true)
		return
	var err := w.construct(w.player, "trench", w.map.tile_center(t))
	if err == "":
		w.order_move(pc.selected, w.map.tile_center(t))
	pc.message.emit(err if err != "" else "Cavando trincheira", err != "")
	_refresh(true)


func _building_panel(b: Building, rebuild: bool) -> void:
	var p := w.player
	var own := b.nation == p
	_title.text = ("★ " if b.is_capital else "") + b.display_name
	var owner_name: String = b.nation.name if b.nation else "Neutro"
	var status := "Em operação"
	if b.ruined:
		status = "EM RUÍNAS"
	elif b.constructing:
		status = "Em obra %d%%" % int(b.construct_progress * 100)
	elif b.repairing:
		status = "Reparando"
	var text := "%s · %s\nIntegridade %d/%d" % [owner_name, status, int(b.hp), int(b.max_hp)]
	var inc := float(b.def.get("income", 0))
	if inc > 0.0:
		text += " · rende $%.0f/s" % (inc * b.hp_ratio() * (2.0 if b.is_capital else 1.0))
	if own and not b.queue.is_empty():
		var names := []
		for i in b.queue.size():
			var nm: String = GameData.unit(b.queue[i]).get("name", b.queue[i])
			names.append(nm + (" (%d%%)" % int(b.build_progress * 100) if i == 0 else ""))
		text += "\nFila: " + ", ".join(names)
	if own and b.def_id == "power_plant":
		text += "\nEnergia: %d usada de %d" % [p.power_use, p.power_capacity]
	_info.text = text

	if not rebuild:
		return
	if own:
		if b.produces != "" and b.functional():
			for id in GameData.units:
				var def := GameData.unit(id)
				if def.get("domain", "") != b.produces:
					continue
				var produce := func() -> void:
					var err := w.queue_unit(b, id)
					if err != "":
						pc.message.emit(err, true)
					_refresh(true)
				_button("%s  $%d" % [def.get("name", id), int(def.get("cost", 0))], produce,
					not p.can_afford(float(def.get("cost", 0)), w.sandbox))
		if b.needs_repair():
			var repair := func() -> void:
				var err := w.start_repair(b)
				if err != "":
					pc.message.emit(err, true)
				_refresh(true)
			_button("%s  $%d" % ["Reconstruir" if b.ruined else "Reparar", b.repair_cost()], repair)
		if b.def.get("launches", false) and b.functional():
			var open_strikes := func() -> void:
				pc.selected_building = null
				_open("strike")
			_button("Ataques ›", open_strikes)
	elif b.is_targetable() and b.nation and not p.at_war_with(b.nation):
		var declare := func() -> void:
			var err := w.diplomacy.declare_war(p, b.nation)
			pc.message.emit(err if err != "" else "Guerra declarada a %s!" % b.nation.name, err != "")
			_refresh(true)
		_button("Declarar guerra a %s" % b.nation.name, declare, w.diplomacy.truce_left(p, b.nation) > 0.0)
	elif b.is_targetable():
		_strike_buttons(b.pos)
	_button("Fechar", pc.clear_selection)


## Botões de ataque estratégico. Com `target` definido, lança direto nele;
## senão entra no modo "toque no alvo".
func _strike_buttons(target: Vector2) -> void:
	var p := w.player
	for id in STRIKES:
		var s := GameData.strike(id)
		var err := w.strike_error(p, id)
		var label := "%s  $%d" % [s.get("name", id), int(s.get("cost", 0))]
		var cd := float(p.strike_cooldowns.get(id, 0.0))
		if cd > 0.0 and not w.sandbox:
			label += "  (%ds)" % ceili(cd)
		var act := func() -> void:
			if target == Vector2.INF:
				var e := w.strike_error(p, id)
				if e != "":
					pc.message.emit(e, true)
				else:
					pc.set_mode(PlayerController.Mode.STRIKE, id)
			else:
				var e := w.launch_strike(p, id, target)
				pc.message.emit(e if e != "" else "%s lançado!" % s.get("name", id), e != "")
				_refresh(true)
		_button(label, act, err != "")


func _open(submenu: String) -> void:
	_submenu = submenu
	_refresh(true)


## Muda quando o painel precisa recriar os botões (não a cada frame).
func _state_signature() -> String:
	var p := w.player
	var parts := [pc.mode, pc.pending_id, _submenu, pc.selected.size(), pc.additive]
	var b := pc.selected_building
	if b:
		parts.append_array([b.id, b.ruined, b.constructing, b.repairing, b.needs_repair(),
			b.nation.id if b.nation else -1, b.functional()])
	parts.append(p.wars)
	if _submenu == "diplo":
		parts.append(w.diplomacy.proposals.size())
		for o in w.nations:
			parts.append(ceili(w.diplomacy.truce_left(p, o)) > 0)
	# Botões ficam habilitados/desabilitados conforme o dinheiro.
	parts.append(int(p.money / 50.0))
	for id in STRIKES:
		parts.append(ceili(float(p.strike_cooldowns.get(id, 0.0))) if _submenu == "strike" or (b and not b.nation == p) else 0)
	return str(parts)


func _button(text: String, action: Callable, disabled: bool = false) -> Button:
	var btn := Button.new()
	btn.text = text
	btn.custom_minimum_size = Vector2(110, 50)
	btn.focus_mode = Control.FOCUS_NONE
	btn.add_theme_font_size_override("font_size", 16)
	btn.disabled = disabled
	btn.pressed.connect(action)
	_buttons.add_child(btn)
	return btn
