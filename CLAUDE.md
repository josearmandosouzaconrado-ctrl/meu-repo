# CLAUDE.md — Diretrizes Obrigatórias do Projeto

Este arquivo define regras **obrigatórias** para todo o desenvolvimento deste projeto (jogo de estratégia em tempo real com tema militar). Qualquer código novo ou alterado deve respeitar todas as seções abaixo. Em caso de conflito entre uma solicitação pontual e estas diretrizes, sinalize o conflito antes de prosseguir.

---

## 1. Plataforma Alvo e Desempenho

- **Plataforma:** Android Mobile, via **Capacitor (WebView)** ou **HTML5 Canvas puro**.
- **Dispositivo de referência:** **Redmi 13C** — SoC MediaTek Helio G85 (GPU Mali-G52 MC2), 4 GB–8 GB de RAM.
- **Meta de desempenho:** **60 FPS estáveis** nesse hardware. Todo recurso novo deve ser pensado para não derrubar essa taxa.
- **Orientação:** **somente paisagem (landscape)**. Travar a orientação no Capacitor (`android:screenOrientation="sensorLandscape"`) e tratar o caso de retrato no navegador (aviso para girar o aparelho).

### Regras de desempenho
- Loop principal com `requestAnimationFrame` e **passo fixo de simulação** (ex.: 1/60 s) desacoplado da renderização; usar `deltaTime` limitado para evitar saltos.
- **Zero alocações no loop quente:** reutilizar objetos via *object pools* (projéteis, partículas, efeitos, marcas no chão).
- **Pré-renderizar em canvas offscreen** tudo que é estático ou pouco mutável (terreno, camuflagem, sprites gerados proceduralmente) e apenas fazer `drawImage` por frame.
- Marcas persistentes (esteiras de tanque, crateras, trincheiras) devem ser "carimbadas" numa camada offscreen do chão, nunca redesenhadas objeto por objeto a cada frame.
- **Culling** por viewport da câmera: não desenhar nem animar o que está fora da tela.
- Particionamento espacial (grid uniforme ou quadtree) para seleção, colisão e busca de alvos — nunca O(n²) sobre todas as unidades.
- Respeitar `devicePixelRatio`, mas limitar a resolução interna (ex.: máx. 2x) se necessário para manter 60 FPS.
- Evitar `shadowBlur`, `filter` de canvas e gradientes recriados por frame; cachear gradientes e padrões.
- Usar `{ alpha: false }` no contexto do canvas principal quando possível.
- Pathfinding (A* ou flow field) com orçamento por frame e/ou em Web Worker; nunca bloquear a thread principal.
- Medir: manter um contador de FPS/tempo de frame em modo debug.

---

## 2. Controles 100% Touch

Não depender de mouse nem teclado. Usar **Pointer Events** (`pointerdown/move/up/cancel`) ou Touch Events com `touch-action: none` no canvas, e `{ passive: false }` onde for preciso impedir o comportamento padrão.

- **Caixa de seleção (selection box):** arrastar com **1 dedo** desenha um retângulo de seleção visível (borda + preenchimento semitransparente) e seleciona as unidades aliadas dentro dele ao soltar.
  - Usar um limiar de movimento (ex.: ~10 px) para distinguir **toque** de **arrasto**.
- **Toque simples:**
  - Em unidade aliada → seleciona a unidade.
  - No chão com unidades selecionadas → **ordem de mover**.
  - Em inimigo com unidades selecionadas → **ordem de atacar**.
  - Toda ordem exibe um **indicador visual animado** no ponto de destino (ex.: anel/marcadores que se contraem e desaparecem; cor distinta para mover vs. atacar).
- **Zoom da câmera:**
  - **Pinça (pinch) com 2 dedos** para zoom in/out, centralizado no ponto médio entre os dedos.
  - **Botões laterais** de zoom (+ / −) na UI como alternativa.
  - Limitar níveis mínimo e máximo de zoom.
- **Pan da câmera:** arrastar com 2 dedos (junto à pinça) e/ou nas bordas da tela; nunca conflitar com a caixa de seleção de 1 dedo.
- Alvos de toque com **no mínimo ~48 dp**; respeitar *safe areas* (entalhes/câmera).
- Dar *feedback* imediato a cada toque (visual + sonoro; vibração via `navigator.vibrate`/Capacitor Haptics opcional).

---

## 3. Visual e Gráficos

- **PROIBIDO** representar unidades, prédios ou objetos como **quadrados ou círculos vazios / formas primitivas genéricas**. Placeholders desse tipo não devem ser commitados.
- Usar **spritesheets detalhados** ou **renderização procedural em alta definição**, gerada uma vez em canvas offscreen e reutilizada.
- Elementos visuais obrigatórios:
  - **Camuflagem** em veículos e uniformes (padrões procedurais com ruído/manchas).
  - **Sombras projetadas** de unidades, veículos, árvores e construções, coerentes com uma direção de luz única.
  - **Marcas de esteira de tanque** deixadas no terreno, desvanecendo lentamente.
  - **Trincheiras** desenhadas no terreno com profundidade (bordas, sacos de areia, sombreamento interno).
  - **Crateras de explosão** persistentes após impactos de morteiro/artilharia.
- Efeitos: clarões de disparo (*muzzle flash*), fumaça, poeira, estilhaços e partículas, todos com *pooling*.
- Unidades devem rotacionar de acordo com a direção (corpo e, para tanques, torre independente).
- Manter uma paleta coerente e legível em tela pequena; aliados e inimigos devem ser distinguíveis de relance.

---

## 4. Áudio Procedural

- Gerar os sons com **Web Audio API** (osciladores, buffers de ruído, filtros, envelopes). **Não depender de arquivos MP3/OGG pesados.**
- Sons obrigatórios:
  - **Tiro de rifle** — estalo transitório + cauda de ruído filtrado.
  - **Rajada de metralhadora MG42** — disparos muito rápidos (~1200 tiros/min) com leve variação de timbre e volume.
  - **Explosão de morteiro** — assobio de chegada opcional, impacto grave com ruído passa-baixa e reverberação.
  - **Confirmação de ordem** — bipes de rádio e/ou "vozes" sintetizadas curtas (ex.: formantes) para seleção e ordens.
- Pré-gerar buffers de ruído reutilizáveis; não criar buffers grandes a cada disparo.
- Limitar o número de vozes simultâneas (*voice limiting*) e aplicar atenuação por distância/zoom da câmera e *panning* estéreo pela posição na tela.
- Usar um `DynamicsCompressorNode` no master para evitar clipping.
- Desbloquear o `AudioContext` no primeiro toque do usuário (exigência dos navegadores móveis) e suspendê-lo quando o app for para segundo plano.

---

## 5. Arquitetura Modular

O código **deve** ser separado em módulos distintos. **Nunca** concentrar tudo em um único arquivo gigante.

| Arquivo     | Responsabilidade |
|-------------|------------------|
| `engine.js` | Loop principal, passo fixo, câmera (pan/zoom), canvas/contexto, gerenciamento de camadas, pools, utilitários matemáticos. |
| `units.js`  | Definições e comportamento das unidades (infantaria, MG42, morteiro, tanques), estados, combate, projéteis, renderização das unidades. |
| `map.js`    | Terreno, geração procedural, camada do chão (esteiras, crateras, trincheiras), obstáculos, grid de navegação e pathfinding. |
| `ai.js`     | IA inimiga: decisões táticas, seleção de alvos, comportamento de esquadrões. |
| `ui.js`     | Entrada touch (seleção, ordens, pinça), HUD, botões laterais de zoom, indicadores de ordem, minimapa. |
| `audio.js`  | Síntese procedural com Web Audio API, mixer, limitação de vozes, espacialização. |

### Regras de arquitetura
- Usar **ES Modules** (`import`/`export`); sem variáveis globais soltas.
- Comunicação entre módulos por interfaces claras ou um barramento de eventos simples — `ai.js` emite ordens da mesma forma que o jogador via `ui.js`.
- Separar **simulação** (estado do jogo) de **renderização**.
- Se um módulo crescer demais, dividi-lo em submódulos (ex.: `units/tank.js`, `units/infantry.js`) mantendo o arquivo principal como ponto de entrada.
- Arquivo de entrada `index.html` mínimo, carregando `main.js` (ou equivalente) que inicializa os módulos.

---

## Checklist antes de cada commit

- [ ] Roda a 60 FPS no perfil de desempenho alvo (simular CPU lenta no DevTools com 4x throttling como aproximação).
- [ ] Funciona em modo paisagem e com toque apenas.
- [ ] Nenhum quadrado/círculo vazio usado como representação de unidade ou objeto.
- [ ] Nenhum arquivo de áudio pesado adicionado; sons via Web Audio API.
- [ ] Código no módulo correto; nenhum arquivo monolítico.
