extends Node
## Culling pela área visível da câmera.
##
## A câmera publica aqui o retângulo do mundo que está na tela a cada frame.
## A simulação (projéteis, economia, combate) continua rodando no mapa inteiro;
## o que este serviço filtra é só o que custa caro para o celular desenhar ou
## tocar: partículas detalhadas, explosões e efeitos sonoros.

enum Detail {
	NONE, ## Fora da tela: não desenhe nada.
	LOW,  ## Na tela em visão estratégica: ícones/pontos, sem partículas.
	FULL, ## Na tela em visão tática: sprites, rastros, partículas e som.
}

## Margem extra (pixels de tela) em volta da tela, para efeitos não "nascerem"
## visivelmente na borda durante o arrasto.
@export var margin_px := 96.0
## Vozes simultâneas de efeitos sonoros posicionais.
@export var max_sfx_voices := 12
## Teto de efeitos instanciados por frame (evita picos em impactos em massa).
@export var max_vfx_per_frame := 24

var visible_rect := Rect2() ## Retângulo do mundo exatamente na tela.
var expanded_rect := Rect2() ## `visible_rect` + margem.
var zoom := 1.0
var tactical := false

var _sfx_pool: Array[AudioStreamPlayer2D] = []
var _vfx_this_frame := 0


func _ready() -> void:
	process_priority = 100 # zera o orçamento depois que os outros nós processaram
	for i in max_sfx_voices:
		var player := AudioStreamPlayer2D.new()
		player.max_distance = 100000.0
		player.attenuation = 0.0 # o filtro por visibilidade já faz o trabalho
		add_child(player)
		_sfx_pool.append(player)


func _process(_delta: float) -> void:
	_vfx_this_frame = 0


## Chamado pela StrategicCamera a cada frame.
func update_view(rect: Rect2, current_zoom: float, is_tactical: bool) -> void:
	visible_rect = rect
	zoom = current_zoom
	tactical = is_tactical
	expanded_rect = rect.grow(margin_px / maxf(current_zoom, 0.0001))


func is_visible(world_pos: Vector2, radius: float = 0.0) -> bool:
	var r := expanded_rect
	return world_pos.x >= r.position.x - radius and world_pos.x <= r.end.x + radius \
		and world_pos.y >= r.position.y - radius and world_pos.y <= r.end.y + radius


func is_rect_visible(world_rect: Rect2) -> bool:
	return expanded_rect.intersects(world_rect)


func detail_level(world_pos: Vector2, radius: float = 0.0) -> Detail:
	if not is_visible(world_pos, radius):
		return Detail.NONE
	return Detail.FULL if tactical else Detail.LOW


## Toca um som posicional apenas se o ponto está na tela e há voz livre.
func play_sfx(stream: AudioStream, world_pos: Vector2, volume_db: float = 0.0) -> bool:
	if stream == null or not is_visible(world_pos):
		return false
	for player in _sfx_pool:
		if not player.playing:
			player.stream = stream
			player.global_position = world_pos
			player.volume_db = volume_db
			player.play()
			return true
	return false


## Instancia um efeito visual só se ele vai ser visto.
## `min_detail` = FULL restringe o efeito à visão tática (ex.: fumaça, faíscas).
## Retorna o nó criado ou null se foi descartado.
func spawn_vfx(scene: PackedScene, world_pos: Vector2, parent: Node,
		min_detail: Detail = Detail.LOW) -> Node:
	if scene == null or parent == null:
		return null
	if detail_level(world_pos) < min_detail or _vfx_this_frame >= max_vfx_per_frame:
		return null
	_vfx_this_frame += 1
	var node := scene.instantiate()
	parent.add_child(node)
	if node is Node2D:
		(node as Node2D).global_position = world_pos
	return node
