#!/usr/bin/env python3
"""
Gera o add-on "Vida na Cidade" (Minecraft Bedrock): moradores, itens, cidade e manifestos.
Reaproveita o motor de modelos da Campanha WW2.
Uso:  python3 gerar_addon_vida.py
"""
import json
import sys
import uuid
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parent
sys.path.insert(0, str(RAIZ.parent / "addon_campanha" / "ferramentas"))
sys.path.insert(0, str(RAIZ.parent / "blockbench" / "ferramentas"))
sys.path.insert(0, str(AQUI))

import gerar_addon as GA          # noqa: E402  (motor da campanha)
import gerar_modelos as gm        # noqa: E402
from gerar_modelos import Bone, Cube  # noqa: E402
import cidade                     # noqa: E402

RP, BP = RAIZ / "RP", RAIZ / "BP"
GA.RP, GA.BP = RP, BP             # o motor grava texturas e ícones aqui
VERSAO = [1, 0, 0]
NS = uuid.UUID("2b0e6c1a-77d4-4a4f-8a5e-5d1c9b0f3a21")


def uid(n):
    return str(uuid.uuid5(NS, n))


# ===========================================================================
# Moradores: 24 visuais
# ===========================================================================
PELES = [(244, 204, 172), (226, 178, 140), (196, 140, 100), (150, 100, 66), (104, 66, 44)]
CABELOS = {"preto": (34, 28, 26), "castanho": (92, 60, 36), "loiro": (210, 176, 104), "ruivo": (170, 74, 34),
           "grisalho": (180, 180, 176), "azul": (60, 90, 170), "rosa": (220, 120, 170)}
ROUPAS = {
    "vermelho": (180, 40, 44), "azul": (52, 82, 170), "verde": (60, 140, 70), "amarelo": (230, 190, 50),
    "roxo": (120, 70, 160), "rosa": (226, 130, 170), "branco": (232, 232, 228), "preto": (34, 34, 38),
    "cinza": (120, 122, 126), "laranja": (226, 120, 40), "jeans": (64, 92, 140), "bege": (200, 180, 140),
    "marinho": (30, 40, 80), "vinho": (110, 30, 44),
}

# (pele, cabelo, cor, estilo do cabelo, roupa de cima, cor de cima, roupa de baixo, cor de baixo, extras)
VISUAIS = [
    (1, "castanho", "curto", "camiseta", "vermelho", "calca", "jeans", ()),
    (0, "loiro", "longo", "camiseta", "rosa", "saia", "jeans", ()),
    (3, "preto", "cacheado", "moletom", "verde", "calca", "preto", ()),
    (2, "preto", "rabo", "camiseta", "amarelo", "shorts", "jeans", ()),
    (4, "preto", "raspado", "camiseta", "branco", "calca", "jeans", ("bone",)),
    (1, "ruivo", "trancas", "vestido", "azul", None, None, ()),
    (0, "castanho", "curto", "moletom", "cinza", "calca", "jeans", ("oculos",)),
    (2, "castanho", "longo", "camiseta", "roxo", "calca", "preto", ()),
    (3, "preto", "curto", "uniforme", "branco", "calca", "marinho", ("mochila",)),
    (1, "loiro", "rabo", "uniforme", "branco", "saia", "marinho", ("mochila",)),
    (4, "preto", "cacheado", "uniforme", "branco", "calca", "marinho", ("mochila", "oculos")),
    (0, "azul", "curto", "moletom", "preto", "calca", "jeans", ()),
    (2, "rosa", "longo", "camiseta", "branco", "saia", "rosa", ()),
    (1, "castanho", "coque", "terno", "cinza", "calca", "cinza", ()),
    (3, "preto", "curto", "terno", "marinho", "calca", "marinho", ()),
    (0, "loiro", "coque", "vestido", "vinho", None, None, ()),
    (2, "grisalho", "curto", "terno", "bege", "calca", "bege", ("oculos",)),
    (1, "grisalho", "coque", "vestido", "roxo", None, None, ("oculos",)),
    (1, "castanho", "curto", "jaleco", "branco", "calca", "azul", ()),
    (4, "preto", "longo", "jaleco", "branco", "calca", "preto", ("oculos",)),
    (3, "castanho", "curto", "camiseta", "laranja", "shorts", "preto", ("bone",)),
    (0, "ruivo", "longo", "moletom", "azul", "calca", "jeans", ()),
    (2, "preto", "trancas", "camiseta", "verde", "saia", "jeans", ()),
    (1, "preto", "raspado", "regata", "cinza", "shorts", "preto", ()),
]


def _registrar_cores():
    for i, p in enumerate(PELES):
        gm.PALETA[f"pele{i}"] = p
    for k, c in CABELOS.items():
        gm.PALETA[f"cabelo_{k}"] = c
    for k, c in ROUPAS.items():
        gm.PALETA[f"roupa_{k}"] = c
    gm.PALETA.update({"sapato": (40, 34, 30), "tenis": (230, 230, 230), "lente": (40, 60, 80), "mochila": (170, 50, 40)})


_registrar_cores()


def decal_rosto(pele, cabelo, olhos, comprido):
    def f(img, c, face, w, h, ret, rng):
        img[:] = np.array(pele, float) + rng.normal(0, 3, (h, w, 1))
        if face == "north":
            ret(0, 0, 8, 1.0, cabelo)
            ret(1.0, 3.3, 3.0, 3.6, np.array(cabelo) * 0.9)
            ret(5.0, 3.3, 7.0, 3.6, np.array(cabelo) * 0.9)
            ret(1.0, 3.9, 3.0, 4.8, (244, 244, 240))
            ret(5.0, 3.9, 7.0, 4.8, (244, 244, 240))
            ret(2.0, 3.9, 3.0, 4.8, olhos)
            ret(5.0, 3.9, 6.0, 4.8, olhos)
            ret(3.5, 4.6, 4.5, 5.6, np.array(pele) * 0.86)
            ret(2.8, 6.2, 5.2, 6.55, (170, 80, 76))
            ret(2.6, 6.0, 2.9, 6.3, (170, 80, 76))   # sorriso
            ret(5.1, 6.0, 5.4, 6.3, (170, 80, 76))
        elif face in ("east", "west"):
            ret(0, 0, 8, 2.4 if not comprido else 6.5, cabelo)
            ret(3.4, 3.4, 4.6, 5.4, np.array(pele) * 0.84)
        elif face == "south":
            ret(0, 0, 8, 3.0 if not comprido else 8, cabelo)
        elif face == "up":
            img[:] = np.array(cabelo, float) + rng.normal(0, 5, (h, w, 1))
    return f


def decal_roupa(tipo, cor):
    escuro = np.array([-26, -26, -22.0])

    def f(img, c, face, w, h, ret, rng):
        if tipo == "moletom" and face == "north":
            ret(1.5, 7.0, 6.5, 10.0, escuro, True)           # bolso canguru
            ret(3.2, 0, 3.4, 4.0, (230, 230, 230))           # cordões
            ret(4.6, 0, 4.8, 4.0, (230, 230, 230))
        if tipo == "terno" and face == "north":
            ret(3.0, 0, 5.0, 9.0, (236, 236, 232))           # camisa
            ret(3.7, 0.5, 4.3, 8.0, (150, 30, 40))           # gravata
        if tipo == "uniforme" and face == "north":
            ret(3.6, 0.3, 4.4, 6.5, (30, 40, 80))            # gravata do uniforme
            ret(0.8, 2.0, 2.4, 3.4, (30, 40, 80))            # brasão da escola
            ret(1.2, 2.3, 2.0, 3.1, (230, 190, 50))
        if tipo == "jaleco" and face == "north":
            ret(3.8, 0, 4.2, 12, escuro * 0.5, True)
            ret(0.6, 6, 2.8, 8, escuro * 0.5, True)
            ret(5.2, 6, 7.4, 8, escuro * 0.5, True)
            ret(5.5, 1.5, 6.5, 3.5, (60, 120, 200))           # caneta no bolso
        if tipo == "vestido" and face == "north":
            ret(0, 6.5, 8, 7.0, escuro * 0.6, True)           # cintura
        if tipo == "regata" and face in ("north", "south"):
            ret(0, 0, 1.6, 4, (0, 0, 0), True)
    return f


def decal_braco(pele, manga_curta):
    def f(img, c, face, w, h, ret, rng):
        if face in ("north", "south", "east", "west"):
            ret(0, 4.5 if manga_curta else 10, 4, 12, pele)
        elif face == "down":
            img[:] = np.array(pele, float)
    return f


def pessoa(i, vis):
    pele_i, cab, estilo, cima, cor_cima, baixo, cor_baixo, extras = vis
    pele = PELES[pele_i]
    cor_cab = CABELOS[cab]
    comprido = estilo in ("longo", "trancas", "rabo", "coque")
    gm.DECALQUES_EXTRA[f"rosto{i}"] = decal_rosto(pele, cor_cab, [(70, 110, 160), (90, 60, 30), (70, 120, 70)][i % 3],
                                                  estilo in ("longo", "trancas"))
    mat_cima = "roupa_branco" if cima in ("jaleco", "uniforme") else f"roupa_{cor_cima}"
    gm.DECALQUES_EXTRA[f"roupa{i}"] = decal_roupa(cima, cor_cima)
    manga_curta = cima in ("camiseta", "regata", "uniforme", "vestido")
    gm.DECALQUES_EXTRA[f"braco{i}"] = decal_braco(pele, manga_curta)
    C = Cube
    cabeca = [C("cabeca", [-4, 24, -4], [4, 32, 4], f"pele{pele_i}", decal=f"rosto{i}")]
    mc = f"cabelo_{cab}"
    if estilo == "curto":
        cabeca.append(C("cabelo", [-4.3, 30, -4.3], [4.3, 32.5, 4.3], mc))
    elif estilo == "raspado":
        pass
    elif estilo == "cacheado":
        cabeca.append(C("cabelo", [-4.8, 29.5, -4.6], [4.8, 33.6, 4.8], mc))
    elif estilo == "longo":
        cabeca += [C("cabelo", [-4.3, 30, -4.3], [4.3, 32.5, 4.3], mc), C("cabelo_costas", [-4.3, 21, 3.4], [4.3, 30, 4.4], mc)]
    elif estilo == "rabo":
        cabeca += [C("cabelo", [-4.3, 30, -4.3], [4.3, 32.5, 4.3], mc), C("rabo", [-1, 22, 4.2], [1, 30, 6], mc)]
    elif estilo == "trancas":
        cabeca += [C("cabelo", [-4.3, 30, -4.3], [4.3, 32.5, 4.3], mc), C("tranca_d", [3.4, 20, 1], [4.8, 29, 2.6], mc),
                   C("tranca_e", [-4.8, 20, 1], [-3.4, 29, 2.6], mc)]
    elif estilo == "coque":
        cabeca += [C("cabelo", [-4.3, 30, -4.3], [4.3, 32.5, 4.3], mc), C("coque", [-1.6, 31, 3.6], [1.6, 34, 6], mc)]
    if "oculos" in extras:
        cabeca.append(C("oculos", [-4.2, 27.6, -4.4], [4.2, 28.6, -4.1], "lente"))
    if "bone" in extras:
        cabeca += [C("bone", [-4.4, 31, -4.4], [4.4, 33, 4.4], "roupa_vermelho"),
                   C("aba_bone", [-4, 31, -7.5], [4, 31.5, -4.4], "roupa_vermelho")]
    corpo = [C("tronco", [-4, 12, -2], [4, 24, 2], mat_cima, decal=f"roupa{i}")]
    if cima == "jaleco":
        corpo.append(C("jaleco_aba", [-4.2, 6, -2.2], [4.2, 12.4, 2.2], "roupa_branco"))
    if cima == "vestido":
        corpo.append(C("saia_vestido", [-4.4, 4, -2.5], [4.4, 12.5, 2.5], mat_cima))
    if "mochila" in extras:
        corpo.append(C("mochila", [-3, 14, 2], [3, 22, 4.4], "mochila"))
    pernas_mat = f"roupa_{cor_baixo}" if baixo else f"pele{pele_i}"
    pernas = lambda l, x0, x1: [
        C(f"perna_{l}", [x0, 0, -2], [x1, 12, 2], pernas_mat if baixo != "shorts" else f"pele{pele_i}"),
        C(f"sapato_{l}", [x0 - 0.2, 0, -2.5], [x1 + 0.2, 1.3, 2.2], "tenis" if i % 2 else "sapato"),
    ] + ([C(f"short_{l}", [x0 - 0.15, 7, -2.15], [x1 + 0.15, 12, 2.15], f"roupa_{cor_baixo}")] if baixo == "shorts" else [])
    if baixo == "saia":
        corpo.append(C("saia", [-4.4, 7, -2.5], [4.4, 12.5, 2.5], f"roupa_{cor_baixo}"))
    braco = lambda l, x0, x1: [C(f"braco_{l}", [x0, 12, -2], [x1, 24, 2], mat_cima, decal=f"braco{i}")]
    return Bone(f"pessoa{i}", [0, 0, 0], children=[
        Bone("body", [0, 24, 0], corpo, children=[
            Bone("head", [0, 24, 0], cabeca),
            Bone("rightArm", [5, 22, 0], braco("d", 4, 8)),
            Bone("leftArm", [-5, 22, 0], braco("e", -8, -4)),
            Bone("rightLeg", [1.9, 12, 0], pernas("d", 0, 4)),
            Bone("leftLeg", [-1.9, 12, 0], pernas("e", -4, 0)),
        ]),
    ])


# ===========================================================================
# Entidade e animações
# ===========================================================================
IDADES = {"crianca": 0.62, "adolescente": 0.86, "adulto": 1.0, "idoso": 0.96}


def entidade_pessoa(n):
    grupos = {f"vida:v{i}": {"minecraft:variant": {"value": i}} for i in range(n)}
    eventos = {f"vida:v{i}": {"remove": {"component_groups": [f"vida:v{k}" for k in range(n) if k != i]},
                              "add": {"component_groups": [f"vida:v{i}"]}} for i in range(n)}
    for k, esc in IDADES.items():
        grupos[f"vida:{k}"] = {"minecraft:scale": {"value": esc}}
        eventos[f"vida:{k}"] = {"remove": {"component_groups": [f"vida:{o}" for o in IDADES if o != k]},
                                "add": {"component_groups": [f"vida:{k}"]}}
    grupos.update({
        "vida:passear": {"minecraft:behavior.random_stroll": {"priority": 6, "speed_multiplier": 0.7, "xz_dist": 8}},
        "vida:parado": {"minecraft:movement": {"value": 0.0}},
        "vida:briga": {
            "minecraft:damage_sensor": {"triggers": [{"cause": "entity_attack", "deals_damage": "yes"},
                                                     {"cause": "all", "deals_damage": "no"}]},
            "minecraft:attack": {"damage": 2},
            "minecraft:movement": {"value": 0.3},
            "minecraft:behavior.melee_box_attack": {"priority": 1, "speed_multiplier": 1.3, "track_target": True},
            "minecraft:behavior.nearest_attackable_target": {
                "priority": 0, "must_see": False, "within_radius": 24,
                "entity_types": [{"filters": {"test": "is_family", "subject": "other", "value": "player"},
                                  "max_dist": 24}]},
        },
        "vida:tocado_g": {},
        "vida:sumir": {"minecraft:instant_despawn": {}},
    })
    eventos.update({
        "vida:passear": {"remove": {"component_groups": ["vida:parado"]}, "add": {"component_groups": ["vida:passear"]}},
        "vida:parado": {"remove": {"component_groups": ["vida:passear"]}, "add": {"component_groups": ["vida:parado"]}},
        "vida:briga": {"remove": {"component_groups": ["vida:parado", "vida:passear"]}, "add": {"component_groups": ["vida:briga"]}},
        "vida:calmo": {"remove": {"component_groups": ["vida:briga"]}, "add": {"component_groups": ["vida:passear"]}},
        "vida:tocado": {"add": {"component_groups": ["vida:tocado_g"]}},
        "vida:sumir": {"add": {"component_groups": ["vida:sumir"]}},
    })
    comp = dict(GA.BASE_HUMANOIDE)
    comp.update({
        "minecraft:type_family": {"family": ["vida_pessoa", "mob"]},
        "minecraft:health": {"value": 20, "max": 20},
        "minecraft:movement": {"value": 0.22},
        "minecraft:variant": {"value": 0},
        "minecraft:damage_sensor": {"triggers": {"cause": "all", "deals_damage": "no"}},
        "minecraft:interact": {"interactions": [{
            "on_interact": {"filters": {"test": "is_family", "subject": "other", "value": "player"},
                            "event": "vida:tocado"},
            "interact_text": "Conversar"}]},
    })
    d = GA.ent("vida:pessoa", comp, grupos, eventos)
    d["minecraft:entity"]["description"]["properties"] = {
        "vida:dancando": {"type": "bool", "default": False, "client_sync": True},
        "vida:sentado": {"type": "bool", "default": False, "client_sync": True},
    }
    return d


ANIMACOES = {
    "format_version": "1.10.0",
    "animations": {
        "animation.vida.dancar": {
            "loop": True,
            "bones": {
                "body": {"rotation": [0, "math.sin(q.anim_time * 360) * 15", "math.sin(q.anim_time * 180) * 8"],
                         "position": [0, "math.abs(math.sin(q.anim_time * 360)) * 1.5", 0]},
                "rightArm": {"rotation": ["-150 + math.sin(q.anim_time * 720) * 25", 0, 15]},
                "leftArm": {"rotation": ["-150 + math.cos(q.anim_time * 720) * 25", 0, -15]},
                "rightLeg": {"rotation": ["math.sin(q.anim_time * 360) * 25", 0, 0]},
                "leftLeg": {"rotation": ["-math.sin(q.anim_time * 360) * 25", 0, 0]},
                "head": {"rotation": ["math.sin(q.anim_time * 720) * 10", 0, 0]},
            },
        },
        "animation.vida.sentar": {
            "loop": True,
            "bones": {
                "body": {"position": [0, -6, 0]},
                "rightLeg": {"rotation": [-80, 8, 0]},
                "leftLeg": {"rotation": [-80, -8, 0]},
                "rightArm": {"rotation": [-30, 0, 0]},
                "leftArm": {"rotation": [-30, 0, 0]},
            },
        },
    },
}


# ===========================================================================
# Ícones desenhados
# ===========================================================================
def icones():
    def celular(d):
        d.rounded_rectangle([9, 2, 23, 29], radius=3, fill=(30, 30, 36), outline=(10, 10, 12))
        d.rectangle([11, 5, 21, 24], fill=(70, 150, 230))
        d.rectangle([12, 7, 15, 10], fill=(250, 210, 60))
        d.rectangle([17, 7, 20, 10], fill=(110, 210, 120))
        d.rectangle([12, 12, 15, 15], fill=(240, 110, 120))
        d.rectangle([17, 12, 20, 15], fill=(250, 250, 250))
        d.ellipse([14, 25, 18, 28], fill=(90, 90, 96))

    def presente(d):
        d.rectangle([6, 12, 26, 28], fill=(200, 50, 60), outline=(120, 20, 30))
        d.rectangle([5, 8, 27, 13], fill=(220, 70, 80), outline=(120, 20, 30))
        d.rectangle([14, 8, 18, 28], fill=(250, 210, 70))
        d.ellipse([9, 2, 16, 9], outline=(250, 210, 70), width=2)
        d.ellipse([16, 2, 23, 9], outline=(250, 210, 70), width=2)

    def flores(d):
        d.polygon([(12, 30), (20, 30), (24, 16), (8, 16)], fill=(240, 240, 230), outline=(180, 180, 170))
        for cx, cy, cor in ((10, 10, (230, 60, 90)), (16, 6, (250, 200, 60)), (22, 10, (220, 100, 200)),
                            (13, 14, (250, 120, 120)), (19, 14, (240, 240, 250))):
            d.ellipse([cx - 4, cy - 4, cx + 4, cy + 4], fill=cor)
            d.ellipse([cx - 1, cy - 1, cx + 1, cy + 1], fill=(250, 230, 120))

    def anel(d):
        d.ellipse([7, 11, 25, 29], outline=(230, 190, 60), width=3)
        d.polygon([(16, 2), (21, 7), (16, 12), (11, 7)], fill=(180, 230, 250), outline=(120, 180, 210))

    def diploma(d):
        d.rectangle([4, 9, 28, 23], fill=(240, 232, 210), outline=(150, 130, 100))
        d.ellipse([3, 7, 8, 25], fill=(220, 210, 190), outline=(150, 130, 100))
        d.ellipse([25, 7, 30, 25], fill=(220, 210, 190), outline=(150, 130, 100))
        d.rectangle([13, 9, 18, 23], fill=(170, 40, 50))

    tex = {}
    for nome, fn in (("vida_celular", celular), ("vida_presente", presente), ("vida_flores", flores),
                     ("vida_anel", anel), ("vida_diploma", diploma)):
        (RP / "textures/items").mkdir(parents=True, exist_ok=True)
        GA.icone_desenhado(nome, fn)
        tex[nome] = {"textures": f"textures/items/{nome}"}
    return tex


def main():
    n = len(VISUAIS)
    geos, texs = {}, {}
    for i, vis in enumerate(VISUAIS):
        m = GA.Modelo(f"pessoa{i}", pessoa(i, vis), 4, f"textures/vida/pessoa{i}")
        GA.salvar_json(RP / "models/entity" / f"pessoa{i}.geo.json", m.geo(f"geometry.vida.pessoa{i}"))
        geos[f"v{i}"] = f"geometry.vida.pessoa{i}"
        texs[f"v{i}"] = f"textures/vida/pessoa{i}"
    anims = dict(GA.ANIM_HUMANOIDE)
    anims.update({"dancar": "animation.vida.dancar", "sentar": "animation.vida.sentar"})
    animar = ["olhar",
              {"andar": "!q.is_riding && !q.property('vida:dancando') && !q.property('vida:sentado')"},
              {"montado_pernas": "q.is_riding"},
              {"dancar": "q.property('vida:dancando')"},
              {"sentar": "q.property('vida:sentado')"}]
    GA.salvar_json(RP / "entity/pessoa.entity.json", GA.client_entity(
        "vida:pessoa", texs, geos, anims, animar, "controller.render.vida_pessoa", pre=GA.PRE_HUMANOIDE,
        ovo=("#e0b080", "#3060c0")))
    GA.salvar_json(RP / "render_controllers/vida.render_controllers.json",
                   GA.render_controller_variantes("controller.render.vida_pessoa", list(geos)))
    GA.salvar_json(RP / "animations/vida.animation.json", ANIMACOES)
    GA.salvar_json(BP / "entities/pessoa.json", entidade_pessoa(n))

    # prévia dos moradores
    try:
        gm.SAIDA = AQUI / "_tmp"
        (gm.SAIDA / "previas").mkdir(parents=True, exist_ok=True)
        folha = Image.new("RGB", (12 * 160, 2 * 240), (222, 226, 232))
        for i, vis in enumerate(VISUAIS):
            m = GA.Modelo(f"p{i}", pessoa(i, vis), 4, f"../ferramentas/_tmp/p{i}")
            gm.renderizar(m.cubos, m.tex, m.pos, yaw=-25, pitch=8, largura=160, altura=240, arquivo="p.png")
            folha.paste(Image.open(gm.SAIDA / "previas" / "p.png"), ((i % 12) * 160, (i // 12) * 240))
        (RAIZ / "previas").mkdir(exist_ok=True)
        folha.save(RAIZ / "previas" / "moradores.png")
    except Exception as e:  # a prévia é opcional
        print("prévia falhou:", e)

    # itens
    item_tex = icones()
    itens = {
        "celular": ("Celular", {"minecraft:glint": False, "minecraft:use_modifiers": {"use_duration": 0.5, "movement_modifier": 1.0}}, 1, "items"),
        "presente": ("Presente", {}, 16, "items"),
        "flores": ("Buquê de flores", {}, 16, "items"),
        "anel": ("Anel de noivado", {"minecraft:glint": True}, 1, "items"),
        "diploma": ("Diploma", {"minecraft:glint": True}, 1, "items"),
    }
    for nome, (titulo, extra, pilha, cat) in itens.items():
        GA.salvar_json(BP / "items" / f"{nome}.json", GA.item(f"vida:{nome}", titulo, f"vida_{nome}", extra,
                                                              categoria=cat, pilha=pilha))
    GA.salvar_json(RP / "textures/item_texture.json", {"resource_pack_name": "vida_na_cidade", "texture_name": "atlas.items",
                                                       "texture_data": item_tex})

    # textos e manifestos
    for pasta in (RP, BP):
        (pasta / "texts").mkdir(parents=True, exist_ok=True)
        for lingua in ("pt_BR", "en_US"):
            (pasta / "texts" / f"{lingua}.lang").write_text("entity.vida:pessoa.name=Morador\n", encoding="utf-8")
        GA.salvar_json(pasta / "texts/languages.json", ["pt_BR", "en_US"])
    rp_uuid = uid("rp")
    GA.salvar_json(RP / "manifest.json", {
        "format_version": 2,
        "header": {"name": "Vida na Cidade - Recursos", "description": "Moradores, animações e itens",
                   "uuid": rp_uuid, "version": VERSAO, "min_engine_version": [1, 21, 90]},
        "modules": [{"type": "resources", "uuid": uid("rp-mod"), "version": VERSAO}],
    })
    GA.salvar_json(BP / "manifest.json", {
        "format_version": 2,
        "header": {"name": "Vida na Cidade - Comportamento",
                   "description": "Escola, faculdade, idade, amizades, romance (18+), brigas, festas e trabalho numa cidade grande",
                   "uuid": uid("bp"), "version": VERSAO, "min_engine_version": [1, 21, 90]},
        "modules": [{"type": "data", "uuid": uid("bp-data"), "version": VERSAO},
                    {"type": "script", "language": "javascript", "uuid": uid("bp-script"), "version": VERSAO,
                     "entry": "scripts/main.js"}],
        "dependencies": [{"uuid": rp_uuid, "version": VERSAO},
                         {"module_name": "@minecraft/server", "version": "2.0.0"},
                         {"module_name": "@minecraft/server-ui", "version": "2.0.0"}],
    })
    icone = Image.open(RAIZ / "previas" / "cidade.png").convert("RGB") if (RAIZ / "previas" / "cidade.png").exists() \
        else Image.new("RGB", (256, 256), (90, 150, 220))
    w, h = icone.size
    lado = min(w, h)
    icone = icone.crop(((w - lado) // 2, (h - lado) // 2, (w + lado) // 2, (h + lado) // 2)).resize((256, 256))
    for pasta in (RP, BP):
        icone.save(pasta / "pack_icon.png")

    # cidade -> JS
    obras = cidade.todas()
    blocos, saida = [], {}
    for nome, o in obras.items():
        ops = []
        for x1, y1, z1, x2, y2, z2, b in o.ops:
            if b not in blocos:
                blocos.append(b)
            ops.append([x1, y1, z1, x2, y2, z2, blocos.index(b)])
        saida[nome] = {"ops": ops, "meta": o.meta, "centro": cidade.CENTROS[nome]}
    js = ("// Gerado por ferramentas/gerar_addon_vida.py — não edite à mão.\n"
          f"export const BLOCOS = {json.dumps(blocos, ensure_ascii=False)};\n"
          f"export const OBRAS = {json.dumps(saida, ensure_ascii=False, separators=(',', ':'))};\n")
    (BP / "scripts").mkdir(parents=True, exist_ok=True)
    (BP / "scripts/cidade.js").write_text(js, encoding="utf-8")
    print("moradores:", n, "| bairros:", len(obras), "| cidade.js:", len(js) // 1024, "KB")


if __name__ == "__main__":
    main()
