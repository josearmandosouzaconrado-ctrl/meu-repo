# Linha de Frente — RTS tático mobile

Jogo de estratégia em tempo real para **Android (paisagem)**, em HTML5 Canvas puro,
pensado para rodar a 60 FPS no Redmi 13C (Helio G85). Diretrizes obrigatórias em
[`CLAUDE.md`](CLAUDE.md).

## Estado atual

Motor de câmera tática + mapa de batalha (vilarejo europeu destruído):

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

## Desempenho

- Terreno pintado uma vez em **chunks offscreen com 3 níveis de detalhe**; por
  quadro são só ~6–20 `drawImage`.
- A pintura roda num **Web Worker com OffscreenCanvas** (sem travar a thread
  principal ao aproximar a câmera); há fallback automático para a thread principal.
- Partículas em pool de capacidade fixa (sem alocações no loop), culling pela câmera.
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
  js/ui.js              entrada touch, prévia de cobertura, HUD, minimapa
```

Próximas etapas previstas no `CLAUDE.md`: `units.js`, `ai.js`, `audio.js`.

## Rodar

Módulos ES precisam de um servidor HTTP (não abre via `file://`):

```bash
python3 -m http.server 8080 -d www
# abra http://localhost:8080 (no celular: http://IP-do-PC:8080)
```

No PC: roda do mouse = zoom, botão direito/meio = arrastar, botão esquerdo = prévia de cobertura.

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
