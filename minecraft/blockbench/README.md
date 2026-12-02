# Modelos Blockbench: 2ª Guerra Mundial

![Coleção completa](previas/colecao_ww2.png)

| Arquivo | O que é |
|---|---|
| **`colecao_ww2.bbmodel`** | **TUDO em uma cena só**: os 2 tanques, os 3 soldados e os 3 fuzis (654 cubos) |
| `soldado_britanico.bbmodel` | Soldado britânico de 1944 com Lee-Enfield |
| `rifle_lee_enfield.bbmodel` | Rifle britânico **Lee-Enfield No.4 Mk I** |
| `soldado_alemao.bbmodel` | Soldado alemão de 1943/44 com Kar98k |
| `fuzil_kar98k.bbmodel` | Fuzil alemão **Mauser Karabiner 98k** |
| `tanque_tiger.bbmodel` | Tanque pesado alemão **Tiger I** (155 cubos) |
| `soldado_americano.bbmodel` | Soldado americano de 1944 com M1 Garand |
| `fuzil_m1_garand.bbmodel` | Fuzil semiautomático americano **M1 Garand** |
| `tanque_sherman.bbmodel` | Tanque médio americano **M4A3 Sherman** (200 cubos) |
| `*.png` | Texturas (já vêm embutidas nos `.bbmodel`, estes são cópias) |
| `previas/` | Imagens de como os modelos ficam |

Na coleção, os modelos ficam separados por país (`alemanha`, `reino_unido`, `eua`). Cada
modelo é um grupo próprio, então dá para esconder, mover ou apagar só o que quiser.

## 🇬🇧 Reino Unido

![Soldado britânico](previas/soldado_3_vistas.png)

**Soldado** (66 cubos):
- capacete **Brodie Mk II** com rede de camuflagem e jugular de couro;
- túnica e calça **Battledress** de lã cáqui, com bolsos, colarinho e emblemas no ombro;
- equipamento **37 Pattern**: cinto com fivela de latão, bolsas de munição no peito, suspensórios, mochila, cantil e baioneta;
- polainas de lona, botas pretas e bolso de mapa na perna.

**Lee-Enfield No.4 Mk I:**
- madeira com veios;
- mira traseira com abertura e ferrolho polido com bola;
- carregador destacável;
- bandoleira de lona.

## 🇩🇪 Alemanha

![Soldado alemão](previas/alemao_3_vistas.png)
![Tiger I](previas/tiger_frente.png)

**Soldado:**
- capacete **Stahlhelm**;
- túnica **feldgrau** com 4 bolsos, divisas no colarinho e dragonas;
- suspensórios em Y e cartucheiras de couro preto;
- nas costas: bornal, cantil, marmita e estojo da máscara de gás;
- pá, baioneta e botas de cano alto.

**Kar98k:**
- coronha inteiriça;
- capuz da mira e vareta de limpeza;
- ferrolho dobrado para baixo;
- bandoleira de couro.

**Tiger I:**
- camuflagem de três cores, **Zimmerit**, cruz no casco e número **213** na torre;
- rodas intercaladas e roda motriz dentada;
- canhão 8,8 cm com freio de boca, MG34 na frente e escapamentos com protetor;
- cúpula do comandante e caixa traseira na torre.

## 🇺🇸 Estados Unidos

![Soldado americano](previas/americano_3_vistas.png)
![Sherman](previas/sherman_frente_lado.png)

**Soldado:**
- capacete **M1** com a jugular solta;
- jaqueta **M1941** e calça de lã verde-oliva;
- cinto de cartucheira **M1923**, suspensórios, granada e estojo de primeiros socorros;
- mochila **M1928** com pá em T, baioneta e cantil;
- perneiras de lona, botas marrons e emblema da 29ª Divisão (azul e cinza) no ombro.

**M1 Garand:**
- cilindro de gás com mira dianteira;
- haste e alavanca de operação do lado direito;
- abertura do clipe e mira traseira com botões;
- bandoleira de lona.

**Sherman M4A3:**
- glacis inclinado com metralhadora .30 e faróis com protetor;
- suspensão **VVSS** com 3 truques por lado, rodas duplas e roletes de retorno;
- esteiras de borracha com desenho em V;
- torre fundida arredondada com canhão de 75 mm e metralhadora **.50** no teto;
- estrela branca nas laterais e no deck do motor.

Nos dois tanques, o grupo **`torre`** gira e o grupo **`canhao`** sobe e desce.

## Como abrir

1. Abra o Blockbench: o programa no PC ou a versão web em **web.blockbench.net**, que funciona no celular.
2. **Arquivo → Abrir modelo** e escolha o `.bbmodel`.

A coleção é grande (2,6 MB, textura 2048×1024). No celular ela pode demorar alguns segundos para abrir.

Os modelos estão no formato **Bedrock Model**. Os soldados usam os ossos padrão do humanoide
do Minecraft (`head`, `body`, `rightArm`, `leftArm`, `rightLeg`, `leftLeg`), então animações de
jogador e de zumbi funcionam neles.

- **Minecraft Bedrock (addon):** Arquivo → Exportar → *Export Bedrock Geometry* (`.geo.json`) e use o PNG como textura.
- **Minecraft Java (mod Forge/Fabric):** Arquivo → Converter projeto → *Modded Entity*.

## Editar

Os modelos são gerados por scripts em `ferramentas/` (requerem Python, numpy e pillow):

| Script | Gera |
|---|---|
| `gerar_modelos.py` | britânicos (e é a base dos outros) |
| `gerar_alemao_tiger.py` | alemães e Tiger I |
| `gerar_americano_sherman.py` | americanos e Sherman |
| `gerar_colecao.py` | a coleção com tudo |

Também dá para editar tudo direto no Blockbench, normalmente.
