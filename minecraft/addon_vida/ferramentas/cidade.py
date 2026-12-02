"""
A cidade grande do add-on "Vida na Cidade": 4 bairros de 132 x 132 blocos.

Cada bairro é uma lista de operações "fill" relativas ao centro do bairro
(y = 0 é a camada de grama). Também guarda as "zonas" (lugares onde o jogador
pode fazer atividades) e os pontos onde as pessoas ficam.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent / "addon_campanha" / "ferramentas"))
from construcoes import Obra, LEAVES  # noqa: E402

M = 66                     # meia largura de cada bairro
CENTROS = {                # centro de cada bairro em relação ao centro da cidade
    "residencial": (-66, -66),
    "centro": (66, -66),
    "escola": (-66, 66),
    "faculdade": (66, 66),
}

ASFALTO = "minecraft:black_concrete"
FAIXA = "minecraft:white_concrete"
CALCADA = "minecraft:smooth_stone"


class Bairro(Obra):
    def __init__(self, nome, semente):
        super().__init__(nome, meia_x=M, meia_z=M, chao="minecraft:grass_block", altura_limpeza=60, semente=semente)
        self.meta.update({"zonas": [], "ruas": []})
        # anel de ruas na borda e cruz central
        self.rua_x(-M, M, -M + 3)
        self.rua_x(-M, M, M - 3)
        self.rua_z(-M, M, -M + 3)
        self.rua_z(-M, M, M - 3)
        self.rua_x(-M, M, 0)
        self.rua_z(-M, M, 0)

    # ------------------------------------------------------------- ruas
    def rua_x(self, x1, x2, zc, meia=3):
        self.fill(x1, 0, zc - meia, x2, 0, zc + meia, ASFALTO)
        self.fill(x1, 0, zc - meia - 1, x2, 0, zc - meia - 1, CALCADA)
        self.fill(x1, 0, zc + meia + 1, x2, 0, zc + meia + 1, CALCADA)
        for x in range(x1, x2, 6):
            self.fill(x, 0, zc, x + 2, 0, zc, FAIXA)
        for x in range(x1 + 4, x2, 16):
            self.poste(x, zc - meia - 1)
        self.meta["ruas"].append([x1, zc, x2, zc])

    def rua_z(self, z1, z2, xc, meia=3):
        self.fill(xc - meia, 0, z1, xc + meia, 0, z2, ASFALTO)
        self.fill(xc - meia - 1, 0, z1, xc - meia - 1, 0, z2, CALCADA)
        self.fill(xc + meia + 1, 0, z1, xc + meia + 1, 0, z2, CALCADA)
        for z in range(z1, z2, 6):
            self.fill(xc, 0, z, xc, 0, z + 2, FAIXA)
        for z in range(z1 + 12, z2, 16):
            self.poste(xc + meia + 1, z)
        self.meta["ruas"].append([xc, z1, xc, z2])

    def poste(self, x, z):
        self.fill(x, 1, z, x, 4, z, "minecraft:iron_bars")
        self.bloco(x, 5, z, "minecraft:sea_lantern")

    # ------------------------------------------------------------- detalhes
    def carro(self, x, z, cor, ao_longo_x=True):
        if ao_longo_x:
            self.fill(x, 1, z, x + 3, 1, z + 1, cor)
            self.fill(x + 1, 2, z, x + 2, 2, z + 1, "minecraft:black_stained_glass")
        else:
            self.fill(x, 1, z, x + 1, 1, z + 3, cor)
            self.fill(x, 2, z + 1, x + 1, 2, z + 2, "minecraft:black_stained_glass")

    def banco(self, x, z, ao_longo_x=True):
        if ao_longo_x:
            self.fill(x, 1, z, x + 2, 1, z, "minecraft:oak_slab")
        else:
            self.fill(x, 1, z, x, 1, z + 2, "minecraft:oak_slab")

    def canteiro(self, x1, z1, x2, z2):
        flores = ("minecraft:red_tulip", "minecraft:oxeye_daisy", "minecraft:cornflower", "minecraft:allium",
                  "minecraft:poppy", "minecraft:dandelion")
        for x in range(x1, x2 + 1):
            for z in range(z1, z2 + 1):
                self.bloco(x, 1, z, flores[(x * 7 + z * 3) % len(flores)])

    def zona(self, nome, tipo, x1, z1, x2, z2, **pontos):
        self.meta["zonas"].append({"nome": nome, "tipo": tipo, "area": [x1, z1, x2, z2], **pontos})

    # ------------------------------------------------------------- prédios
    def caixa(self, x1, z1, x2, z2, h, parede, piso="minecraft:smooth_stone", janela="minecraft:glass_pane",
              andar=4, porta="z-", teto=None):
        """Prédio simples com andares, janelas em fita e porta."""
        self.fill(x1, 0, z1, x2, 0, z2, piso)
        self.fill(x1, 1, z1, x2, h, z2, parede)
        self.fill(x1 + 1, 1, z1 + 1, x2 - 1, h - 1, z2 - 1, "minecraft:air")
        for y in range(andar, h, andar):
            self.fill(x1 + 1, y, z1 + 1, x2 - 1, y, z2 - 1, piso)
        for y0 in range(2, h - 1, andar):
            self.fill(x1 + 1, y0, z1, x2 - 1, y0 + 1, z1, janela)
            self.fill(x1 + 1, y0, z2, x2 - 1, y0 + 1, z2, janela)
            self.fill(x1, y0, z1 + 1, x1, y0 + 1, z2 - 1, janela)
            self.fill(x2, y0, z1 + 1, x2, y0 + 1, z2 - 1, janela)
            for x in range(x1 + 4, x2, 4):
                self.fill(x, y0, z1, x, y0 + 1, z1, parede)
                self.fill(x, y0, z2, x, y0 + 1, z2, parede)
        if teto:
            self.fill(x1, h, z1, x2, h, z2, teto)
        xm, zm = (x1 + x2) // 2, (z1 + z2) // 2
        if porta == "z-":
            self.fill(xm - 1, 1, z1, xm + 1, 3, z1, "minecraft:air")
            return (xm, z1 - 1)
        if porta == "z+":
            self.fill(xm - 1, 1, z2, xm + 1, 3, z2, "minecraft:air")
            return (xm, z2 + 1)
        if porta == "x-":
            self.fill(x1, 1, zm - 1, x1, 3, zm + 1, "minecraft:air")
            return (x1 - 1, zm)
        self.fill(x2, 1, zm - 1, x2, 3, zm + 1, "minecraft:air")
        return (x2 + 1, zm)

    def arranha_ceu(self, x1, z1, x2, z2, h, parede, vidro):
        """Arranha-céu com fachada de vidro."""
        self.fill(x1, 0, z1, x2, 0, z2, "minecraft:polished_andesite")
        self.fill(x1, 1, z1, x2, h, z2, vidro)
        self.fill(x1 + 1, 1, z1 + 1, x2 - 1, h - 1, z2 - 1, "minecraft:air")
        for x in (x1, x2):
            for z in (z1, z2):
                self.fill(x, 1, z, x, h, z, parede)
        for x in range(x1 + 4, x2, 4):
            self.fill(x, 1, z1, x, h, z1, parede)
            self.fill(x, 1, z2, x, h, z2, parede)
        for z in range(z1 + 4, z2, 4):
            self.fill(x1, 1, z, x1, h, z, parede)
            self.fill(x2, 1, z, x2, h, z, parede)
        for y in range(4, h, 4):
            self.paredes(x1, y, z1, x2, y, z2, parede)
            self.fill(x1 + 1, y, z1 + 1, x2 - 1, y, z2 - 1, "minecraft:smooth_stone")
        self.fill(x1, h, z1, x2, h, z2, parede)
        self.fill(x1 + 2, h + 1, z1 + 2, x2 - 2, h + 3, z2 - 2, parede)
        self.fill((x1 + x2) // 2, h + 4, (z1 + z2) // 2, (x1 + x2) // 2, h + 8, (z1 + z2) // 2, "minecraft:iron_bars")
        self.bloco((x1 + x2) // 2, h + 9, (z1 + z2) // 2, "minecraft:redstone_lamp" if False else "minecraft:shroomlight")
        xm = (x1 + x2) // 2
        self.fill(xm - 1, 1, z1, xm + 1, 3, z1, "minecraft:air")
        return (xm, z1 - 1)

    def casa(self, x1, z1, x2, z2, parede, telhado, frente="z-", andares=1):
        h = 4 * andares
        self.fill(x1, 0, z1, x2, 0, z2, "minecraft:oak_planks")
        self.fill(x1, 1, z1, x2, h, z2, parede)
        self.fill(x1 + 1, 1, z1 + 1, x2 - 1, h, z2 - 1, "minecraft:air")
        for a in range(andares):
            y0 = 2 + 4 * a
            for x in range(x1 + 2, x2 - 1, 3):
                self.fill(x, y0, z1, x, y0 + 1, z1, "minecraft:glass_pane")
                self.fill(x, y0, z2, x, y0 + 1, z2, "minecraft:glass_pane")
            for z in range(z1 + 2, z2 - 1, 3):
                self.fill(x1, y0, z, x1, y0 + 1, z, "minecraft:glass_pane")
                self.fill(x2, y0, z, x2, y0 + 1, z, "minecraft:glass_pane")
            if a > 0:
                self.fill(x1 + 1, 4 * a, z1 + 1, x2 - 1, 4 * a, z2 - 1, "minecraft:oak_planks")
        self.telhado(x1, z1, x2, z2, h + 1, telhado, inclinacao=1, empena=parede, cumeeira_x=(x2 - x1) >= (z2 - z1))
        xm = (x1 + x2) // 2
        zp = z1 if frente == "z-" else z2
        self.fill(xm, 1, zp, xm, 2, zp, "minecraft:air")
        self.bloco(xm + 1, 3, zp + (-1 if frente == "z-" else 1), "minecraft:lantern")
        # cama, mesa e luz dentro
        self.fill(x1 + 1, 1, z2 - 3 if frente == "z-" else z1 + 1, x1 + 2, 1, z2 - 1 if frente == "z-" else z1 + 3,
                  "minecraft:red_wool")
        self.bloco(x2 - 2, 1, (z1 + z2) // 2, "minecraft:oak_fence")
        self.bloco(x2 - 2, 2, (z1 + z2) // 2, "minecraft:oak_slab")
        self.bloco(xm, h, (z1 + z2) // 2, "minecraft:lantern")
        # jardim com cerca
        zj = z1 - 4 if frente == "z-" else z2 + 1
        self.fill(x1 - 1, 1, zj if frente == "z-" else zj + 3, x2 + 1, 1, zj if frente == "z-" else zj + 3,
                  "minecraft:oak_fence")
        self.fill(xm, 1, zj if frente == "z-" else zj + 3, xm, 1, zj if frente == "z-" else zj + 3, "minecraft:air")
        self.canteiro(x1, zj + 1 if frente == "z-" else zj, x1 + 2, zj + 2 if frente == "z-" else zj + 1)
        return (xm, zp - 2 if frente == "z-" else zp + 2)


CORES_CASA = ["minecraft:white_concrete", "minecraft:light_blue_terracotta", "minecraft:yellow_concrete",
              "minecraft:pink_concrete", "minecraft:lime_concrete", "minecraft:light_gray_concrete",
              "minecraft:orange_terracotta", "minecraft:cyan_concrete"]
TELHADOS = ["minecraft:deepslate_tiles", "minecraft:red_nether_brick", "minecraft:dark_oak_planks",
            "minecraft:brick_block"]
CARROS = ["minecraft:red_concrete", "minecraft:blue_concrete", "minecraft:white_concrete", "minecraft:yellow_concrete",
          "minecraft:black_concrete", "minecraft:lime_concrete"]


# ===========================================================================
# Bairro residencial
# ===========================================================================
def residencial():
    b = Bairro("residencial", 101)
    portas = []
    k = 0
    # casas nos quadrantes de cima (z negativo)
    for qx in (-60, 6):
        for i, x0 in enumerate((qx + 2, qx + 28)):
            for j, z0 in enumerate((-56, -30)):
                if qx == 6 and i == 1 and j == 1:
                    continue  # lugar da casa do jogador
                p = b.casa(x0, z0 + 6, x0 + 14, z0 + 16, CORES_CASA[k % 8], TELHADOS[k % 4], frente="z-",
                           andares=1 + (k % 3 == 0))
                portas.append(p)
                b.carro(x0 + 16, z0 + 8, CARROS[k % 6], ao_longo_x=False)
                k += 1
    # casa do jogador (dois andares, azul)
    casa = b.casa(34, -24, 50, -12, "minecraft:light_blue_terracotta", "minecraft:deepslate_tiles", "z-", andares=2)
    b.zona("Sua casa", "casa", 34, -27, 50, -12, porta=[casa[0], 1, casa[1]], dentro=[42, 1, -18])
    # parque com lago (quadrante x-, z+)
    b.fill(-62, 0, 6, -6, 0, 62, "minecraft:grass_block")
    b.fill(-48, -2, 22, -24, 0, 44, "minecraft:water")
    b.fill(-49, 0, 21, -23, 0, 21, "minecraft:sand")
    b.fill(-49, 0, 45, -23, 0, 45, "minecraft:sand")
    b.fill(-60, 0, 12, -8, 0, 14, "minecraft:grass_path")
    b.fill(-20, 0, 12, -18, 0, 58, "minecraft:grass_path")
    for x in range(-58, -8, 10):
        b.banco(x, 15)
    b.floresta(-62, 46, -6, 62, 0.02, ("oak", "birch"))
    b.floresta(-62, 6, -52, 62, 0.02, ("oak",))
    # parquinho
    b.fill(-16, 0, 20, -8, 0, 30, "minecraft:sand")
    b.fill(-14, 1, 22, -14, 4, 22, "minecraft:oak_fence")
    b.fill(-10, 1, 22, -10, 4, 22, "minecraft:oak_fence")
    b.fill(-14, 5, 22, -10, 5, 22, "minecraft:oak_planks")
    b.fill(-12, 1, 26, -12, 3, 28, "minecraft:yellow_concrete")
    b.zona("Parque", "parque", -62, 6, -6, 62, pontos=[[-40, 1, 15], [-30, 1, 50], [-12, 1, 32], [-55, 1, 30],
                                                       [-20, 1, 40], [-35, 1, 18]])
    # prédio de apartamentos e academia (quadrante x+, z+)
    b.caixa(10, 10, 30, 28, 28, "minecraft:light_gray_concrete", porta="z-", teto="minecraft:smooth_stone")
    p = b.caixa(38, 10, 60, 26, 7, "minecraft:gray_concrete", piso="minecraft:polished_andesite", porta="z-",
                teto="minecraft:gray_concrete")
    for x in range(41, 58, 4):
        b.fill(x, 1, 18, x + 1, 1, 18, "minecraft:iron_block")
        b.bloco(x, 2, 22, "minecraft:anvil")
    b.zona("Academia", "academia", 38, 7, 60, 26, porta=[p[0], 1, p[1]], dentro=[49, 1, 16])
    b.fill(10, 0, 34, 60, 0, 60, "minecraft:grass_block")
    b.floresta(10, 36, 60, 60, 0.012, ("oak", "birch"))
    b.meta["inicio"] = [42, 1, -30]
    b.meta["pontos_rua"] = [[x, 1, z] for x, z in ((-30, -5), (20, 5), (-5, -40), (5, 40), (-60, -5), (60, 5))]
    return b


# ===========================================================================
# Centro: arranha-céus, shopping, lanchonete e clube
# ===========================================================================
def centro():
    b = Bairro("centro", 202)
    p = b.arranha_ceu(-58, -58, -36, -36, 52, "minecraft:gray_concrete", "minecraft:light_blue_stained_glass")
    b.zona("Escritório da Empresa", "escritorio", -58, -61, -36, -36, porta=[p[0], 1, p[1]], dentro=[-47, 1, -47])
    b.arranha_ceu(-30, -58, -10, -40, 40, "minecraft:white_concrete", "minecraft:cyan_stained_glass")
    b.arranha_ceu(10, -58, 30, -38, 46, "minecraft:black_concrete", "minecraft:gray_stained_glass")
    b.arranha_ceu(38, -58, 58, -40, 34, "minecraft:light_gray_concrete", "minecraft:light_blue_stained_glass")
    b.arranha_ceu(-58, -30, -40, -12, 30, "minecraft:white_concrete", "minecraft:light_blue_stained_glass")
    # shopping
    p = b.caixa(-30, -32, 30, -10, 10, "minecraft:white_concrete", piso="minecraft:polished_diorite",
                janela="minecraft:glass", andar=5, porta="z+", teto="minecraft:smooth_quartz")
    for x in range(-26, 27, 8):
        b.fill(x, 1, -28, x + 4, 1, -28, "minecraft:barrel")
        b.fill(x, 1, -16, x + 4, 1, -16, "minecraft:bookshelf")
    b.zona("Shopping", "shopping", -30, -32, 30, -7, porta=[p[0], 1, p[1]], dentro=[0, 1, -20])
    b.fill(36, 0, -30, 60, 0, -10, "minecraft:grass_block")
    b.floresta(36, -30, 60, -10, 0.02, ("oak",))
    # lanchonete (vermelha e branca)
    p = b.caixa(-58, 10, -36, 26, 5, "minecraft:red_concrete", piso="minecraft:white_concrete", porta="z-",
                teto="minecraft:white_concrete")
    for x in range(-55, -38, 3):
        b.bloco(x, 1, 18, "minecraft:oak_fence")
        b.bloco(x, 2, 18, "minecraft:smooth_quartz_slab")
    b.fill(-56, 1, 23, -38, 1, 23, "minecraft:quartz_block")
    b.zona("Lanchonete", "lanchonete", -58, 7, -36, 26, porta=[p[0], 1, p[1]], dentro=[-47, 1, 15],
           pontos=[[-55, 1, 17], [-52, 1, 19], [-49, 1, 17], [-43, 1, 19]])
    # clube de festas: prédio escuro, pista colorida, palco e luzes
    b.fill(-28, 0, 10, 28, 0, 40, "minecraft:polished_andesite")
    b.fill(-28, 1, 10, 28, 10, 40, "minecraft:black_concrete")
    b.fill(-27, 1, 11, 27, 9, 39, "minecraft:air")
    cores = ["minecraft:magenta_concrete", "minecraft:cyan_concrete", "minecraft:yellow_concrete", "minecraft:lime_concrete"]
    for i, x in enumerate(range(-18, 18, 3)):
        for j, z in enumerate(range(16, 32, 3)):
            b.fill(x, 0, z, x + 2, 0, z + 2, cores[(i + j) % 4])
    b.fill(-26, 1, 34, 26, 2, 38, "minecraft:polished_deepslate")
    b.fill(-6, 3, 36, 6, 3, 36, "minecraft:jukebox")
    for x in range(-24, 25, 8):
        b.bloco(x, 9, 20, "minecraft:verdant_froglight")
        b.bloco(x + 4, 9, 28, "minecraft:pearlescent_froglight")
        b.bloco(x, 9, 34, "minecraft:ochre_froglight")
    b.fill(-3, 1, 10, 3, 4, 10, "minecraft:air")
    b.fill(-6, 11, 9, 6, 13, 9, "minecraft:magenta_concrete")
    b.zona("Clube", "clube", -28, 7, 28, 40, porta=[0, 1, 8], dentro=[0, 1, 24],
           pontos=[[x, 1, z] for x in range(-15, 16, 6) for z in (18, 24, 30)])
    p = b.caixa(36, 10, 60, 30, 12, "minecraft:quartz_block", piso="minecraft:polished_diorite", porta="z-",
                teto="minecraft:quartz_block")
    b.zona("Prefeitura", "prefeitura", 36, 7, 60, 30, porta=[p[0], 1, p[1]], dentro=[48, 1, 20])
    for x in range(10, 60, 7):
        b.carro(x, 46, CARROS[x % 6])
    b.meta["pontos_rua"] = [[x, 1, z] for x, z in ((-30, -5), (20, 5), (-5, -40), (5, 40), (40, -5), (-50, 5))]
    return b


# ===========================================================================
# Escola
# ===========================================================================
def escola():
    b = Bairro("escola", 303)
    # prédio principal: dois andares de salas
    b.caixa(-60, -60, -6, -36, 9, "minecraft:brick_block", piso="minecraft:polished_andesite", porta="z+",
            teto="minecraft:smooth_stone")
    carteiras = []
    for sala, (x1, x2) in enumerate(((-58, -42), (-40, -24), (-22, -8))):
        b.fill(x1 + 1, 1, -58, x2 - 1, 3, -58, "minecraft:black_concrete")       # quadro-negro
        b.bloco((x1 + x2) // 2, 1, -55, "minecraft:lectern")                     # mesa do professor
        if sala < 2:
            b.fill(x2, 1, -59, x2, 3, -38, "minecraft:brick_block")
            b.fill(x2, 1, -39, x2, 2, -39, "minecraft:air")
        for x in range(x1 + 2, x2 - 1, 3):
            for z in (-52, -48, -44, -40):
                b.bloco(x, 1, z, "minecraft:oak_slab")
                b.bloco(x, 1, z - 1, "minecraft:spruce_fence")
                b.bloco(x, 2, z - 1, "minecraft:spruce_slab")
                if sala == 0:
                    carteiras.append([x, 1, z])
    b.zona("Sala de aula", "escola_aula", -60, -60, -6, -33, porta=[-33, 1, -35], dentro=[-50, 1, -42],
           carteiras=carteiras, professor=[-50, 1, -56])
    # quadra de esportes
    b.fill(-60, 0, 6, -10, 0, 34, "minecraft:orange_terracotta")
    b.paredes(-58, 0, 8, -12, 0, 32, "minecraft:white_concrete")
    b.fill(-35, 0, 8, -35, 0, 32, "minecraft:white_concrete")
    for x in (-58, -12):
        b.fill(x, 1, 20, x, 4, 20, "minecraft:iron_bars")
        b.bloco(x + (1 if x < 0 and x == -58 else -1), 4, 20, "minecraft:target")
    b.fill(-60, 1, 36, -10, 2, 40, "minecraft:spruce_slab")
    b.zona("Quadra de esportes", "quadra", -60, 6, -10, 40, dentro=[-35, 1, 20],
           pontos=[[x, 1, z] for x in (-50, -40, -30, -20) for z in (14, 26)])
    # ginásio (bailes e festas da escola)
    p = b.caixa(8, -60, 60, -30, 11, "minecraft:light_gray_concrete", piso="minecraft:spruce_planks", porta="z+",
                teto="minecraft:gray_concrete")
    for x in range(14, 56, 8):
        b.bloco(x, 10, -45, "minecraft:verdant_froglight")
    b.fill(12, 1, -58, 56, 1, -56, "minecraft:spruce_slab")
    b.zona("Ginásio", "ginasio", 8, -60, 60, -27, porta=[p[0], 1, p[1]], dentro=[34, 1, -44],
           pontos=[[x, 1, z] for x in range(16, 54, 6) for z in (-50, -44, -38)])
    # refeitório
    p = b.caixa(8, 8, 40, 26, 5, "minecraft:white_concrete", piso="minecraft:white_concrete", porta="z-",
                teto="minecraft:white_concrete")
    for z in (13, 18, 22):
        b.fill(12, 1, z, 36, 1, z, "minecraft:oak_fence")
        b.fill(12, 2, z, 36, 2, z, "minecraft:oak_slab")
    b.zona("Refeitório", "lanchonete", 8, 5, 40, 26, porta=[p[0], 1, p[1]], dentro=[24, 1, 16],
           pontos=[[x, 1, 15] for x in range(14, 36, 5)])
    # ônibus escolar e estacionamento
    b.fill(46, 1, 40, 58, 3, 43, "minecraft:yellow_concrete")
    b.fill(46, 2, 40, 58, 2, 40, "minecraft:black_stained_glass")
    b.fill(46, 2, 43, 58, 2, 43, "minecraft:black_stained_glass")
    b.floresta(8, 46, 60, 62, 0.02, ("oak", "birch"))
    b.meta["pontos_rua"] = [[x, 1, z] for x, z in ((-30, -5), (20, 5), (-5, -40), (5, 40), (-20, 48))]
    return b


# ===========================================================================
# Faculdade, igreja e hospital
# ===========================================================================
def faculdade():
    b = Bairro("faculdade", 404)
    # prédio principal com colunas
    b.fill(-58, 0, -60, -10, 0, -30, "minecraft:polished_diorite")
    b.fill(-58, 1, -60, -10, 14, -36, "minecraft:smooth_quartz")
    b.fill(-57, 1, -59, -11, 13, -37, "minecraft:air")
    for y in (5, 10):
        b.fill(-57, y, -59, -11, y, -37, "minecraft:polished_diorite")
    for x in range(-56, -11, 4):
        b.fill(x, 1, -35, x, 12, -35, "minecraft:quartz_pillar")
    b.fill(-58, 13, -36, -10, 14, -33, "minecraft:smooth_quartz")
    b.fill(-38, 1, -36, -30, 4, -36, "minecraft:air")
    for x in range(-56, -12, 4):
        b.fill(x, 2, -60, x + 1, 4, -60, "minecraft:glass_pane")
        b.fill(x, 7, -60, x + 1, 9, -60, "minecraft:glass_pane")
    # auditório (aulas)
    carteiras = []
    for i, z in enumerate((-56, -52, -48, -44, -40)):
        b.fill(-54, 0, z, -14, 0 + i // 2, z + 2, "minecraft:polished_andesite")
        for x in range(-52, -15, 3):
            b.bloco(x, 1 + i // 2, z + 1, "minecraft:oak_slab")
            carteiras.append([x, 1 + i // 2, z + 1])
    b.fill(-48, 1, -59, -20, 4, -59, "minecraft:black_concrete")
    b.zona("Auditório da Faculdade", "faculdade_aula", -58, -60, -10, -30, porta=[-34, 1, -33], dentro=[-34, 1, -50],
           carteiras=carteiras, professor=[-34, 1, -57])
    # biblioteca
    p = b.caixa(-58, 10, -26, 34, 9, "minecraft:stone_bricks", piso="minecraft:dark_oak_planks", porta="z-",
                teto="minecraft:stone_bricks")
    for x in range(-55, -28, 4):
        b.fill(x, 1, 14, x, 3, 30, "minecraft:bookshelf")
    b.zona("Biblioteca", "biblioteca", -58, 7, -26, 34, porta=[p[0], 1, p[1]], dentro=[-42, 1, 22])
    # dormitório
    b.caixa(-20, 10, -6, 34, 20, "minecraft:brick_block", porta="z-", teto="minecraft:brick_block")
    # igreja (casamentos)
    b.fill(10, 0, -60, 34, 0, -32, "minecraft:stone")
    b.fill(10, 1, -58, 34, 8, -34, "minecraft:white_concrete")
    b.fill(11, 1, -57, 33, 8, -35, "minecraft:air")
    b.telhado(10, -58, 34, -34, 9, "minecraft:deepslate_tiles", inclinacao=1, empena="minecraft:white_concrete",
              cumeeira_x=False)
    b.fill(20, 0, -57, 24, 0, -36, "minecraft:red_carpet")
    b.fill(20, 1, -57, 24, 1, -36, "minecraft:red_carpet")
    for z in range(-54, -38, 3):
        b.fill(13, 1, z, 18, 1, z, "minecraft:spruce_slab")
        b.fill(26, 1, z, 31, 1, z, "minecraft:spruce_slab")
    b.fill(21, 1, -34, 23, 3, -34, "minecraft:air")
    b.fill(20, 9, -34, 24, 24, -30, "minecraft:white_concrete")
    for k, r in enumerate((3, 2, 1, 0)):
        b.fill(22 - r, 25 + k * 2, -32 - r, 22 + r, 26 + k * 2, -32 + r, "minecraft:deepslate_tiles")
    b.bloco(22, 20, -34, "minecraft:bell")
    b.zona("Igreja", "igreja", 10, -60, 34, -29, porta=[22, 1, -29], dentro=[22, 1, -50], altar=[22, 1, -55],
           pontos=[[x, 1, z] for x in (15, 29) for z in (-52, -46, -40)])
    # hospital
    p = b.caixa(40, -60, 62, -34, 16, "minecraft:white_concrete", porta="z+", teto="minecraft:white_concrete")
    b.fill(49, 12, -60, 53, 12, -60, "minecraft:red_concrete")
    b.fill(51, 10, -60, 51, 14, -60, "minecraft:red_concrete")
    b.zona("Hospital", "hospital", 40, -60, 62, -31, porta=[p[0], 1, p[1]], dentro=[51, 1, -46])
    # gramado do campus
    b.fill(8, 0, 8, 62, 0, 62, "minecraft:grass_block")
    b.fill(8, 0, 33, 62, 0, 35, "minecraft:grass_path")
    b.fill(33, 0, 8, 35, 0, 62, "minecraft:grass_path")
    b.floresta(8, 8, 62, 62, 0.01, ("oak", "birch"), evitar=lambda x, z: 31 <= x <= 37 or 31 <= z <= 37)
    for x in range(12, 60, 9):
        b.banco(x, 37)
    b.zona("Campus", "parque", 8, 8, 62, 62, pontos=[[20, 1, 20], [45, 1, 20], [20, 1, 50], [50, 1, 50], [34, 1, 34]])
    b.meta["pontos_rua"] = [[x, 1, z] for x, z in ((-30, -5), (20, 5), (-5, -40), (5, 40))]
    return b


def todas():
    return {"residencial": residencial(), "centro": centro(), "escola": escola(), "faculdade": faculdade()}
