# Custom NPCs → Minecraft Bedrock

Recriação do **Custom NPCs** (Noppes, Forge 1.16.5) como **Add-on de Bedrock**. Ela usa as skins,
as vozes e as construções do mod original, e inclui as **listas de nomes de soldados** do mod
*Wolff's NPC Vehicles & Soldiers*.

## Instalar

1. Abra `CustomNPCs_Bedrock.mcaddon` (celular, Windows ou console).
2. No mundo, ative o pacote de comportamento **Custom NPCs (Bedrock) – Behavior**.
3. Precisa do Bedrock **1.21.90+**. Nenhum experimento é necessário.
4. Pode ser usado junto com o add-on **CBs WW2 Frontlines**.

## Itens

| Item | O que faz |
|---|---|
| **Varinha de NPC** (enxada de ferro) | Clique num bloco: cria um NPC. Clique num NPC: abre o editor. |
| **Clonador de NPC** (machado de ferro) | Clique num NPC: salva como modelo. Clique no ar: lista os modelos para gerar cópias. |
| **Pedra da Alma** (vazia/cheia) | Guarda um NPC dentro da pedra e solta ele em outro lugar. No modo sobrevivência só funciona com os seus seguidores. |
| **Construtor de NPC** | Constrói uma das 28 construções do mod (taverna, igreja, torre de guarda, farol, moinho, navio…), com rotação. |
| **Teleportador** (pena) | Salva pontos e teleporta até eles. |
| **Roupas** (89 peças) | Soldado, infantaria, oficial, comissário, tático, ninja, mago, assassino, smoking, coroas… O jogador pode vestir, e o NPC também (ele copia o que você veste). |

Só dá para editar NPCs no **modo criativo** ou com a tag: `/tag @s add npc_editor`.

## Editor (Varinha → clicar no NPC)

- **Aparência:** nome, 310 skins em 20 categorias (humanos, anões, elfos, orcs, monstros,
  furries, nagas, aldeões, esqueletos, endermen, golens), tamanho de 25% a 400% e mostrar ou
  esconder o nome.
- **Atributos:** vida (20 a 1000), dano, velocidade e invencibilidade.
- **Comportamento:**
  - Movimento: fica parado, anda pela área ou segue o dono.
  - Facção: amigável/guarda, neutro, pacífico, hostil ou um de 4 **times**. Os times lutam entre si,
    então dá para montar exércitos.
  - Ataque: corpo a corpo, arco, arma de fogo, arma pesada, magia ou bolas de neve.
  - Voz: 9 vozes do mod (homem, mulher e garota × heroico, malvado e aldeão). Tocam ao falar, ao
    atacar, ao levar dano e ao morrer.
- **Função:**
  - Seguidor/mercenário: você escolhe o preço para contratar. Depois dá para dar as ordens "me
    siga", "espere aqui" e "dispensar".
  - Comerciante: lista de trocas. Você monta com a hotbar ou digitando os itens.
  - Transportador: lista de destinos para onde ele teleporta o jogador.
- **Diálogo:** a fala do NPC e até 3 opções. Cada opção tem uma resposta e pode rodar um comando
  (ex.: `give @p bread 3`).
- **Equipamento:** copia o que você segura e veste.
- **Gerar nome:** 70 listas de soldados do Wolff (alemão, americano, soviético, francês, britânico,
  japonês… e também clones, droides, Jedi, Sith e soldados imperiais) e 19 geradores clássicos do
  Custom NPCs (romano, nórdico, japonês, galês…).

## Desempenho

O add-on não tem nenhum laço rodando o tempo todo: os scripts só funcionam quando alguém clica ou
quando um NPC ataca, toma dano ou morre. A configuração fica salva dentro de cada NPC, e as balas
somem em 3 segundos.

## Diferenças em relação ao Java

- **Skins por URL ou arquivo próprio:** o Bedrock não carrega imagens durante o jogo. Só funcionam
  as 310 skins que vêm no pacote. Dá para adicionar mais colocando PNGs na pasta e rodando o
  conversor de novo.
- **Raças:** anão, elfo, orc etc. usam o corpo humano com outro tamanho. Orelhas, cauda e corpo de
  cobra das nagas não foram feitos.
- **Pôneis, dragão, cristal, slime e "enderchibi":** essas skins (115) usam modelos especiais e
  ficaram de fora.
- **Missões, banco, correio e scripts em JavaScript do NPC:** não foram feitos. O Bedrock não tem
  essas telas, e o mod roda scripts próprios que não funcionam aqui.
- **Rotas de patrulha, montaria e cópia de mobs:** não foram feitas.
- **Do mod do Wolff:** só as listas de nomes e a ideia de times. A IA dele para dirigir e pilotar
  veículos depende do Flan's Mod, que não existe no Bedrock.

## Licença

Custom NPCs © Noppes, CC BY-NC. Listas de nomes © Wolff, CC BY-NC-SA 3.0. Este port é distribuído
sob **CC BY-NC-SA**: pode compartilhar e modificar, sem uso comercial e dando os créditos.
