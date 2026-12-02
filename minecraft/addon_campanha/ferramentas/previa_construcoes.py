"""Prévia isométrica das construções (blocos coloridos), para conferir a arquitetura."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
import construcoes as K

CORES = {
 "grass_block": (96, 150, 60), "dirt": (120, 86, 56), "sand": (219, 207, 160), "sandstone": (210, 196, 140),
 "smooth_sandstone": (220, 206, 150), "snow": (240, 244, 248), "snow_layer": (236, 240, 246), "packed_ice": (160, 190, 230),
 "white_concrete": (226, 228, 228), "yellow_concrete": (236, 200, 60), "light_blue_concrete": (120, 180, 220),
 "stone_bricks": (124, 124, 124), "cobblestone": (110, 110, 110), "mossy_cobblestone": (100, 116, 90), "stone": (128, 128, 128),
 "smooth_stone": (160, 160, 160), "polished_andesite": (136, 140, 138), "deepslate_tiles": (60, 60, 64),
 "polished_deepslate": (72, 72, 76), "brick_block": (150, 80, 66), "red_nether_brick": (128, 36, 34),
 "oxidized_copper": (82, 162, 132), "dark_oak_planks": (66, 44, 22), "oak_planks": (162, 130, 78),
 "spruce_planks": (114, 84, 48), "birch_planks": (196, 180, 120), "glass_pane": (170, 205, 230), "glass": (170, 205, 230),
 "grass_path": (148, 122, 66), "gravel": (130, 124, 122), "rail": (110, 100, 90), "smooth_stone_slab": (168, 168, 168),
 "dark_oak_fence": (66, 44, 22), "birch_fence": (230, 224, 200), "spruce_fence": (114, 84, 48), "iron_block": (200, 200, 204),
 "iron_bars": (90, 90, 96), "red_concrete": (170, 32, 32), "quartz_block": (234, 230, 222), "lantern": (230, 190, 90),
 "bell": (220, 180, 60), "oak_log": (102, 80, 48), "spruce_log": (60, 44, 28), "birch_log": (216, 214, 206),
 "jungle_log": (90, 70, 40), "oak_leaves": (60, 120, 40), "spruce_leaves": (40, 80, 50), "birch_leaves": (90, 130, 60),
 "jungle_leaves": (50, 130, 30), "water": (50, 90, 200), "short_grass": (90, 150, 60), "tall_grass": (90, 150, 60),
 "fern": (70, 130, 50), "poppy": (200, 30, 30), "dandelion": (240, 220, 40), "spruce_slab": (114, 84, 48),
 "cobblestone_wall": (110, 110, 110), "stone_brick_wall": (124, 124, 124), "coarse_dirt": (110, 80, 54),
 "green_wool": (84, 110, 30), "brown_wool": (114, 72, 42), "gray_wool": (90, 90, 90), "blue_wool": (50, 60, 160),
 "red_wool": (160, 40, 36), "white_wool": (230, 230, 230), "black_wool": (24, 24, 28), "barrel": (120, 90, 54),
 "green_concrete": (72, 92, 36), "black_concrete": (20, 20, 24), "light_gray_concrete": (150, 150, 144),
 "gray_concrete": (70, 72, 76), "hay_block": (200, 170, 40), "target": (230, 220, 200), "web": (230, 230, 230),
 "deadbush": (140, 100, 50),
}

def nome_bloco(b):
    return b.split()[0].replace("minecraft:", "")

def previa(nome, obra, arquivo, escala=6):
    ops = obra.ops
    xs = [v for op in ops for v in (op[0], op[3])]; ys = [v for op in ops for v in (op[1], op[4])]; zs = [v for op in ops for v in (op[2], op[5])]
    x0, y0, z0 = min(xs), min(ys), min(zs)
    V = np.zeros((max(xs) - x0 + 1, max(ys) - y0 + 1, max(zs) - z0 + 1), dtype=np.int16)
    nomes = ["air"]
    for (x1, y1, z1, x2, y2, z2, b) in ops:
        n = nome_bloco(b)
        if n not in nomes:
            nomes.append(n)
        V[x1 - x0:x2 - x0 + 1, y1 - y0:y2 - y0 + 1, z1 - z0:z2 - z0 + 1] = nomes.index(n)
    falta = [n for n in nomes[1:] if n not in CORES]
    if falta:
        print("sem cor:", falta)
    pal = np.array([(0, 0, 0)] + [CORES.get(n, (255, 0, 255)) for n in nomes[1:]], float)
    nx, ny, nz = V.shape
    a, b, c = escala, escala * 0.5, escala
    W = int((nx + nz) * a) + 20
    H = int((nx + nz) * b + ny * c) + 20
    img = Image.new("RGB", (W, H), (222, 226, 232))
    d = ImageDraw.Draw(img)
    ox, oy = nz * a + 10, ny * c + 10
    def P(x, y, z):
        return (ox + (x - z) * a, oy + (x + z) * b - y * c)
    solido = V > 0
    # ordem: do fundo para a frente (x+z crescente), de baixo para cima
    idx = np.argwhere(solido)
    ordem = np.lexsort((idx[:, 1], idx[:, 0] + idx[:, 2]))
    for i in ordem:
        x, y, z = idx[i]
        cor = pal[V[x, y, z]]
        topo = y + 1 >= ny or not solido[x, y + 1, z]
        lx = x + 1 >= nx or not solido[x + 1, y, z]
        lz = z + 1 >= nz or not solido[x, y, z + 1]
        if topo:
            d.polygon([P(x, y + 1, z), P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1)], fill=tuple((cor * 1.0).astype(int)))
        if lx:
            d.polygon([P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1), P(x + 1, y, z + 1), P(x + 1, y, z)], fill=tuple((cor * 0.78).astype(int)))
        if lz:
            d.polygon([P(x, y + 1, z + 1), P(x + 1, y + 1, z + 1), P(x + 1, y, z + 1), P(x, y, z + 1)], fill=tuple((cor * 0.62).astype(int)))
    img.save(arquivo)

if __name__ == "__main__":
    (AQUI / "previas").mkdir(exist_ok=True)
    obras = K.todas()
    for nome in (sys.argv[1:] or obras):
        previa(nome, obras[nome], AQUI / "previas" / f"{nome}.png")
        print("ok", nome)
