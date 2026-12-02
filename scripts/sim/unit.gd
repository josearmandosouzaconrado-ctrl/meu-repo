class_name Unit
extends SimEntity
## Veículo/tropa móvel: terrestre, aéreo ou naval.

enum Order { IDLE, MOVE, ATTACK, RETURN_BASE }

var domain := "land"
var speed := 10.0
var turn_rate := 3.0
var role := ""
var order: Order = Order.IDLE
var order_pos := Vector2.ZERO
var order_target: SimEntity
var path := PackedVector2Array()
var path_index := 0
var repath_in := 0.0
## Aeronaves: base para onde voltam (base aérea ou porta-aviões).
var home: SimEntity
var kamikaze: Dictionary = {}
var can_capture := false
## Combate parou o deslocamento neste tick (há inimigo no alcance).
var engaged := false
## Caças: alvo aéreo perseguido automaticamente.
var chase: SimEntity


func is_air() -> bool:
	return domain == "air"
