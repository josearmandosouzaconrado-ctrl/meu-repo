<p align="center"><img src="game/assets/ui/logo.png" width="610" alt="Lanterna Shinobi"></p>

# Lanterna Shinobi — 灯籠隠れの里

RPG de ação em **pixel art 2D para celular (Android)**, feito em **Godot 4.7** com props modelados no **Blender**.
Você é **Ren**, um jovem genin de **Torogakure, a Vila Oculta das Lanternas**, na noite do Festival das Lanternas:
ajude os moradores, aprenda jutsus e acenda as cinco lanternas sagradas para começar a festa.

> Mundo ninja **original**, inspirado no clima de anime shinobi: vila, personagens, história, arte, música e código
> foram todos criados para este projeto (nenhum personagem, logo ou arte de outras obras foi usado).

<p align="center">
  <img src="docs/screenshots/01_titulo.png" width="49%">
  <img src="docs/screenshots/02_rua_principal.png" width="49%">
  <img src="docs/screenshots/03_praca_festival.png" width="49%">
  <img src="docs/screenshots/08_festival_final.png" width="49%">
</p>

## 📲 Baixar e instalar no celular

1. No celular, baixe o APK: **[⬇️ LanternaShinobi.apk](https://github.com/josearmandosouzaconrado-ctrl/meu-repo/raw/ccr-7c657983-tjuig4/apk/LanternaShinobi.apk)**
   (arquivo [`apk/LanternaShinobi.apk`](apk/LanternaShinobi.apk) deste repositório, ~59 MB, arm64 + armv7).
2. Toque no arquivo baixado. Se o Android pedir, permita **"Instalar apps desconhecidos"** para o navegador/gerenciador de arquivos.
3. Abra **Lanterna Shinobi** (o jogo roda em modo paisagem).

Requisitos: Android 7.0+ com OpenGL ES 3.0 (praticamente qualquer celular dos últimos anos). Funciona offline, sem anúncios, sem permissões.

## 🎮 Controles

| Ação | Toque | Teclado | Controle |
|---|---|---|---|
| Andar | joystick (lado esquerdo da tela) | WASD / setas | analógico esquerdo |
| Falar / interagir / avançar diálogo | botão **A** (vermelho) | Z / Espaço / Enter | A |
| Usar jutsu | botão azul | X / J | B |
| Trocar jutsu | botão pequeno ⇄ | C / Tab | Y |
| Pausa (missões, pergaminhos, música) | botão ⏸ | Esc / P | Start |

## 🏮 O jogo

- **Missão principal**: fale com o Ancião Soun na praça, ajude três moradores e acenda as cinco lanternas sagradas.
  - 🍜 Leve o lámen do Daichi até o Sensei Tetsuo.
  - 🎯 Treine com o Sensei: acerte os três alvos com **shuriken**.
  - 🐱 Encontre o Mochi, filhote fujão da Dona Mikan (a gata dona da Pousada Gato Lunar).
- **Jutsus**: *Shuriken*, *Passo Sombrio* (dash com fumaça) e *Katon: Chama da Lanterna* (bola de fogo que ilumina a noite).
- **Final**: festival com lanternas subindo ao céu, fogos de artifício e todos os moradores reunidos na torre *yagura*.
- **Extras**: 5 pergaminhos perdidos com a história da vila, 14 moradores com diálogos, salvamento automático.

<p align="center">
  <img src="docs/screenshots/04_dialogo.png" width="49%">
  <img src="docs/screenshots/05_campo_de_treino.png" width="49%">
  <img src="docs/screenshots/06_santuario.png" width="49%">
  <img src="docs/screenshots/07_lanternas_sagradas.png" width="49%">
</p>

## 🗺️ Mapa Global — o Mundo de Akari

Depois do festival, o Ancião entrega a Ren onze **lanternas da amizade** e o portão sul da vila se abre para o mundo:
um continente de **256×224 tiles (4096×3584 px)** com **12 nações originais**, mares, ilhas e rotas de barco.

| Nação | Bioma | Vila |
|---|---|---|
| Terra das Lanternas | colinas de cerejeiras | **Torogakure** (sua casa) |
| Terra das Dunas Douradas | deserto | Vila da Miragem (oásis) |
| Picos Nevados | montanhas de neve | Mosteiro de Yukimine |
| Terra dos Mil Rios | arrozais e riachos | Vila dos Moinhos |
| Terra do Vulcão Rubro | ilha vulcânica | Vila da Forja |
| Ilhas das Marés | ilhas tropicais | Vila do Farol |
| Terra dos Bambuzais | bambuzais | Vila do Bambu Sussurrante |
| Terra dos Pântanos | pântano | Vila das Libélulas (palafitas) |
| Bosque das Raposas | floresta de outono | Santuário Kitsune |
| Arquipélago das Pérolas | lagoas e praias | Vila dos Mergulhadores |
| Estepes dos Cavaleiros | estepe | Acampamento dos Cavaleiros |
| Floresta das Corujas | floresta profunda | Vila das Corujas |

- **Jornada das Lanternas**: entregue uma lanterna em cada uma das 11 vilas (cada vila tem um chefe com diálogo próprio) e volte ao Ancião para o final "Viajante das Lanternas".
- **6 marcos** com os *Selos do Mundo*: Lago Espelho, Árvore Ancestral, Vale das Mil Estátuas, Grande Muralha de Pedra, Ruínas do Primeiro Farol e Cratera do Dragão.
- **Barcos** nos portos levam às ilhas das Marés, das Pérolas, ao Vulcão Rubro e às Ruínas.
- Estradas aceleram, florestas e arrozais deixam mais lento; o *Passo Sombrio* (botão azul) faz Ren correr.
- **Mapa Global** no menu de pausa: mapa ilustrado com fronteiras, vilas visitadas e a sua posição (arraste para mover, botão de zoom).
- O mapa é um `TileMapLayer` de verdade em `game/scenes/world_map.tscn`: dá para continuar pintando o mundo no editor do Godot.

<p align="center">
  <img src="docs/screenshots/mapa_global.png" width="70%"><br>
  <img src="docs/screenshots/09_mapa_torogakure.png" width="49%">
  <img src="docs/screenshots/10_mapa_picos_nevados.png" width="49%">
  <img src="docs/screenshots/11_mapa_vulcao.png" width="49%">
  <img src="docs/screenshots/12_mapa_global_tela.png" width="49%">
</p>

## 🎨 Como foi feito

Tudo é gerado por código e pode ser refeito a qualquer momento:

| Parte | Ferramenta | Onde |
|---|---|---|
| Personagens (13 + gatos), 4 direções × 3 quadros, estilo chibi 17×40 px | Python (Pillow/numpy) | `tools/art/characters.py` |
| Prédios (lámen, ryokan, casa de chá, armaria, academia, pagode, santuário, banho público…) | Python | `tools/art/env.py` |
| Árvores, adereços, efeitos, interface e logo | Python | `tools/art/props.py`, `tools/art/ui.py` |
| Props 3D → pixel art (tigela de lámen gigante, tōrō de pedra, barril, taiko, lanterna do festival, ícones) | **Blender (bpy)** + Cycles, quantização toon | `tools/blender/render_props.py` (`.blend` em `tools/blender/blend/`) |
| Mapa da vila (1600×1280), chão, colisões e luzes | Python | `tools/art/world.py` |
| Mundo de Akari: geografia, nações, rios, estradas, tileset 16×16, ícones, mapa ilustrado | Python | `tools/art/overworld.py`, `overworld_tiles.py`, `overworld_icons.py` |
| TileSet + cena `world_map.tscn` (TileMapLayers) | Godot (script de build) | `game/tools/build_overworld.tscn` |
| Cenas Godot (`village.tscn` com ~800 nós) | Python → `.tscn` | `tools/gen_scenes.py` |
| Trilha sonora (escalas japonesas *In* e *Yo*: koto, shakuhachi, fue, shamisen, taiko) e efeitos | Síntese em numpy/scipy | `tools/audio/compose.py` |
| Jogo (missões, diálogos, jutsus, touch, iluminação noturna, final) | **Godot 4.7** (GDScript, renderer Compatibility) | `game/` |

<p align="center">
  <img src="docs/screenshots/personagens.png" width="90%"><br>
  <img src="docs/screenshots/ren_spritesheet.png" width="24%">
  <img src="docs/screenshots/blender_props.png" width="70%"><br>
  <img src="docs/screenshots/mapa_vila.png" width="70%">
</p>

### Compilar você mesmo

```bash
# assets + cenas + APK (precisa de Godot 4.7.2, templates Android, JDK 17 e Android SDK configurados)
export GODOT_ANDROID_KEYSTORE_RELEASE_PATH=/caminho/release.keystore
export GODOT_ANDROID_KEYSTORE_RELEASE_USER=alias
export GODOT_ANDROID_KEYSTORE_RELEASE_PASSWORD=senha
RENDER_BLENDER=1 REBUILD_AUDIO=1 tools/build_apk.sh
```

Ou abra a pasta `game/` no editor do Godot 4.7 e use **Projeto → Exportar → Android**.

**No GitHub**: o workflow [`.github/workflows/android.yml`](.github/workflows/android.yml) compila o APK automaticamente a cada
mudança em `game/` (aba *Actions* → artefato `LanternaShinobi-apk`). Para assinar sempre com a mesma chave (e poder atualizar o
app sem desinstalar), cadastre os secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_USER` e `ANDROID_KEYSTORE_PASSWORD`.

## 📜 Créditos e licenças

- Jogo, arte, música e código: criados para este projeto.
- Fontes: [DotGothic16](https://fonts.google.com/specimen/DotGothic16) (Fontworks) e [Pixelify Sans](https://fonts.google.com/specimen/Pixelify+Sans) (logo) — SIL Open Font License (`game/assets/fonts/OFL-DotGothic16.txt`).
- Motor: [Godot Engine](https://godotengine.org) (MIT). Props 3D: [Blender](https://www.blender.org) via `bpy`.
