# Linha de Frente — RTS tático mobile

Jogo de estratégia em tempo real para **Android (paisagem)**, em HTML5 Canvas puro,
pensado para rodar a 60 FPS no Redmi 13C (Helio G85). Diretrizes obrigatórias em
[`CLAUDE.md`](CLAUDE.md).

## Estado atual

Menu principal imersivo, campanha (desembarque na Normandia → Carentan), modo
**Escaramuça** contra a IA, reforços por cartas, apoio aéreo, motor de
câmera tática, mapa de batalha e o sistema de esquadrões de infantaria e blindados
com áudio procedural:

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

### Menu Principal Imersivo (mesa de comando do briefing)

- Ao abrir o app: uma **mesa de carvalho** com o **mapa de papel da Normandia**
  (costa real do Cotentin ao Sena, praias UTAH/OMAHA/GOLD/JUNO/SWORD, setas de
  lápis-cera, defesas alemãs, blocos de unidade e alfinetes), **bússola de latão**
  com tampa aberta e agulha que assenta no norte, **rádio SCR-536** com antena,
  **capacete M1** (insígnia da 29ª Divisão) e **cinzeiro** com cigarro aceso e
  fumaça procedural.
- "3D leve" em Canvas 2D, sem WebGL nem Three.js: câmera em perspectiva e
  texturas pré-renderizadas aplicadas em planos 3D (afim local), objetos em
  faces texturizadas/fatias empilhadas e uma única luz de lampião coerente com
  as sombras (já embutidas nas texturas).
- **Parallax por toque**: arraste o dedo sobre a mesa e a câmera gira alguns graus
  (giro ±8°, inclinação ±5°) seguindo o dedo; ao soltar volta suavemente.
- Menu em fonte de máquina de escrever (botões de papel ≥ 48 dp): **NOVA CAMPANHA
  (1944)**, **CONTINUAR JOGO** (save local ou a partida pausada), **OPÇÕES** (som,
  vibração, gráficos) e **SAIR** (Capacitor `App.exitApp`; no navegador, tela de
  fim de transmissão).
- **Transição de briefing**: o sino da máquina de escrever toca, a câmera mergulha
  até OMAHA no papel (≈2 s), escurece e o campo de batalha do desembarque aparece.
  O ☰ no jogo pausa a partida e volta à mesa (a câmera se afasta do mapa).
- O jogo carrega em segundo plano enquanto o menu está aberto (status no canto);
  o engine do jogo fica parado no menu. Botão voltar do Android: abre o menu / sai.

### Capítulo 1 — Desembarque na Normandia

- **Costa**: mar com profundidade e bancos de areia, arrebentação animada,
  areia molhada, praia com **crateras**, ouriços checos, estacas com minas Teller,
  arame farpado, muro de contenção, dunas com capim, ninhos de MG42 em sacos de
  areia, trincheiras e casamata — tudo no mesmo sistema de cobertura (Pesada /
  Leve / Aberto), grade espacial, culling e camada de marcas no chão.
- **LCVPs (Higgins)** pré-renderizadas com sombra, rasto de espuma e **rampa que
  baixa** ao encalhar; os esquadrões desembarcam em fila pela rampa, vadeiam
  (mais lentos, com respingos) e correm até a linha de ouriços (cobertura leve);
  os barcos dão ré e voltam ao mar. Embarcados são intocáveis e não selecionáveis.
- Artilharia naval suprime a crista das dunas durante a chegada; tiros alemães
  levantam colunas d'água perto dos barcos. Objetivos: aguardar o desembarque →
  tomar a crista (MG42 + Grenadiers) → avançar até a saída da praia → capítulo 2
  (Carentan). Progresso salvo em `localStorage`. O M4 Sherman só pode ser pedido
  depois de garantida a praia (aparece na saída da praia).
- Áudio: motor diesel da LCVP, rampa (corrente, guincho e baque), coluna d'água,
  assobio dos projéteis e o mar quebrando (volume pela proximidade da câmera).

### Capítulo 2 — Carentan

- Mapa próprio (`map/carentan.js`): **estrada elevada** sobre os pântanos
  inundados, rio **Douve** (ponte destruída e remendada com pranchas) e o canal
  com a eclusa, cidade densa (≈44 casas em ruínas, praça, igreja, estação e
  ferrovia), choupos ao longo do dique e cercas vivas nas fazendas ao norte.
- Água: pântano raso (infantaria vadeia devagar, blindados não entram) e rio
  fundo (só pelas pontes) — tudo na mesma grade de cobertura/navegação.
- Objetivos por **setores**: Ponte do Douve → Eclusa do canal → Praça + Igreja →
  **contra-ataque blindado** (2 Panzer IV + infantaria): segure a Praça ou a
  Igreja por 90 s. A defesa alemã é a mesma IA da Escaramuça, em modo defensivo.

### Escaramuça

- Menu → **ESCARAMUÇA**: mapa (Vilarejo da Normandia · Carentan), lado (Aliados
  ou Eixo) e dificuldade (fácil · normal · difícil). Opções lembradas.
- **Setores** com mastro e bandeira: entre no círculo para capturar (só uma facção
  dentro; os dois lados = contestado; imobilizados não capturam). Cada setor dá
  +1,1 de mão de obra/s.
- **Pontos de vitória**: 300 para cada lado; quem tem mais setores drena os pontos
  do outro (dominação total drena em dobro). Zerou = derrota. Tela de resultado
  com **Revanche** e **Menu principal**.
- **IA** (`ai.js`): compra tropas equilibrando fuzileiros/MG/AT, responde a
  blindados com AT e tanque, pede apoio aéreo sobre aglomerações ou blindados e
  distribui as unidades entre os setores (defender ameaçados, tomar neutros) — com
  as mesmas chamadas do jogador (`command.request`, `orderMove`).

### Reforços e apoio aéreo

- Botão **Reforços** (topo à direita) mostra a **mão de obra** e abre a bandeja de
  cartas: Fuzileiros/Grenadiers, MG M1919/MG42, Bazuca/Panzerschreck, M4 Sherman/
  Panzer IV e o caça. Cada carta tem custo, **recarga** (máscara circular), tempo
  de chegada e o motivo quando indisponível (mão de obra, limite de tropas,
  bloqueada pelo capítulo). O reforço entra pela borda do mapa e marcha até o
  setor mais avançado; no desembarque, chega numa LCVP.
- **Apoio aéreo**: toque na carta do caça (P-47 Thunderbolt / Fw 190 F-8) e depois
  no mapa (arraste antes de soltar para ajustar a mira; o **corredor do rasante**,
  vindo da borda do seu lado, e o raio das bombas aparecem na tela). Dois
  aviões metralham (só inimigos) e soltam bombas (atingem todos, inclusive
  blindados — cuidado com as próprias tropas). Sombra projetada pela altitude,
  motor radial e metralhadoras sintetizados.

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
| Reforços → carta | pede o reforço (entra pela borda do mapa) |
| Reforços → caça → tocar/arrastar no mapa | alvo do ataque aéreo |
| Topo à direita | reforços, reiniciar, ☰ menu, som |
| Menu: arrastar o dedo na mesa | parallax da câmera da mesa de comando |

## Desempenho

- Terreno pintado uma vez em **chunks offscreen com 3 níveis de detalhe**; por
  quadro são só ~6–20 `drawImage`.
- A pintura roda num **Web Worker com OffscreenCanvas** (sem travar a thread
  principal ao aproximar a câmera); há fallback automático para a thread principal.
- Partículas em pool de capacidade fixa (sem alocações no loop), culling pela câmera.
- Infantaria: grade espacial uniforme (seleção, alvos, explosões, separação),
  A* com orçamento de nós por passo, partículas/traçantes/granadas/foguetes em
  pools, placas de HUD pré-renderizadas e redesenhadas só quando mudam.
- Menu: com a câmera parada, mesa + mapa + objetos são "assados" num único fundo
  e cada quadro é uma cópia 1:1 + fumaça (≈0,4 ms com CPU 4× mais lenta); o
  capacete (o objeto mais caro) usa um impostor offscreen durante o parallax.
- **Qualidade automática**: se o aparelho cair abaixo de ~51 FPS por alguns
  segundos, reduz resolução interna e densidade de efeitos. Toque no indicador
  de FPS para alternar Auto / Alta / Média / Baixa.

## Estrutura

```
www/
  index.html, css/style.css
  js/main.js            ponto de entrada: menu → carregamento em 2º plano → jogo, camadas
  js/main_menu.js       menu principal imersivo: HUD, parallax, opções, transição do briefing
  js/menu/desk3d.js     câmera em perspectiva e afim local para planos 3D em Canvas 2D
  js/menu/scene.js      montagem da mesa: ladrilhos, objetos, fumaça, fundo assado
  js/menu/art_table.js  tampo de carvalho, papéis, lápis, placas, sombras, luz
  js/menu/art_map.js    mapa de papel da Normandia (costa, praias, anotações)
  js/menu/art_props.js  capacete, cinzeiro, bússola, rádio, blocos, alfinetes, fumaça
  js/settings.js        opções salvas (som, vibração, gráficos) e vibrar()
  js/campaign.js        capítulos (Desembarque, Carentan), objetivos, bombardeio naval, save
  js/ai.js              comandante inimigo: compras, apoio aéreo, setores, ondas
  js/modes/sectors.js   setores de captura (mastros, bandeiras, anéis)
  js/modes/skirmish.js  Escaramuça: mapas, pontos de vitória, placar
  js/engine.js          loop de passo fixo, câmera, partículas, qualidade, utilidades
  js/map.js             chunks/LOD, worker, copas, cobertura, atmosfera
  js/map/generate.js    geração procedural do vilarejo e da costa (generateMap(seed, kind))
  js/map/carentan.js    mapa de Carentan: dique, rio, canal, pontes, pântanos, cidade
  js/map/water.js       máscara de água (seco / pântano raso / rio fundo)
  js/map/paint-water.js pintura de pântanos, rios, pontes, ferrovia e juncos
  js/map/coast.js       geometria da costa (linha d'água, dunas, faixas de desembarque)
  js/map/surf.js        arrebentação animada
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
  js/units/fx.js        traçantes, granadas, foguetes, projéteis de canhão, explosões, respingos
  js/units/landing.js   LCVP: aproximação, encalhe, rampa, desembarque, ré
  js/units/boat-sprites.js  arte procedural da LCVP (casco, rampa, espuma)
  js/units/tank.js      simulação dos tanques: direção, torre, tiro, rastros
  js/units/tank-sprites.js  arte procedural do Sherman e do Panzer IV (offscreen)
  js/units/tank-draw.js renderização dos tanques, anel de blindagem, HUD e avisos
  js/units/draw.js      renderização das unidades e HUD dos esquadrões
  js/units/command.js   mão de obra, cartas de reforço, recarga, chegada (jogador e IA)
  js/units/air.js       apoio aéreo: rasante, metralhadoras, bombas, sombras
  js/units/air-sprites.js  arte procedural do P-47 e do Fw 190 (offscreen)
  js/audio.js           áudio procedural (Web Audio API)
  js/ui.js              entrada touch, seleção, ordens, prévia de cobertura, minimapa
  js/ui/hud.js          cartões dos esquadrões e botões de ação (DOM)
  js/ui/callin.js       bandeja de reforços e apoio aéreo (DOM)
  js/ui/result.js       tela de vitória/derrota
```

## Rodar

Módulos ES precisam de um servidor HTTP (não abre via `file://`):

```bash
python3 -m http.server 8080 -d www
# abra http://localhost:8080 (no celular: http://IP-do-PC:8080)
```

No PC: roda do mouse = zoom, botão direito/meio = arrastar, botão esquerdo = toque.

### APK Android (GitHub Actions)

O workflow [`.github/workflows/android-apk.yml`](.github/workflows/android-apk.yml)
gera o APK a cada push (ou manualmente em **Actions → APK Android → Run workflow**):

1. instala o Capacitor 7 (`package.json`, `capacitor.config.json`, webDir `www`);
2. gera o projeto `android/` (não versionado), trava **paisagem**
   (`sensorLandscape`), liga tela cheia e define a versão;
3. compila `assembleDebug` e publica o arquivo **`LinhaDeFrente.apk`**:
   - na Release **`android-latest`** (aba *Releases* do repositório) — abra pelo
     celular, baixe e instale (permita "instalar apps desconhecidos");
   - e como artefato do workflow (aba *Actions*, 30 dias).

O APK é assinado com a chave de depuração (bom para testes/sideload). Para a
Play Store será preciso uma chave de release (keystore em *secrets* + `assembleRelease`).

### Gerar localmente (Android Studio)

```bash
npm install
npx cap add android      # uma vez
npx cap sync android     # após mudar www/
npx cap open android     # compila/instala pelo Android Studio
```

Em `android/app/src/main/AndroidManifest.xml`, na `<activity>` principal, adicione
`android:screenOrientation="sensorLandscape"` para travar em paisagem (o workflow
já faz isso).
