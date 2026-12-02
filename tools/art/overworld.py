"""Original world ("Mundo de Akari") generator for the overworld / global map.

Produces a 256x224-tile world: one large continent with twelve original nations,
mountain ranges, rivers, lakes, roads, island chains, villages, landmarks and
ferry piers.  Everything is deterministic (fixed seeds) so the map can be
regenerated identically.

python3 tools/art/overworld.py   -> preview images in tools/art/_preview/
"""
from __future__ import annotations

import heapq
import math
import os
import random
from typing import Dict, List, Tuple

import numpy as np
from PIL import Image

W, H = 256, 224
SEED = 1337

# ------------------------------------------------------------------ data
# Nations: id -> (display name, biome, capital (village id))
NATIONS: Dict[str, dict] = {
    "lanternas": {"name": "Terra das Lanternas", "jp": "灯の国", "biome": "sakura", "color": (214, 92, 84)},
    "dunas": {"name": "Terra das Dunas Douradas", "jp": "金砂の国", "biome": "desert", "color": (222, 182, 96)},
    "picos": {"name": "Picos Nevados", "jp": "雪峰の国", "biome": "snow", "color": (196, 214, 232)},
    "rios": {"name": "Terra dos Mil Rios", "jp": "千川の国", "biome": "farm", "color": (122, 178, 92)},
    "vulcao": {"name": "Terra do Vulcão Rubro", "jp": "紅火山の国", "biome": "volcanic", "color": (150, 70, 60)},
    "mares": {"name": "Ilhas das Marés", "jp": "潮の国", "biome": "tropical", "color": (86, 170, 160)},
    "bambu": {"name": "Terra dos Bambuzais", "jp": "竹の国", "biome": "bamboo", "color": (96, 160, 82)},
    "pantanos": {"name": "Terra dos Pântanos", "jp": "沼の国", "biome": "swamp", "color": (98, 120, 82)},
    "raposas": {"name": "Bosque das Raposas", "jp": "狐の国", "biome": "autumn", "color": (214, 128, 64)},
    "perolas": {"name": "Arquipélago das Pérolas", "jp": "真珠の国", "biome": "tropical", "color": (120, 196, 206)},
    "estepes": {"name": "Estepes dos Cavaleiros", "jp": "草原の国", "biome": "steppe", "color": (176, 172, 98)},
    "corujas": {"name": "Floresta das Corujas", "jp": "梟の国", "biome": "deepforest", "color": (70, 110, 80)},
}

# Villages (one per nation) and landmarks.  (x, y) in tiles.
LOCATIONS: List[dict] = [
    {"id": "torogakure", "kind": "village", "nation": "lanternas", "name": "Torogakure", "icon": "home", "pos": (140, 100),
     "desc": "A Vila Oculta das Lanternas, seu lar. As lanternas do festival ainda brilham."},
    {"id": "miragem", "kind": "village", "nation": "dunas", "name": "Vila da Miragem", "icon": "oasis", "pos": (56, 132),
     "desc": "Um oásis de tendas coloridas no coração do deserto dourado."},
    {"id": "yukimine", "kind": "village", "nation": "picos", "name": "Mosteiro de Yukimine", "icon": "monastery", "pos": (134, 34),
     "desc": "Monges guardam um sino de gelo que nunca derrete, no alto dos picos nevados."},
    {"id": "moinhos", "kind": "village", "nation": "rios", "name": "Vila dos Moinhos", "icon": "mills", "pos": (62, 50),
     "desc": "Rodas d'água giram dia e noite entre arrozais e mil riachos."},
    {"id": "forja", "kind": "village", "nation": "vulcao", "name": "Vila da Forja", "icon": "forge", "pos": (222, 40),
     "desc": "Ferreiros forjam lâminas no calor do vulcão. O ar cheira a enxofre."},
    {"id": "farol", "kind": "village", "nation": "mares", "name": "Vila do Farol", "icon": "lighthouse", "pos": (226, 122),
     "desc": "Pescadores e um farol antigo que guia navios entre as ilhas das marés."},
    {"id": "sussurro", "kind": "village", "nation": "bambu", "name": "Vila do Bambu Sussurrante", "icon": "bamboo", "pos": (124, 150),
     "desc": "Casas suspensas entre bambus altíssimos que cantam com o vento."},
    {"id": "libelulas", "kind": "village", "nation": "pantanos", "name": "Vila das Libélulas", "icon": "stilts", "pos": (66, 186),
     "desc": "Palafitas sobre o pântano, iluminadas por libélulas que brilham."},
    {"id": "kitsune", "kind": "village", "nation": "raposas", "name": "Santuário Kitsune", "icon": "shrine", "pos": (186, 118),
     "desc": "Mil portões vermelhos sobem a colina das raposas de outono."},
    {"id": "mergulho", "kind": "village", "nation": "perolas", "name": "Vila dos Mergulhadores", "icon": "pearl", "pos": (196, 196),
     "desc": "Mergulhadoras buscam pérolas em lagoas de água cristalina."},
    {"id": "cavaleiros", "kind": "village", "nation": "estepes", "name": "Acampamento dos Cavaleiros", "icon": "yurts", "pos": (36, 90),
     "desc": "Tendas redondas e cavalos velozes nas estepes sem fim."},
    {"id": "corujas", "kind": "village", "nation": "corujas", "name": "Vila das Corujas", "icon": "treehouse", "pos": (96, 72),
     "desc": "Ninjas noturnos vivem em casas nas copas das árvores gigantes."},
    # landmarks
    {"id": "lago_espelho", "kind": "landmark", "name": "Lago Espelho", "icon": "lake_mark", "pos": (158, 116),
     "desc": "Dizem que nas noites sem vento o lago reflete o futuro de quem olha."},
    {"id": "arvore_ancestral", "kind": "landmark", "name": "Árvore Ancestral", "icon": "bigtree", "pos": (106, 62),
     "desc": "A árvore mais antiga do mundo. Suas raízes tocam todas as nações."},
    {"id": "estatuas", "kind": "landmark", "name": "Vale das Mil Estátuas", "icon": "statues", "pos": (88, 150),
     "desc": "Estátuas de pedra de antigos viajantes, todas olhando para o leste."},
    {"id": "muralha", "kind": "landmark", "name": "Grande Muralha de Pedra", "icon": "wall", "pos": (40, 112),
     "desc": "Uma muralha milenar entre a estepe e o deserto. Ninguém sabe quem a construiu."},
    {"id": "ruinas_farol", "kind": "landmark", "name": "Ruínas do Primeiro Farol", "icon": "ruins", "pos": (20, 204),
     "desc": "Aqui foi aceso o primeiro farol do mundo, que inspirou as lanternas de Torogakure."},
    {"id": "cratera", "kind": "landmark", "name": "Cratera do Dragão", "icon": "crater", "pos": (232, 26),
     "desc": "A cratera fumegante do Vulcão Rubro. O chão treme de leve sob seus pés."},
    # ferry piers (destinations by id)
    {"id": "porto_leste", "kind": "pier", "name": "Porto Leste", "icon": "pier", "pos": (204, 132), "to": ["porto_farol", "porto_perolas"]},
    {"id": "porto_farol", "kind": "pier", "name": "Cais do Farol", "icon": "pier", "pos": (218, 128), "to": ["porto_leste", "porto_perolas"]},
    {"id": "porto_perolas", "kind": "pier", "name": "Cais das Pérolas", "icon": "pier", "pos": (190, 190), "to": ["porto_leste", "porto_farol"]},
    {"id": "porto_norte", "kind": "pier", "name": "Porto Norte", "icon": "pier", "pos": (176, 42), "to": ["porto_vulcao"]},
    {"id": "porto_vulcao", "kind": "pier", "name": "Cais do Vulcão", "icon": "pier", "pos": (206, 46), "to": ["porto_norte"]},
    {"id": "porto_sul", "kind": "pier", "name": "Porto Sul", "icon": "pier", "pos": (48, 196), "to": ["porto_ruinas"]},
    {"id": "porto_ruinas", "kind": "pier", "name": "Cais das Ruínas", "icon": "pier", "pos": (26, 198), "to": ["porto_sul"]},
]

SEAS = [  # label positions for the world map screen
    ("Mar do Norte", (60, 12)), ("Mar das Marés", (238, 86)), ("Mar de Coral", (150, 208)),
    ("Mar Ocidental", (10, 150)), ("Estreito do Dragão", (196, 22)), ("Baía da Lua", (176, 168)),
]


# ------------------------------------------------------------------ noise
def value_noise(h, w, scale, seed):
    r = np.random.RandomState(seed)
    gh, gw = h // scale + 3, w // scale + 3
    grid = r.rand(gh, gw).astype(np.float32)
    im = Image.fromarray((grid * 255).astype(np.uint8))
    big = np.array(im.resize((gw * scale, gh * scale), Image.BICUBIC)).astype(np.float32) / 255.0
    ox, oy = r.randint(0, scale), r.randint(0, scale)
    return big[oy:oy + h, ox:ox + w]


def fractal(h, w, seed, octaves=5, base=48):
    out = np.zeros((h, w), np.float32)
    amp, tot = 1.0, 0.0
    sc = base
    for o in range(octaves):
        out += value_noise(h, w, max(2, int(sc)), seed + o * 101) * amp
        tot += amp
        amp *= 0.5
        sc /= 2
    return out / tot


# ------------------------------------------------------------------ geography
LAND_BLOBS = [  # (cx, cy, rx, ry, weight)
    # main continent
    (110, 105, 88, 74, 1.0), (60, 130, 50, 58, 0.9), (60, 55, 44, 30, 0.88), (136, 36, 50, 22, 0.95),
    (150, 112, 44, 42, 0.9), (120, 160, 40, 26, 0.85), (72, 184, 40, 16, 0.85), (92, 176, 18, 12, 0.85),
    (188, 116, 18, 32, 0.9), (198, 148, 11, 22, 0.8), (30, 95, 22, 30, 0.82), (168, 36, 14, 12, 0.85),
    (146, 56, 14, 12, 0.95), (122, 52, 12, 10, 0.9),
    # volcanic island (NE)
    (222, 38, 24, 22, 0.95),
    # tide islands (E)
    (226, 122, 14, 13, 0.95), (238, 98, 9, 8, 0.85), (236, 152, 10, 9, 0.85), (214, 168, 7, 6, 0.8),
    # pearl archipelago (SE)
    (196, 196, 16, 11, 0.95), (226, 204, 9, 7, 0.85), (166, 204, 8, 6, 0.8),
    # south-west islet with ruins
    (20, 204, 9, 8, 0.9), (8, 176, 5, 6, 0.7),
]

BAYS = [  # carved gulfs (cx, cy, rx, ry)
    (176, 66, 14, 12), (162, 176, 18, 14), (12, 140, 12, 16), (98, 196, 10, 8), (214, 80, 12, 18),
    (40, 22, 18, 10), (150, 150, 6, 5),
]

RIDGES = [  # mountain ranges as polylines (x, y) with width
    ([(100, 26), (118, 30), (138, 26), (160, 32), (176, 30)], 7),            # Picos Nevados
    ([(96, 92), (100, 110), (96, 128), (100, 146)], 4),                      # Serra Central (west of the heartland)
    ([(214, 30), (224, 24), (234, 30), (232, 44)], 6),                       # Vulcão Rubro
    ([(26, 70), (34, 62), (46, 64)], 4),                                     # Estepe norte
    ([(44, 150), (52, 160), (66, 156), (80, 162)], 4),                       # Dunas: serra do sul
    ([(176, 86), (184, 96), (188, 106)], 3),                                 # Colinas das raposas
]

NATION_SEEDS = {  # nation -> capital-ish seed points (tiles) for the territory partition
    "lanternas": [(140, 100), (150, 120)], "dunas": [(56, 132), (74, 120)], "picos": [(134, 34), (112, 34), (160, 38)],
    "rios": [(62, 50), (78, 44)], "vulcao": [(222, 40)], "mares": [(226, 122), (238, 98), (236, 152), (214, 168)],
    "bambu": [(124, 150), (110, 164)], "pantanos": [(66, 186), (86, 180)], "raposas": [(186, 118), (196, 150)],
    "perolas": [(196, 196), (226, 204), (166, 204)], "estepes": [(36, 90), (24, 112)], "corujas": [(96, 72), (112, 64)],
}


def dist_to_polyline(xx, yy, pts):
    d = np.full(xx.shape, 1e9, np.float32)
    for (x0, y0), (x1, y1) in zip(pts[:-1], pts[1:]):
        vx, vy = x1 - x0, y1 - y0
        L2 = vx * vx + vy * vy
        t = np.clip(((xx - x0) * vx + (yy - y0) * vy) / max(L2, 1e-6), 0, 1)
        px, py = x0 + t * vx, y0 + t * vy
        d = np.minimum(d, np.sqrt((xx - px) ** 2 + (yy - py) ** 2))
    return d


def generate():
    rng = random.Random(SEED)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    # domain warp for organic coasts
    wx = (fractal(H, W, SEED + 1, 5, 36) - 0.5) * 30
    wy = (fractal(H, W, SEED + 2, 5, 36) - 0.5) * 30
    X, Y = xx + wx, yy + wy
    field = np.zeros((H, W), np.float32)
    for (cx, cy, rx, ry, wgt) in LAND_BLOBS:
        d = ((X - cx) / rx) ** 2 + ((Y - cy) / ry) ** 2
        field = np.maximum(field, wgt * np.exp(-d * 1.6))
    for (cx, cy, rx, ry) in BAYS:
        d = ((X - cx) / rx) ** 2 + ((Y - cy) / ry) ** 2
        field = field - 0.9 * np.exp(-d * 2.2)
    n = fractal(H, W, SEED + 3, 5, 40)
    n2 = fractal(H, W, SEED + 4, 4, 10)
    field = field + (n - 0.5) * 0.34 + (n2 - 0.5) * 0.12
    land = field > 0.42
    # drop tiny islands / ponds (keep big shapes clean)
    from scipy.ndimage import label as _label
    lab, nlab = _label(land)
    for i in range(1, nlab + 1):
        if (lab == i).sum() < 18:
            land[lab == i] = False
    lab, nlab = _label(~land)
    for i in range(1, nlab + 1):
        if (lab == i).sum() < 10:
            land[lab == i] = True
    # border: keep a sea frame
    land[:3, :] = land[-3:, :] = False
    land[:, :3] = land[:, -3:] = False

    # heightmap: base from field + ridges
    height = np.clip((field - 0.42) * 2.2, 0, 1) * 0.35
    mountain = np.zeros((H, W), bool)
    for pts, width in RIDGES:
        d = dist_to_polyline(X, Y, pts)
        ridge = np.clip(1 - d / width, 0, 1)
        height = np.maximum(height, ridge * (0.7 + 0.3 * n))
        mountain |= (d < width * 0.62) & land
    hills = (height > 0.28) & ~mountain & land
    # lakes
    lakes = np.zeros((H, W), bool)
    for (cx, cy, r) in ((158, 116, 4.5), (84, 46, 3.5), (118, 120, 3.0), (60, 74, 2.6)):
        lakes |= (((X - cx) / r) ** 2 + ((Y - cy) / (r * 0.75)) ** 2 < 1.0)
    lakes &= land & ~mountain

    # nations: multi-source dijkstra with terrain costs (mountains act as borders)
    cost = np.where(mountain, 7.0, 1.0) + np.where(lakes, 3.0, 0.0) + fractal(H, W, SEED + 31, 4, 12) * 2.2
    owner = np.full((H, W), -1, np.int32)
    best = np.full((H, W), 1e18)
    nation_ids = list(NATIONS.keys())
    pq = []
    for ni, nid in enumerate(nation_ids):
        for (sx, sy) in NATION_SEEDS[nid]:
            if 0 <= sx < W and 0 <= sy < H:
                best[sy, sx] = 0
                owner[sy, sx] = ni
                heapq.heappush(pq, (0.0, sx, sy, ni))
    while pq:
        dcur, x, y, ni = heapq.heappop(pq)
        if dcur > best[y, x]:
            continue
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < W and 0 <= ny < H and land[ny, nx]:
                nd = dcur + cost[ny, nx]
                if nd < best[ny, nx]:
                    best[ny, nx] = nd
                    owner[ny, nx] = ni
                    heapq.heappush(pq, (nd, nx, ny, ni))
    owner[~land] = -1

    # rivers: walk downhill from sources near mountains to the sea/lakes
    hsmooth = height + fractal(H, W, SEED + 9, 3, 16) * 0.04 + np.where(land, 0, -1)
    rivers = np.zeros((H, W), bool)
    river_paths = []
    sources = [(108, 40), (126, 40), (150, 42), (168, 40), (102, 98), (98, 124), (70, 160), (36, 70), (226, 46), (180, 96)]
    for (sx, sy) in sources:
        x, y = sx, sy
        path = []
        for step in range(220):
            if not land[y, x] or lakes[y, x]:
                path.append((x, y, "end"))
                break
            if rivers[y, x] and path:
                path.append((x, y, "join"))
                break
            if not mountain[y, x]:
                rivers[y, x] = True
                path.append((x, y, "river"))
            # next: lowest neighbour, slight preference to keep direction
            cands = []
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < W and 0 <= ny < H:
                    cands.append((hsmooth[ny, nx] + rng.uniform(0, 0.015), nx, ny))
            cands.sort()
            h0, nx, ny = cands[0]
            if h0 >= hsmooth[y, x]:
                # dig towards the nearest sea along the steepest of the remaining
                hsmooth[y, x] += 0.02
                h0, nx, ny = cands[rng.randrange(min(2, len(cands)))]
            hsmooth[y, x] = max(hsmooth[y, x], h0 + 0.001)
            x, y = nx, ny
        river_paths.append(path)
    rivers &= land & ~lakes
    # widen nothing; ensure no isolated 1-tile rivers inside mountains
    # biomes per tile
    biome = np.full((H, W), "ocean", dtype=object)
    def _stretch(a):
        return (a - a.min()) / (a.max() - a.min() + 1e-6) - 0.5
    bwx = (_stretch(fractal(H, W, SEED + 41, 4, 14)) * 26).astype(int)
    bwy = (_stretch(fractal(H, W, SEED + 42, 4, 14)) * 26).astype(int)
    for y in range(H):
        for x in range(W):
            if not land[y, x]:
                continue
            sx2 = min(W - 1, max(0, x + bwx[y, x]))
            sy2 = min(H - 1, max(0, y + bwy[y, x]))
            o = owner[sy2, sx2] if owner[sy2, sx2] >= 0 else owner[y, x]
            if o >= 0:
                biome[y, x] = NATIONS[nation_ids[o]]["biome"]
    # climate tweaks: snowy caps on high mountains everywhere north of y<50
    snowy = (yy < 52) & land & (owner == nation_ids.index("picos"))
    # forests (decor) density by nation + noise
    fnoise = fractal(H, W, SEED + 21, 4, 28) * 0.8 + fractal(H, W, SEED + 22, 3, 8) * 0.2
    forest = np.zeros((H, W), bool)
    dens = {"sakura": 0.58, "farm": 0.64, "snow": 0.6, "deepforest": 0.44, "bamboo": 0.5, "autumn": 0.54, "swamp": 0.6,
            "steppe": 0.7, "desert": 0.74, "tropical": 0.56, "volcanic": 0.68}
    for b, th in dens.items():
        forest |= (biome == b) & (fnoise > th)
    forest &= land & ~mountain & ~rivers & ~lakes

    snap_locations(land, mountain, lakes)
    data = {"land": land, "mountain": mountain, "hills": hills, "lakes": lakes, "rivers": rivers, "owner": owner,
            "nation_ids": nation_ids, "biome": biome, "forest": forest, "height": height, "snowy": snowy,
            "river_paths": river_paths}
    # roads between villages (A*), bridges where crossing rivers
    roads, bridges = build_roads(data)
    data["roads"], data["bridges"] = roads, bridges
    # keep locations clear
    for loc in LOCATIONS:
        x, y = loc["pos"]
        for dy in range(-1, 2):
            for dx in range(-1, 2):
                if 0 <= x + dx < W and 0 <= y + dy < H and land[y + dy, x + dx]:
                    forest[y + dy, x + dx] = False
                    mountain[y + dy, x + dx] = False
                    rivers[y + dy, x + dx] = rivers[y + dy, x + dx] and (dx, dy) != (0, 0)
    return data


def snap_locations(land, mountain, lakes):
    """Move each location to the nearest valid tile (piers: land tile touching the sea)."""
    from scipy.ndimage import binary_dilation
    sea = ~land
    coast = land & binary_dilation(sea, iterations=1) & ~mountain
    ok = land & ~mountain & ~lakes
    for loc in LOCATIONS:
        x, y = loc["pos"]
        target = coast if loc["kind"] == "pier" else ok
        if target[y, x] and not (loc["kind"] == "pier" and not coast[y, x]):
            continue
        best, bd = None, 1e9
        for yy in range(max(0, y - 30), min(H, y + 31)):
            for xx in range(max(0, x - 30), min(W, x + 31)):
                if target[yy, xx]:
                    dd = (xx - x) ** 2 + (yy - y) ** 2
                    if dd < bd:
                        bd, best = dd, (xx, yy)
        if best:
            loc["pos"] = best


def build_roads(d):
    land, mountain, rivers, lakes = d["land"], d["mountain"], d["rivers"], d["lakes"]
    cost = np.where(land, 1.0, np.inf)
    cost = np.where(d["forest"], 2.2, cost)
    cost = np.where(mountain, 30.0, cost)
    cost = np.where(lakes, np.inf, cost)
    cost = np.where(rivers, 8.0, cost)
    links = [("torogakure", "corujas"), ("corujas", "moinhos"), ("moinhos", "cavaleiros"), ("cavaleiros", "miragem"),
             ("miragem", "estatuas"), ("estatuas", "sussurro"), ("sussurro", "torogakure"), ("torogakure", "kitsune"),
             ("kitsune", "porto_leste"), ("sussurro", "libelulas"), ("libelulas", "porto_sul"), ("torogakure", "yukimine"),
             ("yukimine", "porto_norte"), ("torogakure", "lago_espelho"), ("corujas", "arvore_ancestral"),
             ("cavaleiros", "muralha"), ("forja", "porto_vulcao"), ("forja", "cratera"), ("farol", "porto_farol"),
             ("mergulho", "porto_perolas"), ("ruinas_farol", "porto_ruinas")]
    pos = {l["id"]: l["pos"] for l in LOCATIONS}
    roads = np.zeros((H, W), bool)
    for a, b in links:
        path = astar(cost, pos[a], pos[b], roads)
        for (x, y) in path:
            roads[y, x] = True
    bridges = roads & rivers
    return roads, bridges


def astar(cost, start, goal, existing):
    sx, sy = start
    gx, gy = goal
    openq = [(0.0, 0.0, sx, sy)]
    came = {}
    g = {(sx, sy): 0.0}
    while openq:
        f, gc, x, y = heapq.heappop(openq)
        if (x, y) == (gx, gy):
            break
        if gc > g.get((x, y), 1e18):
            continue
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if not (0 <= nx < W and 0 <= ny < H):
                continue
            c = cost[ny, nx]
            if not np.isfinite(c):
                if (nx, ny) != (gx, gy):
                    continue
                c = 1.0
            if existing[ny, nx]:
                c *= 0.5  # reuse existing roads
            ng = gc + c
            if ng < g.get((nx, ny), 1e18):
                g[(nx, ny)] = ng
                came[(nx, ny)] = (x, y)
                hh = abs(nx - gx) + abs(ny - gy)
                heapq.heappush(openq, (ng + hh, ng, nx, ny))
    path = []
    cur = (gx, gy)
    while cur in came:
        path.append(cur)
        cur = came[cur]
    path.append((sx, sy))
    return path[::-1]


# ------------------------------------------------------------------ preview
BIOME_COL = {
    "sakura": (128, 176, 96), "desert": (226, 198, 132), "snow": (232, 238, 244), "farm": (118, 172, 84),
    "volcanic": (96, 82, 80), "tropical": (120, 190, 100), "bamboo": (104, 160, 80), "swamp": (88, 108, 76),
    "autumn": (196, 150, 84), "steppe": (180, 182, 112), "deepforest": (70, 120, 76),
}


def preview(d, path, scale=3):
    img = np.zeros((H, W, 3), np.uint8)
    img[:] = (40, 86, 150)
    shallow = np.zeros((H, W), bool)
    land = d["land"]
    from scipy.ndimage import binary_dilation
    shallow = binary_dilation(land, iterations=3) & ~land
    img[shallow] = (70, 130, 186)
    for b, c in BIOME_COL.items():
        img[(d["biome"] == b) & land] = c
    img[d["forest"]] = (img[d["forest"]] * 0.62).astype(np.uint8)
    img[d["hills"] & land] = (img[d["hills"] & land] * 0.85).astype(np.uint8)
    img[d["mountain"]] = (120, 110, 104)
    img[d["mountain"] & d["snowy"]] = (236, 240, 248)
    img[d["lakes"]] = (70, 130, 186)
    img[d["rivers"]] = (70, 130, 200)
    img[d["roads"] & ~d["rivers"]] = (168, 128, 84)
    img[d["bridges"]] = (120, 80, 50)
    # borders
    own = d["owner"]
    border = np.zeros((H, W), bool)
    border[:, 1:] |= (own[:, 1:] != own[:, :-1]) & (own[:, 1:] >= 0) & (own[:, :-1] >= 0)
    border[1:, :] |= (own[1:, :] != own[:-1, :]) & (own[1:, :] >= 0) & (own[:-1, :] >= 0)
    img[border] = (200, 40, 40)
    big = Image.fromarray(img).resize((W * scale, H * scale), Image.NEAREST)
    from PIL import ImageDraw
    dr = ImageDraw.Draw(big)
    for loc in LOCATIONS:
        x, y = loc["pos"]
        c = {"village": (255, 255, 255), "landmark": (255, 220, 80), "pier": (60, 40, 30)}[loc["kind"]]
        dr.rectangle([x * scale - 3, y * scale - 3, x * scale + 3, y * scale + 3], fill=c, outline=(0, 0, 0))
    big.save(path)


if __name__ == "__main__":
    d = generate()
    out = os.path.join(os.path.dirname(__file__), "_preview")
    os.makedirs(out, exist_ok=True)
    preview(d, os.path.join(out, "world_preview.png"))
    land = d["land"]
    print("land tiles", int(land.sum()), "of", W * H, " rivers", int(d["rivers"].sum()), " roads", int(d["roads"].sum()))
    for loc in LOCATIONS:
        x, y = loc["pos"]
        if not land[y, x]:
            print("WARNING location in water:", loc["id"], loc["pos"])
