"""
Construções da campanha (cidades natais, quartel e campos de batalha).

Cada construção é uma lista de operações "fill" relativas a uma origem:
    (x1, y1, z1, x2, y2, z2, bloco)
y = 0 é a camada da grama (o chão). Personagens ficam em y = 1.
Os scripts do jogo executam essas operações com o comando /fill.

Também guardamos metadados (onde o jogador começa, onde surgem inimigos etc.).
"""
import math
import random

LEAVES = {
    "oak": 'minecraft:oak_leaves ["persistent_bit"=true]',
    "spruce": 'minecraft:spruce_leaves ["persistent_bit"=true]',
    "birch": 'minecraft:birch_leaves ["persistent_bit"=true]',
    "jungle": 'minecraft:jungle_leaves ["persistent_bit"=true]',
}
SLAB_TOPO = '["minecraft:vertical_half"="top"]'


class Obra:
    def __init__(self, nome, meia_x=48, meia_z=48, chao="minecraft:grass_block", subsolo="minecraft:dirt",
                 altura_limpeza=28, semente=1):
        self.nome = nome
        self.ops = []
        self.meta = {"area": [-meia_x, -meia_z, meia_x, meia_z]}
        self.rng = random.Random(semente)
        self.mx, self.mz = meia_x, meia_z
        # limpa o ar acima e cria o terreno
        self.fill(-meia_x, 1, -meia_z, meia_x, altura_limpeza, meia_z, "minecraft:air")
        self.fill(-meia_x, -3, -meia_z, meia_x, -1, meia_z, subsolo)
        self.fill(-meia_x, 0, -meia_z, meia_x, 0, meia_z, chao)

    # ------------------------------------------------------------------ básico
    def fill(self, x1, y1, z1, x2, y2, z2, bloco):
        x1, x2 = sorted((int(round(x1)), int(round(x2))))
        y1, y2 = sorted((int(round(y1)), int(round(y2))))
        z1, z2 = sorted((int(round(z1)), int(round(z2))))
        # o /fill aceita no máximo 32768 blocos: divide se preciso
        vol = (x2 - x1 + 1) * (y2 - y1 + 1) * (z2 - z1 + 1)
        if vol > 32000:
            if x2 - x1 >= max(y2 - y1, z2 - z1):
                m = (x1 + x2) // 2
                self.fill(x1, y1, z1, m, y2, z2, bloco); self.fill(m + 1, y1, z1, x2, y2, z2, bloco)
            elif z2 - z1 >= y2 - y1:
                m = (z1 + z2) // 2
                self.fill(x1, y1, z1, x2, y2, m, bloco); self.fill(x1, y1, m + 1, x2, y2, z2, bloco)
            else:
                m = (y1 + y2) // 2
                self.fill(x1, y1, z1, x2, m, z2, bloco); self.fill(x1, m + 1, z1, x2, y2, z2, bloco)
            return
        self.ops.append([x1, y1, z1, x2, y2, z2, bloco])

    def bloco(self, x, y, z, b):
        self.fill(x, y, z, x, y, z, b)

    def paredes(self, x1, y1, z1, x2, y2, z2, b):
        self.fill(x1, y1, z1, x2, y2, z1, b)
        self.fill(x1, y1, z2, x2, y2, z2, b)
        self.fill(x1, y1, z1, x1, y2, z2, b)
        self.fill(x2, y1, z1, x2, y2, z2, b)

    # ---------------------------------------------------------------- natureza
    def arvore(self, x, z, tipo="oak", altura=None):
        h = altura or self.rng.randint(4, 6)
        tronco = {"oak": "minecraft:oak_log", "spruce": "minecraft:spruce_log",
                  "birch": "minecraft:birch_log", "jungle": "minecraft:jungle_log"}[tipo]
        folha = LEAVES[tipo]
        if tipo == "spruce":
            for k, r in enumerate((2, 2, 1, 1, 0)):
                y = h - 3 + k
                self.fill(x - r, y, z - r, x + r, y, z + r, folha)
            self.bloco(x, h + 2, z, folha)
        else:
            self.fill(x - 2, h - 1, z - 2, x + 2, h, z + 2, folha)
            self.fill(x - 1, h + 1, z - 1, x + 1, h + 1, z + 1, folha)
        self.fill(x, 1, z, x, h, z, tronco)

    def floresta(self, x1, z1, x2, z2, densidade, tipos=("oak",), evitar=None):
        n = int(abs(x2 - x1) * abs(z2 - z1) * densidade)
        for _ in range(n):
            x = self.rng.randint(min(x1, x2), max(x1, x2))
            z = self.rng.randint(min(z1, z2), max(z1, z2))
            if evitar and evitar(x, z):
                continue
            self.arvore(x, z, self.rng.choice(tipos))

    def capim(self, x1, z1, x2, z2, n, plantas=("minecraft:short_grass",)):
        for _ in range(n):
            x = self.rng.randint(min(x1, x2), max(x1, x2))
            z = self.rng.randint(min(z1, z2), max(z1, z2))
            self.bloco(x, 1, z, self.rng.choice(plantas))

    def sebe(self, x1, z1, x2, z2):
        """Sebe da Normandia: barranco de terra com arbustos por cima."""
        self.fill(x1, 1, z1, x2, 1, z2, "minecraft:dirt")
        self.fill(x1, 2, z1, x2, 3, z2, LEAVES["oak"])

    def sacos_areia(self, x1, z1, x2, z2, altura=2):
        self.fill(x1, 1, z1, x2, altura, z2, "minecraft:smooth_sandstone")

    def cratera(self, x, z, r):
        self.fill(x - r, -1, z - r, x + r, 0, z + r, "minecraft:coarse_dirt")
        self.fill(x - r + 1, 0, z - r + 1, x + r - 1, 0, z + r - 1, "minecraft:air")

    def entulho(self, x, z, n=6, blocos=("minecraft:cobblestone", "minecraft:gravel", "minecraft:stone_bricks")):
        for _ in range(n):
            dx, dz = self.rng.randint(-2, 2), self.rng.randint(-2, 2)
            self.bloco(x + dx, 1, z + dz, self.rng.choice(blocos))

    def caminhao(self, x, z, cor="minecraft:green_concrete", ao_longo_x=True):
        """Caminhão militar simples (cabine + carroceria com lona)."""
        if ao_longo_x:
            self.fill(x, 1, z - 1, x + 6, 1, z + 1, "minecraft:black_concrete")
            self.fill(x, 2, z - 1, x + 1, 3, z + 1, cor)
            self.fill(x, 3, z - 1, x, 3, z + 1, "minecraft:glass_pane")
            self.fill(x + 2, 2, z - 1, x + 6, 2, z + 1, cor)
            self.fill(x + 2, 3, z - 1, x + 6, 4, z + 1, "minecraft:green_wool")
        else:
            self.fill(x - 1, 1, z, x + 1, 1, z + 6, "minecraft:black_concrete")
            self.fill(x - 1, 2, z, x + 1, 3, z + 1, cor)
            self.fill(x - 1, 2, z + 2, x + 1, 2, z + 6, cor)
            self.fill(x - 1, 3, z + 2, x + 1, 4, z + 6, "minecraft:green_wool")

    def bandeira(self, x, z, cores, altura=10):
        self.fill(x, 1, z, x, altura, z, "minecraft:iron_bars")
        for i, cor in enumerate(cores):
            self.fill(x + 1, altura - i, z, x + 4, altura - i, z, cor)

    # ----------------------------------------------------------------- prédios
    def telhado(self, x1, z1, x2, z2, y, bloco, inclinacao=1, empena=None, cumeeira_x=True):
        """Telhado de duas águas em degraus. cumeeira_x: cumeeira ao longo do eixo X."""
        k = 0
        while True:
            if cumeeira_x:
                a, b = z1 - 1 + k, z2 + 1 - k
                if a > b:
                    break
                for s in range(inclinacao):
                    self.fill(x1 - 1, y + k * inclinacao + s, a, x2 + 1, y + k * inclinacao + s, b, bloco)
                    if empena and a + 1 <= b - 1:
                        self.fill(x1, y + k * inclinacao + s, a + 1, x1, y + k * inclinacao + s, b - 1, empena)
                        self.fill(x2, y + k * inclinacao + s, a + 1, x2, y + k * inclinacao + s, b - 1, empena)
                    if a + 1 <= b - 1:
                        self.fill(x1 + 1, y + k * inclinacao + s, a + 1, x2 - 1, y + k * inclinacao + s, b - 1,
                                  "minecraft:air")
            else:
                a, b = x1 - 1 + k, x2 + 1 - k
                if a > b:
                    break
                for s in range(inclinacao):
                    self.fill(a, y + k * inclinacao + s, z1 - 1, b, y + k * inclinacao + s, z2 + 1, bloco)
                    if empena and a + 1 <= b - 1:
                        self.fill(a + 1, y + k * inclinacao + s, z1, b - 1, y + k * inclinacao + s, z1, empena)
                        self.fill(a + 1, y + k * inclinacao + s, z2, b - 1, y + k * inclinacao + s, z2, empena)
                    if a + 1 <= b - 1:
                        self.fill(a + 1, y + k * inclinacao + s, z1 + 1, b - 1, y + k * inclinacao + s, z2 - 1,
                                  "minecraft:air")
            k += 1

    def casa(self, x1, z1, x2, z2, estilo, frente="z-", andares=1, cor=None):
        """Casa com o estilo de cada país. frente: lado da porta ('z-' ou 'z+')."""
        h = 4 * andares
        e = ESTILOS[estilo]
        parede = cor or e["parede"]
        self.fill(x1, 0, z1, x2, 0, z2, e["piso"])
        self.fill(x1, 1, z1, x2, h, z2, parede)
        self.fill(x1 + 1, 1, z1 + 1, x2 - 1, h, z2 - 1, "minecraft:air")
        if e.get("base"):
            self.paredes(x1, 1, z1, x2, 1, z2, e["base"])
        if e.get("madeira"):  # enxaimel alemão: vigas escuras
            m = e["madeira"]
            for y in range(4, h + 1, 4):
                self.paredes(x1, y, z1, x2, y, z2, m)
            for x in (x1, x2):
                for z in (z1, z2):
                    self.fill(x, 1, z, x, h, z, m)
            for x in range(x1 + 3, x2, 3):
                self.fill(x, 2, z1, x, h, z1, m)
                self.fill(x, 2, z2, x, h, z2, m)
        # janelas
        for andar in range(andares):
            yj = 2 + 4 * andar
            for x in range(x1 + 2, x2 - 1, 3):
                self.fill(x, yj, z1, x, yj + 1, z1, e["janela"])
                self.fill(x, yj, z2, x, yj + 1, z2, e["janela"])
            for z in range(z1 + 2, z2 - 1, 3):
                self.fill(x1, yj, z, x1, yj + 1, z, e["janela"])
                self.fill(x2, yj, z, x2, yj + 1, z, e["janela"])
        # porta
        xm = (x1 + x2) // 2
        zp = z1 if frente == "z-" else z2
        self.fill(xm, 1, zp, xm, 2, zp, "minecraft:air")
        if e.get("moldura"):
            self.fill(xm - 1, 3, zp, xm + 1, 3, zp, e["moldura"])
        # interior: piso de madeira e lampião
        self.fill(x1 + 1, 0, z1 + 1, x2 - 1, 0, z2 - 1, e["piso_interno"])
        self.bloco(xm, h, (z1 + z2) // 2, "minecraft:lantern")
        # telhado
        self.telhado(x1, z1, x2, z2, h + 1, e["telhado"], inclinacao=e["inclinacao"], empena=parede,
                     cumeeira_x=(x2 - x1) >= (z2 - z1))
        # chaminé
        if e.get("chamine"):
            cx = x2 - 2
            self.fill(cx, h + 1, (z1 + z2) // 2, cx, h + 2 + (z2 - z1) // 2 * e["inclinacao"] + 1, (z1 + z2) // 2,
                      e["chamine"])
        # varanda americana
        if e.get("varanda"):
            zv = z1 - 3 if frente == "z-" else z2 + 1
            self.fill(x1, 0, zv, x2, 0, zv + 2, "minecraft:oak_planks")
            self.fill(x1, 1, zv if frente == "z-" else zv + 2, x2, 1, zv if frente == "z-" else zv + 2,
                      e["varanda"])
            self.fill(x1, 1, zv, x1, 3, zv + 2, e["varanda"])
            self.fill(x2, 1, zv, x2, 3, zv + 2, e["varanda"])
            self.fill(x1, 4, zv, x2, 4, zv + 2, "minecraft:spruce_slab")
            self.fill(xm, 1, zv if frente == "z-" else zv + 2, xm, 1, zv if frente == "z-" else zv + 2,
                      "minecraft:air")
        return (xm, zp)

    def igreja(self, x1, z1, x2, z2, estilo):
        e = ESTILOS[estilo]
        h = 8
        parede = e["igreja"]
        self.fill(x1, 0, z1, x2, 0, z2, "minecraft:stone")
        self.fill(x1, 1, z1, x2, h, z2, parede)
        self.fill(x1 + 1, 1, z1 + 1, x2 - 1, h, z2 - 1, "minecraft:air")
        for x in range(x1 + 2, x2 - 1, 3):
            self.fill(x, 3, z1, x, 6, z1, "minecraft:glass_pane")
            self.fill(x, 3, z2, x, 6, z2, "minecraft:glass_pane")
        self.telhado(x1, z1, x2, z2, h + 1, e["telhado_igreja"], inclinacao=e["inclinacao"], empena=parede,
                     cumeeira_x=True)
        # torre
        tx = x1
        largura = 4
        zc = (z1 + z2) // 2
        self.fill(tx - largura, 0, zc - 2, tx, 16, zc + 2, parede)
        self.fill(tx - largura + 1, 1, zc - 1, tx - 1, 15, zc + 1, "minecraft:air")
        self.fill(tx - largura, 1, zc, tx - largura, 3, zc, "minecraft:air")
        self.fill(tx - largura, 12, zc - 1, tx - largura, 13, zc + 1, "minecraft:air")
        self.bloco(tx - 2, 12, zc, "minecraft:bell")
        if e["torre"] == "agulha":       # campanário pontudo (EUA / Alemanha)
            for k, r in enumerate((3, 2, 2, 1, 1, 1, 0, 0)):
                self.fill(tx - 2 - r, 17 + k, zc - r, tx - 2 + r, 17 + k, zc + r, e["telhado_torre"])
        else:                             # torre quadrada com ameias (Inglaterra)
            self.fill(tx - largura, 17, zc - 2, tx, 17, zc + 2, parede)
            for dx, dz in ((0, -2), (0, 2), (-largura, -2), (-largura, 2), (-2, -2), (-2, 2)):
                self.bloco(tx + dx, 18, zc + dz, parede)

    def plataforma_trem(self, x1, x2, z_trilho, lado=1, telhado="minecraft:dark_oak_planks"):
        """Trilho (ao longo de X) e plataforma de embarque."""
        self.fill(x1, 0, z_trilho - 2, x2, 0, z_trilho + 2, "minecraft:gravel")
        self.fill(x1, 1, z_trilho, x2, 1, z_trilho, "minecraft:rail")
        zp1, zp2 = (z_trilho + 3, z_trilho + 6) if lado > 0 else (z_trilho - 6, z_trilho - 3)
        self.fill(x2 - 30, 1, zp1, x2 - 4, 1, zp2, "minecraft:smooth_stone_slab")
        for x in range(x2 - 28, x2 - 4, 6):
            self.fill(x, 2, zp2 if lado > 0 else zp1, x, 5, zp2 if lado > 0 else zp1, "minecraft:dark_oak_fence")
        self.fill(x2 - 30, 6, zp1, x2 - 4, 6, zp2, telhado)
        self.bloco(x2 - 16, 5, (zp1 + zp2) // 2, "minecraft:lantern")


ESTILOS = {
    "eua": {
        "parede": "minecraft:white_concrete", "base": "minecraft:stone_bricks", "janela": "minecraft:glass_pane",
        "telhado": "minecraft:deepslate_tiles", "piso": "minecraft:stone", "piso_interno": "minecraft:oak_planks",
        "inclinacao": 1, "chamine": "minecraft:brick_block", "varanda": "minecraft:birch_fence",
        "moldura": "minecraft:spruce_planks", "igreja": "minecraft:white_concrete",
        "telhado_igreja": "minecraft:deepslate_tiles", "torre": "agulha", "telhado_torre": "minecraft:deepslate_tiles",
    },
    "uk": {
        "parede": "minecraft:brick_block", "base": "minecraft:stone_bricks", "janela": "minecraft:glass_pane",
        "telhado": "minecraft:polished_deepslate", "piso": "minecraft:stone", "piso_interno": "minecraft:dark_oak_planks",
        "inclinacao": 1, "chamine": "minecraft:brick_block", "moldura": "minecraft:quartz_block",
        "igreja": "minecraft:stone_bricks", "telhado_igreja": "minecraft:polished_deepslate", "torre": "ameias",
        "telhado_torre": "minecraft:stone_bricks",
    },
    "de": {
        "parede": "minecraft:white_concrete", "base": "minecraft:cobblestone", "madeira": "minecraft:dark_oak_planks",
        "janela": "minecraft:glass_pane", "telhado": "minecraft:red_nether_brick", "piso": "minecraft:cobblestone",
        "piso_interno": "minecraft:spruce_planks", "inclinacao": 2, "chamine": "minecraft:stone_bricks",
        "moldura": "minecraft:dark_oak_planks", "igreja": "minecraft:stone_bricks",
        "telhado_igreja": "minecraft:red_nether_brick", "torre": "agulha", "telhado_torre": "minecraft:oxidized_copper",
    },
}

CORES_BANDEIRA = {
    "eua": ["minecraft:blue_wool", "minecraft:red_wool", "minecraft:white_wool", "minecraft:red_wool"],
    "uk": ["minecraft:red_wool", "minecraft:white_wool", "minecraft:blue_wool", "minecraft:white_wool"],
    "de": ["minecraft:black_wool", "minecraft:white_wool", "minecraft:black_wool"],
}


# ===========================================================================
# Cidades natais
# ===========================================================================
def cidade(faccao):
    o = Obra(f"cidade_{faccao}", meia_x=56, meia_z=40, semente=sum(map(ord, faccao)))
    e = ESTILOS[faccao]
    rua = {"eua": "minecraft:grass_path", "uk": "minecraft:stone_bricks", "de": "minecraft:cobblestone"}[faccao]
    calcada = {"eua": "minecraft:smooth_stone", "uk": "minecraft:polished_andesite", "de": "minecraft:stone_bricks"}[faccao]
    # rua principal (ao longo de X) e travessa
    o.fill(-56, 0, -3, 56, 0, 3, rua)
    o.fill(-56, 0, -4, 56, 0, -4, calcada)
    o.fill(-56, 0, 4, 56, 0, 4, calcada)
    o.fill(-3, 0, -40, 3, 0, 40, rua)

    cores_eua = ["minecraft:white_concrete", "minecraft:yellow_concrete", "minecraft:light_blue_concrete",
                 "minecraft:white_concrete"]
    # casas dos dois lados da rua
    k = 0
    for x0 in (-50, -36, -22, 8, 22):
        cor = cores_eua[k % 4] if faccao == "eua" else None
        o.casa(x0, 8, x0 + 9, 16, faccao, frente="z-", andares=1 + (k % 2 if faccao != "eua" else 0), cor=cor)
        cor = cores_eua[(k + 2) % 4] if faccao == "eua" else None
        o.casa(x0, -16, x0 + 9, -8, faccao, frente="z+", andares=1 + ((k + 1) % 2 if faccao != "eua" else 0),
               cor=cor)
        k += 1
    if faccao == "uk":   # casas geminadas (terraced houses) atrás
        for x0 in range(-50, -8, 7):
            o.casa(x0, 22, x0 + 6, 30, "uk", frente="z-", andares=2)
    # casa da família do jogador (destaque, no centro-direita)
    porta = o.casa(36, 8, 46, 17, faccao, frente="z-", andares=2 if faccao != "eua" else 1,
                   cor="minecraft:yellow_concrete" if faccao == "eua" else None)
    o.meta["casa_jogador"] = [porta[0], 1, 5]
    # igreja
    o.igreja(-20, 22, -6, 32, faccao)
    # marcos de cada país
    if faccao == "eua":
        # caixa-d'água
        for dx in (0, 4):
            for dz in (0, 4):
                o.fill(30 + dx, 1, -30 + dz, 30 + dx, 10, -30 + dz, "minecraft:spruce_fence")
        o.fill(29, 11, -31, 35, 15, -25, "minecraft:iron_block")
        o.fill(30, 16, -30, 34, 16, -26, "minecraft:polished_deepslate")
        # cercas brancas
        for x0 in (-50, -36, -22, 8, 22):
            o.fill(x0 - 1, 1, 6, x0 + 10, 1, 6, "minecraft:birch_fence")
            o.fill(x0 + 4, 1, 6, x0 + 5, 1, 6, "minecraft:air")
        o.bandeira(12, 0, CORES_BANDEIRA["eua"])
    elif faccao == "uk":
        # cabine telefônica vermelha
        o.fill(12, 1, -6, 13, 4, -5, "minecraft:red_concrete")
        o.fill(12, 2, -6, 13, 3, -6, "minecraft:glass_pane")
        o.bloco(12, 5, -6, "minecraft:red_concrete")
        # pub
        o.casa(26, -30, 40, -20, "uk", frente="z+", andares=1, cor="minecraft:dark_oak_planks")
        o.bloco(33, 4, -19, "minecraft:lantern")
        # muros baixos de pedra
        o.fill(-56, 1, 5, 56, 1, 5, "minecraft:cobblestone_wall")
        o.fill(-56, 1, -5, 56, 1, -5, "minecraft:cobblestone_wall")
        for x in range(-52, 56, 14):
            o.fill(x, 1, 5, x + 2, 1, 5, "minecraft:air")
            o.fill(x, 1, -5, x + 2, 1, -5, "minecraft:air")
        o.bandeira(12, 0, CORES_BANDEIRA["uk"])
    else:
        # praça com chafariz
        o.fill(-8, 0, -30, 8, 0, -20, "minecraft:stone_bricks")
        o.fill(-3, 1, -28, 3, 1, -22, "minecraft:stone_bricks")
        o.fill(-2, 1, -27, 2, 1, -23, "minecraft:water")
        o.fill(0, 1, -25, 0, 3, -25, "minecraft:stone_bricks")
        # floreiras nas janelas
        for x0 in (-50, -36, -22, 8, 22):
            o.fill(x0 + 2, 2, 7, x0 + 7, 2, 7, "minecraft:spruce_slab")
            o.fill(x0 + 2, 3, 7, x0 + 7, 3, 7, "minecraft:poppy")
        o.bandeira(12, 0, CORES_BANDEIRA["de"])
    # árvores e jardins
    o.floresta(-56, 18, 56, 40, 0.004, ("oak", "birch"), evitar=lambda x, z: -22 <= x <= -4 or 20 <= z <= 32)
    o.floresta(-56, -40, 56, -20, 0.003, ("oak", "birch"), evitar=lambda x, z: 24 <= x <= 42)
    o.capim(-56, -40, 56, 40, 160, ("minecraft:short_grass", "minecraft:poppy", "minecraft:dandelion"))
    o.fill(-56, 1, -3, 56, 1, 3, "minecraft:air")
    o.fill(-3, 1, -40, 3, 1, 40, "minecraft:air")
    # estação de trem ao sul (trilho em z = -36), plataforma ao norte do trilho
    o.plataforma_trem(-56, 56, -36, lado=1)
    o.fill(-3, 0, -32, 3, 0, -21, rua)
    o.meta.update({
        "inicio": [porta[0], 1, 2],
        "familia": [[porta[0] - 2, 1, 6], [porta[0] + 2, 1, 6], [porta[0], 1, 6]],
        "oficial_inicio": [-30, 1, 0],
        "oficial_fim": [porta[0] - 4, 1, 1],
        "camera": [porta[0] - 8, 5, -6],
        "trem": [40, 1, -36],
        "embarque": [36, 2, -31],
    })
    return o


# ===========================================================================
# Quartel (fim da viagem de trem)
# ===========================================================================
def quartel(faccao):
    o = Obra(f"quartel_{faccao}", meia_x=48, meia_z=40, chao="minecraft:grass_block", semente=7)
    o.plataforma_trem(-48, 48, -30, lado=1, telhado="minecraft:spruce_planks")
    o.fill(-48, 0, -20, 48, 0, 30, "minecraft:coarse_dirt")
    o.fill(-2, 0, -24, 2, 0, 30, "minecraft:gravel")
    lona = {"eua": "minecraft:green_wool", "uk": "minecraft:brown_wool", "de": "minecraft:gray_wool"}[faccao]
    # barracas em fileiras
    for x0 in range(-40, -6, 9):
        for z0 in (2, 16):
            o.fill(x0, 1, z0, x0 + 6, 1, z0 + 8, lona)
            o.fill(x0 + 1, 2, z0, x0 + 5, 2, z0 + 8, lona)
            o.fill(x0 + 2, 3, z0, x0 + 4, 3, z0 + 8, lona)
            o.fill(x0 + 3, 1, z0, x0 + 3, 2, z0, "minecraft:air")
    # barraca do intendente (onde se recebe o uniforme e as armas)
    o.fill(8, 1, 0, 22, 1, 12, lona)
    o.fill(9, 2, 0, 21, 3, 12, lona)
    o.fill(10, 4, 0, 20, 4, 12, lona)
    o.fill(9, 1, 1, 21, 3, 11, "minecraft:air")
    o.fill(14, 1, 0, 16, 3, 0, "minecraft:air")
    o.fill(10, 1, 9, 20, 1, 10, "minecraft:spruce_planks")
    for x in range(10, 21, 2):
        o.bloco(x, 2, 10, "minecraft:barrel")
    o.bloco(15, 3, 6, "minecraft:lantern")
    # sacos de areia, caixas, torre de vigia
    o.sacos_areia(-48, -20, 48, -19, 2)
    o.fill(-1, 1, -20, 1, 2, -19, "minecraft:air")
    for x in range(26, 44, 3):
        o.fill(x, 1, 20, x + 1, 2, 21, "minecraft:spruce_planks")
    for dx in (0, 4):
        for dz in (0, 4):
            o.fill(36 + dx, 1, 2 + dz, 36 + dx, 8, 2 + dz, "minecraft:spruce_fence")
    o.fill(35, 9, 1, 41, 9, 7, "minecraft:spruce_planks")
    o.paredes(35, 10, 1, 41, 10, 7, "minecraft:spruce_fence")
    o.bandeira(0, 34, CORES_BANDEIRA[faccao], altura=12)
    o.caminhao(26, -12, ao_longo_x=True)
    o.caminhao(26, -6, ao_longo_x=True)
    o.floresta(-48, 32, 48, 40, 0.02, ("spruce", "oak"))
    o.meta.update({
        "trem": [30, 1, -30],
        "desembarque": [30, 2, -25],
        "intendente": [15, 1, 7],
        "jogador_tenda": [15, 1, -2],
        "soldados": [[-30, 1, 0], [-25, 1, 14], [-12, 1, 0], [28, 1, 24], [-36, 1, -10], [5, 1, -14]],
        "inicio": [0, 1, -10],
    })
    return o


# ===========================================================================
# Campos de batalha (modelos de missão)
# ===========================================================================
def arena_treino():
    o = Obra("treino", meia_x=40, meia_z=40, chao="minecraft:grass_block", semente=11)
    o.fill(-40, 0, -40, 40, 0, 40, "minecraft:coarse_dirt")
    o.fill(-30, 0, -30, 30, 0, 30, "minecraft:grass_block")
    for x in range(-24, 25, 8):
        o.fill(x - 1, 1, -12, x + 1, 1, -12, "minecraft:smooth_sandstone")
        o.fill(x, 1, 20, x, 2, 20, "minecraft:hay_block")
        o.bloco(x, 3, 20, "minecraft:target")
    o.sacos_areia(-30, -14, 30, -14, 1)
    o.bandeira(-34, -34, ["minecraft:red_wool"], altura=8)
    o.meta.update({"inicio": [0, 1, -20], "aliados": [[-6, 1, -18], [6, 1, -18]],
                   "spawns": [[x, 1, 16] for x in range(-24, 25, 8)], "objetivo": None})
    return o


def arena_floresta(neve=False):
    o = Obra("floresta_neve" if neve else "floresta", chao="minecraft:snow" if neve else "minecraft:grass_block",
             semente=21 if neve else 22)
    estrada = "minecraft:packed_ice" if neve else "minecraft:grass_path"
    o.fill(-48, 0, -3, 48, 0, 3, estrada if not neve else "minecraft:snow")
    if neve:
        o.fill(-48, 1, -48, 48, 1, 48, "minecraft:snow_layer")
    o.floresta(-48, -48, 48, -7, 0.03, ("spruce",) if neve else ("oak", "spruce", "birch"))
    o.floresta(-48, 7, 48, 48, 0.03, ("spruce",) if neve else ("oak", "spruce", "birch"))
    o.fill(-48, 1, -3, 48, 3, 3, "minecraft:air")
    for x in range(-40, 40, 13):
        o.fill(x, 1, -9, x + 4, 1, -9, "minecraft:spruce_log")
        o.fill(x + 6, 1, 9, x + 8, 2, 10, "minecraft:mossy_cobblestone")
    o.caminhao(-10, 0, ao_longo_x=True)
    o.caminhao(4, 0, ao_longo_x=True)
    if neve:
        for x, z in ((-20, 14), (10, 16), (24, -14)):
            o.fill(x - 2, 0, z - 1, x + 2, 0, z + 1, "minecraft:air")
            o.fill(x - 2, 1, z - 2, x + 2, 1, z - 2, "minecraft:spruce_log")
    o.capim(-48, -48, 48, 48, 120, ("minecraft:fern", "minecraft:short_grass") if not neve else ("minecraft:snow_layer",))
    o.meta.update({"inicio": [-36, 1, 0], "aliados": [[-34, 1, -2], [-34, 1, 2], [-38, 1, -1], [-30, 1, 1]],
                   "spawns": [[x, 1, z] for x in range(-20, 44, 12) for z in (-20, 20)],
                   "objetivo": [36, 0, -4, 48, 6, 4]})
    return o


def arena_sebes():
    o = Obra("sebes", semente=31)
    for z in range(-40, 41, 16):
        o.sebe(-48, z, 48, z)
        for x in range(-44, 45, 22):
            o.fill(x, 1, z, x + 3, 3, z, "minecraft:air")
    for x in (-24, 0, 24):
        o.sebe(x, -40, x, 40)
        for z in range(-36, 40, 16):
            o.fill(x, 1, z + 4, x, 3, z + 7, "minecraft:air")
    o.casa(30, 28, 40, 36, "de", frente="z-")
    o.fill(-48, 0, -2, 48, 0, 2, "minecraft:grass_path")
    o.fill(-48, 1, -2, 48, 3, 2, "minecraft:air")
    o.floresta(-48, -48, 48, 48, 0.003, ("oak",))
    o.capim(-48, -48, 48, 48, 200, ("minecraft:short_grass", "minecraft:tall_grass", "minecraft:poppy"))
    o.meta.update({"inicio": [-40, 1, -6], "aliados": [[-42, 1, -8], [-38, 1, -9], [-44, 1, -5]],
                   "spawns": [[x, 1, z] for x in (-12, 12, 36) for z in (-28, -12, 10, 28)],
                   "objetivo": [30, 0, 24, 44, 8, 40]})
    return o


def arena_praia(deserto=False):
    o = Obra("praia", chao="minecraft:sand", subsolo="minecraft:sandstone", semente=41)
    # mar ao sul (z < -12), praia, paredão em z = 6, colinas com casamatas ao norte
    o.fill(-48, -3, -48, 48, 0, -14, "minecraft:water")
    o.fill(-48, -4, -48, 48, -4, -14, "minecraft:sand")
    for z in range(-14, -6):
        o.fill(-48, 0, z, 48, 0, z, "minecraft:sand")
    o.fill(-48, 1, 6, 48, 2, 6, "minecraft:stone_bricks")
    o.fill(-48, 0, 7, 48, 3, 48, "minecraft:sand" if deserto else "minecraft:dirt")
    o.fill(-48, 4, 12, 48, 4, 48, "minecraft:sandstone" if deserto else "minecraft:grass_block")
    o.fill(-48, 3, 7, 48, 3, 11, "minecraft:sand" if deserto else "minecraft:grass_block")
    for x in (-30, -6, 18, 40):  # rampas de subida
        o.fill(x, 1, 6, x + 3, 2, 6, "minecraft:air")
        o.fill(x, 1, 7, x + 3, 1, 8, "minecraft:sand")
        o.fill(x, 2, 9, x + 3, 2, 10, "minecraft:sand")
    # ouriços tchecos (obstáculos) na areia
    for x in range(-42, 44, 9):
        for z in (-9, -3):
            xx = x + (3 if z == -3 else 0)
            o.fill(xx - 1, 1, z, xx + 1, 1, z, "minecraft:iron_bars")
            o.fill(xx, 1, z - 1, xx, 2, z + 1, "minecraft:iron_bars")
    # casamatas de concreto
    for x in (-28, 0, 28):
        o.fill(x - 4, 5, 16, x + 4, 8, 22, "minecraft:light_gray_concrete")
        o.fill(x - 3, 5, 17, x + 3, 7, 21, "minecraft:air")
        o.fill(x - 3, 6, 16, x + 3, 6, 16, "minecraft:air")
        o.fill(x - 1, 5, 22, x + 1, 6, 22, "minecraft:air")
    o.fill(-48, 5, 30, 48, 5, 31, "minecraft:smooth_sandstone")
    # lancha de desembarque (Higgins) no mar
    lx1, lx2, lz1, lz2 = -4, 4, -38, -24
    o.fill(lx1, -2, lz1, lx2, -1, lz2, "minecraft:spruce_planks")
    o.paredes(lx1, 0, lz1, lx2, 2, lz2, "minecraft:gray_concrete")
    o.fill(lx1 + 1, 0, lz1 + 1, lx2 - 1, 2, lz2 - 1, "minecraft:air")
    o.fill(lx1 + 1, -1, lz1 + 1, lx2 - 1, -1, lz2 - 1, "minecraft:spruce_planks")
    o.meta.update({
        "inicio": [0, 0, -34],
        "aliados": [[-2, 0, -32], [2, 0, -32], [-2, 0, -29], [2, 0, -29], [0, 0, -27]],
        "rampa": [lx1 + 1, 0, lz2, lx2 - 1, 2, lz2],
        "spawns": [[x, 5, 19] for x in (-28, 0, 28)] + [[x, 5, 28] for x in range(-40, 41, 16)],
        "objetivo": [-48, 4, 12, 48, 10, 30],
    })
    return o


def arena_vila(neve=False, deserto=False):
    chao = "minecraft:snow" if neve else ("minecraft:sand" if deserto else "minecraft:grass_block")
    o = Obra("vila", chao=chao, semente=51 + neve)
    o.fill(-48, 0, -3, 48, 0, 3, "minecraft:cobblestone")
    o.fill(-3, 0, -48, 3, 0, 48, "minecraft:cobblestone")
    rng = o.rng
    for x0 in (-42, -26, 14, 30):
        for z0 in (-30, 8):
            estilo = rng.choice(["de", "uk"])
            o.casa(x0, z0, x0 + 9, z0 + 9, estilo, frente="z+" if z0 < 0 else "z-", andares=2)
            # destruição: buracos e telhado caído
            for _ in range(4):
                x = rng.randint(x0, x0 + 9)
                y = rng.randint(3, 10)
                o.fill(x, y, z0, x + 2, y + 3, z0 + 3, "minecraft:air")
            o.entulho(x0 + 4, z0 - 2 if z0 > 0 else z0 + 11, 8)
    o.igreja(-10, 22, 6, 34, "de")
    o.fill(-4, 9, 22, 6, 20, 28, "minecraft:air")
    for x, z in ((-12, -12), (10, 12), (-30, 0), (24, -14), (0, 40)):
        o.cratera(x, z, 2)
    if neve:
        o.fill(-48, 1, -48, 48, 1, 48, "minecraft:snow_layer")
        o.fill(-3, 1, -48, 3, 1, 48, "minecraft:air")
        o.fill(-48, 1, -3, 48, 1, 3, "minecraft:air")
    o.meta.update({"inicio": [0, 1, -44], "aliados": [[-2, 1, -42], [2, 1, -42], [0, 1, -40]],
                   "spawns": [[x, 1, z] for x in (-34, -18, 18, 34) for z in (-14, 0, 18)] + [[0, 1, 30]],
                   "objetivo": [-8, 0, 20, 8, 10, 36]})
    return o


def arena_campo(deserto=False, neve=False):
    chao = "minecraft:sand" if deserto else ("minecraft:snow" if neve else "minecraft:grass_block")
    o = Obra("campo", meia_x=56, meia_z=56, chao=chao, semente=61)
    rng = o.rng
    if deserto:
        for _ in range(14):  # dunas
            x, z, r = rng.randint(-50, 50), rng.randint(-50, 50), rng.randint(3, 6)
            for k in range(r):
                o.fill(x - r + k, 1 + k // 2, z - r + k, x + r - k, 1 + k // 2, z + r - k, "minecraft:sand")
        for _ in range(8):
            x, z = rng.randint(-50, 50), rng.randint(-50, 50)
            o.bloco(x, 1, z, "minecraft:deadbush")
    else:
        for z in (-30, 0, 30):
            o.sebe(-56, z, -10, z)
            o.sebe(10, z, 56, z)
        o.casa(-40, 38, -28, 48, "de", frente="z-")
        o.casa(30, -48, 42, -38, "de", frente="z+")
        o.floresta(-56, -56, 56, 56, 0.002, ("oak",) if not neve else ("spruce",))
    for x, z in ((-16, 10), (20, -10), (0, 24), (-30, -24)):
        o.cratera(x, z, 3)
    o.meta.update({"inicio": [0, 1, -48], "aliados": [[-6, 1, -46], [6, 1, -46]],
                   "spawns": [[x, 1, z] for x in (-36, -12, 12, 36) for z in (20, 40)],
                   "tanques_inimigos": [[-30, 1, 36], [0, 1, 46], [30, 1, 36], [-14, 1, 50]],
                   "objetivo": None})
    return o


def arena_ponte():
    o = Obra("ponte", semente=71)
    o.fill(-48, -3, -6, 48, 0, 6, "minecraft:water")
    o.fill(-48, -4, -6, 48, -4, 6, "minecraft:gravel")
    o.fill(-48, 1, -8, 48, 1, -7, "minecraft:stone_bricks")
    o.fill(-48, 1, 7, 48, 1, 8, "minecraft:stone_bricks")
    # ponte de pedra com arcos (ao longo de Z)
    o.fill(-4, 1, -10, 4, 2, 10, "minecraft:stone_bricks")
    o.fill(-3, 2, -10, 3, 2, 10, "minecraft:cobblestone")
    o.fill(-4, 3, -10, -4, 3, 10, "minecraft:stone_brick_wall")
    o.fill(4, 3, -10, 4, 3, 10, "minecraft:stone_brick_wall")
    for z in (-4, 3):
        o.fill(-4, -3, z, 4, 0, z + 1, "minecraft:stone_bricks")
    o.fill(-48, 0, -48, 48, 0, -11, "minecraft:grass_block")
    for x0 in (-30, 14):
        o.casa(x0, -30, x0 + 9, -20, "de", frente="z+", andares=2)
        o.casa(x0, 20, x0 + 9, 30, "de", frente="z-", andares=2)
    o.sacos_areia(-8, 13, -5, 14, 2)
    o.sacos_areia(5, 13, 8, 14, 2)
    o.floresta(-48, -48, 48, -34, 0.01, ("oak",))
    o.floresta(-48, 34, 48, 48, 0.01, ("oak",))
    o.meta.update({"inicio": [0, 1, -44], "aliados": [[-3, 1, -42], [3, 1, -42], [0, 1, -40]],
                   "spawns": [[x, 1, z] for x in (-24, -8, 8, 24) for z in (16, 34)] + [[-25, 1, -15], [20, 1, -15]],
                   "objetivo": [-6, 0, 14, 6, 8, 24]})
    return o


def arena_trincheira(deserto=False, neve=False):
    chao = "minecraft:sand" if deserto else ("minecraft:snow" if neve else "minecraft:grass_block")
    o = Obra("trincheira", chao=chao, semente=81)
    # trincheira em zigue-zague (cavada no chão) com paredes de tábuas
    for i, x in enumerate(range(-44, 45, 11)):
        z = -10 + (3 if i % 2 else 0)
        o.fill(x, -1, z - 1, x + 11, 0, z + 1, "minecraft:air")
        o.fill(x, -2, z - 1, x + 11, -2, z + 1, "minecraft:spruce_planks")
        o.fill(x, -1, z - 2, x + 11, 0, z - 2, "minecraft:spruce_planks")
        o.fill(x, 1, z + 2, x + 11, 1, z + 2, "minecraft:smooth_sandstone")
    # arame farpado e crateras na terra de ninguém
    for x in range(-44, 45, 4):
        o.bloco(x, 1, 4, "minecraft:web")
    for x, z in ((-30, 16), (-8, 24), (14, 14), (32, 26), (0, 36)):
        o.cratera(x, z, 3)
    o.fill(-6, 1, -16, 6, 3, -14, "minecraft:spruce_planks")
    o.fill(-5, 1, -15, 5, 2, -15, "minecraft:air")
    o.meta.update({"inicio": [0, 0, -10], "aliados": [[x, 0, -10] for x in (-30, -18, 18, 30)],
                   "spawns": [[x, 1, z] for x in range(-40, 41, 10) for z in (40, 46)], "objetivo": None})
    return o


def arena_lancamento():
    """Zona de salto de paraquedas: campos, sebes e uma vila com canhões."""
    o = Obra("lancamento", semente=91)
    for z in (-24, 12):
        o.sebe(-48, z, 48, z)
        for x in range(-40, 41, 20):
            o.fill(x, 1, z, x + 2, 3, z, "minecraft:air")
    for x in (-20, 20):
        o.sebe(x, -48, x, 48)
    o.casa(-8, 26, 8, 36, "de", frente="z-", andares=2)
    for x in (-30, 30):  # baterias de artilharia
        o.sacos_areia(x - 4, 28, x + 4, 29, 2)
        o.fill(x - 1, 1, 32, x + 1, 2, 34, "minecraft:gray_concrete")
        o.fill(x, 2, 26, x, 2, 31, "minecraft:gray_concrete")
    o.floresta(-48, -48, 48, 48, 0.003, ("oak",))
    o.capim(-48, -48, 48, 48, 200, ("minecraft:short_grass", "minecraft:tall_grass"))
    o.meta.update({"inicio": [0, 1, -36], "aliados": [[-14, 1, -30], [12, 1, -40], [-30, 1, -10]],
                   "spawns": [[x, 1, z] for x in (-30, -10, 10, 30) for z in (24, 38)] + [[0, 1, 0]],
                   "objetivo": [-36, 0, 24, 36, 8, 40]})
    return o


def todas():
    obras = {}
    for f in ("eua", "uk", "de"):
        obras[f"cidade_{f}"] = cidade(f)
        obras[f"quartel_{f}"] = quartel(f)
    obras["treino"] = arena_treino()
    obras["floresta"] = arena_floresta()
    obras["floresta_neve"] = arena_floresta(neve=True)
    obras["sebes"] = arena_sebes()
    obras["praia"] = arena_praia()
    obras["vila"] = arena_vila()
    obras["vila_neve"] = arena_vila(neve=True)
    obras["vila_deserto"] = arena_vila(deserto=True)
    obras["campo"] = arena_campo()
    obras["campo_deserto"] = arena_campo(deserto=True)
    obras["campo_neve"] = arena_campo(neve=True)
    obras["ponte"] = arena_ponte()
    obras["trincheira"] = arena_trincheira()
    obras["trincheira_deserto"] = arena_trincheira(deserto=True)
    obras["lancamento"] = arena_lancamento()
    for nome, o in obras.items():
        o.nome = nome
    return obras
