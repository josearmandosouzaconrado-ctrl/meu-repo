# Linha de Frente — RTS tático mobile

Jogo de estratégia em tempo real para **Android (paisagem)**, em HTML5 Canvas puro,
pensado para rodar a 60 FPS no Redmi 13C (Helio G85). Diretrizes obrigatórias em
[`CLAUDE.md`](CLAUDE.md).

## Estado atual

Motor de câmera tática, mapa de batalha (vilarejo europeu destruído) e o sistema
de esquadrões de infantaria e blindados com áudio procedural:

- **Câmera**: pinça com 2 dedos (zoom ancorado nos dedos), arrastar com 2 dedos,
  inércia, zoom suave pelos botões laterais (segure para zoom contínuo), botão "mão"
  para arrastar com 1 dedo, centralizar, minimapa tocável e rolagem pela borda.
- **Mapa procedural**: casas em ruínas, igreja com torre, praça com chafariz,
  estradas de terra e calçamento, muros de pedra, cercas vivas, sacos de areia,
  trincheira em zigue-zague, crateras (algumas com água), pomar, bosques,
  campos arados e de trigo, postes com fios, marcas de esteira de tanque.
- **Cobertura (estilo Company of Heroes)**: ao tocar/arrastar com 1 dedo aparecem
  pontos **verdes** (pesada: muros, sacos de areia, trincheira), **amarelos**
  (leve: crateras, arbustos, entulho) e **vermelhos** (campo aberto). Ao soltar,
  indicador animado no destino e o evento `command:move` é emitido para as
  futuras unidades.
- **Luz e efeitos leves**: sombras projetadas e suavizadas (pré-renderizadas),
  fumaça dos incêndios, chamas e brasas, brilho tremeluzente do fogo, poeira
  nas estradas, sombras de nuvens, gradação de cor e vinheta.

### Infantaria (Aliados × Eixo)

- **6 esquadrões**: Fuzileiros (5, M1 Garand + Thompson, granada de fragmentação),
  MG M1919 (3, tripé), Bazuca (3) · Grenadiers (5, Kar98k + MP40, Stielhandgranate),
  MG42 (3, tripé, ~1200 tiros/min), Panzerschreck (3).
- **Sprites 128×128 pré-renderizados** em camadas (sombra de contato, pernas/botas,
  equipamento nas costas, uniforme com camuflagem e textura, correame, arma
  detalhada, braços, capacete M1 com rede ou Stahlhelm), com mipmaps 128/64/32,
  contorno de legibilidade e sombra projetada na direção do sol. 6 quadros de
  caminhada, deitado, morto e metralhadora montada; recuo e clarão do cano.
- **Cobertura estilo CoH**: a ordem de mover espalha os soldados nas posições de
  cobertura pesada/leve próximas ao ponto (prévia com "fantasmas" e escudos
  coloridos antes de soltar; destinos e rotas durante o deslocamento).
- **Supressão**: barra por esquadrão → *Suprimido* (amarelo: mais lento, menos
  preciso) → *Imobilizado* (vermelho: soldados deitam e quase não atiram).
- **Metralhadoras**: montar/desmontar ~1,5 s, cone de fogo frontal, giro do tripé,
  municiador assume a arma se o atirador cair.
- **Granadas e foguetes**: arco com sombra, aviso pulsante no chão, explosão com
  clarão, estilhaços, fumaça, tremor de câmera e **cratera carimbada** no terreno
  (que vira cobertura leve). Corpos também são carimbados no chão.
- **Áudio procedural** (`audio.js`): tiros sintetizados uma vez em
  `OfflineAudioContext` (estalo + corpo + baque + cauda), MG42 aguda e rápida,
  M1919 mais grave, explosões, foguete, rádio com bipes e "voz" por formantes;
  limite de vozes, pan estéreo pela posição na tela, atenuação por distância/zoom,
  reverb por convolução, compressor no master, desbloqueio no 1º toque.

### Blindados (M4 Sherman × Panzer IV Ausf. H)

- **Sprites pré-renderizados em alta resolução** (4 px por unidade de mundo, mipmaps
  1/2 e 1/4): chassi e torre em sprites separados, com sombras próprias projetadas
  na direção do sol. Esteiras texturizadas (borracha em V no Sherman, elos de aço
  no Panzer) em 4 quadros que "rolam" com a velocidade. Placas, rebites, solda,
  escotilhas, periscópios, ferramentas no casco, cabo de reboque e camuflagem
  procedural. **Estrela branca** no Sherman, **Balkenkreuz** e Schürzen no Panzer IV.
  Também há versões queimadas para os destroços.
- **Torre independente** do chassi, com velocidade de giro própria (a do Panzer IV é
  mais lenta). O tiro sai quando a mira se alinha. O cano recua, com clarão, onda de
  fumaça, traçante do projétil e metralhadora coaxial contra infantaria.
- **Rastros**: as esteiras carimbam marcas sutis e permanentes na camada do chão
  (`map.stampTrack`). Um rastro recente mais escuro desvanece em 16 s. Andando, o
  tanque levanta poeira leve e solta fumaça do escape (partículas em pool).
- **Blindagem direcional (estilo CoH)**: o ângulo do impacto em relação ao chassi
  define a zona: **frente** (±50°), **lateral** ou **traseira** (últimos ±50°).
  - Frente: alta chance de **ricochete**, com faíscas, som metálico agudo e
    desvio do projétil.
  - Lateral: dano normal.
  - Traseira: dano ×1,5 e 55% de chance de **danificar o motor** (velocidade
    máxima ×0,45, mais fumaça).

  Um anel colorido (verde, amarelo e vermelho) mostra as zonas quando o tanque ou
  um esquadrão antitanque está selecionado.
- **Bazuca e Panzerschreck** agora têm prioridade contra blindados e passam pela
  mesma regra de blindagem. Tiros de fuzil só fazem faísca.
- **Áudio**:
  - Motor contínuo por tanque, com rotação que sobe ao acelerar, pistões, ronco
    grave e chiado das esteiras.
  - Estampido do canhão de 75 mm (M3 e KwK 40).
  - Ricochete metálico, impacto de bazuca/Panzerschreck na blindagem e explosão
    do tanque.

| Gesto (blindados) | Ação |
|---|---|
| Tocar no tanque | seleciona (aparece o botão **Ré**) |
| Tocar/arrastar no chão | mover (rota tracejada até o destino) |
| Soltar sobre um inimigo | atacar: a torre gira e acompanha o alvo |
| Botão **Ré** → tocar no chão | recua mantendo a frente (mais blindada) voltada ao inimigo; rota azul |

### Controles (só toque)

| Gesto | Ação |
|---|---|
| Tocar num soldado aliado | seleciona o esquadrão (rádio + vibração) |
| Arrastar 1 dedo a partir de um aliado (ou sem seleção) | caixa de seleção |
| Com seleção: tocar/arrastar no chão | prévia de cobertura + posições; soltar = mover |
| Com seleção: soltar sobre um inimigo | atacar (mira vermelha) |
| Segurar parado sem seleção | inspecionar pontos de cobertura |
| Botão **Granada** → tocar no alvo | lança granada (recarga 25 s) |
| 2 dedos | arrastar câmera + pinça (zoom) |
| Cartão do esquadrão | seleciona (toque duplo centraliza) |
| Topo à direita | trocar facção, reforços AT, reiniciar cena, som |

## Desempenho

- Terreno pintado uma vez em **chunks offscreen com 3 níveis de detalhe**; por
  quadro são só ~6–20 `drawImage`.
- A pintura roda num **Web Worker com OffscreenCanvas** (sem travar a thread
  principal ao aproximar a câmera); há fallback automático para a thread principal.
- Partículas em pool de capacidade fixa (sem alocações no loop), culling pela câmera.
- Infantaria: grade espacial uniforme (seleção, alvos, explosões, separação),
  A* com orçamento de nós por passo, partículas/traçantes/granadas/foguetes em
  pools, placas de HUD pré-renderizadas e redesenhadas só quando mudam.
- **Qualidade automática**: se o aparelho cair abaixo de ~51 FPS por alguns
  segundos, reduz resolução interna e densidade de efeitos. Toque no indicador
  de FPS para alternar Auto / Alta / Média / Baixa.

## Estrutura

```
www/
  index.html, css/style.css
  js/main.js            ponto de entrada, ordem das camadas
  js/engine.js          loop de passo fixo, câmera, partículas, qualidade, utilidades
  js/map.js             chunks/LOD, worker, copas, cobertura, atmosfera
  js/map/generate.js    geração procedural do vilarejo
  js/map/painters.js    pintura procedural (só no pré-cozimento)
  js/map/bake-worker.js pré-cozimento em Web Worker
  js/map/cover.js       grade de cobertura
  js/map/atmosphere.js  fumaça, fogo, poeira, nuvens, vinheta
  js/map/nav.js         A* em grade com orçamento por passo
  js/units.js           gerenciador de unidades: grade espacial, ordens, blindagem, cena de teste
  js/units/types.js     armas, esquadrões, habilidades, supressão
  js/units/sprites.js   sprites de soldados e efeitos (offscreen)
  js/units/squad.js     simulação de soldados/esquadrões
  js/units/slots.js     posições de cobertura das ordens de mover
  js/units/fx.js        traçantes, granadas, foguetes, projéteis de canhão, explosões
  js/units/tank.js      simulação dos tanques: direção, torre, tiro, rastros
  js/units/tank-sprites.js  arte procedural do Sherman e do Panzer IV (offscreen)
  js/units/tank-draw.js renderização dos tanques, anel de blindagem, HUD e avisos
  js/units/draw.js      renderização das unidades e HUD dos esquadrões
  js/audio.js           áudio procedural (Web Audio API)
  js/ui.js              entrada touch, seleção, ordens, prévia de cobertura, minimapa
  js/ui/hud.js          cartões dos esquadrões e botões de ação (DOM)
```

Próxima etapa prevista no `CLAUDE.md`: `ai.js` (IA estratégica).

## Rodar

Módulos ES precisam de um servidor HTTP (não abre via `file://`):

```bash
python3 -m http.server 8080 -d www
# abra http://localhost:8080 (no celular: http://IP-do-PC:8080)
```

No PC: roda do mouse = zoom, botão direito/meio = arrastar, botão esquerdo = toque.

### Empacotar para Android (Capacitor)

```bash
npm init -y
npm i @capacitor/core @capacitor/cli @capacitor/android
npx cap init "Linha de Frente" com.exemplo.linhadefrente --web-dir www
npx cap add android
npx cap sync android
```

Em `android/app/src/main/AndroidManifest.xml`, na `<activity>` principal, adicione
`android:screenOrientation="sensorLandscape"` para travar em paisagem.
