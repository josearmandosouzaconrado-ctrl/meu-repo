# Mod "Soldados" para Rusted Warfare

Cinco unidades de infantaria em pixel art, feitas a partir da folha de sprites
`ferramentas/spritesheet.png`.

![Prévia das animações](previa.png)

| Unidade              | Nível | Preço | Vida | Alcance | Destaque                         |
|----------------------|:-----:|------:|-----:|--------:|----------------------------------|
| Fuzileiro            | T1    | 120   | 90   | 160     | Barato, treina rápido            |
| Atirador (verde)     | T1    | 140   | 85   | 185     | Tiro forte, alcance maior        |
| Lança-chamas         | T2    | 260   | 130  | 75      | Dano em área de perto            |
| Metralhador          | T2    | 300   | 120  | 190     | Muitos tiros por segundo         |
| Metralhadora Pesada  | T2    | 480   | 280  | 215     | Muita vida e dano, bem lenta     |

Todas são construídas na **Fábrica Terrestre** (Land Factory). O lenço (soldados pretos)
e o quepe (soldados verdes) ficam com a **cor do seu time**.

## Instalar

**Android:** copie o arquivo `Soldados.rwmod` (ou a pasta `Soldados`) para
`Armazenamento interno/rustedWarfare/units/`.

**PC (Steam):** copie para a pasta `mods/units/` dentro da pasta do jogo.

Depois abra o jogo, vá em **Mods**, confirme que "Soldados" está ativado e reinicie se o
jogo pedir.

## Animações

- **Parado:** pose de espera.
- **Andando:** ciclo de caminhada ou corrida (o metralhador carrega a arma no ombro).
- **Atirando:** mira, clarão do tiro e recarga.
- **Morte:** fica o corpo no chão.

Os sprites são de lado (visão lateral) e o Rusted Warfare é visto de cima. Por isso o
soldado **não gira**: ele só vira para a esquerda ou para a direita conforme anda.

## Ajustes fáceis

Os arquivos `.ini` dentro de cada pasta podem ser editados num editor de texto:

- **Soldado andando de costas?** Troque `animation_direction_starting: 0` por `180`.
- **Tamanho:** `imageScale: 0.6` (aumente para soldados maiores).
- **Preço, vida, dano:** `price`, `maxHp`, `directDamage`.

Para mudar tudo de uma vez, altere a lista `UNIDADES` em `ferramentas/gerar_mod.py` e rode
`python3 ferramentas/gerar_mod.py`. Isso recria a pasta `Soldados` e o `Soldados.rwmod`.
Os números dos quadros estão em `ferramentas/indices.png` (o número fica embaixo de cada sprite).

## Observação

Antes de publicar o mod (Steam Workshop, grupos etc.), confirme que você tem permissão para
usar os sprites da folha original.
