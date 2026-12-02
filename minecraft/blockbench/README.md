# Modelos Blockbench: Exército Britânico (2ª Guerra Mundial)

| Arquivo | O que é |
|---|---|
| `rifle_lee_enfield.bbmodel` | Rifle **Lee-Enfield No.4 Mk I**, o fuzil padrão britânico de 1941 a 1945 |
| `soldado_britanico.bbmodel` | **Soldado britânico de 1944** segurando o rifle em posição de "ordem armas" |
| `*.png` | Texturas (já vêm embutidas nos `.bbmodel`, estes são cópias) |
| `previas/` | Imagens de como os modelos ficam |

![Soldado](previas/soldado_3_vistas.png)
![Rifle](previas/rifle_lado.png)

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

Tudo é gerado por `ferramentas/gerar_modelos.py` (requer Python, numpy e pillow).
Mude medidas, cores (`PALETA`) ou detalhes e rode `python3 ferramentas/gerar_modelos.py`.
Também dá para editar direto no Blockbench, normalmente.
