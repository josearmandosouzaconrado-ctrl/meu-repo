class_name WeaponSlot
extends RefCounted
## Estado de uma arma montada numa entidade.

var def: Dictionary
var max_range := 0.0
var min_range := 0.0
var targets := 0
var cooldown := 0.0
var target: SimEntity


func _init(weapon_def: Dictionary) -> void:
	def = weapon_def
	max_range = float(def.get("range", 100.0))
	min_range = float(def.get("min_range", 0.0))
	targets = Cat.from_names(def.get("targets", []))
	# Defasagem inicial para as armas não dispararem todas no mesmo frame.
	cooldown = randf() * float(def.get("cooldown", 1.0))
