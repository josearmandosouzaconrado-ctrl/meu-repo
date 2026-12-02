extends Node
## Barramento global de sinais. Os sistemas (câmera, alertas, HUD, simulação)
## conversam por aqui sem precisar de referências diretas uns aos outros.

## Um alerta novo foi registrado (ver AlertSystem / GameAlert).
signal alert_raised(alert: GameAlert)
## Um alerta saiu da lista (dispensado pelo jogador ou expirado).
signal alert_dismissed(alert_id: int)

## Pede para a câmera voar até `world_pos`. `zoom_level <= 0` mantém o zoom atual.
signal camera_focus_requested(world_pos: Vector2, zoom_level: float)
## Pede um tremor de câmera (explosões nucleares, impactos próximos).
## `intensity` em pixels de tela, `duration` em segundos.
signal camera_shake_requested(intensity: float, duration: float)
## A câmera alternou entre visão estratégica (afastada) e tática (aproximada).
signal camera_view_mode_changed(mode: int)

## Toque simples no mapa (seleção de unidade/construção), em coordenadas do mundo.
signal map_tapped(world_pos: Vector2)
