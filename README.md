# Linha de Frente — RTS tático mobile

Jogo de estratégia em tempo real para **Android (paisagem)**, em HTML5 Canvas puro,
pensado para rodar a 60 FPS no Redmi 13C (Helio G85). Diretrizes obrigatórias em
[`CLAUDE.md`](CLAUDE.md).

## Estado atual

Motor de câmera tática, mapa de batalha (vilarejo europeu destruído) e o sistema
de esquadrões de infantaria com áudio procedural:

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
  js/units.js           gerenciador da infantaria: grade espacial, ordens, cena de teste
  js/units/types.js     armas, esquadrões, habilidades, supressão
  js/units/sprites.js   sprites de soldados e efeitos (offscreen)
  js/units/squad.js     simulação de soldados/esquadrões
  js/units/slots.js     posições de cobertura das ordens de mover
  js/units/fx.js        traçantes, granadas, foguetes, explosões
  js/units/draw.js      renderização das unidades e HUD dos esquadrões
  js/audio.js           áudio procedural (Web Audio API)
  js/ui.js              entrada touch, seleção, ordens, prévia de cobertura, minimapa
  js/ui/hud.js          cartões dos esquadrões e botões de ação (DOM)
```

Próximas etapas previstas no `CLAUDE.md`: veículos blindados e `ai.js` (IA estratégica).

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
