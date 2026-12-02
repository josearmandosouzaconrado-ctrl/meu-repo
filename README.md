# Shado

Estratégia em tempo real 2D, em pixel art, para celular, feito em **Godot 4.3**
com o renderizador **Mobile**. Nações em guerra num mapa-múndi: economia,
território, drones, mísseis, defesa antiaérea, combate terrestre, aéreo e naval.

## Como jogar (toque)

| Ação | Gesto |
|---|---|
| Mover o mapa / zoom | 1 dedo arrasta · pinça · toque duplo aproxima |
| Selecionar unidade | Toque nela (ligue **Adicionar** para selecionar várias) |
| Selecionar um grupo | **Terrestres / Aéreos / Navais** (as que estão na tela) |
| Mover | Com unidades selecionadas, toque no mapa (elas lutam no caminho) |
| Atacar | Com unidades selecionadas, toque num inimigo visível |
| Produzir | Toque na sua base militar, base aérea ou porto e escolha a unidade |
| Construir | **Construir ›**, escolha e toque num local do seu território |
| Reparar | Toque na construção danificada ou em ruínas e em **Reparar/Reconstruir** |
| Mísseis | **Ataques ›**, escolha e toque no alvo; ou toque numa construção inimiga |
| Alertas | Toque no alerta (canto superior direito) para a câmera voar até lá |
| Velocidade | ❚❚ 1× 2× 4× no topo |

Antes da partida, a tela de configuração define: número de nações IA (1–7),
agressividade, dinheiro inicial, tamanho do mapa, limite de unidades,
semente do mapa e **modo criativo** (dinheiro infinito, produção e obras
instantâneas, ataques sem recarga).

## O que já existe

**Nações e território.** Cada nação nasce numa capital, com território
contíguo, cidades, 2 fábricas, usina, base militar, base aérea, porto (se
houver litoral), radar, 2 baterias SAM, silo de mísseis e exército inicial.
Infantaria e blindados ocupam território inimigo quando não há defesa armada
por perto; tomar uma cidade leva o distrito em volta. Perder a capital move
a capital para outra cidade, e perder todas as cidades elimina a nação.

**Economia.** A renda vem de cidades (capital rende 2×) e fábricas,
proporcional à integridade de cada construção. Fábricas precisam de energia
das usinas e aceleram a produção. Construções destruídas viram ruínas, que não
rendem nem produzem até serem reconstruídas (custa dinheiro e tempo).

**Unidades** (`data/units.json`)

| Domínio | Unidades |
|---|---|
| Terra | Infantaria, Blindado, Lança-foguetes, Antiaérea móvel |
| Ar | Drone de reconhecimento, Drone kamikaze (FPV), Caça, Bombardeiro |
| Mar | Destróier, Submarino lança-mísseis (furtivo), Porta-aviões (base aérea móvel) |

**Ataques estratégicos** (`data/weapons.json`): míssil de cruzeiro, enxame de
foguetes, míssil balístico e ogiva nuclear, lançados de silos/bases.

**Defesa antiaérea (PWO).** Radares detectam aeronaves e mísseis de longe.
SAMs, antiaéreas móveis, destróieres e CIWS abatem drones, aviões, foguetes e
mísseis em voo, priorizando mísseis e mandando no máximo 2 interceptadores por
alvo. Um enxame simultâneo satura a defesa e parte passa.

**Névoa de guerra.** Unidades inimigas só aparecem se detectadas. Construções
inimigas ficam conhecidas depois de vistas (drones de reconhecimento revelam
alvos); cidades são conhecidas desde o início. Submarinos só são detectados de
perto.

**IA.** Cada nação IA usa os mesmos comandos e regras do jogador: produz por
composição desejada, repara, constrói, defende o território, ataca com o
exército quando junta tropas, patrulha com caças, manda drones e
bombardeiros, posiciona submarinos e lança mísseis. Na agressividade máxima,
usa armas nucleares depois de 10 minutos de partida.

**Alertas.** Ataque nuclear, ogiva ou míssil balístico a caminho, capital
caída, enxame de drones, cidade sob ataque, nação eliminada.

## Arquitetura

As entidades são dados puros (`RefCounted`), não nós: a simulação roda sobre
arrays com hash espacial, e o desenho é feito em lote num único nó com culling
pela câmera. Uma partida de 4 nações agressivas custa cerca de 18 ms por
segundo de jogo no desktop.

```
data/*.json                        balanceamento (unidades, construções, armas, nações)
scripts/autoload/
  game_data.gd                     carrega os JSON; merge() para mods
  match_settings.gd                regras da partida
  event_bus.gd, alert_system.gd    sinais globais e alertas
  view_culling.gd                  área visível, nível de detalhe, orçamento de efeitos
scripts/sim/
  world.gd                         estado da partida + comandos (jogador e IA usam os mesmos)
  economy_system.gd                renda, energia, produção, obras, reparos
  detection_system.gd              visão, radar, furtividade, alvos conhecidos
  movement_system.gd               caminhos (AStarGrid2D terra/mar) e voo
  combat_system.gd                 armas, projéteis, interceptação
  capture_system.gd                ocupação de território e eliminação
  map_data.gd, territory.gd, pathfinder.gd, spatial_hash.gd
  sim_entity.gd, unit.gd, building.gd, projectile.gd, nation.gd, weapon_slot.gd
scripts/ai/ai_controller.gd        IA das nações
scripts/render/                    sprites pixel art gerados por código + renderizador
scripts/player/player_controller.gd  comandos por toque
scripts/ui/                        HUD, painel de comando, tela de configuração
scripts/camera/strategic_camera.gd câmera (pan, pinça, inércia, limites, foco)
scenes/main/match_setup.tscn       tela inicial
scenes/main/world_map.tscn         partida
tests/                             testes headless
```

## Rodar e testar

```bash
godot --path .                                            # jogo (no PC, o mouse emula toque)
godot --headless --path . res://tests/test_camera.tscn    # câmera
godot --headless --path . res://tests/test_sim.tscn       # simulação, IA e batalha de 5 min
```

Os testes saem com código 1 se algo falhar. Para Android: em *Projeto →
Exportar*, adicione o preset Android e configure o keystore. A orientação já
está em paisagem com sensor.

## Ainda não existe

- Som (o `ViewCulling.play_sfx` está pronto, faltam os arquivos de áudio)
- ModManager / LocalWorkshop (os dados já estão em JSON e `GameData.merge()` aceita mods)
- Salvar/carregar partida, diplomacia/alianças, tutorial
- Mapas feitos à mão e cenários históricos (hoje o mapa é procedural)
