# Porto Palmeira — protótipo 3D de mundo aberto

Uma pequena cidade costeira em 3D (estilo mundo aberto) feita com **Three.js**, rodando direto no navegador.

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

- **Pedreira e obras**: caminhões basculantes dirigidos por NPCs vão até a pedreira; o motorista desce e confere o pedido
  na prancheta (pedras, areia ou terra + destino); a escavadeira vai até o caminhão e carrega (a caçamba enche);
  o caminhão segue pelas ruas (respeitando semáforos e outros carros) até a OBRA CENTRO ou a OBRA ILHA, levanta a
  caçamba e despeja, formando um monte. Depois volta para buscar outro pedido. Dá para roubar um caminhão (E).
- **Lanchonete COROA BURGER** e **loja GALERIA PORTO** com interior: dinheiro (R$), cardápio, catálogo de marcas
  fictícias (VOLTA, ONDA, JAGUARA, URBANO 22, LAGO, TOPO); comprar e vestir camiseta, calça, tênis e boné (fica salvo)
- Rodas dos carros girando e esterçando; escavadeira com lança, braço e concha articulados; material caindo na caçamba
- **Menu** com a arte do jogo: Jogar, Configurações (qualidade, hora, sensibilidade, inverter câmera, FPS, minimapa),
  Personagens (prévia 3D animada), Créditos (todos os arquivos usados) e Sair (fecha o app no Android). Esc / ☰ / botão PS volta ao menu.
- **Casas de Miami por faixa de renda**, procedurais: popular (bloco e reboco anos 50, carport, grade e toldo nas janelas,
  ar de janela, alambrado), média (mediterrânea com telha cerâmica curva, entrada em arco, garagem), rica (Mediterranean
  Revival de Coral Gables: 2 andares, loggia em arcos, torre, sacada de ferro, muro, piscina) e mansão (tropical modern de
  Miami Beach: volumes brancos, laje com beiral profundo e balanço, vidro do piso ao teto, garagem para 3 carros, deck e piscina).
  Janelas com vidro de verdade e mobília dentro; **100 casas abertas** (25 de cada tipo perto do centro) com porta livre,
  paredes sólidas e luz interna; as outras não dão para entrar
- **Física com cannon-es** (Cannon.js, `vendor/cannon-es`): o carro do jogador é um veículo com suspensão e rodas
  (RaycastVehicle) — derrapa com o freio de mão, sobe no meio-fio, pode capotar (desvira sozinho) e volta à pista se cair no mar;
  chão em relevo gerado em volta do carro, prédios/muros/postes/palmeiras viram corpos sólidos por perto; carros do trânsito
  atingidos com força viram **destroços** que deslizam, giram e podem bater em outros (engavetamento); pedestres atropelados são
  arremessados, caem e depois se levantam e voltam para a calçada. `?arcade` na URL volta à direção antiga
- **Polícia**: delegacia (1º Distrito, a oeste do centro) com recepção e 3 celas com portão de grade; policiais a pé fardados
  (boné e distintivo) que sentem **fome e sede** e vão comer na Coroa Burger ou tomar água de coco no quiosque do calçadão;
  viaturas brancas com giroflex no trânsito; **bandidos** que assaltam pedestres e fogem; o policial persegue, algema, chama a
  viatura (que fura o sinal com a sirene), põe o preso no banco de trás, leva à delegacia e tranca na cela; **revistas** em
  pedestres (se achar arma, drogas ou objeto roubado, prende). Ícones no minimapa (policiais, viaturas, ladrão, delegacia "D")
- **Rostos** nos personagens (olhos, íris, sobrancelhas, nariz e boca pintados no shader), **dedos** que dobram (mão relaxada,
  fecha ao segurar) e objetos presos na palma (prancheta virada para os olhos, lanche, copo, carteira)
- **Árvores feitas no Blender** (`tools/blender_trees.py` com `bpy`): 3 espécies + arbusto, galhos com casca e copas de folhas
- **Rodoviária** com 2 ônibus intermunicipais (do pacote de veículos) com rotina: embarque → rodovia → cidade afastada → volta
- **Rodovia estilo interestadual** (3 faixas por sentido, mureta, guard-rail, pórticos com placas) até **Serra Azul** (norte, 2,6 km)
  e **Vale Dourado** (sul, 2,6 km)
- Água v2 (ondas Gerstner, reflexo, espuma na crista) e areia v2 (grãos, conchinhas, ondulações em relevo)
- Ilha maior: anel viário, quarteirões novos com torres e prédios em volta do distrito de Miami
- Ponte (causeway) até a ilha com o distrito de Miami e anel viário na ilha
- Subúrbios com casas estilo Miami: telhado de telha, garagem, entrada de carro, sebe, caixa de correio, piscinas
- Semáforos funcionando (o trânsito para no vermelho), toldos listrados, outdoors, avenidas com canteiro de palmeiras
- Mar com ondas, água rasa turquesa, espuma na arrebentação, areia molhada, barcos, bar de palha, capim nas dunas
- Centro com arranha-céus de vidro (reflexo do céu), bairros em tons pastel e subúrbios em volta
- Orla com hotéis art déco e letreiros neon, calçadão com palmeiras, praia com guarda-sóis, postos de salva-vidas e um píer
- Parque central com chafariz animado (partículas)
- Trânsito com IA (faz curvas, para para pedestres e outros carros), carros estacionados que você pode dirigir
- Pedestres (manequins) caminhando nas calçadas
- Ciclo de 3 horários: pôr do sol, dia e noite (janelas acesas, postes, neon, estrelas, luzes reais perto do jogador)
- Sombras dinâmicas, bloom, tone mapping ACES, correção de cor e vinheta, minimapa giratório

A cidade, as texturas e a vegetação são **gerados por código**. Modelos 3D em `assets/`:

- `man.glb` / `man_lo.glb` (versão leve dos NPCs) — personagem masculino (modelo fornecido pelo usuário, reduzido para 16 mil triângulos). Não tem esqueleto:
  `src/human.js` cria os ossos pelas proporções do corpo, calcula os pesos automaticamente e pinta camiseta/bermuda
  por região. É o jogador e os NPCs homens; as NPCs mulheres usam uma variante deformada com cabelo longo e vestido.
- `vehicles.glb` — 11 carros do pacote de 54 veículos fornecido pelo usuário (com interior e vidro transparente).
- `miami.glb` — “Miami City” por aaelick, Sketchfab, licença CC BY 4.0
  (https://sketchfab.com/3d-models/miami-city-30f86a072f3b4b229040a678e2538de7), usado como skyline numa ilha.

## Estrutura

```
index.html          HUD, tela inicial, controles de toque
src/main.js         renderer, céu/hora do dia, câmera, jogador, pedestres, minimapa, loop
src/city.js         gerador da cidade (ruas, prédios, praia, píer, parque, vegetação, postes)
src/vehicles.js     modelos de carro, trânsito e física arcade
src/human.js        personagem com esqueleto automático + roupas por região
src/assets.js       carregamento dos modelos .glb
src/works.js        pedreira, escavadeira, caminhões de obra, rotas na grade e despejo nas obras
tools/              scripts usados para converter os arquivos enviados (OBJ/USDZ → glb)
src/mannequin.js    animação procedural (andar/correr/pular) e o manequim antigo
src/textures.js     texturas procedurais (asfalto, fachadas, areia, água, palmeiras…)
src/geometry.js     utilitários (caixas com UV em metros, batching, instancing)
src/input.js        teclado, mouse, joystick virtual
vendor/three/       Three.js r170 (licença MIT)
```

Parâmetros de URL úteis para teste: `?t=0|1|2` (hora inicial), `?q=low` (qualidade baixa), `?play` (pula a tela inicial).

## APK (Android)

`android/` é um projeto Android (Gradle, Java) com uma tela WebView que roda o jogo a partir dos arquivos do próprio APK.
O workflow `.github/workflows/apk.yml` compila o APK no GitHub Actions a cada push e publica em **Releases**
(arquivo `porto-palmeira.apk`, assinado com chave de debug — dá para instalar direto no celular).
Também dá para abrir a pasta `android/` no Android Studio (copie o jogo para `android/app/src/main/assets/www/` antes).
