#!/usr/bin/env python3
"""
Gera modelos do Blockbench (.bbmodel, formato "Bedrock Model"):

  * rifle_lee_enfield.bbmodel   - Rifle britânico Lee-Enfield No.4 Mk I (2ª Guerra)
  * soldado_britanico.bbmodel   - Soldado britânico de 1944 segurando o rifle

As texturas são pintadas por código (madeira, metal, lã do uniforme, lona do
equipamento etc.) e embutidas no próprio .bbmodel. Também salva os PNGs e
imagens de prévia renderizadas por um pequeno "ray tracer".

Uso:  python3 gerar_modelos.py      (requer numpy e pillow)
"""
import base64
import io
import json
import math
import uuid
import zlib
from pathlib import Path

import numpy as np
from PIL import Image

AQUI = Path(__file__).resolve().parent
SAIDA = AQUI.parent


# ===========================================================================
# Estrutura do modelo
# ===========================================================================
class Cube:
    def __init__(self, name, frm, to, mat, rot=None, pivot=None, decal=None):
        self.name = name
        self.frm = [float(v) for v in frm]
        self.to = [float(v) for v in to]
        self.mat = mat
        self.rot = rot          # (eixo, graus) ou None
        self.pivot = list(pivot) if pivot is not None else None
        self.decal = decal or name


class Bone:
    def __init__(self, name, origin, cubes=None, children=None):
        self.name = name
        self.origin = list(origin)
        self.cubes = cubes or []
        self.children = children or []

    def walk(self):
        yield self
        for c in self.children:
            yield from c.walk()


# ===========================================================================
# Rifle Lee-Enfield No.4 Mk I
# Eixo do rifle: cano para -Z (boca), coronha para +Z. 1 unidade ~ 2,6 cm.
# ===========================================================================
def pecas_rifle():
    p = []
    A = lambda *a, **k: p.append(Cube(*a, **k))
    # --- cano e mira dianteira ---
    A("cano", [-0.4, 3.0, -22.0], [0.4, 3.8, -3.0], "metal")
    A("massa_mira", [-0.35, 3.8, -21.4], [0.35, 4.5, -20.6], "metal")
    A("protetor_mira_e", [-0.78, 3.6, -21.7], [-0.5, 5.0, -20.3], "metal")
    A("protetor_mira_d", [0.5, 3.6, -21.7], [0.78, 5.0, -20.3], "metal")
    A("ressalto_baioneta", [-0.32, 2.4, -21.2], [0.32, 3.0, -19.0], "metal")
    # --- coronha dianteira e guarda-mão (madeira) ---
    A("capa_ponta", [-0.85, 1.9, -19.0], [0.85, 4.05, -18.2], "metal")
    A("fuste", [-0.75, 1.9, -18.2], [0.75, 3.3, -3.2], "madeira")
    A("guarda_mao_frente", [-0.6, 3.3, -18.2], [0.6, 4.05, -11.6], "madeira")
    A("bracadeira_meio", [-0.85, 1.8, -11.6], [0.85, 4.15, -11.0], "metal")
    A("guarda_mao_tras", [-0.6, 3.3, -11.0], [0.6, 4.05, -4.2], "madeira")
    A("zarelho_frente", [-0.15, 1.2, -11.5], [0.15, 1.8, -11.1], "metal")
    # --- caixa da culatra e mira traseira ---
    A("caixa_culatra", [-0.7, 2.5, -4.2], [0.7, 4.2, 2.0], "metal")
    A("ponte_carregador", [-0.55, 4.2, -0.8], [0.55, 4.6, 0.2], "metal")
    A("base_alca_mira", [-0.5, 4.2, 0.6], [0.5, 4.8, 2.0], "metal")
    A("alca_mira", [-0.45, 4.8, 1.3], [0.45, 5.9, 1.6], "metal", decal="alca_mira")
    A("trava_seguranca", [-0.86, 3.4, 1.6], [-0.7, 3.8, 2.2], "metal")
    # --- ferrolho (lado direito) ---
    A("ferrolho", [0.7, 3.1, -3.6], [1.1, 3.8, 1.6], "aco")
    A("haste_ferrolho", [1.1, 3.2, 1.0], [2.2, 3.55, 1.5], "aco")
    A("bola_ferrolho", [1.9, 2.5, 0.85], [2.7, 3.3, 1.65], "aco")
    # --- carregador e gatilho ---
    A("carregador", [-0.6, 0.2, -3.6], [0.6, 2.6, -0.6], "metal", decal="carregador")
    A("fundo_carregador", [-0.65, 0.0, -3.7], [0.65, 0.25, -0.5], "metal")
    A("guarda_mato", [-0.3, 0.05, -0.4], [0.3, 0.35, 3.2], "metal")
    A("guarda_mato_tras", [-0.3, 0.05, 2.9], [0.3, 1.9, 3.2], "metal")
    A("gatilho", [-0.15, 0.6, 0.9], [0.15, 1.9, 1.3], "metal")
    # --- coronha: linha de cima quase reta, linha de baixo caindo até a chapa ---
    A("punho", [-0.7, 1.2, 2.0], [0.7, 3.4, 6.4], "madeira")
    piv_alto, piv_baixo = [0.0, 3.4, 6.2], [0.0, 1.2, 6.2]
    A("coronha_alta", [-0.85, 1.2, 6.2], [0.85, 3.4, 21.2], "madeira", rot=("x", 1.5), pivot=piv_alto)
    A("coronha_baixa", [-0.85, 1.2, 6.2], [0.85, 3.5, 21.2], "madeira", rot=("x", 10), pivot=piv_baixo)
    A("chapa_coronha", [-0.9, -1.55, 21.1], [0.9, 3.05, 21.5], "metal")
    A("zarelho_tras", [-0.15, 0.6, 17.6], [0.15, 1.25, 18.0], "metal", rot=("x", 10), pivot=piv_baixo)
    # --- bandoleira de lona (2 segmentos com barriga) ---
    frente = np.array([1.25, -11.3])                         # (y, z)
    tras = girar_yz(np.array([0.65, 17.8]), piv_baixo, 10)   # zarelho traseiro já girado
    meio = (frente + tras) / 2 + np.array([-1.1, 0.0])
    for i, (a, b) in enumerate(((frente, meio), (meio, tras))):
        p.append(tira_entre(f"bandoleira_{i + 1}", a, b, largura=0.75, espessura=0.16, mat="lona"))
    return p


def girar_yz(pt, pivot, graus):
    """Gira um ponto (y, z) em torno do eixo X (regra da mão direita)."""
    a = math.radians(graus)
    y, z = pt[0] - pivot[1], pt[1] - pivot[2]
    return np.array([pivot[1] + y * math.cos(a) - z * math.sin(a),
                     pivot[2] + y * math.sin(a) + z * math.cos(a)])


def tira_entre(nome, a, b, largura, espessura, mat, cx=0.0):
    """Cubo fino ligando os pontos a=(y,z) e b=(y,z), girado em X."""
    comp = float(np.linalg.norm(b - a))
    c = (a + b) / 2
    ang = math.degrees(math.atan2(-(b[0] - a[0]), b[1] - a[1]))
    frm = [cx - espessura / 2, c[0] - largura / 2, c[1] - comp / 2]
    to = [cx + espessura / 2, c[0] + largura / 2, c[1] + comp / 2]
    return Cube(nome, frm, to, mat, rot=("x", round(ang, 2)), pivot=[cx, c[0], c[1]])


def transformar(c, escala=1.0, em_pe=False, desloc=(0, 0, 0)):
    """Escala, opcionalmente põe o rifle em pé (boca para cima) e desloca."""
    f = [v * escala for v in c.frm]
    t = [v * escala for v in c.to]
    pv = [v * escala for v in c.pivot] if c.pivot else None
    if em_pe:  # rotação de +90 graus em X: (x, y, z) -> (x, -z, y)
        f, t = [f[0], -t[2], f[1]], [t[0], -f[2], t[1]]
        if pv:
            pv = [pv[0], -pv[2], pv[1]]
    dx, dy, dz = desloc
    f = [f[0] + dx, f[1] + dy, f[2] + dz]
    t = [t[0] + dx, t[1] + dy, t[2] + dz]
    if pv:
        pv = [pv[0] + dx, pv[1] + dy, pv[2] + dz]
    return Cube(c.name, f, t, c.mat, rot=c.rot, pivot=pv, decal=c.decal)


def modelo_rifle():
    esc = 0.7
    pecas = [transformar(c, esc) for c in pecas_rifle()]
    ymin = min(cantos(c)[:, 1].min() for c in pecas)
    pecas = [transformar(c, 1.0, desloc=(0, -ymin, 0)) for c in pecas]
    grupos = {"madeira": [], "metal": [], "ferrolho": [], "bandoleira": []}
    for c in pecas:
        if c.mat == "madeira":
            grupos["madeira"].append(c)
        elif c.mat == "aco":
            grupos["ferrolho"].append(c)
        elif c.mat == "lona":
            grupos["bandoleira"].append(c)
        else:
            grupos["metal"].append(c)
    return Bone("rifle", [0, 0, 0], children=[Bone(n, [0, 0, 0], cs) for n, cs in grupos.items()])


# ===========================================================================
# Soldado britânico (1944)
# Coordenadas do Blockbench: frente do personagem = -Z (norte),
# braço direito em +X (como o modelo humanoide padrão do Bedrock).
# ===========================================================================
def modelo_soldado():
    C = Cube
    # --- cabeça e capacete Brodie Mk II ---
    cabeca = [C("cabeca", [-4, 24, -4], [4, 32, 4], "pele", decal="cabeca")]
    capacete = [
        C("aba", [-6.2, 30.2, -6.2], [6.2, 30.7, 6.2], "capacete", decal="aba"),
        C("casco", [-4.6, 30.7, -4.6], [4.6, 32.9, 4.6], "capacete"),
        C("topo", [-3.6, 32.9, -3.6], [3.6, 33.7, 3.6], "capacete"),
        C("jugular_d", [4.0, 24.4, -0.4], [4.25, 30.3, 0.4], "couro"),
        C("jugular_e", [-4.25, 24.4, -0.4], [-4.0, 30.3, 0.4], "couro"),
        C("jugular_queixo", [-4.25, 23.85, -0.4], [4.25, 24.4, 0.4], "couro"),
    ]
    # --- tronco: túnica Battledress + equipamento 37 Pattern ---
    tronco = [
        C("tunica", [-4, 12, -2], [4, 24, 2], "la", decal="tunica"),
        C("cinto", [-4.3, 12.4, -2.3], [4.3, 14.0, 2.3], "lona", decal="cinto"),
        C("fivela", [-0.9, 12.3, -2.5], [0.9, 14.1, -2.3], "latao"),
    ]
    for lado, (x0, x1) in (("d", (0.5, 3.6)), ("e", (-3.6, -0.5))):
        tronco += [
            C(f"bolsa_{lado}", [x0, 15.3, -3.3], [x1, 19.0, -2.0], "lona", decal="bolsa"),
            C(f"tampa_bolsa_{lado}", [x0 - 0.1, 18.1, -3.45], [x1 + 0.1, 19.3, -1.95], "lona", decal="tampa"),
        ]
        sx0, sx1 = (1.3, 2.5) if lado == "d" else (-2.5, -1.3)
        tronco += [
            C(f"suspensorio_frente_{lado}", [sx0, 19.2, -2.25], [sx1, 24.3, -1.95], "lona"),
            C(f"suspensorio_ombro_{lado}", [sx0, 24.0, -2.25], [sx1, 24.3, 2.25], "lona"),
            C(f"suspensorio_costas_{lado}", [sx0, 14.0, 1.95], [sx1, 24.3, 2.25], "lona"),
        ]
    tronco += [
        C("mochila", [-3.4, 16.4, 2.2], [3.4, 21.6, 4.6], "lona", decal="mochila"),
        C("cantil", [1.3, 9.6, 2.0], [3.9, 13.4, 3.7], "feltro", decal="cantil"),
        C("tampa_cantil", [2.25, 13.4, 2.5], [2.95, 13.9, 3.2], "couro"),
        C("porta_baioneta", [-4.75, 10.8, 0.25], [-4.25, 13.6, 1.45], "lona"),
        C("bainha_baioneta", [-4.65, 6.6, 0.45], [-4.35, 10.8, 1.25], "metal"),
    ]
    # --- braços ---
    braco_d = [C("braco_d", [4, 12, -2], [8, 24, 2], "la", decal="braco_d")]
    braco_e = [C("braco_e", [-8, 12, -2], [-4, 24, 2], "la", decal="braco_e")]
    # --- pernas, polainas e botas ---
    def perna(lado, x0, x1):
        cs = [
            C(f"perna_{lado}", [x0, 0, -2], [x1, 12, 2], "la", decal="perna"),
            C(f"polaina_{lado}", [x0 - 0.25, 1.4, -2.25], [x1 + 0.25, 4.6, 2.25], "lona", decal="polaina"),
            C(f"bota_{lado}", [x0 - 0.3, 0, -2.7], [x1 + 0.3, 1.6, 2.3], "bota", decal="bota"),
        ]
        return cs
    perna_d = perna("d", 0, 4)
    perna_e = perna("e", -4, 0) + [C("bolso_mapa", [-3.4, 7.2, -2.25], [-0.6, 10.8, -2.0], "la", decal="bolso")]

    # --- rifle em pé na mão direita ("ordem armas") ---
    esc = 0.5
    em_pe = [transformar(c, esc, em_pe=True) for c in pecas_rifle()]
    ymin = min(cantos(c)[:, 1].min() for c in em_pe)
    dz = -2.75 - 3.4 * esc
    rifle = [transformar(c, 1.0, desloc=(6.0, -ymin + 0.05, dz)) for c in em_pe]
    frente_rifle = min(cantos(c)[:, 2].min() for c in rifle if c.name == "fuste")
    dedos = C("dedos", [5.05, 12.2, frente_rifle - 0.2], [6.95, 13.8, -1.9], "pele", decal="dedos")

    return Bone("soldado", [0, 0, 0], children=[
        Bone("body", [0, 24, 0], tronco, children=[
            Bone("head", [0, 24, 0], cabeca, children=[Bone("capacete", [0, 24, 0], capacete)]),
            Bone("rightArm", [5, 22, 0], braco_d + [dedos], children=[Bone("rifle", [6, 12, -3], rifle)]),
            Bone("leftArm", [-5, 22, 0], braco_e),
            Bone("rightLeg", [1.9, 12, 0], perna_d),
            Bone("leftLeg", [-1.9, 12, 0], perna_e),
        ]),
    ])


# ===========================================================================
# Geometria auxiliar
# ===========================================================================
def matriz_rot(c):
    if not c.rot:
        return np.eye(3)
    eixo, g = c.rot
    a = math.radians(g)
    co, si = math.cos(a), math.sin(a)
    if eixo == "x":
        return np.array([[1, 0, 0], [0, co, -si], [0, si, co]])
    if eixo == "y":
        return np.array([[co, 0, si], [0, 1, 0], [-si, 0, co]])
    return np.array([[co, -si, 0], [si, co, 0], [0, 0, 1]])


def cantos(c):
    f, t = np.array(c.frm), np.array(c.to)
    pts = np.array([[x, y, z] for x in (f[0], t[0]) for y in (f[1], t[1]) for z in (f[2], t[2])])
    if c.rot:
        pv = np.array(c.pivot)
        pts = (pts - pv) @ matriz_rot(c).T + pv
    return pts


# ===========================================================================
# Pintura das texturas
# ===========================================================================
FACES = ["north", "east", "south", "west", "up", "down"]
PALETA = {
    "madeira": (128, 74, 40),
    "metal": (52, 55, 60),
    "aco": (128, 131, 136),
    "lona": (156, 150, 104),
    "la": (128, 108, 70),
    "pele": (226, 178, 140),
    "capacete": (96, 98, 66),
    "couro": (92, 66, 40),
    "latao": (196, 160, 72),
    "bota": (32, 27, 24),
    "feltro": (110, 104, 74),
}


def rng_para(*chaves):
    return np.random.default_rng(zlib.crc32("|".join(map(str, chaves)).encode()))


def dims_face(c, face):
    dx, dy, dz = (c.to[i] - c.frm[i] for i in range(3))
    return {"north": (dx, dy), "south": (dx, dy), "east": (dz, dy),
            "west": (dz, dy), "up": (dx, dz), "down": (dx, dz)}[face]


MATERIAIS_EXTRA = {}   # mat -> função(c, face, w, h, rng) que devolve a imagem base
DECALQUES_EXTRA = {}   # decal -> função(img, c, face, w, h, ret, rng)


def pintar(c, face, w, h):
    rng = rng_para(c.name, face)
    mat = c.mat
    if mat in MATERIAIS_EXTRA:
        img = MATERIAIS_EXTRA[mat](c, face, w, h, rng).astype(float)
    else:
        base = np.array(PALETA[c.mat], dtype=float)
        img = np.tile(base, (h, w, 1))
        img += rng.normal(0, 5, (h, w, 1))  # ruído geral

    if mat == "madeira":
        longo_horiz = w >= h
        n = h if longo_horiz else w
        veios = np.cumsum(rng.normal(0, 1, n))
        veios = (veios - veios.mean()) / (veios.std() + 1e-6)
        faixa = 10 * np.sin(np.arange(n) * 1.3 + veios) + 6 * veios
        img += (faixa[:, None, None] if longo_horiz else faixa[None, :, None])
        if max(w, h) <= 8 and min(w, h) >= 2:  # topo do corte: anéis
            yy, xx = np.mgrid[0:h, 0:w]
            r = np.hypot(yy - h / 2, xx - w / 2)
            img -= (np.sin(r * 2.2) * 8)[..., None]
    elif mat in ("metal", "aco"):
        img += rng.normal(0, 3, (h, w, 1))
        if face != "down" and h > 2:
            img[0] += 22  # brilho na borda de cima
        if mat == "aco" and w > 3:
            img[:, w // 2] += 25
    elif mat in ("la", "feltro"):
        yy, xx = np.mgrid[0:h, 0:w]
        img += (((xx + yy) % 3 == 0) * -7.0)[..., None]  # sarja
    elif mat == "lona":
        yy, xx = np.mgrid[0:h, 0:w]
        img += ((((xx // 1) + (yy // 1)) % 2) * 6.0 - 3)[..., None]  # trama
        if w > 4 and h > 4:
            img[[0, -1], :] -= 22
            img[:, [0, -1]] -= 22
    elif mat == "capacete":
        yy, xx = np.mgrid[0:h, 0:w]
        rede = (((xx + yy) % 7 == 0) | ((xx - yy) % 7 == 0))
        img[rede] -= 28
        for _ in range(max(1, w * h // 60)):  # retalhos de camuflagem (scrim)
            cx, cy = rng.integers(0, w), rng.integers(0, h)
            cor = rng.choice([np.array([-30, -22, -20]), np.array([18, 10, -4])])
            img[max(0, cy - 1):cy + 2, max(0, cx - 1):cx + 2] += cor
    elif mat == "bota":
        if face not in ("up", "down") and h > 3:
            img[-2:] += 22  # sola
            img[1:3, : max(1, w // 3)] += 25 if face == "north" else 0  # brilho da biqueira

    # ---- detalhes específicos (decalques) ----
    d = c.decal
    S = w / max(dims_face(c, face)[0], 1e-6)  # pixels por unidade

    def ret(x0, y0, x1, y1, cor, soma=False):
        a, b = int(round(y0 * S)), int(round(y1 * S))
        e, f = int(round(x0 * S)), int(round(x1 * S))
        if soma:
            img[a:b, e:f] += cor
        else:
            img[a:b, e:f] = cor

    if d == "cabeca":
        pele = np.array(PALETA["pele"], float)
        cabelo = np.array([92, 64, 40], float)
        if face == "north":
            ret(0, 0, 8, 1.2, cabelo)
            ret(1.0, 3.2, 3.0, 3.6, cabelo)                     # sobrancelhas
            ret(5.0, 3.2, 7.0, 3.6, cabelo)
            ret(1.0, 3.9, 3.0, 4.8, (240, 240, 236))            # olhos
            ret(5.0, 3.9, 7.0, 4.8, (240, 240, 236))
            ret(2.0, 3.9, 3.0, 4.8, (70, 96, 140))
            ret(5.0, 3.9, 6.0, 4.8, (70, 96, 140))
            ret(3.5, 4.4, 4.5, 5.6, pele * 0.86)                # nariz
            ret(3.5, 5.4, 4.5, 5.6, pele * 0.7)
            ret(2.6, 6.3, 5.4, 6.7, (150, 82, 70))              # boca
        elif face in ("east", "west"):
            ret(0, 0, 8, 2.2, cabelo)
            ret(6.4 if face == "east" else 0, 0, 8 if face == "east" else 1.6, 3.0, cabelo)
            ret(3.4, 3.4, 4.6, 5.4, pele * 0.82)                # orelha
        elif face == "south":
            ret(0, 0, 8, 2.6, cabelo)
            ret(0, 2.6, 8, 3.0, cabelo * 0.85 + np.array(PALETA["pele"]) * 0.15)
        elif face == "up":
            img[:] = cabelo + rng.normal(0, 6, (h, w, 1))
    elif d == "tunica":
        escuro = np.array([-18, -16, -12.0])
        if face == "north":
            ret(2.6, 0, 5.4, 1.4, np.array([108, 104, 72]))      # camisa no colarinho
            ret(2.2, 0, 2.6, 1.8, escuro, True)
            ret(5.4, 0, 5.8, 1.8, escuro, True)
            ret(3.85, 1.4, 4.15, 10.6, escuro, True)              # botões ocultos
            for x0 in (0.8, 4.8):                                 # bolsos do peito
                ret(x0, 2.6, x0 + 2.4, 3.4, escuro, True)
                ret(x0 + 1.1, 3.4, x0 + 1.3, 5.6, escuro, True)
            ret(0, 10.4, 8, 12, escuro, True)                     # cós
        elif face == "south":
            ret(0, 10.4, 8, 12, escuro, True)
            ret(1.2, 0, 6.8, 0.6, escuro, True)                   # gola
    elif d in ("braco_d", "braco_e"):
        pele = np.array(PALETA["pele"], float)
        if face in ("north", "south", "east", "west"):
            ret(0, 9.0, 4, 12, pele)                              # mão
            ret(0, 8.4, 4, 9.0, np.array([-22, -20, -14.0]), True)  # punho
            externo = "east" if d == "braco_d" else "west"
            if face == externo:
                ret(0.6, 1.0, 3.4, 1.6, (40, 40, 46))             # título de ombro
                ret(1.0, 2.0, 3.0, 2.6, (176, 30, 36))            # faixa vermelha (infantaria)
                ret(1.3, 2.9, 2.7, 4.1, (40, 70, 140))            # emblema da divisão
                ret(1.75, 3.25, 2.25, 3.75, (230, 200, 60))
        elif face == "down":
            img[:] = pele
    elif d == "dedos":
        img -= 6
        if face == "north" and h > 3:
            for k in range(1, 4):
                img[int(h * k / 4)] -= 25
    elif d == "perna":
        if face in ("north", "south"):
            ret(1.9, 0, 2.1, 12, np.array([-14, -12, -8.0]), True)  # vinco
    elif d == "bolso":
        if face == "north":
            ret(0, 0, 2.8, 0.9, np.array([-14, -12, -8.0]), True)
            ret(1.3, 0.3, 1.5, 0.6, (60, 50, 34))
    elif d == "polaina" and face in ("east", "west", "north"):
        for y0 in (0.7, 2.1):
            ret(0.3, y0, 4.2, y0 + 0.45, np.array([-30, -30, -24.0]), True)
            ret(3.4, y0 - 0.05, 4.0, y0 + 0.5, PALETA["latao"])
    elif d in ("bolsa", "tampa"):
        if face == "north" and d == "tampa":
            ret(1.3, 0.55, 1.8, 1.0, PALETA["latao"])            # botão de pressão
    elif d == "mochila" and face == "south":
        ret(0, 0, 6.8, 2.0, np.array([-14, -14, -10.0]), True)   # aba
        for x0 in (1.2, 5.0):
            ret(x0, 0, x0 + 0.6, 5.2, np.array([-26, -26, -20.0]), True)
            ret(x0 - 0.1, 2.6, x0 + 0.7, 3.1, PALETA["latao"])
    elif d == "cinto" and face in ("east", "west", "south"):
        ret(0, 0.65, 8.6, 0.95, np.array([-20, -20, -16.0]), True)
    elif d == "cantil" and face in ("south", "east", "west"):
        ret(0, 1.4, 4, 1.8, PALETA["lona"])
        ret(0, 2.8, 4, 3.2, PALETA["lona"])
    elif d == "alca_mira" and face in ("north", "south"):
        img[min(h - 1, h // 3), w // 2] = (12, 12, 12)  # furo da mira
    elif d == "carregador" and face in ("east", "west"):
        for k in range(1, 4):
            img[int(h * k / 4)] -= 14
    elif d == "aba" and face in ("east", "west", "north", "south"):
        img += 8
    elif d == "bota" and face == "up":
        img[:] = np.array(PALETA["bota"]) + 10

    if d in DECALQUES_EXTRA:
        DECALQUES_EXTRA[d](img, c, face, w, h, ret, rng)

    # sombreado suave nas bordas de cada face
    if w > 3 and h > 3:
        img[[0, -1], :] *= 0.92
        img[:, [0, -1]] *= 0.92
    return np.clip(img, 0, 255).astype(np.uint8)


def criar_atlas(cubos, dens):
    """Distribui todas as faces numa textura (empacotamento em prateleiras)."""
    itens = []
    for ci, c in enumerate(cubos):
        for face in FACES:
            fw, fh = dims_face(c, face)
            d = getattr(c, "dens", dens)
            w, h = max(1, int(round(fw * d))), max(1, int(round(fh * d)))
            itens.append((ci, face, w, h))
    itens.sort(key=lambda it: (-it[3], -it[2]))
    area = sum(w * h for *_, w, h in itens)
    largura = 64
    while largura * largura < area * 1.35:
        largura *= 2
    x = y = alt_linha = 0
    pos = {}
    for ci, face, w, h in itens:
        if x + w > largura:
            x, y, alt_linha = 0, y + alt_linha, 0
        pos[(ci, face)] = (x, y, w, h)
        x += w
        alt_linha = max(alt_linha, h)
    altura = 64
    while altura < y + alt_linha:
        altura *= 2
    tex = np.zeros((altura, largura, 4), np.uint8)
    for (ci, face), (x, y, w, h) in pos.items():
        tex[y:y + h, x:x + w, :3] = pintar(cubos[ci], face, w, h)
        tex[y:y + h, x:x + w, 3] = 255
    return tex, pos


# ===========================================================================
# Exportação .bbmodel
# ===========================================================================
def uid():
    return str(uuid.uuid4())


def exportar_bbmodel(raiz, nome, arquivo, dens, caixa_visivel=(3, 3.5, 1.25)):
    cubos = [c for b in raiz.walk() for c in b.cubes]
    tex, pos = criar_atlas(cubos, dens)
    H, W = tex.shape[:2]
    buf = io.BytesIO()
    Image.fromarray(tex).save(buf, "PNG")
    png = buf.getvalue()
    (SAIDA / f"{nome}.png").write_bytes(png)

    elementos, uuids = [], {}
    for ci, c in enumerate(cubos):
        u = uid()
        uuids[id(c)] = u
        faces = {}
        for face in FACES:
            x, y, w, h = pos[(ci, face)]
            faces[face] = {"uv": [x, y, x + w, y + h], "texture": 0}
        el = {
            "name": c.name, "box_uv": False, "rescale": False, "locked": False,
            "render_order": "default", "allow_mirror_modeling": True,
            "from": [round(v, 4) for v in c.frm], "to": [round(v, 4) for v in c.to],
            "autouv": 0, "color": ci % 8,
            "origin": [round(v, 4) for v in (c.pivot or [(c.frm[i] + c.to[i]) / 2 for i in range(3)])],
            "faces": faces, "type": "cube", "uuid": u,
        }
        if c.rot:
            r = [0, 0, 0]
            r["xyz".index(c.rot[0])] = c.rot[1]
            el["rotation"] = r
        elementos.append(el)

    def grupo(b):
        return {
            "name": b.name, "origin": b.origin, "color": 0, "uuid": uid(), "export": True,
            "mirror_uv": False, "isOpen": True, "locked": False, "visibility": True, "autouv": 0,
            "children": [uuids[id(c)] for c in b.cubes] + [grupo(f) for f in b.children],
        }

    projeto = {
        "meta": {"format_version": "4.10", "model_format": "bedrock", "box_uv": False},
        "name": nome,
        "model_identifier": nome,
        "visible_box": list(caixa_visivel),
        "variable_placeholders": "",
        "variable_placeholder_buttons": [],
        "timeline_setups": [],
        "unhandled_root_fields": {},
        "resolution": {"width": W, "height": H},
        "elements": elementos,
        "outliner": [grupo(raiz)],
        "textures": [{
            "path": "", "name": f"{nome}.png", "folder": "", "namespace": "", "id": "0",
            "width": W, "height": H, "uv_width": W, "uv_height": H, "particle": False,
            "use_as_default": False, "layers_enabled": False, "sync_to_project": "",
            "render_mode": "default", "render_sides": "auto", "frame_time": 1,
            "frame_order_type": "loop", "frame_order": "", "frame_interpolate": False,
            "visible": True, "internal": True, "saved": False, "uuid": uid(),
            "relative_path": "", "source": "data:image/png;base64," + base64.b64encode(png).decode(),
        }],
    }
    (SAIDA / arquivo).write_text(json.dumps(projeto, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{arquivo}: {len(cubos)} cubos, textura {W}x{H}")
    return cubos, tex, pos


# ===========================================================================
# Renderizador (ray casting ortográfico) para as prévias
# ===========================================================================
def mapa_uv(face, lx, ly, lz, f, t):
    """Coordenadas (u, v) de 0..1 na face, como vistas de fora (padrão Minecraft)."""
    nx = (lx - f[0]) / max(t[0] - f[0], 1e-9)
    ny = (ly - f[1]) / max(t[1] - f[1], 1e-9)
    nz = (lz - f[2]) / max(t[2] - f[2], 1e-9)
    return {
        "north": (1 - nx, 1 - ny), "south": (nx, 1 - ny),
        "east": (1 - nz, 1 - ny), "west": (nz, 1 - ny),
        "up": (nx, nz), "down": (nx, 1 - nz),
    }[face]


def renderizar(cubos, tex, pos, yaw, pitch, largura, altura, arquivo, fundo=(222, 226, 232), margem=1.12):
    todos = np.vstack([cantos(c) for c in cubos])
    centro = (todos.max(0) + todos.min(0)) / 2
    a, b = math.radians(yaw), math.radians(pitch)
    frente = np.array([-math.sin(a) * math.cos(b), -math.sin(b), math.cos(a) * math.cos(b)])
    direita = np.cross(frente, [0, 1, 0]); direita /= np.linalg.norm(direita)
    cima = np.cross(direita, frente)
    proj = np.stack([(todos - centro) @ direita, (todos - centro) @ cima], 1)
    meia = np.abs(proj).max(0) * margem
    escala = max(meia[0] / (largura / 2), meia[1] / (altura / 2))

    px, py = np.meshgrid(np.arange(largura) + 0.5 - largura / 2, altura / 2 - (np.arange(altura) + 0.5))
    orig = centro + px[..., None] * escala * direita + py[..., None] * escala * cima - frente * 200
    orig = orig.reshape(-1, 3)
    n = orig.shape[0]
    melhor_t = np.full(n, np.inf)
    cor = np.zeros((n, 3))
    luz = np.array([0.45, 0.8, -0.4]); luz /= np.linalg.norm(luz)

    for ci, c in enumerate(cubos):
        R = matriz_rot(c)
        pv = np.array(c.pivot) if c.pivot else np.zeros(3)
        o = (orig - pv) @ R + pv           # para o espaço local do cubo
        d = frente @ R
        f, t = np.array(c.frm), np.array(c.to)
        with np.errstate(divide="ignore", invalid="ignore"):
            t1 = (f - o) / d
            t2 = (t - o) / d
        tmin = np.minimum(t1, t2); tmax = np.maximum(t1, t2)
        entrada = tmin.max(1); saida = tmax.min(1); eixo = tmin.argmax(1)
        hit = (entrada <= saida) & (entrada > 0) & (entrada < melhor_t)
        if not hit.any():
            continue
        idx = np.where(hit)[0]
        P = o[idx] + entrada[idx, None] * d
        ax = eixo[idx]
        sinal = -np.sign(d[ax])  # normal aponta contra o raio
        nomes = np.where(ax == 0, np.where(sinal > 0, "east", "west"),
                         np.where(ax == 1, np.where(sinal > 0, "up", "down"),
                                  np.where(sinal > 0, "south", "north")))
        normal_local = np.zeros((len(idx), 3)); normal_local[np.arange(len(idx)), ax] = sinal
        normal_mundo = normal_local @ R.T
        brilho = 0.55 + 0.45 * np.clip(normal_mundo @ luz, 0, 1)
        for face in FACES:
            m = nomes == face
            if not m.any():
                continue
            u, v = mapa_uv(face, P[m, 0], P[m, 1], P[m, 2], f, t)
            x, y, w, h = pos[(ci, face)]
            tx = np.clip((x + np.clip(u, 0, 0.9999) * w).astype(int), 0, tex.shape[1] - 1)
            ty = np.clip((y + np.clip(v, 0, 0.9999) * h).astype(int), 0, tex.shape[0] - 1)
            cor[idx[m]] = tex[ty, tx, :3] * brilho[m, None]
        melhor_t[idx] = entrada[idx]

    img = np.where(np.isinf(melhor_t)[:, None], np.array(fundo, float), cor)
    img = img.reshape(altura, largura, 3).clip(0, 255).astype(np.uint8)
    Image.fromarray(img).save(SAIDA / "previas" / arquivo)


def main():
    (SAIDA / "previas").mkdir(exist_ok=True)
    rifle = modelo_rifle()
    cub_r, tex_r, pos_r = exportar_bbmodel(rifle, "rifle_lee_enfield", "rifle_lee_enfield.bbmodel", dens=6)
    soldado = modelo_soldado()
    cub_s, tex_s, pos_s = exportar_bbmodel(soldado, "soldado_britanico", "soldado_britanico.bbmodel", dens=4)

    renderizar(cub_r, tex_r, pos_r, yaw=90, pitch=5, largura=1400, altura=420, arquivo="rifle_lado.png")
    renderizar(cub_r, tex_r, pos_r, yaw=55, pitch=22, largura=1200, altura=700, arquivo="rifle_3d.png")
    renderizar(cub_s, tex_s, pos_s, yaw=-30, pitch=12, largura=700, altura=1000, arquivo="soldado_frente.png")
    renderizar(cub_s, tex_s, pos_s, yaw=-150, pitch=12, largura=700, altura=1000, arquivo="soldado_costas.png")
    renderizar(cub_s, tex_s, pos_s, yaw=-90, pitch=5, largura=700, altura=1000, arquivo="soldado_lado.png")


if __name__ == "__main__":
    main()
    import gerar_alemao_tiger  # noqa: E402  (modelos alemães usam este arquivo como base)
    gerar_alemao_tiger.main()
