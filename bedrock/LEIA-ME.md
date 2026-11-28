# CBs WW2 Frontlines → Minecraft Bedrock

Port automático do mod **CBs WW2 Frontlines** (Forge 1.16.5, feito no MCreator por *ChewyBullets*,
licença AFL‑3.0) para um **Add-on de Bedrock** (`.mcaddon`).

## Como instalar

1. Baixe `CBs_WW2_Frontlines_Bedrock.mcaddon`.
2. **Celular/Windows/console:** abra o arquivo. O Minecraft importa os dois pacotes sozinho.
3. Crie um mundo novo (ou edite um que já existe) e, em **Pacotes de comportamento**, ative
   **CBs WW2 Frontlines (Bedrock) – Behavior**. O pacote de recursos é ativado junto.
4. Não precisa ligar nenhum experimento. O add-on precisa do Bedrock **1.21.90 ou mais novo**.

> No Bedrock não existem "plugins" como os do Java (Forge, Fabric, Geyser e afins). O que roda
> conteúdo novo no Bedrock são os add-ons: pacote de comportamento + pacote de recursos + scripts.
> O Geyser só deixa jogadores Bedrock entrarem num servidor Java. Ele **não** consegue mostrar
> mods Forge 1.16.5 para eles, então o caminho é este add-on.

## O que foi convertido

| Parte do mod | No Bedrock |
|---|---|
| 88 mobs (soldados aliados/do Eixo, tanques, caminhões, chefes, aldeões franceses…) | Entidades com os **modelos 3D originais** extraídos do código, texturas, sons e animação de andar e olhar |
| IA (quem ataca quem, tiro, corpo a corpo, fugir, nadar, vagar) | Comportamentos do Bedrock equivalentes, com as facções do mod (Aliados × Eixo × jogador) |
| Vida, velocidade, dano, armadura, imunidades, chefes com barra | Componentes equivalentes |
| 12 armas e granadas (Thompson, Tommy Gun, MP5, sniper, metralhadora, canhão de tanque, granadas, granada de fumaça, de paraquedista, de suprimentos) | Itens com script: botão direito atira, gasta durabilidade, toca o som da arma. Granadas explodem, e as especiais chamam paraquedistas ou suprimentos |
| 81 blocos (sacos de areia, arame farpado, bunkers, mesas de guerra, rádios, bandeiras, minas…) | Blocos com o modelo 3D original, rotação pela direção de colocação e colisão |
| Rádios | Chamam soldado, metralhador, sniper, paraquedistas, suprimentos ou artilharia |
| Minas e arame farpado | Minas explodem ao pisar; o arame deixa lento |
| Prisioneiros | Resgate ao clicar (dá os Planos de Guerra) |
| Blocos de QG | Constroem o QG ou o bunker do chefe |
| 121 estruturas (cidades francesas, Berlim, porta-aviões, trincheiras, bunkers, campos de batalha…) | Convertidas para `.mcstructure`, com os blocos Java trocados pelos do Bedrock |
| Geração de mundo (43 estruturas naturais) | Features e feature rules nos biomas parecidos (planícies, floresta, deserto, montanhas…) |
| "Fleas" (mobs invisíveis que montam encontros) | Quando um jogador chega perto, montam a cidade ou chamam o pelotão e somem |
| Mobs dentro das estruturas | Blocos marcadores invisíveis que fazem o mob nascer quando o jogador se aproxima |
| Mensagens de missão (ex.: chefe derrotado) | Mensagens no chat, sons e recompensas |
| Comida, bandagem, capacetes e mochilas, receitas | Itens, armaduras vestíveis e receitas |
| 60 sons | Todos importados |

## Desempenho (para não travar)

- Os scripts processam no máximo **2 encontros por segundo** e no máximo **16 mobs** por ação.
- As balas somem depois de 3 s; nada fica acumulado no mundo.
- As regras de spawn têm limite de densidade e as estruturas naturais são raras (0,3% por chunk,
  igual ao Java).
- Os mobs têm otimização de rede (`conditional_bandwidth_optimization`) e somem quando o jogador
  fica longe, igual aos monstros do Java.

## Limitações (coisas que não dá para converter automaticamente)

- **Telas (GUIs) do comandante e do sistema de missões/níveis:** o Java usa telas próprias que não
  existem no Bedrock. Os blocos estão no jogo, mas clicar neles não abre a tela.
- **Biomas próprios do mod** (França ocupada, Berlim, deserto do Norte da África…): add-ons do
  Bedrock não criam biomas novos. As estruturas e os mobs aparecem nos biomas vanilla mais
  parecidos.
- **Blocos de 2 blocos de altura** (bandeiras, rádio grande, portas da barraca, radar…): o Bedrock
  limita o tamanho do modelo de um bloco. Esses 19 blocos foram reduzidos (para 62–73%) para caber.
- **Armas na mão:** aparecem como ícone 2D, não como o modelo 3D do Java.
- **Dirigir veículos:** o jipe do jogador é montável e controlável. Os tanques são inimigos/aliados
  que andam e atiram sozinhos, como no Java.
- Outros procedimentos complexos do MCreator, que só mexem em variáveis e na interface, foram
  ignorados.

O arquivo `conversion_report.json` lista o que foi ajustado.

## Reconstruir a partir do `.jar`

O conversor fica em `../conversor` (Python 3 + Pillow + JDK para o `javap`):

```bash
unzip WW2_-_Frontlines.jar -d jar
javap -p -c -constants -cp jar $(cd jar && find net -name '*.class' | sed 's/\.class$//; s|/|.|g') > all.txt
# tabela de blocos Java→Bedrock: pacote npm minecraft-data (data/bedrock/1.21.80/blocksJ2B.json)
python3 conversor/build.py jar all.txt saida blocksJ2B.json
```

Créditos: mod original de **ChewyBullets** (CBs WW2), licença Academic Free License v3.0.
