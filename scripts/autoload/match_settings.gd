extends Node
## Regras da partida escolhidas na tela de configuração.

enum Aggression { PASSIVE, NORMAL, AGGRESSIVE }

const MAP_SIZES := {
	"Pequeno": Vector2i(240, 150),
	"Médio": Vector2i(320, 200),
	"Grande": Vector2i(420, 260),
	"Gigante": Vector2i(560, 340),
	"Colossal": Vector2i(720, 440),
}
## Forma do mapa: quanto de terra e como ela se junta.
const MAP_SHAPES := ["Supercontinente", "Continentes", "Arquipélago"]
const PEACE_OPTIONS := [0, 2, 5, 10, 20]

var ai_nations := 3
var aggression: Aggression = Aggression.NORMAL
var starting_money := 2000
var map_size_name := "Gigante"
var map_shape := "Supercontinente"
## Minutos de paz garantida no início (a IA não declara guerra antes).
var peace_minutes := 5
## Modo criativo: dinheiro infinito, produção/construção instantâneas e
## ataques estratégicos sem tempo de recarga.
var sandbox := false
var map_seed := 1337
## Limite de unidades por nação (desempenho no celular).
var unit_cap := 80


func map_size() -> Vector2i:
	return MAP_SIZES.get(map_size_name, Vector2i(320, 200))
