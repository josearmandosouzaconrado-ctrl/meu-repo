# Modelos Blockbench: 2ª Guerra Mundial

| Arquivo | O que é |
|---|---|
| `rifle_lee_enfield.bbmodel` | Rifle **Lee-Enfield No.4 Mk I**, o fuzil padrão britânico de 1941 a 1945 |
| `soldado_britanico.bbmodel` | **Soldado britânico de 1944** segurando o rifle em posição de "ordem armas" |
| `fuzil_kar98k.bbmodel` | Fuzil alemão **Mauser Karabiner 98k** |
| `soldado_alemao.bbmodel` | **Soldado alemão de 1943/44** com o Kar98k |
| `tanque_tiger.bbmodel` | Tanque pesado **Tiger I** (155 cubos; torre e canhão móveis) |
| `*.png` | Texturas (já vêm embutidas nos `.bbmodel`, estes são cópias) |
| `previas/` | Imagens de como os modelos ficam |

![Soldado britânico](previas/soldado_3_vistas.png)
![Rifle](previas/rifle_lado.png)
![Soldado alemão](previas/alemao_3_vistas.png)
![Tiger I](previas/tiger_frente.png)
![Tiger I de lado e de trás](previas/tiger_lado_tras.png)

## Detalhes dos modelos alemães

**Soldado alemão:**
- capacete **Stahlhelm** com abas e protetor de nuca;
- túnica **feldgrau** com 4 bolsos, botões, divisas no colarinho e dragonas com vivo branco de infantaria;
- suspensórios em Y, cinto e cartucheiras de couro preto;
- nas costas: bornal, cantil, marmita e estojo da máscara de gás;
- pá e baioneta no quadril e botas de cano alto.

**Fuzil Kar98k:**
- coronha inteiriça com queda;
- capuz da mira, ponteira com ressalto de baioneta e vareta de limpeza;
- ferrolho com a haste dobrada para baixo;
- bandoleira de couro no lado esquerdo.

**Tiger I:**
- camuflagem de três cores (amarelo-escuro, verde-oliva e marrom-avermelhado) com lama na parte de baixo;
- revestimento **Zimmerit**, cruz nas laterais do casco e número **213** na torre;
- rodas intercaladas, roda motriz dentada e esteiras largas;
- canhão 8,8 cm com freio de boca duplo, metralhadora MG34 na frente, visor do motorista e farol;
- deck do motor com grades, escapamentos com protetor e ferramentas;
- cúpula do comandante, caixa traseira e lança-fumaças.

No Tiger, o grupo **`torre`** gira em torno do anel da torre e o grupo **`canhao`** sobe e desce.
Gire esses grupos no Blockbench para fazer poses ou animações.

## Detalhes

**Rifle Lee-Enfield No.4 Mk I** (31 cubos):
- coronha e guarda-mão de madeira com veios;
- caixa da culatra, cano e protetores da mira dianteira;
- alça de mira traseira com abertura;
- ferrolho polido com bola;
- carregador destacável, guarda-mato e gatilho;
- braçadeiras, chapa da coronha e zarelhos;
- bandoleira de lona.

**Soldado** (66 cubos):
- capacete **Brodie Mk II** com rede de camuflagem e jugular de couro;
- túnica e calça **Battledress** de lã cáqui, com bolsos, colarinho e emblemas no ombro (faixa vermelha de infantaria e sinal da divisão);
- equipamento **37 Pattern**: cinto com fivela de latão, duas bolsas de munição no peito, suspensórios, mochila pequena, cantil e baioneta na bainha;
- polainas de lona, botas pretas e bolso de mapa na perna.

## Como abrir

1. Abra o Blockbench: o programa no PC ou a versão web em **web.blockbench.net**, que funciona no celular.
2. **Arquivo → Abrir modelo** e escolha o `.bbmodel`.

Os modelos estão no formato **Bedrock Model**. Os ossos (`head`, `body`, `rightArm`,
`leftArm`, `rightLeg`, `leftLeg`) seguem o padrão do humanoide do Minecraft, então
animações de jogador e de zumbi funcionam no soldado.

- **Minecraft Bedrock (addon):** Arquivo → Exportar → *Export Bedrock Geometry* (`.geo.json`) e use o PNG como textura.
- **Minecraft Java (mod Forge/Fabric):** Arquivo → Converter projeto → *Modded Entity*.
- **Rifle como item do Java:** Converter projeto → *Java Block/Item*. O Java só aceita rotações em passos de 22,5°, então a coronha e a bandoleira podem precisar de um pequeno ajuste.

## Editar

Tudo é gerado por `ferramentas/gerar_modelos.py` (britânicos) e `ferramentas/gerar_alemao_tiger.py` (alemães) (requer Python, numpy e pillow).
Mude medidas, cores (`PALETA`) ou detalhes e rode `python3 ferramentas/gerar_modelos.py`.
Também dá para editar direto no Blockbench, normalmente.
