class_name Projectile
extends SimEntity
## Míssil, foguete ou interceptador em voo.
## Projéteis "interceptable" entram no hash espacial como alvos (Cat.MISSILE)
## e podem ser abatidos pela defesa antiaérea.

var pdef: Dictionary
var origin := Vector2.ZERO
var target_pos := Vector2.ZERO
var target: SimEntity
var speed := 300.0
var damage := 0.0
var splash := 0.0
var hit_chance := 1.0
var evasion := 0.0
var arc := 0.0
var homing := false
var interceptable := false
var nuclear := false
var hit_mask := Cat.SURFACE
var traveled := 0.0
var total := 1.0
## Altura visual do arco (só desenho).
var height := 0.0
var color := Color.WHITE
var alerted := false


func progress() -> float:
	return clampf(traveled / total, 0.0, 1.0) if total > 0.0 else 1.0
