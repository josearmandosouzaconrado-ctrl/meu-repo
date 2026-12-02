#!/usr/bin/env python3
"""
Gera os arquivos do add-on "Campanha WW2" (Minecraft Bedrock):

  RP/ (resource pack): modelos .geo.json, texturas, ícones, entidades de cliente,
       uniformes e armas 3D (attachables), animações e textos.
  BP/ (behavior pack): entidades, itens, construções (scripts/construcoes.js).

Os scripts do jogo (BP/scripts/*.js, exceto construcoes.js) são escritos à mão.
Uso:  python3 gerar_addon.py
"""
import copy
import json
import math
import sys
import uuid
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parent
sys.path.insert(0, str(RAIZ.parent / "blockbench" / "ferramentas"))
sys.path.insert(0, str(AQUI))

import gerar_modelos as gm                 # noqa: E402
import gerar_alemao_tiger as ga            # noqa: E402
import gerar_americano_sherman as gu       # noqa: E402
from gerar_modelos import Bone, Cube, cantos, transformar  # noqa: E402
import construcoes as K                    # noqa: E402

RP, BP = RAIZ / "RP", RAIZ / "BP"
FACCOES = ("eua", "uk", "de")
NOME_FACCAO = {"eua": "Americano", "uk": "Britânico", "de": "Alemão"}
VERSAO = [1, 0, 1]
NS = uuid.UUID("6f7a1c2e-0b7e-4d51-9a3c-2f4b8f2e9d10")


def uid(nome):
    return str(uuid.uuid5(NS, nome))


def salvar_json(caminho, dados):
    caminho.parent.mkdir(parents=True, exist_ok=True)
    caminho.write_text(json.dumps(dados, ensure_ascii=False, indent=2), encoding="utf-8")


def r(v):
    return [round(float(x), 4) for x in v]


# ===========================================================================
# Conversão para geometria Bedrock (.geo.json)
# ===========================================================================
class Modelo:
    """Árvore de grupos + textura (atlas) pronta para exportar."""

    def __init__(self, nome, raiz, dens, caminho_textura):
        self.nome = nome
        self.raiz = raiz
        self.cubos = [c for b in raiz.walk() for c in b.cubes]
        self.indice = {id(c): i for i, c in enumerate(self.cubos)}
        self.tex, self.pos = gm.criar_atlas(self.cubos, dens)
        self.H, self.W = self.tex.shape[:2]
        self.caminho_textura = caminho_textura
        destino = RP / f"{caminho_textura}.png"
        destino.parent.mkdir(parents=True, exist_ok=True)
        Image.fromarray(self.tex).save(destino)

    def uv(self, c):
        ci = self.indice[id(c)]
        faces = {}
        for face in gm.FACES:
            x, y, w, h = self.pos[(ci, face)]
            if face in ("up", "down"):
                faces[face] = {"uv": [x + w, y + h], "uv_size": [-w, -h]}
            else:
                faces[face] = {"uv": [x, y], "uv_size": [w, h]}
        return faces

    def cubo_geo(self, c, inflar=0.0):
        f, t = c.frm, c.to
        d = {"origin": r([-t[0], f[1], f[2]]), "size": r([t[i] - f[i] for i in range(3)]), "uv": self.uv(c)}
        if inflar:
            d["inflate"] = inflar
        if c.rot:
            rot = [0.0, 0.0, 0.0]
            rot["xyz".index(c.rot[0])] = c.rot[1]
            d["rotation"] = r([-rot[0], -rot[1], rot[2]])
            d["pivot"] = r([-c.pivot[0], c.pivot[1], c.pivot[2]])
        return d

    def geo(self, identificador, bones=None, limites=(3, 3.5, 1.5)):
        """bones: lista de (nome, pivô, pai, [cubos], inflar, extra) — padrão: a árvore toda."""
        if bones is None:
            bones = []

            def andar(b, pai):
                bones.append((b.name, b.origin, pai, b.cubes, 0.0, None))
                for f in b.children:
                    andar(f, b.name)
            andar(self.raiz, None)
        lista = []
        for nome, pivo, pai, cubos, inflar, extra in bones:
            bd = {"name": nome, "pivot": r([-pivo[0], pivo[1], pivo[2]])}
            if pai:
                bd["parent"] = pai
            if cubos:
                bd["cubes"] = [self.cubo_geo(c, inflar(c) if callable(inflar) else inflar) for c in cubos]
            if extra:
                bd.update(extra)
            lista.append(bd)
        larg, alt, off = limites
        return {
            "format_version": "1.12.0",
            "minecraft:geometry": [{
                "description": {
                    "identifier": identificador, "texture_width": self.W, "texture_height": self.H,
                    "visible_bounds_width": larg, "visible_bounds_height": alt,
                    "visible_bounds_offset": [0, off, 0],
                },
                "bones": lista,
            }],
        }


def bone(raiz, nome):
    for b in raiz.walk():
        if b.name == nome:
            return b
    raise KeyError(nome)


# ===========================================================================
# Modelos novos: oficiais, civis, trem, projéteis, armas na mão
# ===========================================================================
gm.PALETA.update({
    "verde_escuro": (52, 70, 52), "couro_marrom": (96, 62, 34), "camisa": (224, 222, 210),
    "colete": (84, 64, 48), "calca_civil": (82, 82, 88), "vestido_azul": (70, 92, 150),
    "vestido_vermelho": (160, 52, 52), "avental": (236, 232, 220), "loco_preto": (34, 34, 38),
    "loco_vermelho": (150, 30, 28), "madeira_vagao": (110, 74, 44), "carvao": (24, 24, 24),
    "tracador": (255, 214, 90), "cabelo_castanho": (92, 60, 36), "cabelo_loiro": (200, 166, 96),
})

EQUIPAMENTO = ("cinto", "fivela", "bolsa", "tampa_bolsa", "suspensorio", "mochila", "cantil", "tampa_cantil",
               "porta_", "bainha", "cartucheira", "bornal", "copo_cantil", "marmita", "mascara_gas", "tampa_mascara",
               "cabo_pa", "capa_pa", "granada", "alavanca_granada", "estojo")


def oficial(modelo_soldado, faccao):
    raiz = copy.deepcopy(modelo_soldado)
    corpo = bone(raiz, "body")
    corpo.cubes = [c for c in corpo.cubes if not c.name.startswith(EQUIPAMENTO)]
    cabeca = bone(raiz, "head")
    cabeca.children = []
    braco = bone(raiz, "rightArm")
    braco.children = []
    braco.cubes = [c for c in braco.cubes if c.name != "dedos"]
    copa, faixa, viseira, insignia, couro = {
        "uk": ("la", "couro", "couro", "latao", "couro_marrom"),
        "eua": ("od_la", "couro_marrom", "couro_marrom", "latao", "couro_marrom"),
        "de": ("feldgrau", "verde_escuro", "couro_preto", "aluminio", "couro_preto"),
    }[faccao]
    cabeca.cubes += [
        Cube("quepe_faixa", [-4.3, 30.2, -4.3], [4.3, 31.4, 4.3], faixa),
        Cube("quepe_copa", [-4.8, 31.4, -5.0], [4.8, 32.8, 4.6], copa),
        Cube("quepe_topo", [-4.4, 32.8, -4.6], [4.4, 33.2, 4.2], copa),
        Cube("quepe_viseira", [-3.8, 29.9, -6.0], [3.8, 30.3, -4.2], viseira),
        Cube("quepe_insignia", [-0.6, 31.5, -5.15], [0.6, 32.3, -4.95], insignia),
    ]
    corpo.cubes += [
        Cube("cinto_oficial", [-4.3, 12.4, -2.3], [4.3, 13.6, 2.3], couro),
        Cube("fivela_oficial", [-0.7, 12.3, -2.45], [0.7, 13.7, -2.3], insignia),
        Cube("coldre", [4.2, 9.8, -1.0], [4.8, 12.6, 1.0], couro),
        Cube("binoculo", [-3.6, 16.5, -3.2], [-1.6, 18.7, -2.2], "couro_preto"),
    ]
    if faccao != "de":
        corpo.cubes.append(Cube("talabarte", [-0.45, 12.0, -2.32], [0.45, 25.0, -2.05], couro, rot=("z", 32),
                                pivot=[0, 18.5, -2.2]))
    raiz.name = f"oficial_{faccao}"
    return raiz


def civil(papel):
    C = Cube
    cabeca = [C("cabeca", [-4, 24, -4], [4, 32, 4], "pele", decal=f"cabeca_{papel}")]
    if papel == "pai":
        roupa, calca = "camisa", "calca_civil"
        corpo = [C("camisa", [-4, 12, -2], [4, 24, 2], "camisa"),
                 C("colete", [-4.15, 13, -2.15], [4.15, 22.5, 2.15], "colete", decal="colete")]
        cabeca.append(C("boina", [-4.4, 31.4, -5.2], [4.4, 32.6, 4.4], "calca_civil"))
        pernas = lambda l, x0, x1: [C(f"perna_{l}", [x0, 0, -2], [x1, 12, 2], calca, decal="perna"),
                                    C(f"sapato_{l}", [x0 - 0.2, 0, -2.5], [x1 + 0.2, 1.4, 2.2], "bota", decal="bota")]
    else:
        roupa = "vestido_azul" if papel == "mae" else "vestido_vermelho"
        corpo = [C("vestido", [-4, 12, -2], [4, 24, 2], roupa),
                 C("saia", [-4.4, 5, -2.5], [4.4, 12.5, 2.5], roupa)]
        if papel == "mae":
            corpo.append(C("avental", [-3.2, 6, -2.7], [3.2, 18, -2.4], "avental"))
            cabeca.append(C("coque", [-1.6, 29, 4], [1.6, 32, 5.4], "cabelo_castanho"))
        else:
            cabeca += [C("tranca_d", [3.2, 23, 3], [4.4, 29, 4.2], "cabelo_loiro"),
                       C("tranca_e", [-4.4, 23, 3], [-3.2, 29, 4.2], "cabelo_loiro")]
        pernas = lambda l, x0, x1: [C(f"perna_{l}", [x0, 0, -2], [x1, 12, 2], "pele"),
                                    C(f"sapato_{l}", [x0 - 0.2, 0, -2.5], [x1 + 0.2, 1.4, 2.2], "bota", decal="bota")]
    braco = lambda l, x0, x1: [C(f"braco_{l}", [x0, 12, -2], [x1, 24, 2], roupa, decal="braco_civil")]
    return Bone(f"civil_{papel}", [0, 0, 0], children=[
        Bone("body", [0, 24, 0], corpo, children=[
            Bone("head", [0, 24, 0], cabeca),
            Bone("rightArm", [5, 22, 0], braco("d", 4, 8)),
            Bone("leftArm", [-5, 22, 0], braco("e", -8, -4)),
            Bone("rightLeg", [1.9, 12, 0], pernas("d", 0, 4)),
            Bone("leftLeg", [-1.9, 12, 0], pernas("e", -4, 0)),
        ]),
    ])


def trem():
    C = Cube
    cil = ga.octogono
    loco = [
        C("chassi", [-13, 14, -84], [13, 18, -20], "loco_preto"),
        C("cabine", [-13, 18, -40], [13, 46, -20], "loco_preto", decal="cabine"),
        C("teto_cabine", [-15, 46, -42], [15, 48, -18], "loco_preto"),
        C("limpa_trilhos", [-12, 6, -90], [12, 14, -84], "loco_vermelho"),
        C("para_choque_d", [6, 14, -88], [10, 18, -84], "aco"),
        C("para_choque_e", [-10, 14, -88], [-6, 18, -84], "aco"),
        C("farol", [-2.5, 40, -84], [2.5, 45, -80], "metal", decal="farol"),
    ]
    loco += cil("caldeira", [0, 30, -82], 10, 42, "z", "loco_preto", passos=ga.PASSOS_5)
    loco += cil("caixa_fumaca", [0, 30, -84], 10.5, 3, "z", "metal", passos=ga.PASSOS_5)
    loco += cil("chamine", [0, 38, -74], 3.2, 12, "y", "loco_preto")
    loco += cil("domo", [0, 38, -58], 4.2, 5, "y", "latao")
    for lado in (-1, 1):
        nl = "d" if lado > 0 else "e"
        for k, z in enumerate((-72, -56, -40, -26)):
            xs = 11 if lado > 0 else -13
            loco += cil(f"roda_loco_{nl}_{k}", [xs, 8, z], 7.5 if k < 3 else 5.5, 2, "x", "loco_vermelho")
        loco.append(C(f"biela_{nl}", [12.8 if lado > 0 else -14.0, 7, -74], [14.0 if lado > 0 else -12.8, 9, -38],
                      "aco"))
    tender = [
        C("tender", [-12, 12, -18], [12, 34, 6], "loco_preto"),
        C("carvao", [-11, 34, -16], [11, 37, 4], "carvao"),
        C("chassi_tender", [-12, 6, -18], [12, 12, 6], "loco_preto"),
    ]
    vagao = [
        C("piso_vagao", [-16, 12, 10], [16, 16, 110], "madeira_vagao", decal="tabuas"),
        C("lado_d", [14.5, 16, 10], [16, 34, 110], "madeira_vagao", decal="tabuas"),
        C("lado_e", [-16, 16, 10], [-14.5, 34, 110], "madeira_vagao", decal="tabuas"),
        C("frente_vagao", [-16, 16, 10], [16, 34, 11.5], "madeira_vagao", decal="tabuas"),
        C("fundo_vagao", [-16, 16, 108.5], [16, 34, 110], "madeira_vagao", decal="tabuas"),
        C("banco_d", [8, 16, 20], [14.5, 22, 100], "madeira_vagao"),
        C("banco_e", [-14.5, 16, 20], [-8, 22, 100], "madeira_vagao"),
        C("chassi_vagao", [-14, 8, 12], [14, 12, 108], "loco_preto"),
    ]
    for lado in (-1, 1):
        nl = "d" if lado > 0 else "e"
        for k, z in enumerate((18, 30, 90, 102)):
            xs = 13 if lado > 0 else -15
            vagao += cil(f"roda_vagao_{nl}_{k}", [xs, 6, z], 5, 2, "x", "loco_vermelho")
    for lado in (-1, 1):
        for k, z in enumerate((-60, -30, -5)):
            pass
    return Bone("trem", [0, 0, 0], children=[Bone("locomotiva", [0, 0, 0], loco), Bone("tender", [0, 0, 0], tender),
                                             Bone("vagao", [0, 0, 0], vagao)])


def projetil(nome, tamanho, mat):
    a, b = tamanho
    return Bone(nome, [0, 0, 0], [Cube(nome, [-a, -a, -b], [a, a, b], mat)])


def arma_na_mao(pecas, nome):
    """Fuzil em tamanho real para segurar: cabo na origem, cano para frente (-Z)."""
    esc = 0.45
    ps = [transformar(c, esc) for c in pecas]
    # posição do gatilho no modelo original: (y ~ 1.4, z ~ 1.0)
    ps = [transformar(c, 1.0, desloc=(0, -1.4 * esc, -1.0 * esc)) for c in ps]
    return Bone(nome, [0, 0, 0], ps)


# ===========================================================================
# Decalques dos modelos novos
# ===========================================================================
def _rosto(img, ret, rng, pele, cabelo, olhos, comprido=False, batom=False):
    img[:] = np.array(pele, float) + rng.normal(0, 4, img.shape[:2] + (1,))
    ret(0, 0, 8, 1.2, cabelo)
    ret(1.0, 3.3, 3.0, 3.6, np.array(cabelo) * 0.85)
    ret(5.0, 3.3, 7.0, 3.6, np.array(cabelo) * 0.85)
    ret(1.0, 3.9, 3.0, 4.8, (240, 240, 236))
    ret(5.0, 3.9, 7.0, 4.8, (240, 240, 236))
    ret(2.0, 3.9, 3.0, 4.8, olhos)
    ret(5.0, 3.9, 6.0, 4.8, olhos)
    ret(3.5, 4.4, 4.5, 5.6, np.array(pele) * 0.86)
    ret(2.8, 6.3, 5.2, 6.65, (180, 70, 70) if batom else (148, 84, 70))
    if comprido:
        ret(0, 0, 1.0, 5.5, cabelo)
        ret(7.0, 0, 8, 5.5, cabelo)


def dec_cabeca_familia(papel):
    pele = (222, 176, 138)
    cabelo = {"mae": (92, 60, 36), "pai": (70, 50, 34), "irma": (200, 166, 96)}[papel]
    olhos = {"mae": (80, 110, 70), "pai": (70, 96, 140), "irma": (70, 110, 160)}[papel]

    def f(img, c, face, w, h, ret, rng):
        img[:] = np.array(pele, float) + rng.normal(0, 4, (h, w, 1))
        if face == "north":
            _rosto(img, ret, rng, pele, cabelo, olhos, comprido=papel != "pai", batom=papel == "mae")
            if papel == "pai":
                ret(2.4, 5.9, 5.6, 6.2, (80, 56, 40))   # bigode
        elif face in ("east", "west"):
            ret(0, 0, 8, 2.6 if papel == "pai" else 6.0, cabelo)
            ret(3.4, 3.4, 4.6, 5.4, np.array(pele) * 0.82)
        elif face == "south":
            ret(0, 0, 8, 3.0 if papel == "pai" else 7.0, cabelo)
        elif face == "up":
            img[:] = np.array(cabelo, float) + rng.normal(0, 6, (h, w, 1))
    return f


def dec_braco_civil(img, c, face, w, h, ret, rng):
    pele = np.array((222, 176, 138), float)
    if face in ("north", "south", "east", "west"):
        ret(0, 6.0, 4, 12, pele)
    elif face == "down":
        img[:] = pele


def dec_colete(img, c, face, w, h, ret, rng):
    if face == "north":
        ret(3.4, 0, 4.6, 9.5, np.array(gm.PALETA["camisa"]))
        for y in (2, 4, 6, 8):
            ret(3.0, y, 3.3, y + 0.3, (40, 30, 20))


def dec_tabuas(img, c, face, w, h, ret, rng):
    if face in ("east", "west", "north", "south"):
        img[::4] *= 0.75
    elif face == "up":
        img[:, ::4] *= 0.75


def dec_cabine(img, c, face, w, h, ret, rng):
    if face in ("east", "west"):
        S = h / 28
        img[int(4 * S):int(12 * S), int(w * 0.3):int(w * 0.7)] = (60, 80, 100)
    if face == "north":
        S = h / 28
        img[int(4 * S):int(10 * S), int(w * 0.1):int(w * 0.35)] = (60, 80, 100)
        img[int(4 * S):int(10 * S), int(w * 0.65):int(w * 0.9)] = (60, 80, 100)


for _p in ("mae", "pai", "irma"):
    gm.DECALQUES_EXTRA[f"cabeca_{_p}"] = dec_cabeca_familia(_p)
gm.DECALQUES_EXTRA.update({"braco_civil": dec_braco_civil, "colete": dec_colete, "tabuas": dec_tabuas,
                           "cabine": dec_cabine})


# ===========================================================================
# Ícones dos itens
# ===========================================================================
def renderizar_icone(cubos, tex, pos, yaw, pitch, arquivo, tamanho=32, girar=0):
    gm.SAIDA = AQUI / "_tmp"
    (gm.SAIDA / "previas").mkdir(parents=True, exist_ok=True)
    gm.renderizar(cubos, tex, pos, yaw=yaw, pitch=pitch, largura=160, altura=160, arquivo="icone.png",
                  fundo=(255, 0, 255), margem=1.05)
    img = Image.open(gm.SAIDA / "previas" / "icone.png").convert("RGBA")
    a = np.array(img)
    fundo = (a[..., 0] == 255) & (a[..., 1] == 0) & (a[..., 2] == 255)
    a[fundo, 3] = 0
    img = Image.fromarray(a)
    if girar:
        img = img.rotate(girar, resample=Image.NEAREST, expand=True)
    bbox = img.getbbox()
    img = img.crop(bbox)
    lado = max(img.size)
    q = Image.new("RGBA", (lado, lado), (0, 0, 0, 0))
    q.paste(img, ((lado - img.width) // 2, (lado - img.height) // 2))
    q = q.resize((tamanho, tamanho), Image.LANCZOS)
    a = np.array(q)
    a[..., 3] = np.where(a[..., 3] > 100, 255, 0)
    destino = RP / "textures" / "items" / f"{arquivo}.png"
    destino.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(a).save(destino)


def subconjunto(modelo, cubos):
    """Prepara (cubos, tex, pos) de um subconjunto de cubos do atlas do modelo."""
    pos = {}
    for k, c in enumerate(cubos):
        ci = modelo.indice[id(c)]
        for face in gm.FACES:
            pos[(k, face)] = modelo.pos[(ci, face)]
    return cubos, modelo.tex, pos


def icone_desenhado(nome, desenho):
    img = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    desenho(ImageDraw.Draw(img))
    destino = RP / "textures" / "items" / f"{nome}.png"
    img.save(destino)


# ===========================================================================
# JSON: entidades de cliente, attachables, animações
# ===========================================================================
def client_entity(ident, texturas, geometrias, animacoes=None, animar=None, controlador="controller.render.default",
                  material="entity_alphatest", pre=None, ovo=("#4a5a30", "#20281a")):
    d = {
        "identifier": ident,
        "materials": {"default": material},
        "textures": texturas,
        "geometry": geometrias,
        "render_controllers": [controlador],
        "spawn_egg": {"base_color": ovo[0], "overlay_color": ovo[1]},
    }
    scripts = {}
    if animacoes:
        d["animations"] = animacoes
    if animar:
        scripts["animate"] = animar
    if pre:
        scripts["pre_animation"] = pre
    if scripts:
        d["scripts"] = scripts
    return {"format_version": "1.10.0", "minecraft:client_entity": {"description": d}}


ANIM_HUMANOIDE = {
    "olhar": "animation.humanoid.look_at_target.default",
    "andar": "animation.humanoid.move",
    "montado_pernas": "animation.humanoid.riding.legs",
    "montado_bracos": "animation.humanoid.riding.arms",
}
ANIMAR_HUMANOIDE = ["olhar", {"andar": "!q.is_riding"}, {"montado_pernas": "q.is_riding"}]
PRE_HUMANOIDE = ["variable.tcos0 = (Math.cos(query.modified_distance_moved * 38.17) * query.modified_move_speed / 1.0) * 57.3;"]


def render_controller_variantes(nome, chaves):
    return {
        "format_version": "1.10.0",
        "render_controllers": {
            nome: {
                "arrays": {
                    "geometries": {"Array.geos": [f"Geometry.{k}" for k in chaves]},
                    "textures": {"Array.texs": [f"Texture.{k}" for k in chaves]},
                },
                "geometry": "Array.geos[query.variant]",
                "materials": [{"*": "Material.default"}],
                "textures": ["Array.texs[query.variant]"],
            }
        },
    }


# ===========================================================================
# JSON: comportamento (entidades e itens)
# ===========================================================================
def ent(ident, componentes, grupos=None, eventos=None, spawnavel=True):
    d = {"description": {"identifier": ident, "is_spawnable": spawnavel, "is_summonable": True}}
    if grupos:
        d["component_groups"] = grupos
    d["components"] = componentes
    if eventos:
        d["events"] = eventos
    return {"format_version": "1.21.0", "minecraft:entity": d}


def alvo(*familias):
    return {"any_of": [{"test": "is_family", "subject": "other", "value": f} for f in familias]}


def grupos_variantes(chaves):
    grupos = {f"ww2:{k}": {"minecraft:variant": {"value": i}} for i, k in enumerate(chaves)}
    eventos = {f"ww2:{k}": {"remove": {"component_groups": [f"ww2:{o}" for o in chaves if o != k]},
                            "add": {"component_groups": [f"ww2:{k}"]}} for k in chaves}
    return grupos, eventos


BASE_HUMANOIDE = {
    "minecraft:collision_box": {"width": 0.6, "height": 1.9},
    "minecraft:physics": {},
    "minecraft:pushable": {"is_pushable": True, "is_pushable_by_piston": True},
    "minecraft:persistent": {},
    "minecraft:nameable": {},
    "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0},
    "minecraft:movement.basic": {},
    "minecraft:navigation.walk": {"can_path_over_water": True, "avoid_water": True, "avoid_damage_blocks": True},
    "minecraft:jump.static": {},
    "minecraft:can_climb": {},
    "minecraft:behavior.float": {"priority": 0},
    "minecraft:behavior.look_at_player": {"priority": 8, "look_distance": 10, "probability": 0.6},
    "minecraft:behavior.random_look_around": {"priority": 9},
}
IMUNE = {"minecraft:damage_sensor": {"triggers": {"cause": "all", "deals_damage": "no"}}}


def entidade_soldado():
    grupos, eventos = grupos_variantes(FACCOES)
    combate = lambda fam, alvos: {
        "minecraft:type_family": {"family": ["ww2_soldado", fam, "mob"] + (["monster"] if fam == "ww2_inimigo" else [])},
        "minecraft:behavior.nearest_attackable_target": {
            "priority": 2, "must_see": True, "reselect_targets": True, "within_radius": 40, "scan_interval": 10,
            "entity_types": [{"filters": alvo(*alvos), "max_dist": 40}]},
        "minecraft:behavior.ranged_attack": {"priority": 3, "attack_interval_min": 1.4, "attack_interval_max": 3.0,
                                             "attack_radius": 28, "speed_multiplier": 1.0},
        "minecraft:shooter": {"def": "ww2:bala_soldado"},
        "minecraft:behavior.random_stroll": {"priority": 7, "speed_multiplier": 0.8},
    }
    grupos.update({
        "ww2:inimigo": combate("ww2_inimigo", ("player", "ww2_aliado")),
        "ww2:aliado": combate("ww2_aliado", ("ww2_inimigo",)),
        "ww2:treino": {"minecraft:type_family": {"family": ["ww2_soldado", "ww2_inimigo", "mob"]},
                       "minecraft:movement": {"value": 0.0}},
        "ww2:parado": {"minecraft:type_family": {"family": ["ww2_soldado", "ww2_civil", "mob"]},
                       "minecraft:movement": {"value": 0.0}, **IMUNE},
        "ww2:sumir": {"minecraft:instant_despawn": {}},
    })
    papeis = ("ww2:inimigo", "ww2:aliado", "ww2:treino", "ww2:parado")
    for p in papeis:
        eventos[p] = {"remove": {"component_groups": [o for o in papeis if o != p]}, "add": {"component_groups": [p]}}
    eventos["ww2:sumir"] = {"add": {"component_groups": ["ww2:sumir"]}}
    comp = dict(BASE_HUMANOIDE)
    comp.update({
        "minecraft:type_family": {"family": ["ww2_soldado", "mob"]},
        "minecraft:health": {"value": 16, "max": 16},
        "minecraft:movement": {"value": 0.25},
        "minecraft:variant": {"value": 0},
        "minecraft:behavior.hurt_by_target": {"priority": 1},
    })
    return ent("ww2:soldado", comp, grupos, eventos)


def entidade_npc(ident, chaves, escalas=None):
    grupos, eventos = grupos_variantes(chaves)
    for k, esc in (escalas or {}).items():
        grupos[f"ww2:{k}"]["minecraft:scale"] = {"value": esc}
    comp = dict(BASE_HUMANOIDE)
    comp.update({
        "minecraft:type_family": {"family": ["ww2_civil", "mob"]},
        "minecraft:health": {"value": 40, "max": 40},
        "minecraft:movement": {"value": 0.2},
        "minecraft:variant": {"value": 0},
        **IMUNE,
    })
    grupos["ww2:sumir"] = {"minecraft:instant_despawn": {}}
    eventos["ww2:sumir"] = {"add": {"component_groups": ["ww2:sumir"]}}
    return ent(ident, comp, grupos, eventos)


def entidade_trem(assentos):
    comp = {
        "minecraft:type_family": {"family": ["ww2_veiculo", "inanimate"]},
        "minecraft:collision_box": {"width": 2.0, "height": 2.0},
        "minecraft:health": {"value": 1000, "max": 1000},
        "minecraft:physics": {},
        "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
        "minecraft:knockback_resistance": {"value": 1.0},
        "minecraft:persistent": {},
        "minecraft:rideable": {"seat_count": len(assentos), "family_types": ["player", "ww2_soldado"],
                               "interact_text": "Embarcar", "pull_in_entities": False,
                               "seats": assentos},
        **IMUNE,
    }
    grupos = {"ww2:sumir": {"minecraft:instant_despawn": {}}}
    return ent("ww2:trem", comp, grupos, {"ww2:sumir": {"add": {"component_groups": ["ww2:sumir"]}}})


def entidade_tanque(ident, assento, vida_inimigo, largura):
    comp = {
        "minecraft:type_family": {"family": ["ww2_tanque", "mob"]},
        "minecraft:collision_box": {"width": largura, "height": 2.6},
        "minecraft:health": {"value": vida_inimigo, "max": vida_inimigo},
        "minecraft:physics": {},
        "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
        "minecraft:knockback_resistance": {"value": 1.0},
        "minecraft:persistent": {},
        "minecraft:movement": {"value": 0.12},
        "minecraft:movement.basic": {},
        "minecraft:navigation.walk": {"avoid_water": True},
        "minecraft:jump.static": {},
        "minecraft:breathable": {"breathes_water": True, "breathes_air": True, "total_supply": 15, "suffocate_time": 0},
        "minecraft:damage_sensor": {"triggers": [
            {"cause": "projectile", "deals_damage": "no"},
            {"cause": "fall", "deals_damage": "no"},
            {"cause": "suffocation", "deals_damage": "no"},
            {"cause": "entity_attack", "deals_damage": "no"},
        ]},
    }
    grupos = {
        "ww2:jogador": {
            "minecraft:type_family": {"family": ["ww2_tanque", "ww2_aliado", "mob"]},
            "minecraft:health": {"value": 400, "max": 400},
            "minecraft:movement": {"value": 0.16},
            "minecraft:rideable": {"seat_count": 1, "family_types": ["player"], "interact_text": "Entrar no tanque",
                                   "seats": [assento]},
            "minecraft:input_ground_controlled": {},
        },
        "ww2:inimigo": {
            "minecraft:type_family": {"family": ["ww2_tanque", "ww2_inimigo", "mob", "monster"]},
            "minecraft:behavior.nearest_attackable_target": {
                "priority": 2, "must_see": True, "reselect_targets": True, "within_radius": 56, "scan_interval": 10,
                "entity_types": [{"filters": alvo("player", "ww2_aliado"), "max_dist": 56}]},
            "minecraft:behavior.ranged_attack": {"priority": 3, "attack_interval_min": 4.0, "attack_interval_max": 7.0,
                                                 "attack_radius": 48, "speed_multiplier": 0.8},
            "minecraft:shooter": {"def": "ww2:projetil_canhao_inimigo"},
            "minecraft:behavior.random_stroll": {"priority": 7, "speed_multiplier": 0.6},
        },
        "ww2:sumir": {"minecraft:instant_despawn": {}},
    }
    eventos = {
        "ww2:jogador": {"remove": {"component_groups": ["ww2:inimigo"]}, "add": {"component_groups": ["ww2:jogador"]}},
        "ww2:inimigo": {"remove": {"component_groups": ["ww2:jogador"]}, "add": {"component_groups": ["ww2:inimigo"]}},
        "ww2:sumir": {"add": {"component_groups": ["ww2:sumir"]}},
    }
    return ent(ident, comp, grupos, eventos)


def entidade_projetil(ident, dano, forca, gravidade, incerteza, tamanho=0.15):
    comp = {
        "minecraft:type_family": {"family": ["ww2_projetil"]},
        "minecraft:collision_box": {"width": tamanho, "height": tamanho},
        "minecraft:projectile": {
            "on_hit": {"impact_damage": {"damage": dano, "knockback": True, "destroy_on_hit": True},
                       "remove_on_hit": {}},
            "power": forca, "gravity": gravidade, "inertia": 1.0, "liquid_inertia": 0.6,
            "uncertainty_base": incerteza, "uncertainty_multiplier": 0, "anchor": 1, "offset": [0, -0.1, 0],
        },
        "minecraft:physics": {},
        "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
        "minecraft:timer": {"looping": False, "time": 4, "time_down_event": {"event": "ww2:sumir"}},
    }
    return ent(ident, comp, {"ww2:sumir": {"minecraft:instant_despawn": {}}},
               {"ww2:sumir": {"add": {"component_groups": ["ww2:sumir"]}}}, spawnavel=False)


def item(ident, nome, icone, extra=None, categoria="equipment", pilha=1):
    comp = {
        "minecraft:icon": icone,
        "minecraft:display_name": {"value": nome},
        "minecraft:max_stack_size": pilha,
    }
    comp.update(extra or {})
    return {"format_version": "1.21.40",
            "minecraft:item": {"description": {"identifier": ident, "menu_category": {"category": categoria}},
                               "components": comp}}


# ===========================================================================
# Principal
# ===========================================================================
def main():
    item_textures = {}
    lang = ["## Campanha WW2"]

    # ----------------------------------------------------------- soldados
    soldados_raiz = {"eua": gu.modelo_soldado_americano(), "uk": gm.modelo_soldado(), "de": ga.modelo_soldado_alemao()}
    soldados = {}
    for f, raiz in soldados_raiz.items():
        m = Modelo(f"soldado_{f}", raiz, 4, f"textures/ww2/soldado_{f}")
        soldados[f] = m
        salvar_json(RP / "models/entity" / f"soldado_{f}.geo.json", m.geo(f"geometry.ww2.soldado_{f}"))
    salvar_json(RP / "entity/soldado.entity.json", client_entity(
        "ww2:soldado", {f: f"textures/ww2/soldado_{f}" for f in FACCOES},
        {f: f"geometry.ww2.soldado_{f}" for f in FACCOES}, ANIM_HUMANOIDE, ANIMAR_HUMANOIDE,
        "controller.render.ww2_variante", pre=PRE_HUMANOIDE))
    salvar_json(BP / "entities/soldado.json", entidade_soldado())
    lang.append("entity.ww2:soldado.name=Soldado")

    # ----------------------------------------------------------- oficiais
    for f, raiz in soldados_raiz.items():
        m = Modelo(f"oficial_{f}", oficial(raiz, f), 4, f"textures/ww2/oficial_{f}")
        salvar_json(RP / "models/entity" / f"oficial_{f}.geo.json", m.geo(f"geometry.ww2.oficial_{f}"))
    salvar_json(RP / "entity/oficial.entity.json", client_entity(
        "ww2:oficial", {f: f"textures/ww2/oficial_{f}" for f in FACCOES},
        {f: f"geometry.ww2.oficial_{f}" for f in FACCOES}, ANIM_HUMANOIDE, ANIMAR_HUMANOIDE,
        "controller.render.ww2_variante", pre=PRE_HUMANOIDE))
    salvar_json(BP / "entities/oficial.json", entidade_npc("ww2:oficial", FACCOES))
    lang.append("entity.ww2:oficial.name=Oficial")

    # ----------------------------------------------------------- família
    papeis = ("mae", "pai", "irma")
    for p in papeis:
        m = Modelo(f"civil_{p}", civil(p), 4, f"textures/ww2/civil_{p}")
        salvar_json(RP / "models/entity" / f"civil_{p}.geo.json", m.geo(f"geometry.ww2.civil_{p}"))
    salvar_json(RP / "entity/civil.entity.json", client_entity(
        "ww2:civil", {p: f"textures/ww2/civil_{p}" for p in papeis},
        {p: f"geometry.ww2.civil_{p}" for p in papeis}, ANIM_HUMANOIDE, ANIMAR_HUMANOIDE,
        "controller.render.ww2_civil", pre=PRE_HUMANOIDE, ovo=("#c8a070", "#5a3c24")))
    salvar_json(BP / "entities/civil.json", entidade_npc("ww2:civil", papeis, escalas={"irma": 0.72}))
    lang.append("entity.ww2:civil.name=Familiar")
    salvar_json(RP / "render_controllers/ww2.render_controllers.json", {
        "format_version": "1.10.0",
        "render_controllers": {
            **render_controller_variantes("controller.render.ww2_variante", FACCOES)["render_controllers"],
            **render_controller_variantes("controller.render.ww2_civil", papeis)["render_controllers"],
        }})

    # ----------------------------------------------------------- trem
    mt = Modelo("trem", trem(), 2, "textures/ww2/trem")
    salvar_json(RP / "models/entity/trem.geo.json", mt.geo("geometry.ww2.trem", limites=(16, 8, 2)))
    salvar_json(RP / "entity/trem.entity.json", client_entity(
        "ww2:trem", {"default": "textures/ww2/trem"}, {"default": "geometry.ww2.trem"}, ovo=("#222222", "#8a1c1c")))
    assentos = []
    for k, zb in enumerate(range(26, 100, 15)):
        for lado in (-1, 1):
            assentos.append({"position": [round(lado * 10.5 / 16, 3), 1.05, round(-zb / 16, 3)],
                             "rotate_rider_by": -90 * lado, "lock_rider_rotation": 120})
    salvar_json(BP / "entities/trem.json", entidade_trem(assentos))
    lang.append("entity.ww2:trem.name=Trem")

    # ----------------------------------------------------------- tanques
    tanques = {
        "sherman": (gu.modelo_sherman(), {"position": [-6 / 16, 2.75, -4 / 16]}, 180, 3.0),
        "tiger": (ga.modelo_tiger(), {"position": [11 / 16, 3.15, -4 / 16]}, 230, 3.4),
    }
    for nome, (raiz, assento, vida, larg) in tanques.items():
        m = Modelo(nome, raiz, 2, f"textures/ww2/{nome}")
        salvar_json(RP / "models/entity" / f"{nome}.geo.json", m.geo(f"geometry.ww2.{nome}", limites=(14, 7, 2)))
        salvar_json(RP / "entity" / f"{nome}.entity.json", client_entity(
            f"ww2:{nome}", {"default": f"textures/ww2/{nome}"}, {"default": f"geometry.ww2.{nome}"},
            ovo=("#545638", "#2a2a1c") if nome == "sherman" else ("#bea56a", "#5a4020")))
        salvar_json(BP / "entities" / f"{nome}.json", entidade_tanque(f"ww2:{nome}", assento, vida, larg))
        lang.append(f"entity.ww2:{nome}.name={'Sherman M4A3' if nome == 'sherman' else 'Tiger I'}")

    # ----------------------------------------------------------- projéteis
    projeteis = {
        "bala_fuzil": ((0.25, 1.6), "tracador", 16, 5.0, 0.004, 0.5),
        "bala_garand": ((0.25, 1.6), "tracador", 9, 5.0, 0.004, 0.5),
        "bala_soldado": ((0.25, 1.6), "tracador", 3, 3.2, 0.004, 5.0),
        "projetil_canhao": ((0.9, 2.4), "latao", 0, 4.0, 0.01, 0.0),
        "projetil_canhao_inimigo": ((0.9, 2.4), "latao", 6, 2.2, 0.01, 2.0),
        "granada_lancada": ((0.9, 1.2), "plastico_od", 0, 1.2, 0.06, 0.0),
    }
    for nome, (tam, mat, dano, forca, grav, inc) in projeteis.items():
        m = Modelo(nome, projetil(nome, tam, mat), 4, f"textures/ww2/{nome}")
        salvar_json(RP / "models/entity" / f"{nome}.geo.json", m.geo(f"geometry.ww2.{nome}", limites=(1, 1, 0)))
        salvar_json(RP / "entity" / f"{nome}.entity.json", client_entity(
            f"ww2:{nome}", {"default": f"textures/ww2/{nome}"}, {"default": f"geometry.ww2.{nome}"},
            material="entity_emissive_alpha" if mat == "tracador" else "entity_alphatest"))
        salvar_json(BP / "entities" / f"{nome}.json",
                    entidade_projetil(f"ww2:{nome}", dano, forca, grav, inc, 0.15 if "bala" in nome else 0.4))

    # ----------------------------------------------------------- armas 3D na mão
    armas = {
        "m1_garand": (gu.pecas_garand(), "M1 Garand", "eua", 7, "ww2_arma_garand", 0.35, "ww2:bala_garand"),
        "lee_enfield": (gm.pecas_rifle(), "Lee-Enfield No.4", "uk", 18, "ww2_arma_lee", 1.1, "ww2:bala_fuzil"),
        "kar98k": (ga.pecas_kar98k(), "Karabiner 98k", "de", 18, "ww2_arma_k98", 1.2, "ww2:bala_fuzil"),
    }
    salvar_json(RP / "animations/ww2_armas.animation.json", {
        "format_version": "1.10.0",
        "animations": {
            "animation.ww2.arma.empunhar": {
                "loop": True,
                "bones": {
                    "rightitem": {
                        "position": ["c.is_first_person ? (q.is_sneaking ? 7.5 : 12.0) : 0.5",
                                     "c.is_first_person ? (q.is_sneaking ? 8.5 : 7.0) : -0.5",
                                     "c.is_first_person ? (q.is_sneaking ? 4.0 : 2.0) : -1.5"],
                        "rotation": ["c.is_first_person ? -9.0 : 0.0",
                                     "c.is_first_person ? (q.is_sneaking ? 70.0 : 60.0) : -3.0",
                                     "c.is_first_person ? (q.is_sneaking ? -38.0 : -47.0) : 3.25"],
                    }
                },
            }
        },
    })
    for nome, (pecas, titulo, f, _, cat, recarga, bala) in armas.items():
        raiz = arma_na_mao(pecas, nome)
        m = Modelo(f"arma_{nome}", raiz, 8, f"textures/ww2/arma_{nome}")
        geo = m.geo(f"geometry.ww2.arma_{nome}", bones=[
            ("rightitem", [0, 0, 0], None, [], 0.0, {"binding": "q.item_slot_to_bone_name(c.item_slot)"}),
            ("arma", [0, 0, 0], "rightitem", raiz.cubes, 0.0, None),
        ], limites=(3, 3, 0.5))
        salvar_json(RP / "models/entity" / f"arma_{nome}.geo.json", geo)
        salvar_json(RP / "attachables" / f"{nome}.json", {
            "format_version": "1.10.0",
            "minecraft:attachable": {"description": {
                "identifier": f"ww2:{nome}",
                "materials": {"default": "entity_alphatest", "enchanted": "entity_alphatest_glint"},
                "textures": {"default": f"textures/ww2/arma_{nome}", "enchanted": "textures/misc/enchanted_item_glint"},
                "geometry": {"default": f"geometry.ww2.arma_{nome}"},
                "animations": {"empunhar": "animation.ww2.arma.empunhar"},
                "scripts": {"animate": ["empunhar"]},
                "render_controllers": ["controller.render.item_default"],
            }}})
        # ícone
        cubos = [transformar(c, 1.0) for c in raiz.cubes]
        mi = Modelo(f"_ic_{nome}", Bone("x", [0, 0, 0], cubos), 8, f"../ferramentas/_tmp/ic_{nome}")
        renderizar_icone(mi.cubos, mi.tex, mi.pos, yaw=90, pitch=0, arquivo=f"ww2_{nome}", girar=35)
        item_textures[f"ww2_{nome}"] = {"textures": f"textures/items/ww2_{nome}"}
        salvar_json(BP / "items" / f"{nome}.json", item(f"ww2:{nome}", titulo, f"ww2_{nome}", {
            "minecraft:hand_equipped": True,
            "minecraft:use_modifiers": {"use_duration": 3600, "movement_modifier": 0.6},
            "minecraft:cooldown": {"category": cat, "duration": recarga},
            "minecraft:tags": {"tags": ["ww2:arma"]},
        }))

    # render controller usado pelos attachables de item
    rc = json.loads((RP / "render_controllers/ww2.render_controllers.json").read_text())
    rc["render_controllers"]["controller.render.item_default"] = {
        "geometry": "Geometry.default",
        "materials": [{"*": "variable.is_enchanted ? Material.enchanted : Material.default"}],
        "textures": ["Texture.default", "Texture.enchanted"],
    }
    salvar_json(RP / "render_controllers/ww2.render_controllers.json", rc)

    # ----------------------------------------------------------- uniformes vestíveis
    pecas_uniforme = {
        "capacete": ("slot.armor.head", "variable.helmet_layer_visible = 0.0;", 2),
        "uniforme": ("slot.armor.chest", "variable.chest_layer_visible = 0.0;", 4),
        "calca": ("slot.armor.legs", "variable.leg_layer_visible = 0.0;", 3),
        "botas": ("slot.armor.feet", "variable.boot_layer_visible = 0.0;", 1),
    }
    nomes_pecas = {
        "eua": {"capacete": "Capacete M1", "uniforme": "Jaqueta M1941 e equipamento", "calca": "Calça de lã",
                "botas": "Botas e perneiras"},
        "uk": {"capacete": "Capacete Brodie Mk II", "uniforme": "Túnica Battledress e equipamento 37",
               "calca": "Calça Battledress", "botas": "Botas e polainas"},
        "de": {"capacete": "Capacete Stahlhelm", "uniforme": "Túnica de campanha e equipamento",
               "calca": "Calça de campanha", "botas": "Botas de cano alto"},
    }
    PRINCIPAIS = ("tunica", "jaqueta", "braco_d", "braco_e", "perna_d", "perna_e")
    PES = ("bota", "polaina", "perneira")
    for f in FACCOES:
        m = soldados[f]
        raiz = m.raiz
        partes = {
            "capacete": [("head", [0, 24, 0], None, bone(raiz, "capacete").cubes, 0.0, None)],
            "uniforme": [
                ("body", [0, 24, 0], None, bone(raiz, "body").cubes, 0.0, None),
                ("rightArm", [5, 22, 0], "body", [c for c in bone(raiz, "rightArm").cubes if c.name != "dedos"], 0.0, None),
                ("leftArm", [-5, 22, 0], "body", bone(raiz, "leftArm").cubes, 0.0, None),
            ],
            "calca": [
                ("rightLeg", [1.9, 12, 0], None, [c for c in bone(raiz, "rightLeg").cubes if not c.name.startswith(PES)], 0.0, None),
                ("leftLeg", [-1.9, 12, 0], None, [c for c in bone(raiz, "leftLeg").cubes if not c.name.startswith(PES)], 0.0, None),
            ],
            "botas": [
                ("rightLeg", [1.9, 12, 0], None, [c for c in bone(raiz, "rightLeg").cubes if c.name.startswith(PES)], 0.0, None),
                ("leftLeg", [-1.9, 12, 0], None, [c for c in bone(raiz, "leftLeg").cubes if c.name.startswith(PES)], 0.0, None),
            ],
        }
        inflar = lambda c: 0.12 if c.name in PRINCIPAIS else 0.0
        for peca, bones_peca in partes.items():
            bones_peca = [(n, p, pai, cs, inflar, ex) for (n, p, pai, cs, _, ex) in bones_peca]
            ident = f"ww2:{peca}_{f}"
            geo_id = f"geometry.ww2.{peca}_{f}"
            salvar_json(RP / "models/entity" / f"{peca}_{f}.geo.json", m.geo(geo_id, bones=bones_peca))
            slot, setup, prot = pecas_uniforme[peca]
            salvar_json(RP / "attachables" / f"{peca}_{f}.json", {
                "format_version": "1.10.0",
                "minecraft:attachable": {"description": {
                    "identifier": ident,
                    "materials": {"default": "armor", "enchanted": "armor_enchanted"},
                    "textures": {"default": f"textures/ww2/soldado_{f}", "enchanted": "textures/misc/enchanted_actor_glint"},
                    "geometry": {"default": geo_id},
                    "scripts": {"parent_setup": setup},
                    "render_controllers": ["controller.render.armor"],
                }}})
            cubos = [c for _, _, _, cs, _, _ in bones_peca for c in cs]
            sc, st, sp = subconjunto(m, cubos)
            renderizar_icone(sc, st, sp, yaw=-30, pitch=18, arquivo=f"ww2_{peca}_{f}")
            item_textures[f"ww2_{peca}_{f}"] = {"textures": f"textures/items/ww2_{peca}_{f}"}
            salvar_json(BP / "items" / f"{peca}_{f}.json", item(ident, nomes_pecas[f][peca], f"ww2_{peca}_{f}", {
                "minecraft:wearable": {"slot": slot, "protection": prot},
                "minecraft:durability": {"max_durability": 600},
                "minecraft:tags": {"tags": ["ww2:uniforme"]},
            }))

    # ----------------------------------------------------------- itens desenhados
    def livro(d):
        d.rectangle([5, 3, 26, 28], fill=(92, 58, 34), outline=(40, 24, 14))
        d.rectangle([7, 3, 8, 28], fill=(60, 36, 20))
        d.rectangle([26, 5, 28, 27], fill=(230, 222, 200))
        d.ellipse([12, 10, 22, 20], outline=(214, 180, 70), width=2)
        d.line([17, 12, 17, 18], fill=(214, 180, 70), width=1)
        d.line([14, 15, 20, 15], fill=(214, 180, 70), width=1)
        d.rectangle([10, 23, 24, 24], fill=(214, 180, 70))

    def granada(d):
        d.ellipse([9, 9, 23, 27], fill=(70, 80, 50), outline=(30, 34, 20))
        for y in (13, 17, 21):
            d.line([10, y, 22, y], fill=(44, 50, 30))
        d.rectangle([14, 5, 18, 9], fill=(110, 110, 110))
        d.line([18, 6, 24, 14], fill=(150, 150, 150), width=2)
        d.ellipse([20, 3, 25, 8], outline=(190, 190, 190))

    def municao(d):
        d.rectangle([12, 10, 20, 28], fill=(196, 160, 72), outline=(110, 86, 30))
        d.polygon([(12, 10), (16, 2), (20, 10)], fill=(120, 110, 100), outline=(70, 60, 50))
        d.rectangle([12, 25, 20, 28], fill=(150, 120, 50))

    icone_desenhado("ww2_diario", livro)
    icone_desenhado("ww2_granada", granada)
    icone_desenhado("ww2_gatilho_canhao", municao)
    for nome in ("ww2_diario", "ww2_granada", "ww2_gatilho_canhao"):
        item_textures[nome] = {"textures": f"textures/items/{nome}"}
    salvar_json(BP / "items/diario.json", item("ww2:diario", "Diário de Guerra", "ww2_diario", {
        "minecraft:glint": True,
        "minecraft:use_modifiers": {"use_duration": 0.5, "movement_modifier": 1.0},
        "minecraft:tags": {"tags": ["ww2:diario"]},
    }, categoria="items"))
    salvar_json(BP / "items/granada.json", item("ww2:granada", "Granada", "ww2_granada", {
        "minecraft:throwable": {"do_swing_animation": True, "launch_power_scale": 1.0, "max_launch_power": 1.2},
        "minecraft:projectile": {"projectile_entity": "ww2:granada_lancada", "minimum_critical_power": 1.0},
    }, pilha=16))
    salvar_json(BP / "items/gatilho_canhao.json", item("ww2:gatilho_canhao", "Disparar o canhão do tanque",
                                                       "ww2_gatilho_canhao", {
        "minecraft:use_modifiers": {"use_duration": 3600, "movement_modifier": 1.0},
        "minecraft:cooldown": {"category": "ww2_canhao", "duration": 3.0},
    }))
    salvar_json(RP / "textures/item_texture.json", {"resource_pack_name": "campanha_ww2", "texture_name": "atlas.items",
                                                    "texture_data": item_textures})

    # ----------------------------------------------------------- textos, manifestos e ícone do pacote
    for pasta in (RP, BP):
        (pasta / "texts").mkdir(parents=True, exist_ok=True)
        for lingua in ("pt_BR", "en_US"):
            (pasta / "texts" / f"{lingua}.lang").write_text("\n".join(lang) + "\n", encoding="utf-8")
        salvar_json(pasta / "texts/languages.json", ["pt_BR", "en_US"])
    rp_uuid = uid("rp-header")
    salvar_json(RP / "manifest.json", {
        "format_version": 2,
        "header": {"name": "Campanha WW2 - Recursos", "description": "Modelos, texturas, uniformes e armas 3D",
                   "uuid": rp_uuid, "version": VERSAO, "min_engine_version": [1, 21, 90]},
        "modules": [{"type": "resources", "uuid": uid("rp-mod"), "version": VERSAO}],
    })
    salvar_json(BP / "manifest.json", {
        "format_version": 2,
        "header": {"name": "Campanha WW2 - Comportamento",
                   "description": "História com 3 facções, cidades, trem, 19 missões e armas 3D",
                   "uuid": uid("bp-header"), "version": VERSAO, "min_engine_version": [1, 21, 90]},
        "modules": [{"type": "data", "uuid": uid("bp-data"), "version": VERSAO},
                    {"type": "script", "language": "javascript", "uuid": uid("bp-script"), "version": VERSAO,
                     "entry": "scripts/main.js"}],
        "dependencies": [{"uuid": rp_uuid, "version": VERSAO},
                         {"module_name": "@minecraft/server", "version": "2.0.0"},
                         {"module_name": "@minecraft/server-ui", "version": "2.0.0"}],
    })
    icone = Image.open(RAIZ.parent / "blockbench" / "previas" / "colecao_ww2.png").convert("RGB")
    w, h = icone.size
    icone = icone.crop((int(w * 0.08), int(h * 0.12), int(w * 0.08) + int(h * 0.76), int(h * 0.88))).resize((256, 256))
    for pasta in (RP, BP):
        icone.save(pasta / "pack_icon.png")

    # ----------------------------------------------------------- construções -> JS
    obras = K.todas()
    blocos = []
    saida = {}
    for nome, o in obras.items():
        ops = []
        for x1, y1, z1, x2, y2, z2, b in o.ops:
            if b not in blocos:
                blocos.append(b)
            ops.append([x1, y1, z1, x2, y2, z2, blocos.index(b)])
        saida[nome] = {"ops": ops, "meta": o.meta}
    js = ("// Gerado por ferramentas/gerar_addon.py — não edite à mão.\n"
          "// Cada operação: [x1, y1, z1, x2, y2, z2, índice do bloco], relativa à origem da construção.\n"
          f"export const BLOCOS = {json.dumps(blocos, ensure_ascii=False)};\n"
          f"export const OBRAS = {json.dumps(saida, ensure_ascii=False, separators=(',', ':'))};\n")
    (BP / "scripts/construcoes.js").write_text(js, encoding="utf-8")
    print("construções:", len(obras), "| blocos diferentes:", len(blocos), "| tamanho JS:", len(js) // 1024, "KB")
    print("itens com ícone:", len(item_textures))


if __name__ == "__main__":
    main()
