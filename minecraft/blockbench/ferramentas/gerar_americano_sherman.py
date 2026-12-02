#!/usr/bin/env python3
"""
Modelos americanos da 2ª Guerra para o Blockbench (formato Bedrock):

  * soldado_americano.bbmodel  - Soldado americano de 1944 com fuzil M1 Garand
  * fuzil_m1_garand.bbmodel    - Fuzil semiautomático M1 Garand
  * tanque_sherman.bbmodel     - Tanque médio M4A3 Sherman (canhão de 75 mm)

Uso:  python3 gerar_americano_sherman.py
"""
import numpy as np

import gerar_modelos as gm
import gerar_alemao_tiger as ga
from gerar_modelos import Bone, Cube, cantos, girar_yz, tira_entre, transformar

C = Cube
cil = ga.octogono

gm.PALETA.update({
    "madeira_garand": (122, 72, 38),
    "parkerizado": (66, 68, 64),
    "m41": (150, 132, 92),           # jaqueta M1941
    "od_la": (98, 86, 60),           # calça de lã verde-oliva
    "lona_eua": (128, 122, 84),      # equipamento de lona M1936/M1923
    "lona_clara": (168, 150, 110),   # perneiras M1938
    "m1": (82, 84, 56),              # capacete M1
    "bota_marrom": (104, 64, 38),
    "plastico_od": (70, 76, 50),
})

OD = np.array([84, 86, 56.0])


# ===========================================================================
# M1 Garand (boca em -Z, como os outros fuzis)
# ===========================================================================
def pecas_garand():
    p = []
    A = lambda *a, **k: p.append(Cube(*a, **k))
    A("cano", [-0.38, 3.0, -22.0], [0.38, 3.76, -4.2], "parkerizado")
    A("cilindro_gas", [-0.56, 2.6, -21.6], [0.56, 3.95, -19.2], "parkerizado")
    A("trava_gas", [-0.5, 2.8, -22.0], [0.5, 3.8, -21.6], "parkerizado")
    A("orelha_mira_e", [-0.55, 3.95, -21.4], [-0.35, 4.9, -20.5], "parkerizado")
    A("orelha_mira_d", [0.35, 3.95, -21.4], [0.55, 4.9, -20.5], "parkerizado")
    A("massa_mira", [-0.1, 3.95, -21.2], [0.1, 4.6, -20.7], "parkerizado")
    A("ressalto_baioneta", [-0.2, 2.1, -20.6], [0.2, 2.6, -19.8], "parkerizado")
    A("fuste", [-0.75, 1.9, -19.2], [0.75, 3.3, -3.6], "madeira_garand")
    A("guarda_mao_frente", [-0.6, 3.3, -19.0], [0.6, 4.0, -13.5], "madeira_garand")
    A("bracadeira", [-0.82, 1.8, -13.5], [0.82, 4.1, -12.9], "parkerizado")
    A("guarda_mao_tras", [-0.6, 3.3, -12.9], [0.6, 4.0, -4.2], "madeira_garand")
    A("zarelho_frente", [-0.15, 1.2, -13.4], [0.15, 1.8, -13.0], "parkerizado")
    A("haste_operacao", [0.6, 2.9, -19.0], [0.95, 3.4, -2.6], "parkerizado")
    A("alavanca_operacao", [0.6, 3.0, -2.6], [1.35, 3.7, -1.6], "parkerizado")
    A("caixa_culatra", [-0.68, 2.5, -4.2], [0.68, 4.2, 2.2], "parkerizado", decal="culatra_garand")
    A("ferrolho", [-0.4, 4.0, -3.5], [0.4, 4.3, -0.3], "aco")
    A("base_alca", [-0.6, 4.2, 1.0], [0.6, 4.7, 2.2], "parkerizado")
    A("alca_mira", [-0.4, 4.7, 1.4], [0.4, 5.7, 1.8], "parkerizado", decal="alca_mira")
    A("botao_mira_d", [0.6, 4.25, 1.3], [0.88, 4.75, 1.9], "parkerizado")
    A("botao_mira_e", [-0.88, 4.25, 1.3], [-0.6, 4.75, 1.9], "parkerizado")
    A("caixa_gatilho", [-0.5, 1.8, -0.8], [0.5, 2.5, 2.6], "parkerizado")
    A("guarda_mato", [-0.35, 0.6, -0.4], [0.35, 1.0, 2.6], "parkerizado")
    A("guarda_mato_tras", [-0.35, 0.6, 2.3], [0.35, 2.0, 2.6], "parkerizado")
    A("gatilho", [-0.15, 1.1, 0.8], [0.15, 2.0, 1.2], "parkerizado")
    A("punho", [-0.72, 1.3, 2.2], [0.72, 3.4, 6.4], "madeira_garand")
    piv_alto, piv_baixo = [0.0, 3.4, 6.2], [0.0, 1.3, 6.2]
    A("coronha_alta", [-0.86, 1.3, 6.2], [0.86, 3.4, 21.2], "madeira_garand", rot=("x", 2), pivot=piv_alto)
    A("coronha_baixa", [-0.86, 1.3, 6.2], [0.86, 3.5, 21.2], "madeira_garand", rot=("x", 10), pivot=piv_baixo)
    A("chapa_coronha", [-0.92, -1.55, 21.1], [0.92, 3.0, 21.55], "parkerizado")
    A("zarelho_tras", [-0.15, 0.6, 16.8], [0.15, 1.3, 17.2], "parkerizado", rot=("x", 10), pivot=piv_baixo)
    frente = np.array([1.25, -13.2])
    tras = girar_yz(np.array([0.65, 17.0]), piv_baixo, 10)
    meio = (frente + tras) / 2 + np.array([-1.0, 0.0])
    for i, (a, b) in enumerate(((frente, meio), (meio, tras))):
        p.append(tira_entre(f"bandoleira_{i + 1}", a, b, largura=0.75, espessura=0.16, mat="lona_eua"))
    return p


def modelo_garand():
    pecas = [transformar(c, 0.7) for c in pecas_garand()]
    ymin = min(cantos(c)[:, 1].min() for c in pecas)
    pecas = [transformar(c, 1.0, desloc=(0, -ymin, 0)) for c in pecas]
    grupos = {"madeira": [], "metal": [], "ferrolho": [], "bandoleira": []}
    for c in pecas:
        grupos[{"madeira_garand": "madeira", "aco": "ferrolho", "lona_eua": "bandoleira"}.get(c.mat, "metal")].append(c)
    return Bone("m1_garand", [0, 0, 0], children=[Bone(n, [0, 0, 0], cs) for n, cs in grupos.items()])


# ===========================================================================
# Soldado americano (1944)
# ===========================================================================
def modelo_soldado_americano():
    cabeca = [C("cabeca", [-4, 24, -4], [4, 32, 4], "pele", decal="cabeca_eua")]
    capacete = [
        C("casco", [-4.8, 29.2, -4.8], [4.8, 32.3, 4.8], "m1", decal="m1"),
        C("casco_meio", [-4.3, 32.3, -4.3], [4.3, 33.2, 4.3], "m1", decal="m1"),
        C("topo", [-3.3, 33.2, -3.3], [3.3, 33.8, 3.3], "m1", decal="m1"),
        C("aba", [-5.2, 29.0, -5.3], [5.2, 29.5, 5.2], "m1", decal="aba_m1"),
        C("lado_d", [4.8, 28.2, -2.6], [5.2, 29.2, 4.4], "m1", decal="aba_m1"),
        C("lado_e", [-5.2, 28.2, -2.6], [-4.8, 29.2, 4.4], "m1", decal="aba_m1"),
        C("nuca", [-4.6, 28.4, 4.8], [4.6, 29.2, 5.2], "m1", decal="aba_m1"),
        C("jugular_d", [4.05, 25.8, -0.4], [4.3, 29.0, 0.2], "lona_eua"),
        C("fivela_jugular_d", [4.0, 25.4, -0.5], [4.4, 26.0, 0.3], "metal"),
        C("jugular_e", [-4.3, 25.8, -0.4], [-4.05, 29.0, 0.2], "lona_eua"),
        C("fivela_jugular_e", [-4.4, 25.4, -0.5], [-4.0, 26.0, 0.3], "metal"),
    ]
    tronco = [
        C("jaqueta", [-4, 12, -2], [4, 24, 2], "m41", decal="jaqueta_m41"),
        C("cinto_cartucheira", [-4.4, 12.3, -2.5], [4.4, 15.0, 2.5], "lona_eua", decal="m1923"),
        C("fivela", [-0.8, 12.9, -2.7], [0.8, 14.3, -2.5], "parkerizado"),
        C("estojo_curativo", [-3.9, 10.6, -2.8], [-2.0, 12.4, -2.2], "lona_eua", decal="tampa"),
    ]
    for lado, (x0, x1) in (("d", (1.5, 2.4)), ("e", (-2.4, -1.5))):
        tronco += [
            C(f"suspensorio_frente_{lado}", [x0, 15.0, -2.25], [x1, 24.3, -1.95], "lona_eua"),
            C(f"suspensorio_ombro_{lado}", [x0, 24.0, -2.25], [x1, 24.3, 2.25], "lona_eua"),
            C(f"suspensorio_costas_{lado}", [x0, 15.0, 1.95], [x1, 24.3, 2.25], "lona_eua"),
        ]
    tronco += [
        C("granada", [-2.65, 18.6, -3.15], [-1.25, 20.4, -2.25], "plastico_od", decal="granada"),
        C("alavanca_granada", [-1.45, 19.6, -3.2], [-1.15, 20.9, -2.4], "parkerizado"),
        C("mochila_m1928", [-3.0, 13.6, 2.25], [3.0, 22.6, 4.2], "lona_eua", decal="haversack"),
        C("capa_pa", [-2.0, 9.6, 4.2], [2.0, 15.2, 5.0], "lona_eua", decal="tampa"),
        C("cabo_pa", [-0.3, 6.6, 4.35], [0.3, 9.6, 4.85], "madeira_garand"),
        C("cabo_pa_t", [-1.0, 6.2, 4.35], [1.0, 6.6, 4.85], "madeira_garand"),
        C("bainha_baioneta", [-3.45, 13.0, 3.0], [-3.05, 21.6, 3.6], "plastico_od"),
        C("cantil", [1.6, 9.2, 2.5], [3.8, 12.4, 4.0], "lona_eua", decal="cantil_eua"),
        C("tampa_cantil", [2.4, 12.4, 3.0], [3.0, 12.9, 3.5], "couro_preto"),
    ]
    braco_d = [C("braco_d", [4, 12, -2], [8, 24, 2], "m41", decal="braco_eua_d")]
    braco_e = [C("braco_e", [-8, 12, -2], [-4, 24, 2], "m41", decal="braco_eua_e")]

    def perna(lado, x0, x1):
        return [
            C(f"perna_{lado}", [x0, 0, -2], [x1, 12, 2], "od_la", decal="perna"),
            C(f"perneira_{lado}", [x0 - 0.25, 1.2, -2.25], [x1 + 0.25, 6.4, 2.25], "lona_clara", decal="perneira"),
            C(f"bota_{lado}", [x0 - 0.3, 0, -2.7], [x1 + 0.3, 1.5, 2.3], "bota_marrom", decal="bota"),
        ]

    esc = 0.5
    em_pe = [transformar(c, esc, em_pe=True) for c in pecas_garand()]
    ymin = min(cantos(c)[:, 1].min() for c in em_pe)
    dz = -2.75 - 3.4 * esc
    rifle = [transformar(c, 1.0, desloc=(6.0, -ymin + 0.05, dz)) for c in em_pe]
    frente = min(cantos(c)[:, 2].min() for c in rifle if c.name == "fuste")
    dedos = C("dedos", [5.05, 12.2, frente - 0.2], [6.95, 13.8, -1.9], "pele", decal="dedos")

    return Bone("soldado_americano", [0, 0, 0], children=[
        Bone("body", [0, 24, 0], tronco, children=[
            Bone("head", [0, 24, 0], cabeca, children=[Bone("capacete", [0, 24, 0], capacete)]),
            Bone("rightArm", [5, 22, 0], braco_d + [dedos], children=[Bone("m1_garand", [6, 12, -3], rifle)]),
            Bone("leftArm", [-5, 22, 0], braco_e),
            Bone("rightLeg", [1.9, 12, 0], perna("d", 0, 4)),
            Bone("leftLeg", [-1.9, 12, 0], perna("e", -4, 0)),
        ]),
    ])


# ===========================================================================
# Tanque M4A3 Sherman (frente = -Z, esquerda = -X)
# ===========================================================================
def modelo_sherman():
    casco = [
        C("casco_inferior", [-15.5, 6, -46], [15.5, 18, 44], "od"),
        C("nariz", [-16.5, 6, -52.5], [16.5, 15, -46], "od", decal="fundido"),
        C("nariz_chanfro", [-16.5, 12.5, -52.5], [16.5, 15.5, -47.0], "od", rot=("x", -35),
          pivot=[0, 15, -52.5], decal="fundido"),
        tira_entre("glacis", np.array([16.0, -51.0]), np.array([30.0, -37.0]), largura=2.2, espessura=47,
                   mat="od"),
        C("casco_superior", [-23.5, 18, -38], [23.5, 30, 42], "od", decal="casco_eua"),
        C("traseira", [-23.5, 11, 42], [23.5, 30, 44.5], "od"),
        C("defletor_escape", [-14, 8, 44.5], [14, 12, 47.5], "od"),
        C("blindagem_extra_d", [23.5, 19.5, -20], [24.4, 28, -9], "od"),
        C("blindagem_extra_e", [-24.4, 19.5, -20], [-23.5, 28, -9], "od"),
        C("capuz_motorista", [-15, 30, -37.5], [-4.5, 32.6, -29], "od", decal="capuz"),
        C("capuz_auxiliar", [4.5, 30, -37.5], [15, 32.6, -29], "od", decal="capuz"),
        C("periscopio_motorista", [-11, 32.6, -36], [-8, 33.8, -34], "parkerizado"),
        C("periscopio_auxiliar", [8, 32.6, -36], [11, 33.8, -34], "parkerizado"),
        C("bola_mg", [7.5, 22.0, -45.5], [12.5, 26.0, -41.0], "od", decal="fundido"),
        C("mg_30", [9.6, 23.6, -50.0], [10.4, 24.4, -45.5], "parkerizado", decal="mg34"),
        C("farol_d", [17.0, 19.2, -48.5], [20.0, 22.0, -45.5], "parkerizado", decal="farol"),
        C("farol_e", [-20.0, 19.2, -48.5], [-17.0, 22.0, -45.5], "parkerizado", decal="farol"),
        C("guarda_farol_d", [16.6, 22.0, -48.8], [20.4, 22.5, -45.0], "od"),
        C("guarda_farol_e", [-20.4, 22.0, -48.8], [-16.6, 22.5, -45.0], "od"),
        C("gancho_d", [8, 7, -54.5], [11, 10, -52.5], "parkerizado"),
        C("gancho_e", [-11, 7, -54.5], [-8, 10, -52.5], "parkerizado"),
        C("grade_motor", [-15, 30, 22], [15, 30.6, 38], "parkerizado", decal="grade"),
        C("pa_deck", [17, 30, 2], [19, 30.6, 20], "madeira_garand"),
        C("machado_deck", [-19, 30, 4], [-17, 30.6, 18], "madeira_garand"),
        C("pe_de_cabra", [20.5, 30, -8], [21.5, 30.6, 20], "parkerizado"),
        C("tampa_combustivel_d", [18, 30, 30], [20.5, 30.8, 32.5], "parkerizado"),
        C("tampa_combustivel_e", [-20.5, 30, 30], [-18, 30.8, 32.5], "parkerizado"),
    ]

    # placas laterais sob o glacis (preenchem o triângulo entre o glacis e o paralama)
    for lado in (-1, 1):
        for k, zf in enumerate(range(-49, -37, 2)):
            topo = 16 + (zf + 51) + 0.9
            x0, x1 = (15.5, 23.4) if lado > 0 else (-23.4, -15.5)
            casco.append(C(f"lateral_glacis_{'d' if lado > 0 else 'e'}_{k + 1}", [x0, 17.5, zf], [x1, topo, -37.5], "od"))

    esteiras, rodas = [], []
    pts = [(1.1, -38), (9, -51), (17.0, -49), (16.9, -42), (16.9, 41), (14, 48.5), (8, 50.5), (1.1, 40)]
    for lado in (-1, 1):
        nl = "d" if lado > 0 else "e"
        cx = 19.5 * lado
        caminho = pts + [pts[0]]
        for i in range(len(caminho) - 1):
            a, b = np.array(caminho[i]), np.array(caminho[i + 1])
            esteiras.append(tira_entre(f"esteira_{nl}_{i + 1}", a, b, largura=2.2, espessura=8.4,
                                       mat="esteira_eua", cx=cx))
        # 3 truques VVSS por lado, cada um com 2 rodas duplas e um rolete de retorno
        for k, zb in enumerate((-27, 0, 27)):
            xa = 17.4 if lado > 0 else -21.6
            rodas.append(C(f"mola_voluta_{nl}_{k + 1}", [xa, 5.5, zb - 2.2], [xa + 4.2, 13.5, zb + 2.2], "od",
                           decal="fundido"))
            rodas.append(C(f"braco_rolete_{nl}_{k + 1}", [xa + 0.6, 12.5, zb - 3.6], [xa + 3.6, 16.0, zb - 1.2], "od"))
            xr = (16.2 if lado > 0 else -22.8)
            rodas += cil(f"rolete_{nl}_{k + 1}", [xr, 15.2, zb - 2.4], 1.5, 6.6, "x", "roda_eua")
            for j, dz in enumerate((-5.4, 5.4)):
                for camada, (xo, esp) in enumerate(((21.4, 2.3), (15.6, 2.3))):
                    xs = xo if lado > 0 else -xo - esp
                    rodas += cil(f"roda_{nl}_{k + 1}{'ab'[j]}{'ei'[camada]}", [xs, 5.0, zb + dz], 4.5, esp, "x",
                                 "roda_eua")
        xs = 15.5 if lado > 0 else -15.5 - 8
        rodas += cil(f"roda_motriz_{nl}", [xs, 13.6, -46.5], 6.0, 8, "x", "roda_motriz")
        rodas += cil(f"roda_guia_{nl}", [xs, 9.4, 46.0], 5.0, 8, "x", "roda_eua")

    # torre fundida arredondada (gira em torno de y; centro em z = -1)
    torre = cil("torre", [0, 30, -1], 15.0, 13.5, "y", "od", decal="torre_eua", passos=ga.PASSOS_5)
    torre += cil("teto_torre", [0, 43.5, -1], 13.0, 1.4, "y", "od", decal="torre_eua", passos=ga.PASSOS_5)
    torre += [
        C("nicho_traseiro", [-11, 32, 10], [11, 42, 17.5], "od", decal="fundido"),
        C("escotilha_municiador", [-10, 44.9, -2], [-4, 45.5, 6], "od", decal="escotilha"),
        C("periscopio_torre", [-6, 44.9, -10], [-3, 46.5, -8], "parkerizado"),
        C("ventilador", [5, 44.9, 9], [8, 45.9, 12], "parkerizado"),
    ]
    torre += cil("cupula_comandante", [6, 44.9, 4], 4.4, 1.6, "y", "od", decal="escotilha")
    torre += [
        C("suporte_50", [5.6, 46.5, -1.6], [6.6, 49.5, -0.6], "parkerizado"),
        C("mg_50_corpo", [5.2, 49.5, -6.5], [7.4, 51.3, 2.0], "parkerizado"),
        C("mg_50_cano", [6.0, 50.0, -17.0], [6.6, 50.6, -6.5], "parkerizado", decal="mg34"),
        C("mg_50_cunhete", [7.4, 49.1, -3.5], [9.6, 50.9, 0.0], "plastico_od"),
    ]
    canhao = [
        C("mantelete", [-9, 32.8, -18.6], [9, 42.4, -15.0], "od", decal="fundido"),
        C("escudo_rotor", [-6.5, 32.0, -15.5], [6.5, 43.0, -13.5], "od", decal="fundido"),
        C("mira_telescopio", [-7.5, 39.0, -19.4], [-5.8, 40.5, -18.6], "parkerizado"),
        C("mg_coaxial", [4.6, 36.4, -20.2], [5.4, 37.2, -18.6], "parkerizado"),
    ]
    canhao += cil("cano_75", [0, 37.6, -57.5], 1.55, 39.0, "z", "od")
    canhao += cil("boca_75", [0, 37.6, -58.5], 1.85, 1.6, "z", "od", decal="boca")

    return Bone("sherman", [0, 0, 0], children=[
        Bone("casco", [0, 0, 0], casco),
        Bone("esteiras", [0, 0, 0], esteiras),
        Bone("rodas", [0, 0, 0], rodas),
        Bone("torre", [0, 30, -1], torre, children=[Bone("canhao", [0, 37.6, -16], canhao)]),
    ])


# ===========================================================================
# Materiais
# ===========================================================================
def mat_od(c, face, w, h, rng):
    X, Y, Z = ga.posicoes_mundo(c, face, w, h)
    var = 0.05 * np.sin(X * 0.13 + Z * 0.05) + 0.04 * np.sin(Z * 0.11 - Y * 0.17)
    img = OD * (1 + var)[..., None] + rng.normal(0, 4, (h, w, 1))
    if c.decal in ("fundido", "torre_eua"):  # aço fundido: superfície mais áspera
        img += rng.normal(0, 3, (h, w, 1))
        img[rng.random((h, w)) < 0.02] *= 0.88
    poeira = np.clip((15 - Y) / 10, 0, 0.7)[..., None]
    img = img * (1 - poeira) + ga.LAMA * poeira
    return img


def mat_roda_eua(c, face, w, h, rng):
    img = np.tile(OD, (h, w, 1)) * 0.9 + rng.normal(0, 4, (h, w, 1))
    img = img * 0.8 + ga.LAMA * 0.2
    if ga.tampa(face, c.eixo):
        r = ga.raio_local(c, face, w, h)
        img[r > 0.78] = gm.PALETA["borracha"]
        img[(r > 0.3) & (r < 0.36)] *= 0.65
        img[r < 0.24] *= 0.75
    else:
        img[:] = np.array(gm.PALETA["borracha"]) + rng.normal(0, 4, (h, w, 1))
    return img


def mat_esteira_eua(c, face, w, h, rng):
    img = np.tile(np.array([44, 43, 41.0]), (h, w, 1)) + rng.normal(0, 5, (h, w, 1))
    yy, xx = np.mgrid[0:h, 0:w]
    if face in ("up", "down"):
        chevron = np.mod(yy + np.abs(xx - w / 2) * 0.7, 5) < 1.2      # blocos de borracha em V
        img[chevron] *= 0.55
        img[:, :2] = img[:, -2:] = (92, 90, 84)                      # conectores de aço
    elif face in ("east", "west"):
        img[:, ::5] *= 0.6
    img = img * 0.8 + ga.LAMA * 0.2 * (rng.random((h, w, 1)) > 0.6)
    return img


gm.MATERIAIS_EXTRA.update({"od": mat_od, "roda_eua": mat_roda_eua, "esteira_eua": mat_esteira_eua})


# ===========================================================================
# Decalques
# ===========================================================================
def dentro_estrela(s, t, raio):
    """Pontos (s, t) dentro de uma estrela de 5 pontas centrada na origem."""
    ang = np.pi / 2 + np.arange(10) * np.pi / 5
    rr = np.where(np.arange(10) % 2 == 0, raio, raio * 0.382)
    vx, vy = rr * np.cos(ang), rr * np.sin(ang)
    dentro = np.zeros(s.shape, bool)
    for i in range(10):
        j = (i - 1) % 10
        cruza = ((vy[i] > t) != (vy[j] > t)) & (s < (vx[j] - vx[i]) * (t - vy[i]) / (vy[j] - vy[i] + 1e-12) + vx[i])
        dentro ^= cruza
    return dentro


def pintar_estrela(img, s, t, raio, circulo=True):
    branco = np.array([226, 224, 210.0])
    img[dentro_estrela(s, t, raio)] = branco
    if circulo:
        d = np.hypot(s, t)
        img[(d > raio * 1.08) & (d < raio * 1.2)] = branco


def dec_casco_eua(img, c, face, w, h, ret, rng):
    X, Y, Z = ga.posicoes_mundo(c, face, w, h)
    if face == "east":
        pintar_estrela(img, -(Z - 4), Y - 24, 4.6)
    elif face == "west":
        pintar_estrela(img, Z - 4, Y - 24, 4.6)
    elif face == "up":
        pintar_estrela(img, X, -(Z - 8), 9.0)  # identificação aérea no deck


def dec_torre_eua(img, c, face, w, h, ret, rng):
    if face not in ("east", "west") or abs(c.to[0]) < 14.5 or c.name.startswith("teto"):
        return
    X, Y, Z = ga.posicoes_mundo(c, face, w, h)
    s = -(Z + 1) if face == "east" else (Z + 1)
    pintar_estrela(img, s, Y - 37.5, 3.6, circulo=False)


def dec_capuz(img, c, face, w, h, ret, rng):
    if face == "up" and w > 6:
        img[1:-1, [1, -2]] *= 0.7
        img[[1, -2], 1:-1] *= 0.7


def dec_cabeca_eua(img, c, face, w, h, ret, rng):
    pele = np.array([218, 170, 132.0])
    cabelo = np.array([84, 58, 36.0])
    img[:] = pele + rng.normal(0, 4, (h, w, 1))
    if face == "north":
        ret(0, 0, 8, 1.0, cabelo)
        ret(1.0, 3.2, 3.0, 3.6, cabelo)
        ret(5.0, 3.2, 7.0, 3.6, cabelo)
        ret(1.0, 3.9, 3.0, 4.8, (240, 240, 236))
        ret(5.0, 3.9, 7.0, 4.8, (240, 240, 236))
        ret(2.0, 3.9, 3.0, 4.8, (92, 64, 40))
        ret(5.0, 3.9, 6.0, 4.8, (92, 64, 40))
        ret(3.5, 4.4, 4.5, 5.6, pele * 0.86)
        ret(3.5, 5.4, 4.5, 5.6, pele * 0.7)
        ret(2.6, 6.3, 5.4, 6.65, (148, 80, 66))
    elif face in ("east", "west"):
        ret(6.4 if face == "east" else 0, 0, 8 if face == "east" else 1.6, 2.8, cabelo)
        ret(3.4, 3.4, 4.6, 5.4, pele * 0.82)
    elif face == "south":
        ret(0, 0, 8, 2.8, cabelo)
    elif face == "up":
        img[:] = cabelo + rng.normal(0, 6, (h, w, 1))


def dec_m1(img, c, face, w, h, ret, rng):
    img += rng.normal(0, 5, (h, w, 1))  # pintura áspera do capacete M1


def dec_aba_m1(img, c, face, w, h, ret, rng):
    if face in ("north", "south", "east", "west"):
        img[:] = np.array(gm.PALETA["m1"]) * 0.8 + rng.normal(0, 3, (h, w, 1))  # aro do capacete


def dec_jaqueta_m41(img, c, face, w, h, ret, rng):
    escuro = np.array([-20, -18, -14.0])
    if face == "north":
        ret(2.6, 0, 5.4, 1.4, np.array(gm.PALETA["od_la"]))          # camisa de lã por baixo
        ret(2.2, 0, 2.6, 2.0, escuro, True)                            # gola
        ret(5.4, 0, 5.8, 2.0, escuro, True)
        ret(3.85, 1.4, 4.15, 12, escuro, True)                         # zíper/abotoamento
        for y in (2.4, 4.6, 6.8, 9.0):
            ret(3.75, y, 4.25, y + 0.4, (90, 80, 58))
        ret(0.6, 7.6, 2.6, 8.0, escuro, True)                          # bolsos inclinados
        ret(5.4, 7.6, 7.4, 8.0, escuro, True)
    elif face == "south":
        ret(1.2, 0, 6.8, 0.6, escuro, True)
        ret(0, 10.6, 8, 12, escuro, True)


def dec_braco_eua(img, c, face, w, h, ret, rng, lado):
    pele = np.array([218, 170, 132.0])
    if face in ("north", "south", "east", "west"):
        ret(0, 9.0, 4, 12, pele)
        ret(0, 8.3, 4, 9.0, np.array([-20, -18, -14.0]), True)
        if lado == "e" and face == "west":                             # emblema da divisão no ombro esquerdo
            yy, xx = np.mgrid[0:h, 0:w]
            S = w / 4
            cx, cy, r = 2 * S, 2.2 * S, 0.9 * S
            d = np.hypot(xx - cx, yy - cy)
            img[(d < r) & (xx < cx)] = (40, 60, 120)                   # azul
            img[(d < r) & (xx >= cx)] = (150, 150, 150)               # cinza
    elif face == "up":
        img[:] = np.array(gm.PALETA["m41"]) * 0.9
        ret(1.0, 0, 3.0, 4, np.array([-16, -14, -10.0]), True)        # dragona
    elif face == "down":
        img[:] = pele


def dec_m1923(img, c, face, w, h, ret, rng):
    if face in ("north", "south", "east", "west"):
        S = h / 2.7
        img[int(0.85 * S)] *= 0.65                                     # linha das tampas
        passo = max(2, int(round(1.45 * S)))
        img[:, ::passo] *= 0.65                                        # divisões dos bolsos
        for x in range(passo // 2, w, passo):
            img[int(0.45 * S), x] = (110, 108, 100)                    # botões de pressão


def dec_haversack(img, c, face, w, h, ret, rng):
    if face == "south":
        for x0 in (0.6, 4.6):
            ret(x0, 0, x0 + 0.8, 9.0, np.array([-24, -24, -18.0]), True)
        ret(0, 2.0, 6, 2.4, np.array([-18, -18, -14.0]), True)


def dec_cantil_eua(img, c, face, w, h, ret, rng):
    if face in ("south", "east", "west"):
        img[int(h * 0.2)] *= 0.6
        img[int(h * 0.12), w // 3] = (110, 108, 100)
        img[int(h * 0.12), 2 * w // 3] = (110, 108, 100)


def dec_perneira(img, c, face, w, h, ret, rng):
    externo = face in ("east", "west")
    if externo:
        S = h / 5.2
        for k in range(6):
            y = int((0.5 + k * 0.8) * S)
            img[y, int(w * 0.35)] = (60, 52, 40)
            img[y, int(w * 0.65)] = (60, 52, 40)
        img[:, w // 2] *= 0.8                                          # cadarço


def dec_granada(img, c, face, w, h, ret, rng):
    img[::2, :] *= 0.8
    img[:, ::2] *= 0.85


def dec_culatra_garand(img, c, face, w, h, ret, rng):
    if face == "up":
        img[1:-1, int(w * 0.25):int(w * 0.75)] = (22, 22, 22)          # abertura do clipe


gm.DECALQUES_EXTRA.update({
    "casco_eua": dec_casco_eua, "torre_eua": dec_torre_eua, "capuz": dec_capuz,
    "cabeca_eua": dec_cabeca_eua, "m1": dec_m1, "aba_m1": dec_aba_m1, "jaqueta_m41": dec_jaqueta_m41,
    "braco_eua_d": lambda *a: dec_braco_eua(*a, lado="d"),
    "braco_eua_e": lambda *a: dec_braco_eua(*a, lado="e"),
    "m1923": dec_m1923, "haversack": dec_haversack, "cantil_eua": dec_cantil_eua,
    "perneira": dec_perneira, "granada": dec_granada, "culatra_garand": dec_culatra_garand,
})


def main():
    (gm.SAIDA / "previas").mkdir(exist_ok=True)
    g = modelo_garand()
    cg, tg, pg = gm.exportar_bbmodel(g, "fuzil_m1_garand", "fuzil_m1_garand.bbmodel", dens=6)
    s = modelo_soldado_americano()
    cs, ts, ps = gm.exportar_bbmodel(s, "soldado_americano", "soldado_americano.bbmodel", dens=4)
    t = modelo_sherman()
    ct, tt, pt = gm.exportar_bbmodel(t, "tanque_sherman", "tanque_sherman.bbmodel", dens=2,
                                     caixa_visivel=(7, 3.5, 2))
    gm.renderizar(cg, tg, pg, yaw=90, pitch=5, largura=1400, altura=420, arquivo="garand_lado.png")
    gm.renderizar(cs, ts, ps, yaw=-30, pitch=12, largura=700, altura=1000, arquivo="americano_frente.png")
    gm.renderizar(cs, ts, ps, yaw=-90, pitch=5, largura=700, altura=1000, arquivo="americano_lado.png")
    gm.renderizar(cs, ts, ps, yaw=-150, pitch=12, largura=700, altura=1000, arquivo="americano_costas.png")
    gm.renderizar(ct, tt, pt, yaw=-40, pitch=22, largura=1400, altura=900, arquivo="sherman_frente.png")
    gm.renderizar(ct, tt, pt, yaw=140, pitch=25, largura=1400, altura=900, arquivo="sherman_tras.png")
    gm.renderizar(ct, tt, pt, yaw=90, pitch=3, largura=1600, altura=600, arquivo="sherman_lado.png")


if __name__ == "__main__":
    main()
