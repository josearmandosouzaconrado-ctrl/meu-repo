class_name GameAlert
extends RefCounted
## Dados de um alerta exibido na HUD.

enum Type { NUCLEAR_STRIKE, CAPITAL_FALLEN, SWARM_DETECTED, MISSILE_LAUNCH, CITY_UNDER_ATTACK, WAR_DECLARED, GENERIC }
enum Severity { INFO, WARNING, CRITICAL }

var id: int
var type: Type = Type.GENERIC
var title: String = ""
var world_position: Vector2
var severity: Severity = Severity.WARNING
var focus_zoom: float = 1.5
var created_msec: int
