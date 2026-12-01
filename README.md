# Porto Palmeira — protótipo 3D de mundo aberto

Uma pequena cidade costeira em 3D (estilo mundo aberto) feita com **Three.js**, rodando direto no navegador,
com um **boneco de teste branco** (manequim articulado) para explorar a cidade.

## Como rodar

Precisa de um servidor local (módulos ES não abrem via `file://`):

```bash
npx http-server -p 8080 .
# ou: python3 -m http.server 8080
```

Abra http://localhost:8080 e clique para jogar. Three.js está incluído em `vendor/` — funciona offline.

## Controles

| Ação | Teclado / mouse | Celular |
|---|---|---|
| Andar | W A S D / setas | joystick esquerdo |
| Correr | Shift | botão CORRER (ou joystick no máximo) |
| Pular / freio de mão | Espaço | PULAR |
| Câmera | mouse (clique para travar) / roda = zoom | arrastar o lado direito |
| Entrar/sair do carro | E | CARRO |
| Hora do dia (pôr do sol · dia · noite) | T | HORA |
| Qualidade gráfica | Q | — |
| Ajuda | H | — |

## O que tem na cidade

- Centro com arranha-céus de vidro (reflexo do céu), bairros em tons pastel e subúrbios em volta
- Orla com hotéis art déco e letreiros neon, calçadão com palmeiras, praia com guarda-sóis, postos de salva-vidas e um píer
- Parque central com chafariz animado (partículas)
- Trânsito com IA (faz curvas, para para pedestres e outros carros), carros estacionados que você pode dirigir
- Pedestres (manequins) caminhando nas calçadas
- Ciclo de 3 horários: pôr do sol, dia e noite (janelas acesas, postes, neon, estrelas, luzes reais perto do jogador)
- Sombras dinâmicas, bloom, tone mapping ACES, correção de cor e vinheta, minimapa giratório

Todas as texturas e modelos são **gerados por código** (sem arquivos de imagem/3D externos).

## Estrutura

```
index.html          HUD, tela inicial, controles de toque
src/main.js         renderer, céu/hora do dia, câmera, jogador, pedestres, minimapa, loop
src/city.js         gerador da cidade (ruas, prédios, praia, píer, parque, vegetação, postes)
src/vehicles.js     modelos de carro, trânsito e física arcade
src/mannequin.js    boneco de teste (malha com esqueleto) + animação procedural
src/textures.js     texturas procedurais (asfalto, fachadas, areia, água, palmeiras…)
src/geometry.js     utilitários (caixas com UV em metros, batching, instancing)
src/input.js        teclado, mouse, joystick virtual
vendor/three/       Three.js r170 (licença MIT)
```

Parâmetros de URL úteis para teste: `?t=0|1|2` (hora inicial), `?q=low` (qualidade baixa), `?play` (pula a tela inicial).
