# Campanha WW2 — Add-on para Minecraft Bedrock (celular, Windows, console)

Uma história da 2ª Guerra Mundial dentro do Minecraft. Você escolhe entre **Estados Unidos**,
**Reino Unido** ou **Alemanha**, sai da sua cidade natal, se despede da família, viaja de trem até
o quartel e enfrenta **19 missões**.

## Instalar

1. Baixe o arquivo **`Campanha_WW2.mcaddon`**.
2. No celular, toque no arquivo e escolha abrir com o **Minecraft**. Ele importa os dois pacotes sozinho.
3. Crie um mundo novo:
   - **Tipo de mundo: PLANO (Flat)** — recomendado. As cidades e os campos de batalha ficam direto no chão.
     Em mundos normais, eles usam a altura do chão onde você estava ao escolher a facção.
   - **Complementos:** ative *Campanha WW2 - Comportamento* (o de recursos é ativado junto).
   - Versão do Minecraft: **1.21.90 ou mais nova**.
4. Entre no mundo. Você recebe o **Diário de Guerra**, que fica preso no inventário e não cai quando você morre.

## Atualizar para uma versão nova

1. Toque no novo `Campanha_WW2.mcaddon` para importar (a versão nova substitui a antiga).
2. O jeito mais garantido é **criar um mundo novo** com o complemento ativado.
   Para usar o mesmo mundo: Editar mundo → Complementos → desative e ative de novo a *Campanha WW2*.

### Novidades da versão 1.0.2
- As construções (cidade, acampamento e campos de batalha) agora ficam **sempre no chão**: no mundo plano, exatamente na grama.
- Se o seu mundo já estava com o acampamento no céu, ao entrar no mundo ele é **apagado do céu e reconstruído no chão** automaticamente, e você é levado até lá.

### Novidades da versão 1.0.1
- Depois que o trem parte da estação, a tela escurece e você aparece **direto no acampamento** (sem a viagem longa, que podia cair).
- Proteção contra queda ao chegar no acampamento e ao entrar nas missões.
- Rede de segurança: se você cair de uma cidade ou campo de batalha, volta para um lugar seguro.

## Como funciona a história

1. **Diário de Guerra → História** abre a escolha de facção. Cada país tem sua cidade:
   - 🇺🇸 **Maple Falls, Ohio:** casas de madeira coloridas com varanda, cercas brancas, igreja com torre pontuda e caixa-d'água.
   - 🇬🇧 **Little Ashford, Kent:** casas geminadas de tijolo, telhados de ardósia, igreja de pedra, pub e cabine telefônica vermelha.
   - 🇩🇪 **Lindenbach, Baviera:** casas enxaimel, telhados vermelhos inclinados, praça com chafariz e torre de cobre verde.
2. Você aparece em frente à sua casa, com a mãe, o pai e a irmã.
3. Um **oficial** chega pela rua (com câmera de cinema), lê a convocação e entrega a **carta**.
4. **Despedida triste** da família, com chuva começando a cair.
5. Na estação, você embarca no **trem de blocos** com outros recrutas sentados no vagão. O trem parte, a tela escurece e você chega ao quartel semanas depois.
6. No **quartel**, vá até a barraca do intendente para receber o **uniforme 3D** (capacete, túnica com equipamento, calça e botas) e o **fuzil 3D** com mira e coronha completa.
7. Abra o Diário para começar as missões.

## As 19 missões

Cada país tem sua própria campanha histórica, com:
- **Emboscadas** na floresta, nas sebes da Normandia e na neve;
- **Salto de paraquedas**, às vezes à noite: o paraquedas abre sozinho;
- **Invasão anfíbia**: você começa numa lancha de desembarque e a rampa abaixa sob fogo;
- **Missões de tanque**: você comanda um Sherman (EUA e Reino Unido) ou um Tiger (Alemanha);
- **Combate na cidade em ruínas**, defesa de trincheira, a ponte, o deserto e o inverno.

Depois de cada missão você recebe uma **carta para casa**. Na última, a guerra acaba e você volta para a família.

## Controles

| Ação | Celular | PC |
|---|---|---|
| Abrir o Diário / atirar | toque e segure com o item na mão | botão direito |
| Mirar (aproxima a visão) | agachar com a arma | Shift |
| Granada | toque e segure | botão direito |
| Dirigir o tanque | joystick (o tanque segue a câmera) | WASD |
| Atirar com o canhão | item "Disparar o canhão" | botão direito |

## Limitações (versão 1)

Este add-on foi gerado e verificado fora do jogo: os scripts passaram pela checagem da API oficial e
todas as referências entre arquivos foram validadas. Mas ele **ainda não foi testado dentro do Minecraft**.
O que mais provavelmente precisa de ajuste fino:

- **Posição dos fuzis em primeira pessoa.** Os números estão em `RP/animations/ww2_armas.animation.json`.
- **Equilíbrio das missões.** Quantidade de inimigos e dano estão em `BP/scripts/dados.js` e nos arquivos de `BP/entities`.

Se algo der errado, mande uma foto ou o texto do erro (Configurações → Criador → Registro de conteúdo).

## Para quem quer editar

| Arquivo | O que tem |
|---|---|
| `BP/scripts/dados.js` | textos da história, falas e as 19 missões de cada país |
| `BP/scripts/historia.js` | diário, escolha de facção, cidade, despedida, trem e quartel |
| `BP/scripts/missoes.js` | ondas de inimigos, objetivos, vitória e derrota |
| `BP/scripts/armas.js` | tiros, recarga, mira, canhão e explosões |
| `ferramentas/construcoes.py` | arquitetura das cidades e dos campos de batalha |
| `ferramentas/gerar_addon.py` | gera modelos, texturas, ícones, entidades e itens |

Depois de mudar os arquivos Python, rode `python3 ferramentas/gerar_addon.py` e
`python3 ferramentas/empacotar.py` para gerar um novo `.mcaddon`.
