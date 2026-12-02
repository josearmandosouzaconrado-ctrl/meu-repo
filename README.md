# Shado

Estratégia em tempo real 2D, em pixel art, para celular, feito em **Godot 4.3**
com o renderizador **Mobile**.

## Estado atual

Já implementado: o **sistema de câmera do mapa-múndi para toque**, junto com o
que ele precisa para rodar: mapa procedural placeholder, alertas, culling e HUD.
Os sistemas de gameplay (economia, drones, artilharia, defesa antiaérea, naval,
reconstrução) e os módulos ModManager/LocalWorkshop ainda não existem.

## Estrutura

```
project.godot                       renderer Mobile, paisagem, filtro nearest (pixel art)
scenes/main/world_map.tscn          cena principal (mapa + câmera + HUD)
scripts/camera/strategic_camera.gd  StrategicCamera (Camera2D): pan, pinça, inércia, limites, foco
scripts/autoload/event_bus.gd       EventBus: sinais globais entre sistemas
scripts/autoload/view_culling.gd    ViewCulling: o que está na tela, nível de detalhe, orçamento de VFX/SFX
scripts/autoload/alert_system.gd    AlertSystem: alertas críticos que centralizam a câmera
scripts/map/                        terreno procedural + overlay (grade, cidades, seleção)
scripts/ui/hud.gd                   HUD de toque (alertas, +/−, recentralizar)
scripts/demo/demo_traffic.gd        DEMO: 300 mísseis para testar câmera/culling (pode remover)
tests/test_camera.gd                testes headless da câmera
```

## Câmera (StrategicCamera)

| Gesto | Efeito |
|---|---|
| 1 dedo arrastando | Pan 1:1 com o dedo; ao soltar, desliza com inércia |
| Pinça (2 dedos) | Zoom ancorado no ponto entre os dedos + pan com dois dedos |
| Toque duplo | Aproxima 2× no ponto tocado (animado) |
| Toque simples | Sinal `tapped(world_pos)` / `EventBus.map_tapped` para seleção |
| Roda do mouse / trackpad | Zoom animado no cursor (para testar no PC) |
| Botões + / − / ⌂ | Zoom no centro / volta para o mapa inteiro |

- **Visão estratégica × tática:** acima de `tactical_zoom_threshold` (1.25×) a
  câmera entra na visão tática, com uma histerese para não alternar durante a
  pinça. Emite `view_mode_changed` e `EventBus.camera_view_mode_changed`.
- **Limites:** o centro fica preso ao `map_rect` e o zoom mínimo é recalculado
  para o mapa sempre cobrir a tela, inclusive ao girar o aparelho. O tremor de
  câmera também é limitado, então o "vazio" fora do cenário nunca aparece.
- **Foco em alertas:** `AlertSystem.raise(...)` aparece na HUD e, ao ser tocado,
  dispara `focus_on()`, um voo suave que afasta o zoom no meio do caminho
  quando o destino está longe. Cada tipo de alerta tem seu zoom (um enxame de
  drones abre na visão tática; um ataque nuclear, mais aberto). Ataque nuclear
  também faz a câmera tremer.
- **Suavização:** o dedo move a câmera 1:1, sem atraso. A suavidade vem da
  inércia ao soltar e das animações de zoom/foco. A suavização nativa do
  Camera2D fica desligada para as contas de tela→mundo baterem.

## Culling (ViewCulling)

A simulação roda no mapa inteiro. O `ViewCulling` só filtra o que é caro
**apresentar**:

```gdscript
if ViewCulling.is_visible(pos): ...                       # desenhar?
match ViewCulling.detail_level(pos): NONE / LOW / FULL     # ponto x sprite+partículas
ViewCulling.spawn_vfx(EXPLOSION, pos, effects_parent)      # só instancia se visível e no orçamento
ViewCulling.play_sfx(stream, pos)                          # só toca se visível, com pool de vozes
```

Na demo, com o zoom no máximo afastado os 300 mísseis aparecem como pontos;
aproximando, só os que estão na tela são desenhados (o contador fica na HUD).

## Rodar e testar

```bash
godot --path .                                            # jogo (no PC, o mouse emula toque)
godot --headless --path . res://tests/test_camera.tscn    # testes da câmera (sai com 1 se falhar)
```

Para Android: em *Projeto → Exportar*, adicione o preset Android e configure o
keystore. A orientação já está em paisagem com sensor.
