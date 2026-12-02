extends Node
## Regras da partida escolhidas na tela de configuração.

enum Aggression { PASSIVE, NORMAL, AGGRESSIVE }

const MAP_SIZES := {
	"Pequeno": Vector2i(240, 150),
	"Médio": Vector2i(320, 200),
	"Grande": Vector2i(420, 260),
}

var ai_nations := 3
var aggression: Aggression = Aggression.NORMAL
var starting_money := 2000
var map_size_name := "Médio"
## Modo criativo: dinheiro infinito, produção/construção instantâneas e
## ataques estratégicos sem tempo de recarga.
var sandbox := false
var map_seed := 1337
## Limite de unidades por nação (desempenho no celular).
var unit_cap := 80


func map_size() -> Vector2i:
	return MAP_SIZES.get(map_size_name, Vector2i(320, 200))
