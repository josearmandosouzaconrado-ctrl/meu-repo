#!/usr/bin/env python3
"""
Modelos alemães da 2ª Guerra para o Blockbench (formato Bedrock):

  * soldado_alemao.bbmodel  - Soldado alemão de 1943/44 com fuzil Kar98k
  * fuzil_kar98k.bbmodel    - Fuzil Mauser Karabiner 98k
  * tanque_tiger.bbmodel    - Tanque pesado Tiger I (versão do meio da produção)

Usa as funções de gerar_modelos.py (estrutura, texturas, exportação e prévia).
Uso:  python3 gerar_alemao_tiger.py
"""
import math

import numpy as np

import gerar_modelos as gm
from gerar_modelos import Bone, Cube, cantos, girar_yz, tira_entre, transformar

C = Cube

gm.PALETA.update({
    "madeira_k98": (112, 60, 34),
    "feldgrau": (98, 103, 88),
    "stahlhelm": (86, 90, 82),
    "couro_preto": (30, 28, 27),
    "aluminio": (150, 152, 150),
    "lona_cinza": (112, 112, 96),
    "borracha": (38, 38, 38),
    "aco_esteira": (72, 66, 60),
})


# ===========================================================================
# Fuzil Kar98k (mesmo sistema de eixos do Lee-Enfield: boca em -Z)
# ===========================================================================
def pecas_kar98k():
    p = []
    A = lambda *a, **k: p.append(Cube(*a, **k))
    A("cano", [-0.38, 3.0, -22.0], [0.38, 3.76, -3.6], "metal")
    A("capuz_mira", [-0.55, 3.6, -21.6], [0.55, 4.9, -20.2], "metal")
    A("massa_mira", [-0.12, 3.76, -21.3], [0.12, 4.5, -20.6], "metal")
    A("ponteira", [-0.8, 2.0, -19.6], [0.8, 4.0, -18.6], "metal")
    A("ressalto_baioneta", [-0.3, 1.4, -19.6], [0.3, 2.0, -17.4], "metal")
    A("vareta_limpeza", [-0.12, 2.25, -21.0], [0.12, 2.55, -19.6], "metal")
    A("fuste", [-0.75, 1.9, -18.6], [0.75, 3.3, -3.0], "madeira_k98")
    A("guarda_mao", [-0.55, 3.3, -13.0], [0.55, 4.0, -5.6], "madeira_k98")
    A("bracadeira", [-0.85, 1.8, -14.2], [0.85, 4.1, -13.6], "metal")
    A("alca_mira", [-0.45, 3.76, -5.6], [0.45, 4.5, -3.6], "metal", decal="alca_mira")
    A("caixa_culatra", [-0.65, 2.6, -3.6], [0.65, 4.15, 2.2], "metal")
    A("ferrolho", [0.65, 3.2, -2.6], [1.0, 3.9, 2.2], "aco")
    A("haste_ferrolho", [1.0, 3.0, 1.6], [1.9, 3.45, 2.1], "aco")
    A("bola_ferrolho", [1.6, 1.9, 1.4], [2.4, 2.8, 2.3], "aco")
    A("asa_seguranca", [-0.2, 3.9, 2.2], [0.2, 4.4, 2.5], "aco")
    A("cao", [-0.3, 3.2, 2.2], [0.3, 3.8, 3.0], "metal")
    A("chapa_carregador", [-0.5, 1.1, -3.2], [0.5, 1.5, -0.6], "metal")
    A("guarda_mato", [-0.3, 0.6, -0.6], [0.3, 0.9, 2.6], "metal")
    A("guarda_mato_tras", [-0.3, 0.6, 2.3], [0.3, 1.9, 2.6], "metal")
    A("gatilho", [-0.15, 1.0, 0.9], [0.15, 1.9, 1.3], "metal")
    A("punho", [-0.7, 1.4, 2.2], [0.7, 3.4, 6.4], "madeira_k98")
    piv_alto, piv_baixo = [0.0, 3.4, 6.2], [0.0, 1.4, 6.2]
    A("coronha_alta", [-0.85, 1.4, 6.2], [0.85, 3.4, 21.2], "madeira_k98", rot=("x", 2), pivot=piv_alto)
    A("coronha_baixa", [-0.85, 1.4, 6.2], [0.85, 3.5, 21.2], "madeira_k98", rot=("x", 11), pivot=piv_baixo)
    A("chapa_coronha", [-0.92, -1.75, 21.1], [0.92, 2.95, 21.55], "metal")
    A("disco_desmontagem", [0.82, 1.6, 9.0], [0.95, 2.5, 9.9], "metal")
    # bandoleira no lado esquerdo (Kar98k): da braçadeira até a fenda da coronha
    frente = np.array([2.2, -13.9])
    tras = girar_yz(np.array([0.9, 15.5]), piv_baixo, 11)
    meio = (frente + tras) / 2 + np.array([-1.0, 0.0])
    for i, (a, b) in enumerate(((frente, meio), (meio, tras))):
        p.append(tira_entre(f"bandoleira_{i + 1}", a, b, largura=0.75, espessura=0.16, mat="couro_preto", cx=-0.95))
    return p


def modelo_kar98k():
    pecas = [transformar(c, 0.7) for c in pecas_kar98k()]
    ymin = min(cantos(c)[:, 1].min() for c in pecas)
    pecas = [transformar(c, 1.0, desloc=(0, -ymin, 0)) for c in pecas]
    grupos = {"madeira": [], "metal": [], "ferrolho": [], "bandoleira": []}
    for c in pecas:
        chave = {"madeira_k98": "madeira", "aco": "ferrolho", "couro_preto": "bandoleira"}.get(c.mat, "metal")
        grupos[chave].append(c)
    return Bone("kar98k", [0, 0, 0], children=[Bone(n, [0, 0, 0], cs) for n, cs in grupos.items()])


# ===========================================================================
# Soldado alemão (1943/44)
# ===========================================================================
PASSOS_3 = ((1.0, 0.45), (0.45, 1.0), (0.82, 0.82))
PASSOS_5 = ((1.0, 0.3), (0.3, 1.0), (0.94, 0.55), (0.55, 0.94), (0.8, 0.8))


def octogono(nome, centro, raio, comp, eixo, mat, decal=None, passos=PASSOS_3):
    """Cilindro em "degraus" (estilo Minecraft): 3 cubos sem rotação.

    centro = canto inicial no eixo do cilindro e centro nos outros dois eixos.
    """
    cx, cy, cz = centro
    cubos = []
    for k, (a, b) in enumerate(passos):
        ra, rb = raio * a, raio * b
        if eixo == "y":
            f, t = [cx - ra, cy, cz - rb], [cx + ra, cy + comp, cz + rb]
        elif eixo == "x":
            f, t = [cx, cy - ra, cz - rb], [cx + comp, cy + ra, cz + rb]
        else:
            f, t = [cx - ra, cy - rb, cz], [cx + ra, cy + rb, cz + comp]
        cubo = Cube(nome if k == 0 else f"{nome}_{k + 1}", f, t, mat, decal=decal)
        cubo.centro = (cx, cy, cz)
        cubo.raio = raio
        cubo.eixo = eixo
        cubos.append(cubo)
    return cubos


def modelo_soldado_alemao():
    cabeca = [C("cabeca", [-4, 24, -4], [4, 32, 4], "pele", decal="cabeca_alemao")]
    capacete = [
        C("casco", [-4.7, 29.2, -4.7], [4.7, 32.2, 4.7], "stahlhelm"),
        C("casco_meio", [-4.2, 32.2, -4.2], [4.2, 33.1, 4.2], "stahlhelm"),
        C("topo", [-3.2, 33.1, -3.2], [3.2, 33.7, 3.2], "stahlhelm"),
        C("viseira", [-4.3, 29.0, -5.5], [4.3, 29.8, -4.7], "stahlhelm"),
        C("saia_d", [4.7, 27.3, -3.6], [5.3, 30.2, 4.7], "stahlhelm", rot=("z", 6), pivot=[4.7, 30.2, 0]),
        C("saia_e", [-5.3, 27.3, -3.6], [-4.7, 30.2, 4.7], "stahlhelm", rot=("z", -6), pivot=[-4.7, 30.2, 0]),
        C("nuca", [-5.0, 26.7, 4.7], [5.0, 30.2, 5.3], "stahlhelm", rot=("x", -7), pivot=[0, 30.2, 4.7]),
        C("respiro_d", [4.65, 31.2, -0.9], [4.9, 31.7, -0.4], "metal"),
        C("respiro_e", [-4.9, 31.2, -0.9], [-4.65, 31.7, -0.4], "metal"),
        C("jugular_d", [4.0, 24.4, -0.6], [4.25, 29.3, 0.2], "couro_preto"),
        C("jugular_e", [-4.25, 24.4, -0.6], [-4.0, 29.3, 0.2], "couro_preto"),
        C("jugular_queixo", [-4.25, 23.85, -0.6], [4.25, 24.4, 0.2], "couro_preto"),
    ]
    tronco = [
        C("tunica", [-4, 12, -2], [4, 24, 2], "feldgrau", decal="tunica_alema"),
        C("cinto", [-4.3, 12.4, -2.3], [4.3, 13.8, 2.3], "couro_preto"),
        C("fivela", [-0.9, 12.3, -2.5], [0.9, 13.95, -2.3], "aluminio", decal="fivela_alema"),
    ]
    for lado, (x0, x1) in (("d", (0.95, 3.95)), ("e", (-3.95, -0.95))):
        tronco.append(C(f"cartucheira_{lado}", [x0, 12.2, -3.3], [x1, 15.2, -2.2], "couro_preto", decal="cartucheira"))
        sx0, sx1 = (1.6, 2.5) if lado == "d" else (-2.5, -1.6)
        tronco += [
            C(f"suspensorio_frente_{lado}", [sx0, 15.2, -2.25], [sx1, 24.3, -1.95], "couro_preto"),
            C(f"suspensorio_ombro_{lado}", [sx0, 24.0, -2.25], [sx1, 24.3, 2.25], "couro_preto"),
            C(f"suspensorio_costas_{lado}", [sx0, 18.0, 1.95], [sx1, 24.3, 2.25], "couro_preto"),
        ]
    tronco += [
        C("suspensorio_argola", [-2.5, 17.6, 1.95], [2.5, 18.3, 2.25], "couro_preto"),
        C("suspensorio_centro", [-0.5, 13.8, 1.95], [0.5, 18.0, 2.25], "couro_preto"),
        C("bornal", [0.8, 9.4, 2.0], [4.3, 13.6, 3.7], "lona_cinza", decal="bornal"),
        C("cantil", [1.6, 8.8, 3.7], [3.5, 12.6, 5.0], "feltro", decal="cantil_alemao"),
        C("copo_cantil", [1.7, 11.0, 3.6], [3.4, 12.8, 5.15], "couro_preto"),
        C("marmita", [-3.6, 15.0, 2.25], [-0.7, 18.8, 4.2], "feldgrau", decal="marmita"),
        C("porta_pa", [-4.75, 8.6, 0.3], [-4.25, 13.3, 2.8], "couro_preto"),
        C("cabo_pa", [-4.65, 4.6, 1.2], [-4.35, 8.6, 1.9], "madeira_k98"),
        C("bainha_baioneta", [-4.7, 6.6, -0.5], [-4.35, 12.6, 0.2], "couro_preto"),
    ]
    tronco += octogono("mascara_gas", [-2.3, 6.8, 3.75], 1.55, 6.4, "y", "feldgrau", decal="mascara_gas")
    tronco.append(C("tampa_mascara", [-3.35, 13.2, 2.7], [-1.25, 13.7, 4.8], "feldgrau"))

    braco_d = [C("braco_d", [4, 12, -2], [8, 24, 2], "feldgrau", decal="braco_alemao_d")]
    braco_e = [C("braco_e", [-8, 12, -2], [-4, 24, 2], "feldgrau", decal="braco_alemao_e")]

    def perna(lado, x0, x1):
        return [
            C(f"perna_{lado}", [x0, 0, -2], [x1, 12, 2], "feldgrau", decal="perna"),
            C(f"bota_cano_{lado}", [x0 - 0.3, 1.4, -2.3], [x1 + 0.3, 6.8, 2.3], "couro_preto", decal="bota_cano"),
            C(f"bota_{lado}", [x0 - 0.3, 0, -2.75], [x1 + 0.3, 1.6, 2.3], "bota", decal="bota"),
        ]

    esc = 0.5
    em_pe = [transformar(c, esc, em_pe=True) for c in pecas_kar98k()]
    ymin = min(cantos(c)[:, 1].min() for c in em_pe)
    dz = -2.75 - 3.4 * esc
    rifle = [transformar(c, 1.0, desloc=(6.0, -ymin + 0.05, dz)) for c in em_pe]
    frente = min(cantos(c)[:, 2].min() for c in rifle if c.name == "fuste")
    dedos = C("dedos", [5.05, 12.2, frente - 0.2], [6.95, 13.8, -1.9], "pele", decal="dedos")

    return Bone("soldado_alemao", [0, 0, 0], children=[
        Bone("body", [0, 24, 0], tronco, children=[
            Bone("head", [0, 24, 0], cabeca, children=[Bone("capacete", [0, 24, 0], capacete)]),
            Bone("rightArm", [5, 22, 0], braco_d + [dedos], children=[Bone("kar98k", [6, 12, -3], rifle)]),
            Bone("leftArm", [-5, 22, 0], braco_e),
            Bone("rightLeg", [1.9, 12, 0], perna("d", 0, 4)),
            Bone("leftLeg", [-1.9, 12, 0], perna("e", -4, 0)),
        ]),
    ])


# ===========================================================================
# Tanque Tiger I  (1 unidade ~ 5,6 cm; frente = -Z, esquerda = -X)
# ===========================================================================
def modelo_tiger():
    casco = [
        C("casco_inferior", [-17, 8, -50], [17, 20, 52], "tiger"),
        C("nariz", [-17, 8, -54], [17, 20, -50], "tiger", decal="zim"),
        C("glacis", [-17, 19.0, -54.0], [17, 21.0, -44.0], "tiger", rot=("x", -22), pivot=[0, 20, -54]),
        C("superestrutura", [-30.5, 20, -45], [30.5, 32, 53], "tiger", decal="casco_lateral"),
        C("placa_traseira", [-17, 9, 52], [17, 20, 54], "tiger"),
        C("para_lama_frente_d", [17, 19.6, -57], [31, 20.2, -45], "tiger"),
        C("para_lama_frente_e", [-31, 19.6, -57], [-17, 20.2, -45], "tiger"),
        C("para_lama_tras_d", [17, 19.6, 53], [31, 20.2, 56], "tiger"),
        C("para_lama_tras_e", [-31, 19.6, 53], [-17, 20.2, 56], "tiger"),
        # frente: visor do motorista (esquerda) e metralhadora do radioperador (direita)
        C("visor_motorista", [-21, 26.5, -46.2], [-11, 30.0, -45], "tiger", decal="visor"),
        C("bola_mg", [12.5, 24.5, -47.0], [18.5, 30.5, -45], "tiger"),
        C("mg34", [15.1, 27.1, -53.0], [15.9, 27.9, -47.0], "metal", decal="mg34"),
        C("farol", [-24.5, 32, -43], [-21.5, 35, -40], "metal", decal="farol"),
        C("escotilha_motorista", [-19, 32, -40], [-8, 33, -30], "tiger", decal="escotilha"),
        C("escotilha_radio", [8, 32, -40], [19, 33, -30], "tiger", decal="escotilha"),
        C("cabo_reboque_d", [30.5, 21.2, -38], [31.2, 22.0, 46], "aco_esteira"),
        C("cabo_reboque_e", [-31.2, 21.2, -38], [-30.5, 22.0, 46], "aco_esteira"),
        C("pa", [24, 32, -10], [26, 32.6, 8], "madeira_k98"),
        C("pa_lamina", [23.5, 32, -14], [26.5, 32.6, -10], "metal"),
        C("macaco", [-27, 32, 0], [-23, 35, 10], "metal"),
        # deck do motor
        C("grade_e", [-24, 32, 24], [-11, 32.6, 48], "metal", decal="grade"),
        C("grade_d", [11, 32, 24], [24, 32.6, 48], "metal", decal="grade"),
        C("escotilha_motor", [-8, 32, 28], [8, 33, 46], "tiger", decal="escotilha"),
        C("tampa_combustivel_d", [26, 32, 40], [28.5, 32.8, 42.5], "metal"),
        C("tampa_combustivel_e", [-28.5, 32, 40], [-26, 32.8, 42.5], "metal"),
    ]
    for lado in (-1, 1):
        x = 12.5 * lado
        casco += octogono(f"escapamento_{'d' if lado > 0 else 'e'}", [x, 22, 54.6], 2.0, 15, "y", "escape")
        casco.append(C(f"protetor_escape_{'d' if lado > 0 else 'e'}", [x - 2.8, 31, 53.8], [x + 2.8, 37.6, 58.6], "metal", decal="grade"))
        casco.append(C(f"gancho_{'d' if lado > 0 else 'e'}", [x * 1.5 - 1.5, 11, 53.5], [x * 1.5 + 1.5, 14, 56.5], "metal"))

    esteiras, rodas = [], []
    pts = [(1.1, -40), (8, -54.5), (17.5, -52), (18.9, -45), (18.9, 45), (16, 53.5), (9, 56), (1.1, 42)]
    for lado in (-1, 1):
        nome_l = "d" if lado > 0 else "e"
        cx = 24.5 * lado
        caminho = pts + [pts[0]]
        for i in range(len(caminho) - 1):
            a, b = np.array(caminho[i]), np.array(caminho[i + 1])
            esteiras.append(tira_entre(f"esteira_{nome_l}_{i + 1}", a, b, largura=2.2, espessura=13,
                                       mat="esteira", cx=cx))
        # rodas intercaladas: externas e internas alternadas
        for k in range(8):
            z = -40 + k * (82 / 7)
            externa = k % 2 == 0
            x0 = (26.6 if externa else 22.0)
            xs = x0 if lado > 0 else -x0 - 2.4
            rodas += octogono(f"roda_{nome_l}_{k + 1}", [xs, 9.6, z], 7.4, 2.4, "x", "roda")
            if externa:
                cubo_x = xs + 2.4 if lado > 0 else xs - 0.8
                rodas.append(C(f"cubo_{nome_l}_{k + 1}", [cubo_x, 8.2, z - 1.4], [cubo_x + 0.8, 11.0, z + 1.4], "metal"))
        xs = 18.5 if lado > 0 else -18.5 - 12
        rodas += octogono(f"roda_motriz_{nome_l}", [xs, 12.6, -49.5], 6.6, 12, "x", "roda_motriz")
        rodas += octogono(f"roda_guia_{nome_l}", [xs, 11.2, 49.5], 6.0, 12, "x", "roda_motriz")

    # torre (gira em torno de y; centro do anel em z = -4)
    torre = [
        C("torre_corpo", [-21, 32, -23], [21, 48, 10], "tiger", decal="torre_lateral"),
        C("torre_traseira", [-15, 32, 10], [15, 48, 17], "tiger", decal="zim"),
        C("torre_canto_d", [9, 32, 4], [21, 48, 16], "tiger", rot=("y", 45), pivot=[15, 40, 10], decal="zim"),
        C("torre_canto_e", [-21, 32, 4], [-9, 48, 16], "tiger", rot=("y", 45), pivot=[-15, 40, 10], decal="zim"),
        C("teto_torre", [-19, 48, -21], [19, 48.8, 12], "tiger"),
        C("caixa_traseira", [-13, 36, 16.5], [13, 46, 24], "tiger", decal="caixa"),
        C("escotilha_municiador", [7, 48.8, -6], [15, 49.6, 4], "tiger", decal="escotilha"),
        C("ventilador", [-2, 48.8, -16], [2, 49.6, -12], "metal"),
        C("lanca_fumaca_d1", [17.5, 42, -22], [19.0, 43.5, -18], "metal"),
        C("lanca_fumaca_d2", [17.5, 44, -22], [19.0, 45.5, -18], "metal"),
        C("lanca_fumaca_d3", [17.5, 46, -22], [19.0, 47.5, -18], "metal"),
        C("lanca_fumaca_e1", [-19.0, 42, -22], [-17.5, 43.5, -18], "metal"),
        C("lanca_fumaca_e2", [-19.0, 44, -22], [-17.5, 45.5, -18], "metal"),
        C("lanca_fumaca_e3", [-19.0, 46, -22], [-17.5, 47.5, -18], "metal"),
        C("elos_reserva_e", [-21.8, 34, 1], [-21, 46, 9], "esteira", decal="elos"),
    ]
    cupula = octogono("cupula_comandante", [-11, 48.8, 4], 5.0, 4.2, "y", "tiger", decal="cupula")
    cupula += octogono("tampa_cupula", [-11, 53.0, 4], 4.2, 0.8, "y", "tiger")
    canhao = [
        C("mantelete", [-14, 34.5, -27.5], [14, 47.5, -22.5], "tiger", decal="zim"),
        C("mantelete_centro", [-5.5, 36, -31.5], [5.5, 46, -27.5], "tiger"),
        C("mira_telescopica", [5.5, 41, -29.5], [8.0, 43, -27.5], "metal"),
    ]
    canhao += octogono("cano_1", [0, 41, -60], 2.4, 28.5, "z", "tiger")
    canhao += octogono("cano_2", [0, 41, -84], 2.05, 24, "z", "tiger")
    canhao += octogono("cano_3", [0, 41, -88], 1.9, 4, "z", "metal")
    canhao += [
        C("freio_boca_1", [-4.2, 37.6, -90.6], [4.2, 44.4, -88.0], "metal"),
        C("freio_boca_2", [-4.2, 37.6, -95.5], [4.2, 44.4, -92.9], "metal"),
        C("freio_boca_tubo", [-2.3, 38.7, -95.5], [2.3, 43.3, -88.0], "metal", decal="boca"),
    ]

    return Bone("tiger", [0, 0, 0], children=[
        Bone("casco", [0, 0, 0], casco),
        Bone("esteiras", [0, 0, 0], esteiras),
        Bone("rodas", [0, 0, 0], rodas),
        Bone("torre", [0, 32, -4], torre + cupula, children=[Bone("canhao", [0, 41, -25], canhao)]),
    ])


# ===========================================================================
# Materiais e decalques novos
# ===========================================================================
def posicoes_mundo(c, face, w, h):
    """Posição (x, y, z) de cada texel da face (ignora a rotação do cubo)."""
    f, t = np.array(c.frm), np.array(c.to)
    u = (np.arange(w) + 0.5) / w
    v = (np.arange(h) + 0.5) / h
    U, V = np.meshgrid(u, v)
    L = lambda i, n: f[i] + n * (t[i] - f[i])
    if face == "north":
        return L(0, 1 - U), L(1, 1 - V), np.full_like(U, f[2])
    if face == "south":
        return L(0, U), L(1, 1 - V), np.full_like(U, t[2])
    if face == "east":
        return np.full_like(U, t[0]), L(1, 1 - V), L(2, 1 - U)
    if face == "west":
        return np.full_like(U, f[0]), L(1, 1 - V), L(2, U)
    if face == "up":
        return L(0, U), np.full_like(U, t[1]), L(2, V)
    return L(0, U), np.full_like(U, f[1]), L(2, 1 - V)


AMARELO = np.array([190, 165, 106.0])   # Dunkelgelb
OLIVA = np.array([86, 92, 56.0])        # Olivgrün
MARROM = np.array([112, 66, 42.0])      # Rotbraun
LAMA = np.array([112, 96, 70.0])


def camuflagem(X, Y, Z):
    n1 = (np.sin(X * 0.11 + Z * 0.07 + 1.3) + np.sin(Z * 0.13 - Y * 0.09 + 0.4)
          + 0.6 * np.sin(X * 0.23 - Z * 0.19 + Y * 0.15))
    n2 = (np.sin(Z * 0.09 - X * 0.12 + 2.1) + np.sin(Y * 0.17 + X * 0.08 + 0.9)
          + 0.6 * np.sin(Z * 0.21 + X * 0.25 - 1.7))
    img = np.broadcast_to(AMARELO, X.shape + (3,)).copy()
    img[n1 > 0.9] = OLIVA
    img[(n2 > 1.0) & (n1 <= 0.9)] = MARROM
    return img


def mat_tiger(c, face, w, h, rng):
    X, Y, Z = posicoes_mundo(c, face, w, h)
    img = camuflagem(X, Y, Z) + rng.normal(0, 4, (h, w, 1))
    sujeira = np.clip((16 - Y) / 10, 0, 0.75)[..., None]       # lama embaixo
    img = img * (1 - sujeira) + LAMA * sujeira
    lateral = face in ("north", "south", "east", "west")
    if lateral and ("zim" in c.decal or c.decal in ("casco_lateral", "torre_lateral")):
        horiz = X if face in ("north", "south") else Z
        estria = (np.mod(horiz / 0.9, 1.0) < 0.35)
        bloco = (np.mod(horiz / 6.0, 1.0) < 0.06) | (np.mod(Y / 4.0, 1.0) < 0.07)
        img[estria] *= 0.9
        img[bloco] *= 0.8
    return img


def mat_esteira(c, face, w, h, rng):
    img = np.tile(np.array(gm.PALETA["aco_esteira"], float), (h, w, 1)) + rng.normal(0, 6, (h, w, 1))
    if face in ("east", "west"):
        img[:, ::3] *= 0.6
    elif face in ("up", "down"):
        img[::3, :] *= 0.6
        img[:, w // 2 - 1:w // 2 + 1] *= 0.75  # guias centrais
    img = img * 0.7 + LAMA * 0.3 * (rng.random((h, w, 1)) > 0.55)
    return img


def raio_local(c, face, w, h):
    X, Y, Z = posicoes_mundo(c, face, w, h)
    cx, cy, cz = c.centro
    if c.eixo == "x":
        return np.hypot(Y - cy, Z - cz) / c.raio
    if c.eixo == "y":
        return np.hypot(X - cx, Z - cz) / c.raio
    return np.hypot(X - cx, Y - cy) / c.raio


def tampa(face, eixo):
    return (eixo == "x" and face in ("east", "west")) or (eixo == "y" and face in ("up", "down")) \
        or (eixo == "z" and face in ("north", "south"))


def mat_roda(c, face, w, h, rng):
    X, Y, Z = posicoes_mundo(c, face, w, h)
    img = camuflagem(X, Y, Z) * 0.8 + LAMA * 0.2 + rng.normal(0, 4, (h, w, 1))
    if tampa(face, c.eixo):
        r = raio_local(c, face, w, h)
        img[r > 0.8] = gm.PALETA["borracha"]
        img[(r > 0.76) & (r <= 0.8)] *= 0.6
        img[(r > 0.2) & (r < 0.26)] *= 0.65
        img[r < 0.2] *= 0.8
    else:
        img[:] = np.array(gm.PALETA["borracha"]) + rng.normal(0, 4, (h, w, 1))
    return img


def mat_roda_motriz(c, face, w, h, rng):
    img = np.tile(np.array([64, 60, 56.0]), (h, w, 1)) + rng.normal(0, 5, (h, w, 1))
    if tampa(face, c.eixo):
        r = raio_local(c, face, w, h)
        X, Y, Z = posicoes_mundo(c, face, w, h)
        ang = np.arctan2(Y - c.centro[1], Z - c.centro[2])
        dentes = (r > 0.85) & (np.mod(ang * 9 / np.pi, 2) < 1)
        img[dentes] *= 0.55
        img[(r > 0.35) & (r < 0.45)] *= 0.6
    return img


def mat_escape(c, face, w, h, rng):
    img = np.tile(np.array([88, 52, 34.0]), (h, w, 1)) + rng.normal(0, 10, (h, w, 1))  # ferrugem
    img[: max(1, h // 8)] = (25, 22, 20)
    return img


gm.MATERIAIS_EXTRA.update({"tiger": mat_tiger, "esteira": mat_esteira, "roda": mat_roda,
                           "roda_motriz": mat_roda_motriz, "escape": mat_escape})

DIGITOS = {
    "1": ["010", "110", "010", "010", "111"], "2": ["111", "001", "111", "100", "111"],
    "3": ["111", "001", "111", "001", "111"], "4": ["101", "101", "111", "001", "001"],
}


def dec_casco_lateral(img, c, face, w, h, ret, rng):
    if face not in ("east", "west"):
        return
    X, Y, Z = posicoes_mundo(c, face, w, h)
    dz, dy = Z - 20, Y - 26
    braco = 4.8
    def cruz(meia_larg, ext):
        return ((np.abs(dz) <= ext) & (np.abs(dy) <= meia_larg)) | ((np.abs(dy) <= ext) & (np.abs(dz) <= meia_larg))
    branco = cruz(1.9, braco + 0.7)
    preto = cruz(1.1, braco)
    img[branco] = (226, 224, 214)
    img[preto] = (22, 22, 22)


def dec_torre_lateral(img, c, face, w, h, ret, rng):
    if face not in ("east", "west"):
        return
    X, Y, Z = posicoes_mundo(c, face, w, h)
    sentido = -1 if face == "east" else 1           # texto lido da esquerda p/ direita
    s = (Z - (-6)) * sentido                         # coordenada horizontal do texto
    texto, cel = "213", 1.15
    larg_total = (len(texto) * 4 - 1) * cel
    col = np.floor((s + larg_total / 2) / cel).astype(int)
    lin = np.floor((44.5 - Y) / cel).astype(int)
    preench = np.zeros((h, w), bool)
    for k, ch in enumerate(texto):
        mapa = DIGITOS[ch]
        for r in range(5):
            for q in range(3):
                if mapa[r][q] == "1":
                    preench |= (col == k * 4 + q) & (lin == r)
    contorno = np.zeros_like(preench)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            contorno |= np.roll(np.roll(preench, dy, 0), dx, 1)
    img[contorno] = (232, 230, 220)
    img[preench] = (150, 24, 24)


def dec_escotilha(img, c, face, w, h, ret, rng):
    if face == "up" and w > 6 and h > 6:
        img[[1, -2], 1:-1] *= 0.7
        img[1:-1, [1, -2]] *= 0.7
        img[h // 2 - 1:h // 2 + 1, w // 2 - 2:w // 2 + 2] = (60, 58, 54)


def dec_grade(img, c, face, w, h, ret, rng):
    if face in ("up", "south", "east", "west"):
        yy, xx = np.mgrid[0:h, 0:w]
        img[((yy % 2 == 0) | (xx % 2 == 0))] *= 0.55


def dec_visor(img, c, face, w, h, ret, rng):
    if face == "north":
        a, b = int(h * 0.4), max(int(h * 0.4) + 1, int(h * 0.6))
        img[a:b, int(w * 0.1):int(w * 0.9)] = (18, 18, 18)


def dec_cupula(img, c, face, w, h, ret, rng):
    if face in ("north", "south", "east", "west") and h > 3:
        a, b = int(h * 0.3), max(int(h * 0.3) + 1, int(h * 0.55))
        for k in range(1, 3):
            x = int(w * k / 3)
            img[a:b, max(0, x - 1):x + 1] = (30, 34, 40)


def dec_caixa(img, c, face, w, h, ret, rng):
    if face == "south":
        img[int(h * 0.25)] *= 0.7
        img[int(h * 0.25):int(h * 0.4), w // 2 - 1:w // 2 + 1] = (60, 58, 54)


def dec_boca(img, c, face, w, h, ret, rng):
    if face == "north":
        img[h // 3:2 * h // 3 + 1, w // 3:2 * w // 3 + 1] = (10, 10, 10)


def dec_mg34(img, c, face, w, h, ret, rng):
    if face in ("east", "west", "up"):
        img[..., :] *= 0.9
        (img[:, ::2] if face != "up" else img[::2, :])[...] *= 0.6


def dec_farol(img, c, face, w, h, ret, rng):
    if face == "north":
        img[1:-1, 1:-1] = (200, 196, 170)


def dec_elos(img, c, face, w, h, ret, rng):
    if face == "west":
        img[::4, :] *= 0.55


def dec_cabeca_alemao(img, c, face, w, h, ret, rng):
    pele = np.array(gm.PALETA["pele"], float) * np.array([1.0, 0.98, 0.96])
    cabelo = np.array([176, 140, 86.0])
    img[:] = pele + rng.normal(0, 4, (h, w, 1))
    if face == "north":
        ret(0, 0, 8, 1.0, cabelo)
        ret(1.0, 3.3, 3.0, 3.6, cabelo * 0.8)
        ret(5.0, 3.3, 7.0, 3.6, cabelo * 0.8)
        ret(1.0, 3.9, 3.0, 4.8, (240, 240, 236))
        ret(5.0, 3.9, 7.0, 4.8, (240, 240, 236))
        ret(2.0, 3.9, 3.0, 4.8, (96, 110, 120))
        ret(5.0, 3.9, 6.0, 4.8, (96, 110, 120))
        ret(3.5, 4.4, 4.5, 5.6, pele * 0.86)
        ret(3.5, 5.4, 4.5, 5.6, pele * 0.7)
        ret(2.8, 6.3, 5.2, 6.65, (146, 84, 72))
        ret(1.0, 6.9, 7.0, 8.0, np.array([-10, -10, -8.0]), True)   # barba por fazer
    elif face in ("east", "west"):
        ret(6.4 if face == "east" else 0, 0, 8 if face == "east" else 1.6, 2.6, cabelo)
        ret(3.4, 3.4, 4.6, 5.4, pele * 0.82)
    elif face == "south":
        ret(0, 0, 8, 2.4, cabelo)
    elif face == "up":
        img[:] = cabelo + rng.normal(0, 6, (h, w, 1))


def dec_tunica_alema(img, c, face, w, h, ret, rng):
    escuro = np.array([-18, -18, -14.0])
    if face == "north":
        ret(2.4, 0, 5.6, 1.5, np.array([76, 84, 70]))               # gola verde-escura
        for x0 in (2.4, 4.7):                                          # Litzen (colarinho)
            ret(x0, 0.3, x0 + 0.9, 1.2, (56, 70, 58))
            ret(x0 + 0.15, 0.5, x0 + 0.75, 0.62, (190, 190, 180))
            ret(x0 + 0.15, 0.85, x0 + 0.75, 0.97, (190, 190, 180))
        for y in (2.0, 4.0, 6.0, 8.0, 10.2):                           # botões
            ret(3.8, y, 4.2, y + 0.4, (120, 124, 118))
        for x0 in (0.6, 4.9):                                          # bolsos do peito
            ret(x0, 2.6, x0 + 2.5, 3.4, escuro, True)
            ret(x0 + 1.15, 3.0, x0 + 1.35, 3.25, (120, 124, 118))
            ret(x0 + 1.1, 3.4, x0 + 1.4, 5.8, escuro, True)
        for x0 in (0.4, 4.8):                                          # bolsos de baixo
            ret(x0, 8.4, x0 + 2.8, 9.0, escuro, True)
    elif face == "south":
        ret(1.2, 0, 6.8, 0.6, escuro, True)


def dec_braco(img, c, face, w, h, ret, rng, lado):
    pele = np.array(gm.PALETA["pele"], float)
    if face in ("north", "south", "east", "west"):
        ret(0, 9.0, 4, 12, pele)
        ret(0, 8.3, 4, 9.0, np.array([-20, -20, -16.0]), True)
        ret(0, 7.8, 4, 8.1, (110, 112, 104))                           # botões do punho
    elif face == "up":
        img[:] = np.array(gm.PALETA["feldgrau"]) * 0.85
        ret(0.6, 0, 3.4, 4, (82, 88, 74))                               # dragona
        ret(0.6, 0, 0.9, 4, (220, 220, 210))                            # vivo branco (infantaria)
        ret(3.1, 0, 3.4, 4, (220, 220, 210))
    elif face == "down":
        img[:] = pele


def dec_fivela_alema(img, c, face, w, h, ret, rng):
    if face == "north":
        yy, xx = np.mgrid[0:h, 0:w]
        anel = np.abs(np.hypot(yy - h / 2, xx - w / 2) - min(w, h) * 0.3) < 0.8
        img[anel] *= 0.75


def dec_cartucheira(img, c, face, w, h, ret, rng):
    if face == "north":
        for k in (1, 2):
            img[:, int(w * k / 3)] *= 0.5
        img[int(h * 0.32)] *= 0.6
        for k in range(3):
            img[int(h * 0.42), int(w * (k + 0.5) / 3)] = (150, 152, 150)


def dec_mascara(img, c, face, w, h, ret, rng):
    if face in ("north", "south", "east", "west"):
        img[::3] *= 0.75   # caneluras


def dec_marmita(img, c, face, w, h, ret, rng):
    if face == "south":
        img[int(h * 0.3)] *= 0.6
        img[:, int(w * 0.5)] = gm.PALETA["couro_preto"]


def dec_cantil_alemao(img, c, face, w, h, ret, rng):
    if face in ("south", "east", "west"):
        img[:, w // 2] = gm.PALETA["couro_preto"]


def dec_bornal(img, c, face, w, h, ret, rng):
    if face == "south":
        img[: int(h * 0.45)] *= 0.88
        img[int(h * 0.45)] *= 0.6


def dec_bota_cano(img, c, face, w, h, ret, rng):
    if face in ("north", "east", "west", "south"):
        img[0] += 18
        img[:, max(0, w // 2 - 1)] += 10


gm.DECALQUES_EXTRA.update({
    "casco_lateral": dec_casco_lateral, "torre_lateral": dec_torre_lateral,
    "escotilha": dec_escotilha, "grade": dec_grade, "visor": dec_visor, "cupula": dec_cupula,
    "caixa": dec_caixa, "boca": dec_boca, "mg34": dec_mg34, "farol": dec_farol, "elos": dec_elos,
    "cabeca_alemao": dec_cabeca_alemao, "tunica_alema": dec_tunica_alema,
    "braco_alemao_d": lambda *a: dec_braco(*a, lado="d"),
    "braco_alemao_e": lambda *a: dec_braco(*a, lado="e"),
    "fivela_alema": dec_fivela_alema, "cartucheira": dec_cartucheira, "mascara_gas": dec_mascara,
    "marmita": dec_marmita, "cantil_alemao": dec_cantil_alemao, "bornal": dec_bornal,
    "bota_cano": dec_bota_cano,
})


def main():
    (gm.SAIDA / "previas").mkdir(exist_ok=True)
    k98 = modelo_kar98k()
    cr, tr, pr = gm.exportar_bbmodel(k98, "fuzil_kar98k", "fuzil_kar98k.bbmodel", dens=6)
    sold = modelo_soldado_alemao()
    cs, ts, ps = gm.exportar_bbmodel(sold, "soldado_alemao", "soldado_alemao.bbmodel", dens=4)
    tiger = modelo_tiger()
    ct, tt, pt = gm.exportar_bbmodel(tiger, "tanque_tiger", "tanque_tiger.bbmodel", dens=2,
                                     caixa_visivel=(8, 4, 2))

    gm.renderizar(cr, tr, pr, yaw=90, pitch=5, largura=1400, altura=420, arquivo="kar98k_lado.png")
    gm.renderizar(cs, ts, ps, yaw=-30, pitch=12, largura=700, altura=1000, arquivo="alemao_frente.png")
    gm.renderizar(cs, ts, ps, yaw=-90, pitch=5, largura=700, altura=1000, arquivo="alemao_lado.png")
    gm.renderizar(cs, ts, ps, yaw=-150, pitch=12, largura=700, altura=1000, arquivo="alemao_costas.png")
    gm.renderizar(ct, tt, pt, yaw=-40, pitch=22, largura=1400, altura=900, arquivo="tiger_frente.png")
    gm.renderizar(ct, tt, pt, yaw=140, pitch=25, largura=1400, altura=900, arquivo="tiger_tras.png")
    gm.renderizar(ct, tt, pt, yaw=90, pitch=3, largura=1600, altura=600, arquivo="tiger_lado.png")


if __name__ == "__main__":
    main()
