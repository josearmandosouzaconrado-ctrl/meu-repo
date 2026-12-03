extends Node
## Registro central de eventos críticos (ataque nuclear, queda de capital,
## enxame detectado...). A HUD lista os alertas; tocar em um deles centraliza
## a câmera nas coordenadas do ocorrido.

const MAX_ACTIVE := 4
## Alertas somem sozinhos depois disso (segundos).
const LIFETIME_MSEC := 45000

var _next_id := 1
var _active: Array[GameAlert] = []


## Registra um alerta e devolve seu id.
## `focus_zoom <= 0` usa o zoom padrão do tipo (ver `default_zoom_for`).
func raise(type: GameAlert.Type, title: String, world_pos: Vector2,
		severity: GameAlert.Severity = GameAlert.Severity.WARNING,
		focus_zoom: float = -1.0) -> int:
	var alert := GameAlert.new()
	alert.id = _next_id
	_next_id += 1
	alert.type = type
	alert.title = title
	alert.world_position = world_pos
	alert.severity = severity
	alert.focus_zoom = focus_zoom if focus_zoom > 0.0 else default_zoom_for(type)
	alert.created_msec = Time.get_ticks_msec()

	# O mesmo aviso de novo substitui o antigo (vai para o topo, posição nova).
	for old in _active.duplicate():
		if old.title == title:
			dismiss(old.id)
	_active.push_front(alert)
	while _active.size() > MAX_ACTIVE:
		var dropped: GameAlert = _active.pop_back()
		EventBus.alert_dismissed.emit(dropped.id)

	EventBus.alert_raised.emit(alert)
	if type == GameAlert.Type.NUCLEAR_STRIKE:
		EventBus.camera_shake_requested.emit(14.0, 0.8)
	return alert.id


func _process(_delta: float) -> void:
	var now := Time.get_ticks_msec()
	for alert in _active.duplicate():
		if now - alert.created_msec > LIFETIME_MSEC:
			dismiss(alert.id)


## Centraliza a câmera no alerta. Retorna false se o id não existe mais.
func focus(alert_id: int, dismiss_after: bool = true) -> bool:
	var alert := get_alert(alert_id)
	if alert == null:
		return false
	EventBus.camera_focus_requested.emit(alert.world_position, alert.focus_zoom)
	if dismiss_after:
		dismiss(alert_id)
	return true


func dismiss(alert_id: int) -> void:
	for i in _active.size():
		if _active[i].id == alert_id:
			_active.remove_at(i)
			EventBus.alert_dismissed.emit(alert_id)
			return


func get_alert(alert_id: int) -> GameAlert:
	for alert in _active:
		if alert.id == alert_id:
			return alert
	return null


func get_active() -> Array[GameAlert]:
	return _active.duplicate()


## Zoom sugerido ao focar cada tipo de evento: eventos de área ampla abrem
## mais o quadro; eventos de unidades (drones) aproximam para a visão tática.
func default_zoom_for(type: GameAlert.Type) -> float:
	match type:
		GameAlert.Type.NUCLEAR_STRIKE:
			return 0.9
		GameAlert.Type.CAPITAL_FALLEN:
			return 1.4
		GameAlert.Type.SWARM_DETECTED:
			return 2.5
		GameAlert.Type.MISSILE_LAUNCH:
			return 1.0
		GameAlert.Type.CITY_UNDER_ATTACK:
			return 2.0
		GameAlert.Type.WAR_DECLARED:
			return 0.9
		_:
			return 1.5
