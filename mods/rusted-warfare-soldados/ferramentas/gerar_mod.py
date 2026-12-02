#!/usr/bin/env python3
"""
Gera o mod "Soldados" para Rusted Warfare a partir de spritesheet.png.

O que o script faz:
  1. Encontra cada sprite da folha (partes conectadas de pixels não transparentes).
  2. Monta, para cada unidade, uma tira de animação com 2 linhas:
     linha 0 = virado para a direita, linha 1 = espelhado (virado para a esquerda).
  3. Troca o lenço vermelho (soldados pretos) e o quepe (soldados verdes)
     por verde puro (#00FF00), que o jogo pinta com a cor do time.
  4. Gera sons de tiro (.wav), os arquivos .ini, o mod-info.txt e o arquivo .rwmod.

Uso:  python3 gerar_mod.py
Requer: pillow, numpy, scipy
"""
import io
import math
import random
import struct
import wave
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parent
SAIDA = RAIZ / "Soldados"
FOLHA = AQUI / "spritesheet.png"

TEAM_GREEN = (0, 255, 0, 255)
SCARF_RED = (140, 24, 0)
OLIVE_CAP = {(149, 163, 92), (106, 112, 75)}

# ---------------------------------------------------------------------------
# Unidades. Números = índice do sprite na folha (veja ferramentas/indices.png - o número fica embaixo de cada sprite).
# Animações: lista de (sprite, duração em segundos).
# ---------------------------------------------------------------------------
UNIDADES = [
    dict(
        pasta="fuzileiro_preto",
        name="soldados_fuzileiro_preto",
        texto="Fuzileiro",
        descricao="Infantaria com fuzil.\\n-Barato e rápido de treinar\\n-Bom alcance",
        cor="lenco",
        anchor_dx=0,
        idle=59,
        move=[(79, 0.14), (75, 0.14), (80, 0.14), (75, 0.14)],
        attack=[(82, 0.08), (83, 0.08), (84, 0.14), (82, 0.3), (62, 0.15),
                (67, 0.15), (63, 0.15), (60, 0.15), (61, 0.2)],
        wreak=45,
        som="tiro_fuzil",
        stats=dict(price=120, maxHp=90, mass=200, radius=7, buildSpeed="4s", techLevel=1,
                   range=160, shootDelay="1.5s", moveSpeed=0.7, sight=12),
        projetil=dict(directDamage=14, speed=9, life=40, drawSize=0.35, color="#ffe680"),
    ),
    dict(
        pasta="lanca_chamas_preto",
        name="soldados_lanca_chamas_preto",
        texto="Lança-chamas",
        descricao="Infantaria com lança-chamas.\\n-Dano alto de perto\\n-Atinge em área",
        cor="lenco",
        anchor_dx=0,
        idle=137,
        move=[(145, 0.15), (141, 0.15), (142, 0.15), (143, 0.15)],
        attack=[(134, 0.08), (135, 0.08), (136, 0.08), (135, 0.08)],
        wreak=129,
        som="chamas",
        stats=dict(price=260, maxHp=130, mass=260, radius=8, buildSpeed="7s", techLevel=2,
                   range=75, shootDelay="0.2s", moveSpeed=0.6, sight=10),
        projetil=dict(directDamage=4, areaDamage=3, areaRadius=14, speed=4, life=20,
                      drawSize=0.9, color="#ff8a00", flameWeapon=True),
    ),
    dict(
        pasta="metralhador_preto",
        name="soldados_metralhador_preto",
        texto="Metralhador",
        descricao="Soldado com metralhadora de tripé.\\n-Muitos tiros por segundo\\n-Lento para se mover",
        cor="lenco",
        anchor_dx=8,
        idle=198,
        move=[(212, 0.3), (212, 0.3)],
        attack=[(175, 0.06), (176, 0.06), (184, 0.06), (179, 0.06), (177, 0.06), (178, 0.06)],
        wreak=187,
        som="tiro_metralhadora",
        stats=dict(price=300, maxHp=120, mass=300, radius=9, buildSpeed="8s", techLevel=2,
                   range=190, shootDelay="0.15s", moveSpeed=0.45, sight=13),
        projetil=dict(directDamage=5, speed=10, life=40, drawSize=0.3, color="#fff2a0"),
    ),
    dict(
        pasta="fuzileiro_verde",
        name="soldados_fuzileiro_verde",
        texto="Atirador",
        descricao="Infantaria de uniforme verde.\\n-Tiro mais forte e mais lento\\n-Alcance maior",
        cor="quepe",
        anchor_dx=0,
        idle=357,
        move=[(341, 0.1), (342, 0.1), (340, 0.1), (343, 0.1),
              (344, 0.1), (345, 0.1), (346, 0.1), (347, 0.1)],
        attack=[(312, 0.08), (316, 0.08), (349, 0.2), (312, 0.4), (313, 0.5), (348, 0.5)],
        wreak=151,
        som="tiro_fuzil",
        stats=dict(price=140, maxHp=85, mass=200, radius=7, buildSpeed="5s", techLevel=1,
                   range=185, shootDelay="1.8s", moveSpeed=0.65, sight=13),
        projetil=dict(directDamage=19, speed=10, life=40, drawSize=0.35, color="#ffe680"),
    ),
    dict(
        pasta="metralhadora_rodas_verde",
        name="soldados_metralhadora_rodas_verde",
        texto="Metralhadora Pesada",
        descricao="Metralhadora pesada sobre rodas.\\n-Muita vida e muito dano\\n-Muito lenta",
        cor="quepe",
        anchor_dx=14,
        idle=289,
        move=[(299, 0.2), (300, 0.2), (314, 0.2), (315, 0.2)],
        attack=[(284, 0.07), (292, 0.07), (285, 0.07), (293, 0.07)],
        wreak=326,
        som="tiro_metralhadora",
        stats=dict(price=480, maxHp=280, mass=600, radius=12, buildSpeed="12s", techLevel=2,
                   range=215, shootDelay="0.18s", moveSpeed=0.35, sight=14),
        projetil=dict(directDamage=8, speed=11, life=40, drawSize=0.35, color="#fff2a0"),
    ),
]

IMAGE_SCALE = 0.6  # tamanho dos soldados no jogo (1 = tamanho original da folha)


# ---------------------------------------------------------------------------
# Recorte dos sprites
# ---------------------------------------------------------------------------
def carregar_sprites():
    rgba = np.array(Image.open(FOLHA).convert("RGBA"))
    opaco = rgba[..., 3] > 0
    rotulos, _ = ndimage.label(ndimage.binary_dilation(opaco, iterations=2))
    caixas = ndimage.find_objects(rotulos)
    return rgba, opaco, rotulos, caixas


def recortar(rgba, opaco, rotulos, caixas, idx):
    s = caixas[idx]
    parte = rgba[s].copy()
    parte[~(opaco[s] & (rotulos[s] == idx + 1))] = 0  # só este sprite
    return parte


def mascara_corpo(px):
    """Pixels do soldado, ignorando clarão amarelo, fumaça e faíscas."""
    r, g, b, a = (px[..., i].astype(int) for i in range(4))
    amarelo = (r > 150) & (g > 150) & (b < 120)
    claro = (r > 150) & (abs(r - g) < 30) & (abs(g - b) < 30)
    return (a > 0) & ~amarelo & ~claro


def ancora(px, dx):
    """Retorna (x da cabeça + deslocamento, linha mais baixa do corpo)."""
    m = mascara_corpo(px)
    linhas = np.where(m.any(axis=1))[0]
    topo = linhas[0]
    xs = np.where(m[topo:topo + 5].any(axis=0))[0]
    return xs.mean() + dx, linhas[-1]


def aplicar_cor_time(px, modo):
    px = px.copy()
    if modo == "lenco":
        sel = (px[..., 0] == SCARF_RED[0]) & (px[..., 1] == SCARF_RED[1]) & (px[..., 2] == SCARF_RED[2])
        px[sel] = TEAM_GREEN
    elif modo == "quepe":
        m = mascara_corpo(px)
        topo = np.where(m.any(axis=1))[0][0]
        for y in range(topo, topo + 3):
            for x in range(px.shape[1]):
                if tuple(px[y, x, :3]) in OLIVE_CAP and px[y, x, 3] > 0:
                    px[y, x] = TEAM_GREEN
    return px


def montar_tira(sprites, modo_cor, dx):
    """Junta os quadros com a cabeça alinhada no centro e os pés embaixo."""
    infos = []
    for px in sprites:
        ax, base = ancora(px, dx)
        infos.append((px, ax, base))
    meia_l = max(math.ceil(max(ax, px.shape[1] - ax)) for px, ax, _ in infos) + 1
    fw = 2 * meia_l
    fh = max(base + 1 for _, _, base in infos) + 1
    tira = Image.new("RGBA", (fw * len(infos), fh * 2), (0, 0, 0, 0))
    for i, (px, ax, base) in enumerate(infos):
        img = Image.fromarray(aplicar_cor_time(px, modo_cor))
        x = i * fw + int(round(meia_l - ax))
        y = fh - 1 - base
        quadro = Image.new("RGBA", (fw, fh), (0, 0, 0, 0))
        quadro.alpha_composite(img, (x - i * fw, y))
        tira.alpha_composite(quadro, (i * fw, 0))
        tira.alpha_composite(quadro.transpose(Image.FLIP_LEFT_RIGHT), (i * fw, fh))
    return tira, fw, fh


# ---------------------------------------------------------------------------
# Sons (gerados por código)
# ---------------------------------------------------------------------------
def gerar_wav(caminho, tipo):
    taxa = 22050
    rng = random.Random(tipo)
    if tipo == "tiro_fuzil":
        dur, decai, grave = 0.35, 18.0, 90.0
    elif tipo == "tiro_metralhadora":
        dur, decai, grave = 0.13, 35.0, 110.0
    else:  # chamas
        dur, decai, grave = 0.3, 6.0, 0.0
    n = int(taxa * dur)
    amostras = []
    filtro = 0.0
    for i in range(n):
        t = i / taxa
        ruido = rng.uniform(-1, 1)
        if tipo == "chamas":
            filtro += (ruido - filtro) * 0.15  # ruído abafado
            v = filtro * 2.2 * min(1.0, t / 0.03) * math.exp(-decai * t)
        else:
            corpo = math.sin(2 * math.pi * grave * t) * math.exp(-decai * 0.6 * t)
            v = (ruido * 0.8 + corpo * 0.6) * math.exp(-decai * t)
        amostras.append(max(-1.0, min(1.0, v * 0.9)))
    with wave.open(str(caminho), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(taxa)
        w.writeframes(b"".join(struct.pack("<h", int(a * 32767)) for a in amostras))


# ---------------------------------------------------------------------------
# Arquivo .ini
# ---------------------------------------------------------------------------
def fmt_tempo(t):
    return ("%.2f" % t).rstrip("0").rstrip(".")


def secao_animacao(nome, acao, seq, indice):
    linhas = [f"[animation_{nome}]", f"onActions: {acao}"]
    t = 0.0
    for spr, dur in seq:
        linhas.append(f"body_{fmt_tempo(t)}s: {{frame: {indice[spr]}}}")
        t += dur
    linhas.append(f"body_{fmt_tempo(t)}s: {{frame: {indice[seq[0][0]]}}}")
    return "\n".join(linhas)


def gerar_ini(u, total, fh, indice):
    s, p = u["stats"], u["projetil"]
    proj = [
        "[projectile_1]",
        f"directDamage: {p['directDamage']}",
        f"speed: {p['speed']}",
        f"life: {p['life']}",
        "frame: 0",
        f"drawSize: {p['drawSize']}",
        f"color: {p['color']}",
    ]
    if "areaDamage" in p:
        proj += [f"areaDamage: {p['areaDamage']}", f"areaRadius: {p['areaRadius']}"]
    if p.get("flameWeapon"):
        proj.append("flameWeapon: true")

    return f"""# Gerado por ferramentas/gerar_mod.py - mod "Soldados"
[core]
name: {u['name']}
class: CustomUnitMetadata
displayText: {u['texto']}
displayDescription: {u['descricao']}
price: {s['price']}
maxHp: {s['maxHp']}
mass: {s['mass']}
radius: {s['radius']}
buildSpeed: {s['buildSpeed']}
techLevel: {s['techLevel']}
isBio: true
fogOfWarSightRange: {s['sight']}
explodeOnDeath: false
tags: soldado, infantaria
builtFrom_1_name: landFactory

[graphics]
image: corpo.png
total_frames: {total}
frame_height: {fh}
default_frame: {indice[u['idle']]}
imageScale: {IMAGE_SCALE}
teamColoringMode: pureGreen
image_shadow: NONE
image_wreak: morto.png
# Sprites de lado: o corpo não gira, só troca entre virado p/ direita e p/ esquerda.
# Se os soldados andarem "de costas", troque 0 por 180 na linha animation_direction_starting.
rotate_with_direction: false
animation_direction_units: 180
animation_direction_starting: 0
animation_direction_strideY: {fh}

[attack]
canAttack: true
canAttackFlyingUnits: false
canAttackLandUnits: true
canAttackUnderwaterUnits: false
maxAttackRange: {s['range']}
shootDelay: {s['shootDelay']}

[turret_1]
x: 0
y: 0
projectile: 1
turnSpeed: 20
invisible: true
shoot_sound: {u['som']}.wav
shoot_sound_vol: 0.5

{chr(10).join(proj)}

[movement]
movementType: LAND
moveSpeed: {s['moveSpeed']}
moveAccelerationSpeed: 0.1
moveDecelerationSpeed: 0.2
maxTurnSpeed: 10
turnAcceleration: 2

{secao_animacao('andar', 'move', u['move'], indice)}

{secao_animacao('atirar', 'attack', u['attack'], indice)}
"""


def main():
    rgba, opaco, rotulos, caixas = carregar_sprites()
    SAIDA.mkdir(exist_ok=True)
    miniaturas = []

    for u in UNIDADES:
        pasta = SAIDA / u["pasta"]
        pasta.mkdir(exist_ok=True)

        ordem = []
        for spr in [u["idle"]] + [a for a, _ in u["move"]] + [a for a, _ in u["attack"]]:
            if spr not in ordem:
                ordem.append(spr)
        indice = {spr: i for i, spr in enumerate(ordem)}

        sprites = [recortar(rgba, opaco, rotulos, caixas, i) for i in ordem]
        tira, fw, fh = montar_tira(sprites, u["cor"], u["anchor_dx"])
        tira.save(pasta / "corpo.png")

        morto = Image.fromarray(recortar(rgba, opaco, rotulos, caixas, u["wreak"]))
        mw = max(morto.width, fw)
        quadro_morto = Image.new("RGBA", (mw, max(morto.height, 8)), (0, 0, 0, 0))
        quadro_morto.alpha_composite(morto, ((mw - morto.width) // 2, 0))
        quadro_morto.save(pasta / "morto.png")

        gerar_wav(pasta / f"{u['som']}.wav", u["som"])
        (pasta / f"{u['pasta']}.ini").write_text(gerar_ini(u, len(ordem), fh, indice), encoding="utf-8")
        miniaturas.append(tira.crop((indice[u["idle"]] * fw, 0, indice[u["idle"]] * fw + fw, fh)))
        print(f"{u['pasta']:28s} {len(ordem):2d} quadros de {fw}x{fh}")

    # Miniatura do mod
    thumb = Image.new("RGBA", (256, 128), (34, 40, 30, 255))
    x = 6
    for m in miniaturas:
        m2 = m.resize((m.width * 2, m.height * 2), Image.NEAREST)
        thumb.alpha_composite(m2, (x, 120 - m2.height))
        x += max(30, m2.width - 30)
    thumb.save(SAIDA / "thumbnail.png")

    (SAIDA / "mod-info.txt").write_text(
        "[mod]\n"
        "title: Soldados\n"
        "description: 5 unidades de infantaria em pixel art: Fuzileiro, Lança-chamas, Metralhador, "
        "Atirador e Metralhadora Pesada. Construídas na Fábrica Terrestre.\n"
        "thumbnail: thumbnail.png\n",
        encoding="utf-8",
    )

    # Pacote .rwmod (é um .zip com outro nome)
    destino = RAIZ / "Soldados.rwmod"
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(SAIDA.rglob("*")):
            if f.is_file():
                z.write(f, Path("Soldados") / f.relative_to(SAIDA))
    destino.write_bytes(buf.getvalue())
    print("Pacote:", destino)


if __name__ == "__main__":
    main()
