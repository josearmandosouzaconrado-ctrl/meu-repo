# Shado

Estratégia em tempo real 2D, em pixel art, para celular, feito em **Godot 4.3**
com o renderizador **Mobile**. Nações em guerra num mapa-múndi: economia,
território, drones, mísseis, defesa antiaérea, combate terrestre, aéreo e naval.

## Baixar o APK (Android)

A cada push, o GitHub Actions gera o APK e publica na Release
**[shado-apk](../../releases/tag/shado-apk)** (aba *Releases* do repositório).
No celular: abra o link, baixe `Shado.apk` e instale (o Android pede para
permitir "instalar apps desconhecidos"). As versões novas instalam por cima
da antiga, porque a chave de assinatura fica guardada no cache do Actions.
Para usar a sua própria chave, crie os secrets `ANDROID_KEYSTORE_BASE64`,
`ANDROID_KEYSTORE_USER` e `ANDROID_KEYSTORE_PASSWORD`.
O workflow está em `.github/workflows/apk-shado.yml` e também pode ser
disparado à mão em *Actions → APK Shado (Godot) → Run workflow*.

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
| Diplomacia | **Diplomacia ›**: declarar guerra, propor ou aceitar paz, ver a força de cada nação |
| Trincheira | Selecione infantaria e toque em **Cavar trincheira**, ou **Construir › Trincheira** |
| Alertas | Toque no alerta (canto superior direito) para a câmera voar até lá |
| Velocidade | ❚❚ 1× 2× 4× no topo |

Antes da partida, a tela de configuração define: número de nações IA (1–7),
agressividade, dinheiro inicial, tamanho do mapa (até **Gigante** e
**Colossal**), forma do mapa (**Supercontinente**, Continentes, Arquipélago),
minutos de **paz no início**, limite de unidades, semente do mapa e **modo criativo** (dinheiro infinito, produção e obras
instantâneas, ataques sem recarga).

## O que já existe

**Nações e território.** Cada nação nasce numa capital, com território
contíguo, cidades, 2 fábricas, usina, base militar, base aérea, porto (se
houver litoral), radar, 2 baterias SAM, silo de mísseis e exército inicial.
Infantaria e blindados ocupam território inimigo quando não há defesa armada
por perto; tomar uma cidade leva o distrito em volta. Perder a capital move
a capital para outra cidade, e perder todas as cidades elimina a nação.

**Diplomacia: começa tudo em paz.** Em paz ninguém atira, ocupa território
nem lança mísseis contra o outro; tropas podem atravessar a fronteira. A
guerra começa quando alguém declara. A IA só declara depois da paz inicial
(padrão 5 min) e quando se acha mais forte que o vizinho (a agressividade
muda o quanto). Quem está perdendo uma guerra longa propõe paz; a IA aceita
a sua proposta se estiver perdendo ou cansada da guerra. Depois da paz há
2,5 min de trégua. Cidades neutras podem ser ocupadas a qualquer momento, e
a IA manda destacamentos para tomá-las durante a paz.

**Trincheiras e entrincheiramento.** Tropa terrestre parada cava sozinha
(infantaria em ~12 s, veículos em ~20 s; aparece um anel de sacos de areia) e
passa a levar menos dano; andar desfaz. A **trincheira** ($120, 8 s) protege
as tropas da nação em volta: infantaria entrincheirada dentro dela leva só
~25% do dano. Tropas paradas perto de uma base militar ou cidade própria, fora
de combate, se recuperam.

**IA de guerra.** A IA trabalha em operações: escolhe a frente (o inimigo com
mais fronteira) e uma cidade como objetivo (perto e pouco defendida), **junta
o exército** num ponto do próprio lado da fronteira, **bombardeia** com
artilharia, drones kamikaze e mísseis nas defesas, e então **avança** com
blindados e infantaria, com antiaérea acompanhando e caças cobrindo. Reforços
seguem em ondas, feridos recuam para tratar, e com perdas pesadas o exército
**recua** de forma ordenada. Ao tomar a cidade, cava trincheiras na nova
frente e parte para o próximo objetivo. Na paz, deixa guarnição nas
trincheiras da fronteira e o exército perto do vizinho mais forte.

**Economia.** A renda vem de cidades (capital rende 2×) e fábricas,
proporcional à integridade de cada construção. Fábricas precisam de energia
das usinas e aceleram a produção. Construções destruídas viram ruínas, que não
rendem nem produzem até serem reconstruídas (custa dinheiro e tempo).

**Unidades** (`data/units.json`)

| Domínio | Unidades |
|---|---|
| Terra | Infantaria, Blindado, Lança-foguetes, Antiaérea móvel (todas cavam trincheira) |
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
composição desejada, repara, constrói, defende o território, faz as operações
descritas acima, patrulha com caças, manda drones e bombardeiros, posiciona
submarinos e lança mísseis. Na agressividade máxima, usa armas nucleares
depois de 10 minutos de partida.

**Alertas.** Declaração de guerra, proposta de paz, ataque nuclear, ogiva ou míssil balístico a caminho, capital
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
  diplomacy_system.gd              paz/guerra, trégua, propostas, fronteiras entre nações
  fortification_system.gd          entrincheiramento, trincheiras, recuperação perto de bases
  map_data.gd, territory.gd, pathfinder.gd, spatial_hash.gd
  sim_entity.gd, unit.gd, building.gd, projectile.gd, nation.gd, weapon_slot.gd
scripts/ai/ai_controller.gd        IA das nações
scripts/render/                    renderizador em lote + biblioteca de sprites (tinge a cor da nação)
assets/sprites/                    sprites gerados a partir dos modelos 3D (ver Arte)
art/                               modelos 3D (Blender) e ferramentas que geram os sprites
scripts/player/player_controller.gd  comandos por toque
scripts/ui/                        HUD, painel de comando, tela de configuração
scripts/camera/strategic_camera.gd câmera (pan, pinça, inércia, limites, foco)
scenes/main/match_setup.tscn       tela inicial
scenes/main/world_map.tscn         partida
tests/                             testes headless
```

## Arte: modelos 3D → sprites

Unidades e construções são **modelos 3D feitos no Blender** e renderizados
como pixel art. Unidades são vistas de cima (giram com a direção);
construções, de cima em ângulo de 38° com sombra no chão. Cada sprite tem
duas camadas: `<id>.png` (cores fixas, contorno, sombra) e `<id>_team.png`
(partes da nação em cinza). O jogo pinta a segunda com a cor de cada nação,
então um modelo serve para todas.

```
art/blender/models.py          modelos procedurais (uma função m_<id> por unidade/construção)
art/blender/render_sprites.py  câmera, luz e passes base/nação/sombra → art/build/raw/
art/tools/pixelize.py          reduz 4x, contorno de 1 px, paleta → assets/sprites/
art/sprites.json               tamanho de cada sprite no mapa (world_size, em px do mundo)
art/models/                    modelos próprios (opcional, substituem os procedurais)
```

Regerar tudo (Blender 4.x e Python com Pillow e NumPy; ~25 s):

```bash
blender -b -P art/blender/render_sprites.py                 # todos
blender -b -P art/blender/render_sprites.py -- tank,fighter  # só alguns
python3 art/tools/pixelize.py --sheet /tmp/previa.png        # sprites + folha de prévia
godot --headless --path . --import                           # reimporta no Godot
```

**Usar seu próprio modelo** (Blender, Blockbench, MagicaVoxel...): exporte como
`art/models/<id>.glb` (ou `.gltf`/`.obj`) com o mesmo id do sprite (`tank`,
`city`...). A frente aponta para **+X**, o **Z** é para cima e o chão em Z=0.
Unidades são enquadradas automaticamente; construções devem caber num
quadrado de ~2×2 unidades centrado na origem. Os materiais cujo nome
começa com `team` recebem a cor da nação; os outros ficam com a cor original.
Depois rode os comandos acima.

## Rodar e testar

```bash
godot --path .                                            # jogo (no PC, o mouse emula toque)
godot --headless --path . res://tests/test_camera.tscn    # câmera
godot --headless --path . res://tests/test_sim.tscn       # simulação, IA e batalha de 5 min
```

Os testes saem com código 1 se algo falhar. O preset Android já está em
`export_presets.cfg` (arm64 + armv7, paisagem com sensor); o APK sai pronto
pelo GitHub Actions (ver acima).

## Ainda não existe

- Som (o `ViewCulling.play_sfx` está pronto, faltam os arquivos de áudio)
- ModManager / LocalWorkshop (os dados já estão em JSON e `GameData.merge()` aceita mods)
- Salvar/carregar partida, alianças entre nações, tutorial
- Mapas feitos à mão e cenários históricos (hoje o mapa é procedural)
