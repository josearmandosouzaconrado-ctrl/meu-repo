"""Village layout (single source of truth) + ground painter + asset export.

python3 tools/art/world.py  -> writes game/assets/** and game/data/level.json
"""
from __future__ import annotations

import json
import math
import os
import random
import shutil
import sys
from typing import Dict, List, Tuple

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from pixel import C, Canvas, mix  # noqa: E402
import env  # noqa: E402
import props  # noqa: E402
import characters  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
GAME = os.path.join(ROOT, "game")
ASSETS = os.path.join(GAME, "assets")
BLENDER_OUT = os.environ.get("BLENDER_OUT", os.path.join(ROOT, "tools", "blender", "renders"))

MAP_W, MAP_H = 1600, 1280
CHUNK = 256

# ------------------------------------------------------------------ layout
STREETS = [  # cobblestone rectangles (x, y, w, h)
    (40, 560, 1520, 80),     # main street
    (760, 300, 80, 400),     # avenue north (plaza -> main street -> canal)
    (760, 760, 80, 480),     # avenue south (canal -> south street -> gate)
    (150, 1000, 1330, 64),   # south street
    (1226, 320, 48, 240),    # path to the academy
]
PLAZA = (600, 300, 400, 260)
TRAINING = (1352, 316, 200, 140)
SHRINE_GROUND = (96, 160, 176, 156)
SHRINE_PATH = (160, 300, 44, 262)
CANAL_Y0, CANAL_Y1 = 700, 760
BRIDGES = [(760, 840, "main"), (296, 340, "west"), (1240, 1284, "east")]
SOUTH_GARDEN = (560, 1090, 480, 120)

BUILDINGS = [  # (kind, x_center, base_y, params)
    ("house", 96, 556, {"seed": 1, "w": 96}),
    ("ramen", 290, 556, {}),
    ("ryokan", 470, 556, {}),
    ("tea", 1054, 556, {}),
    ("weapons", 1166, 556, {}),
    ("house", 1326, 556, {"seed": 2, "w": 96}),
    ("house", 1452, 556, {"seed": 3, "w": 112}),
    ("pagoda", 800, 300, {}),
    ("academy", 1250, 318, {}),
    ("shrine", 182, 262, {}),
    ("torii", 182, 372, {}),
    ("bath", 1000, 996, {}),
    ("house", 300, 996, {"seed": 4, "w": 96}),
    ("house", 430, 996, {"seed": 5, "w": 112}),
    ("house", 600, 996, {"seed": 6, "w": 96}),
    ("store", 1180, 996, {"seed": 7}),
    ("house", 1330, 996, {"seed": 8, "w": 96}),
    ("gate", 800, 1240, {}),
    ("yatai", 628, 466, {"kind": "takoyaki"}),
    ("yatai", 972, 466, {"kind": "kingyo"}),
    ("yatai", 690, 330, {"kind": "yakisoba"}),
    ("yatai", 910, 330, {"kind": "omen"}),
    ("stall", 400, 694, {"seed": 1}),
    ("stall", 476, 694, {"seed": 2}),
    ("stall", 1060, 694, {"seed": 3}),
    ("stall", 1136, 694, {"seed": 4}),
]

# props: (kind, x, y, extra)
PROPS: List[Tuple[str, int, int, dict]] = []


def _p(kind, x, y, **kw):
    PROPS.append((kind, x, y, kw))


# plaza
_p("yagura", 800, 470)
for (x, y) in ((660, 384), (940, 384), (660, 536), (940, 536)):
    _p("sacred_lantern", x, y)
_p("big_lantern", 800, 404)
_p("taiko", 864, 548)
# lamp posts along the main street (south edge) and avenue
for x in (70, 210, 330, 560, 700, 900, 1000, 1210, 1290, 1530):
    _p("lamp_post", x, 652)
for y in (820, 940, 1110, 1190):
    _p("lamp_post", 750, y)
    _p("lamp_post", 850, y, flip=True)
for x in (240, 520, 1100, 1400):
    _p("lamp_post", x, 1076)
# sakura promenade along the canal
for x in (60, 180, 560, 660, 940, 1360, 1490):
    _p("sakura", x, 690)
for x in (300, 1300):
    _p("bench", x, 672)
_p("red_bench", 1000, 590)
_p("parasol", 1000, 584)
# ramen stools + barrels
for x in (250, 266, 314, 330):
    _p("stool", x, 572)
_p("taru", 224, 566)
_p("taru", 238, 570)
_p("menu_board", 360, 576)
# ryokan plants
_p("pot_flower", 420, 566, flower="fl_p")
_p("pot_flower", 520, 566, flower="fl_p")
_p("pot_pine", 386, 564)
_p("pot_flower", 1110, 566, flower="fl_r")
_p("crate", 1210, 568)
_p("crate", 1222, 566)
_p("taru", 1230, 572)
# shrine
_p("pine", 110, 200)
_p("pine", 270, 170)
_p("toro_deco", 150, 345)
_p("toro_deco", 214, 345)
_p("well", 110, 300)
_p("bush", 250, 222, flowers="f0a0b8")
_p("bush", 266, 232)
_p("bush", 236, 236)
_p("bamboo_fence", 96, 316, w=48)
_p("bamboo_fence", 224, 316, w=48)
# pagoda gardens
for (x, y) in ((640, 250), (700, 220), (900, 230), (960, 260), (620, 300), (980, 300)):
    _p("pine" if x % 3 == 0 else "round", x, y)
_p("maple", 560, 300)
_p("maple", 1040, 300)
# academy + training ground
_p("target", 1400, 372, id=1)
_p("target", 1470, 352, id=2)
_p("target", 1530, 404, id=3)
_p("dummy", 1380, 440)
_p("logs", 1520, 456)
_p("bench", 1440, 462)
_p("maple", 1120, 300)
_p("round", 1080, 200)
# canal-side & south district greenery
for (x, y) in ((70, 820), (110, 860), (60, 920), (120, 980), (80, 1050), (130, 1120)):
    _p("bamboo", x, y)
for (x, y) in ((220, 840), (520, 860), (700, 870), (900, 860), (1100, 850), (1450, 860), (1530, 940)):
    _p("round" if x % 2 else "maple", x, y)
for (x, y) in ((260, 1150), (420, 1160), (1150, 1160), (1350, 1150), (1500, 1100)):
    _p("sakura", x, y)
for (x, y) in ((600, 1130), (680, 1180), (940, 1180), (1020, 1120)):
    _p("bush", x, y, flowers=random.Random(x).choice(["f0a0b8", "f2d060", "b884d8", None]))
_p("rock", 640, 1160)
_p("rock", 990, 1150)
_p("pot_pine", 1060, 1014)
_p("pot_flower", 940, 1010, flower="fl_y")
_p("guard_post", 0, 0)
# fences
_p("fence", 1352, 312, w=96)
_p("fence", 1456, 312, w=96)
# flowers
for (x, y) in ((560, 640), (1040, 650), (180, 450), (1180, 470), (640, 1210), (960, 1210), (380, 1100)):
    _p("flowers", x, y)

# border forest (decorative, behind walls)
for x in range(-10, MAP_W + 40, 44):
    _p("round_dark", x, 70 + (x * 7) % 18)
    _p("round_dark", x + 20, 1290 - (x * 5) % 16)
for y in range(100, MAP_H, 46):
    _p("round_dark", 10 + (y * 3) % 12, y)
    _p("round_dark", MAP_W - 12 - (y * 5) % 12, y)

NPCS = [  # (id, sprite, x, y, facing, wander_radius)
    ("elder", "elder", 846, 330, "down", 0),
    ("chef", "chef", 336, 584, "down", 0),
    ("yui", "yui", 252, 592, "down", 24),
    ("mikan", "mikan", 470, 582, "down", 0),
    ("sensei", "sensei", 1440, 420, "left", 0),
    ("fuji", "fuji", 1166, 584, "down", 0),
    ("kenta", "kenta", 700, 500, "down", 40),
    ("aiko", "aiko", 900, 664, "down", 30),
    ("guard1", "guard", 748, 1204, "down", 0),
    ("guard2", "guard", 852, 1204, "down", 0),
    ("villager_m", "villager_m", 438, 716, "up", 20),
    ("villager_f", "villager_f", 520, 1030, "down", 40),
    ("monk", "monk", 214, 290, "down", 0),
    ("hikari", "hikari", 1192, 352, "down", 20),
]
KITTEN = (262, 214)
SCROLLS = [(100, 920), (1536, 250), (330, 668), (1010, 1180), (88, 330)]
PLAYER_START = (800, 620)

WALLS = [  # static collision rects (x, y, w, h)
    (0, 0, MAP_W, 92),           # north forest
    (0, 1248, MAP_W, 40),        # south forest
    (0, 0, 40, MAP_H),           # west
    (MAP_W - 40, 0, 40, MAP_H),  # east
]


def canal_walls():
    """Collision for the canal, leaving gaps for bridges."""
    xs = [0]
    for (x0, x1, _) in sorted(BRIDGES):
        xs += [x0, x1]
    xs.append(MAP_W)
    rects = []
    for i in range(0, len(xs), 2):
        a, b = xs[i], xs[i + 1]
        if b > a:
            rects.append((a, CANAL_Y0 + 2, b - a, CANAL_Y1 - CANAL_Y0 - 2))
    return rects


# ------------------------------------------------------------------ ground painter
def _noise(h, w, seed, scale=8):
    r = np.random.RandomState(seed)
    small = r.rand(h // scale + 2, w // scale + 2)
    big = np.array(Image.fromarray((small * 255).astype(np.uint8)).resize((w + scale * 2, h + scale * 2), Image.BICUBIC))
    return big[scale:scale + h, scale:scale + w].astype(np.float32) / 255.0


def paint_ground() -> np.ndarray:
    H, W = MAP_H, MAP_W
    g = np.zeros((H, W, 4), np.uint8)
    g[:, :, 3] = 255
    rnd = random.Random(42)
    # --- grass
    n1 = _noise(H, W, 1, 24)
    n2 = _noise(H, W, 2, 6)
    grass = [C("3c6438"), C("4a7642"), C("5a884c"), C("6c9a56")]
    v = n1 * 0.6 + n2 * 0.4
    idx = np.clip((v * 4.2 - 0.6).astype(int), 0, 3)
    for i, c in enumerate(grass):
        g[idx == i] = c
    # blades & tiny flowers
    for _ in range(26000):
        x, y = rnd.randrange(W), rnd.randrange(H - 2)
        c = grass[3] if rnd.random() < 0.5 else grass[0]
        g[y, x] = c
        g[y + 1, x] = grass[1] if c == grass[3] else grass[0]
    for _ in range(1400):
        x, y = rnd.randrange(W), rnd.randrange(H)
        g[y, x] = rnd.choice([C("f4f0e8"), C("f2d060"), C("f0a0b8"), C("b884d8")])

    def rect_mask(x, y, w, h):
        m = np.zeros((H, W), bool)
        m[max(0, y):min(H, y + h), max(0, x):min(W, x + w)] = True
        return m

    # --- dirt: training ground + shrine yard (gravel)
    def dirt(x, y, w, h, pal, seed):
        n = _noise(H, W, seed, 5)
        m = rect_mask(x, y, w, h)
        # ragged edges
        e = _noise(H, W, seed + 9, 3)
        grow = rect_mask(x - 4, y - 4, w + 8, h + 8) & (e > 0.55)
        m |= grow
        vv = np.clip((n * 3.2).astype(int), 0, 2)
        for i in range(3):
            g[m & (vv == i)] = pal[i]
        for _ in range(w * h // 60):
            px, py = rnd.randrange(x, x + w), rnd.randrange(y, y + h)
            g[py, px] = pal[3]
            if py + 1 < H:
                g[py + 1, px] = pal[0]
        return m

    dirt(*TRAINING, [C("7a5c40"), C("8e6c4c"), C("a07e5a"), C("c2a07a")], 11)
    dirt(*SHRINE_GROUND, [C("8a8478"), C("a29c8e"), C("b6b0a2"), C("d4cebe")], 12)
    dirt(*SOUTH_GARDEN, [C("8a8478"), C("a29c8e"), C("b6b0a2"), C("d4cebe")], 13)

    # --- cobblestone streets
    cob = [C("5c627e"), C("6e7592"), C("8088a4"), C("949bb6")]
    mortar = C("454a62")
    hi = C("aab0c8")

    def cobble(x, y, w, h, seed):
        r = random.Random(seed)
        g[y:y + h, x:x + w] = mortar
        yy = y
        row = 0
        while yy < y + h:
            sh = r.choice([6, 7, 7, 8])
            xx = x - r.randrange(0, 10)
            while xx < x + w:
                sw = r.choice([8, 9, 10, 11, 12, 13])
                c = cob[r.choice([1, 1, 2, 2, 2, 3, 0])]
                x0, x1 = max(x, xx + 1), min(x + w, xx + sw)
                y0, y1 = yy + 1, min(y + h, yy + sh)
                if x1 > x0 and y1 > y0:
                    g[y0:y1, x0:x1] = c
                    # rounded corners
                    for (cx, cy) in ((x0, y0), (x1 - 1, y0), (x0, y1 - 1), (x1 - 1, y1 - 1)):
                        if xx + 1 <= cx < xx + sw and cx in (xx + 1, xx + sw - 1):
                            g[cy, cx] = mortar
                    # highlight + shadow
                    g[y0, x0 + 1:x1 - 1] = mix(c, hi, 0.5)
                    if y1 - 1 > y0:
                        g[y1 - 1, x0 + 1:x1 - 1] = mix(c, mortar, 0.45)
                    if r.random() < 0.25:
                        g[y0 + (y1 - y0) // 2, x0 + (x1 - x0) // 2] = mix(c, mortar, 0.3)
                xx += sw
            yy += sh
            row += 1
        # edge curb
        g[y:y + 1, x:x + w] = mix(mortar, C("000000"), 0.15)

    for i, (x, y, w, h) in enumerate(STREETS):
        cobble(x, y, w, h, 100 + i)

    # --- plaza flagstones
    def flags(x, y, w, h, seed):
        r = random.Random(seed)
        base = [C("6e6c78"), C("7a7884"), C("85838e"), C("8f8c96"), C("7c7480")]
        g[y:y + h, x:x + w] = C("4a4856")
        for j, yy in enumerate(range(y, y + h, 16)):
            off = r.randrange(0, 18)
            xx = x - off
            while xx < x + w:
                sw = r.choice([14, 18, 20, 22, 26])
                c = base[r.randrange(5)]
                x0, x1 = max(x, xx + 1), min(x + w, xx + sw)
                xx += sw
                y0, y1 = yy + 1, min(y + h, yy + 16)
                if x1 <= x0 or y1 <= y0:
                    continue
                g[y0:y1, x0:x1] = c
                g[y0, x0:x1] = mix(c, C("c8c4cc"), 0.3)
                g[y1 - 1, x0:x1] = mix(c, C("3a3844"), 0.35)
                for _ in range((x1 - x0) * (y1 - y0) // 30):
                    g[r.randrange(y0, y1), r.randrange(x0, x1)] = mix(c, C("3a3844"), 0.18)
                if r.random() < 0.3:  # crack
                    cx, cy = r.randrange(x0, x1), r.randrange(y0, y1)
                    for k in range(r.randrange(3, 7)):
                        if y0 <= cy < y1 and x0 <= cx < x1:
                            g[cy, cx] = mix(c, C("40425a"), 0.5)
                        cx += r.choice([-1, 0, 1])
                        cy += 1
        # decorative ring around the yagura
        cx, cy = 800, 450
        yy, xx = np.mgrid[0:H, 0:W]
        d = np.sqrt(((xx - cx) / 96.0) ** 2 + ((yy - cy) / 62.0) ** 2)
        ring = (d > 0.96) & (d < 1.04) & rect_mask(x, y, w, h)
        g[ring] = C("c8b07a")
        ring2 = (d > 1.04) & (d < 1.08) & rect_mask(x, y, w, h)
        g[ring2] = C("6a5a3a")

    flags(*PLAZA, 7)

    # --- shrine path: stepping stones on gravel
    x, y, w, h = SHRINE_PATH
    gp = [C("8a8478"), C("a29c8e"), C("b6b0a2"), C("d4cebe")]
    n = _noise(H, W, 31, 4)
    m = rect_mask(x, y, w, h)
    vv = np.clip((n * 3.2).astype(int), 0, 2)
    for i in range(3):
        g[m & (vv == i)] = gp[i]
    for yy in range(y + 4, y + h - 8, 14):
        sx = x + 8 + (yy // 14 % 2) * 6
        st = Canvas(24, 10)
        st.ellipse(0, 0, 24, 10, C("8e8e9c"), outline=C("4a4a56"))
        st.hline(4, 18, 1, C("b2b2be"))
        st.hline(5, 17, 8, C("6a6a78"))
        a = st.array()
        mm = a[:, :, 3] > 0
        reg = g[yy:yy + 10, sx:sx + 24]
        reg[mm] = a[mm]

    # --- canal
    water = [C("1f3c62"), C("27507e"), C("2f6092"), C("4a80b4"), C("8cc0e4")]
    y0, y1 = CANAL_Y0, CANAL_Y1
    g[y0:y1, :] = water[1]
    nn = _noise(H, W, 41, 10)
    sub = nn[y0:y1, :]
    g[y0:y1][sub > 0.6] = water[2]
    g[y0:y1][sub < 0.3] = water[0]
    for _ in range(900):
        x = rnd.randrange(W - 6)
        y = rnd.randrange(y0 + 10, y1 - 4)
        L = rnd.randrange(2, 6)
        g[y, x:x + L] = water[3]
        if rnd.random() < 0.25:
            g[y, x + 1] = water[4]
    # shadow under the north wall
    for k in range(6):
        g[y0 + 8 + k, :] = mix(C(*[0]) if False else water[0], water[1], k / 6)
    # north embankment wall face (visible), stone blocks
    st = [C("54545f"), C("6a6a76"), C("80808c"), C("a2a2ae")]
    g[y0 - 4:y0, :] = st[3]
    g[y0 - 4, :] = C("c4c4cc")
    g[y0 - 1, :] = st[1]
    for row in range(2):
        yy = y0 + row * 4
        g[yy:yy + 4, :] = st[1 + (row == 0)]
        g[yy + 3, :] = st[0]
        off = row * 5
        for xx in range(off, W, 10):
            g[yy:yy + 4, xx] = st[0]
            if xx + 1 < W:
                g[yy, xx + 1:xx + 9] = st[2 + (row == 0)] if True else st[2]
    # south curb
    g[y1:y1 + 4, :] = st[2]
    g[y1, :] = st[3]
    g[y1 + 3, :] = st[0]
    for xx in range(0, W, 12):
        g[y1:y1 + 4, xx] = st[0]

    # --- bridges (wooden decks)
    for (bx0, bx1, kind) in BRIDGES:
        top, bot = y0 - 6, y1 + 6
        deck = [C("5a3b24"), C("7a5232"), C("94683e"), C("b2834f")]
        g[top:bot, bx0:bx1] = deck[1]
        for yy in range(top, bot, 4):
            g[yy, bx0:bx1] = deck[0]
            g[yy + 1, bx0:bx1] = deck[3]
            for xx in range(bx0 + rnd.randrange(3), bx1, 9):
                g[yy + 2, xx] = deck[0]
        g[top:bot, bx0] = C("2a1d1c")
        g[top:bot, bx1 - 1] = C("2a1d1c")
        # shadow on water each side
        g[y0:y1, max(0, bx0 - 3):bx0] = water[0]
        g[y0:y1, bx1:min(W, bx1 + 3)] = water[0]

    # --- soft grass overlap on street borders
    for (x, y, w, h) in STREETS + [PLAZA]:
        for _ in range((w + h) // 2):
            side = rnd.randrange(4)
            if side == 0:
                px, py = rnd.randrange(x, x + w), y + rnd.randrange(0, 2)
            elif side == 1:
                px, py = rnd.randrange(x, x + w), y + h - 1 - rnd.randrange(0, 2)
            elif side == 2:
                px, py = x + rnd.randrange(0, 2), rnd.randrange(y, y + h)
            else:
                px, py = x + w - 1 - rnd.randrange(0, 2), rnd.randrange(y, y + h)
            if 0 <= px < W and 0 <= py < H and not (CANAL_Y0 - 6 <= py <= CANAL_Y1 + 6):
                g[py, px] = grass[rnd.randrange(1, 4)]

    # --- fallen petals around sakura
    for (kind, x, y, kw) in PROPS:
        if kind == "sakura":
            for _ in range(70):
                a = rnd.uniform(0, math.tau)
                rr = rnd.uniform(0, 38)
                px, py = int(x + math.cos(a) * rr), int(y + 4 + math.sin(a) * rr * 0.5)
                if 0 <= px < W and 0 <= py < H and not (CANAL_Y0 - 4 <= py <= CANAL_Y1 + 4):
                    g[py, px] = rnd.choice([C("f4a9c2"), C("ffd8e6"), C("e07ea0")])
    return g


def apply_shadows(g: np.ndarray, items: List[Tuple[int, int, int, int]]):
    """Darken ellipses (x_center, y, w, h) under objects."""
    H, W = g.shape[:2]
    for (cx, cy, w, h) in items:
        x0, x1 = max(0, cx - w // 2), min(W, cx + w // 2)
        y0, y1 = max(0, cy - h // 2), min(H, cy + h // 2)
        if x1 <= x0 or y1 <= y0:
            continue
        yy, xx = np.mgrid[y0:y1, x0:x1]
        d = ((xx - cx) / (w / 2)) ** 2 + ((yy - cy) / (h / 2)) ** 2
        m = d <= 1
        reg = g[y0:y1, x0:x1].astype(np.float32)
        f = np.where(m, 0.72, 1.0)[..., None]
        reg[:, :, :3] = reg[:, :, :3] * f
        g[y0:y1, x0:x1] = reg.astype(np.uint8)


# ------------------------------------------------------------------ export
def save(cv_or_img, *path):
    p = os.path.join(ASSETS, *path)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    im = cv_or_img.img if hasattr(cv_or_img, "img") else cv_or_img
    im.save(p)
    return "res://assets/" + "/".join(path)


def building_canvas(kind, params):
    if kind == "house":
        return env.house(params.get("seed", 0), params.get("w", 96))
    if kind == "store":
        return env.warehouse(params.get("seed", 0))
    if kind == "stall":
        return env.market_stall(params.get("seed", 0))
    if kind == "yatai":
        return env.yatai(params.get("kind", "takoyaki"))
    return env.ALL_BUILDINGS[kind]()


PROP_DEFS: Dict[str, dict] = {}


def export_all(preview=True):
    if os.path.isdir(ASSETS):
        for sub in ("ground", "buildings", "props", "chars", "fx"):
            shutil.rmtree(os.path.join(ASSETS, sub), ignore_errors=True)
    level = {"map": [MAP_W, MAP_H], "chunk": CHUNK, "buildings": [], "props": [], "npcs": [], "walls": WALLS + canal_walls(),
             "scrolls": SCROLLS, "kitten": KITTEN, "player": PLAYER_START, "bridges": BRIDGES, "canal": [CANAL_Y0, CANAL_Y1],
             "plaza": PLAZA, "training": TRAINING}
    shadows = []
    # buildings
    bcache = {}
    for i, (kind, x, y, params) in enumerate(BUILDINGS):
        b = building_canvas(kind, params)
        name = b.name if kind not in ("house", "store", "stall") else f"{kind}{params.get('seed', 0)}"
        decor = []
        if kind == "ramen":
            decor.append({"tex": "res://assets/props/ramen_bowl_sign.png", "x": -36, "y": -b.cv.h - 16})
        if name not in bcache:
            bcache[name] = save(b.cv, "buildings", f"{name}.png")
        w, h = b.cv.w, b.cv.h
        solid = [x - w // 2 + 4, y - b.depth, w - 8, b.depth]
        if kind == "torii":
            solid = None
            level["walls"].append((x - 28, y - 6, 8, 6))
            level["walls"].append((x + 20, y - 6, 8, 6))
        if kind == "gate":
            solid = None
            level["walls"].append((x - 54, y - 8, 14, 8))
            level["walls"].append((x + 42, y - 8, 14, 8))
            level["walls"].append((x - 40, y - 2, 80, 2))  # closed gate
        level["buildings"].append({"id": f"{kind}_{i}", "kind": kind, "tex": bcache[name], "x": x, "y": y, "w": w, "h": h,
                                   "solid": solid, "lights": b.lights, "door": b.door, "decor": decor})
        if kind not in ("torii", "gate", "stall", "yatai"):
            shadows.append((x, y + 2, w - 4, 10))
    # props
    tex = {}

    def ptex(key, maker):
        if key not in tex:
            tex[key] = save(maker(), "props", f"{key}.png")
        return tex[key]

    bl = lambda n: Image.open(os.path.join(BLENDER_OUT, n + ".png"))  # noqa: E731
    for i, (kind, x, y, kw) in enumerate(PROPS):
        d = {"id": f"{kind}_{i}", "kind": kind, "x": x, "y": y}
        d.update({k: v for k, v in kw.items() if k not in ("flower", "flowers")})
        seed = i
        if kind == "sakura":
            key = f"sakura{seed % 3}"
            d["tex"] = ptex(key, lambda s=seed: props.tree_sakura(s % 3))
            d["solid"] = [x - 5, y - 6, 10, 6]
            shadows.append((x, y, 64, 18))
        elif kind == "pine":
            key = f"pine{seed % 2}"
            d["tex"] = ptex(key, lambda s=seed: props.tree_pine(s % 2))
            d["solid"] = [x - 5, y - 6, 10, 6]
            shadows.append((x, y, 56, 16))
        elif kind == "maple":
            d["tex"] = ptex(f"maple{seed % 2}", lambda s=seed: props.tree_maple(s % 2))
            d["solid"] = [x - 5, y - 6, 10, 6]
            shadows.append((x, y, 48, 14))
        elif kind in ("round", "round_dark"):
            dark = kind == "round_dark"
            d["tex"] = ptex(f"{kind}{seed % 4}", lambda s=seed, dk=dark: props.tree_round(s % 4 + (10 if dk else 0), dark=dk))
            d["solid"] = None if dark else [x - 5, y - 6, 10, 6]
            if not dark:
                shadows.append((x, y, 50, 14))
        elif kind == "bamboo":
            d["tex"] = ptex(f"bamboo{seed % 3}", lambda s=seed: props.bamboo(s % 3))
            d["solid"] = [x - 14, y - 6, 28, 6]
            shadows.append((x, y, 34, 10))
        elif kind == "bush":
            fl = kw.get("flowers")
            d["tex"] = ptex(f"bush{seed % 3}_{fl}", lambda s=seed, f=fl: props.bush(s % 3, flowers=f))
            d["solid"] = [x - 9, y - 6, 18, 6]
        elif kind == "rock":
            d["tex"] = ptex("rock", lambda: props.rock(1))
            d["solid"] = [x - 8, y - 6, 16, 6]
        elif kind == "bench":
            d["tex"] = ptex("bench", props.bench)
            d["solid"] = [x - 14, y - 6, 28, 6]
        elif kind == "red_bench":
            d["tex"] = ptex("red_bench", props.red_bench)
            d["solid"] = [x - 17, y - 6, 34, 6]
        elif kind == "parasol":
            d["tex"] = ptex("parasol", props.parasol)
            d["solid"] = None
            d["z_above"] = True
        elif kind == "stool":
            d["tex"] = ptex("stool", lambda: _stool())
            d["solid"] = [x - 4, y - 4, 8, 4]
        elif kind == "taru":
            d["tex"] = ptex("taru", lambda: bl("taru"))
            d["solid"] = [x - 8, y - 6, 16, 6]
        elif kind == "taiko":
            d["tex"] = ptex("taiko", lambda: bl("taiko"))
            d["solid"] = [x - 14, y - 8, 28, 8]
        elif kind == "menu_board":
            d["tex"] = ptex("menu_board", props.menu_board)
            d["solid"] = [x - 7, y - 4, 14, 4]
        elif kind == "pot_flower":
            fl = kw.get("flower", "fl_p")
            d["tex"] = ptex(f"pot_{fl}", lambda f=fl: _pot("flower", f))
            d["solid"] = [x - 6, y - 5, 12, 5]
        elif kind == "pot_pine":
            d["tex"] = ptex("pot_pine", lambda: _pot("pine", "fl_p"))
            d["solid"] = [x - 6, y - 5, 12, 5]
        elif kind == "crate":
            d["tex"] = ptex("crate", props.crate)
            d["solid"] = [x - 7, y - 6, 14, 6]
        elif kind == "well":
            d["tex"] = ptex("well", props.well)
            d["solid"] = [x - 14, y - 10, 28, 10]
        elif kind == "bamboo_fence":
            w = kw.get("w", 48)
            d["tex"] = ptex(f"bamboo_fence{w}", lambda ww=w: props.bamboo_fence(ww))
            d["solid"] = [x - w // 2, y - 6, w, 6]
        elif kind == "fence":
            w = kw.get("w", 48)
            d["tex"] = ptex(f"fence{w}", lambda ww=w: props.fence_h(ww))
            d["solid"] = [x, y - 6, w, 6]
            d["left_anchor"] = True
        elif kind == "flowers":
            d["tex"] = ptex(f"flowers{seed % 3}", lambda s=seed: props.flower_patch(s % 3))
            d["solid"] = None
            d["flat"] = True
        elif kind == "lamp_post":
            d["tex"] = ptex("lamp_post", lambda: bl("lamp_post"))
            d["solid"] = [x - 3, y - 4, 6, 4]
        elif kind == "toro_deco":
            d["tex"] = ptex("toro_on", lambda: bl("toro_on"))
            d["solid"] = [x - 8, y - 6, 16, 6]
        elif kind == "sacred_lantern":
            ptex("toro_off", lambda: bl("toro_off"))
            d["tex"] = ptex("toro_on", lambda: bl("toro_on"))
            d["tex_off"] = tex["toro_off"]
            d["solid"] = [x - 9, y - 6, 18, 6]
            shadows.append((x, y, 26, 8))
        elif kind == "big_lantern":
            ptex("big_lantern_off", lambda: bl("big_lantern_off"))
            d["tex"] = ptex("big_lantern_on", lambda: bl("big_lantern_on"))
            d["tex_off"] = tex["big_lantern_off"]
            d["solid"] = None
        elif kind == "yagura":
            d["tex"] = ptex("yagura", props.yagura)
            d["solid"] = [x - 46, y - 12, 92, 12]
            shadows.append((x, y, 100, 16))
        elif kind == "target":
            ptex("target_hit", lambda: props.target(True))
            d["tex"] = ptex("target", lambda: props.target(False))
            d["tex_hit"] = tex["target_hit"]
            d["solid"] = [x - 5, y - 5, 10, 5]
        elif kind == "dummy":
            d["tex"] = ptex("dummy", props.dummy)
            d["solid"] = [x - 5, y - 5, 10, 5]
        elif kind == "logs":
            d["tex"] = ptex("logs", props.logs)
            d["solid"] = [x - 18, y - 8, 36, 8]
        elif kind == "guard_post":
            continue
        else:
            raise ValueError(kind)
        level["props"].append(d)
    # bridge railings
    for (bx0, bx1, k) in BRIDGES:
        rail = ptex("bridge_rail", lambda: props.bridge_rail(CANAL_Y1 - CANAL_Y0 + 16))
        for rx in (bx0 - 2, bx1 - 6):
            level["props"].append({"id": f"rail_{k}_{rx}", "kind": "rail", "x": rx + 4, "y": CANAL_Y1 + 8, "tex": rail,
                                   "solid": [rx, CANAL_Y0 - 8, 8, CANAL_Y1 - CANAL_Y0 + 16]})
    # characters
    for key, lk in characters.CAST.items():
        save(characters.make_sheet(lk), "chars", f"{key}.png")
    save(characters.make_cat_sheet(), "chars", "mikan.png")
    save(characters.make_kitten_sheet(), "chars", "mochi.png")
    for (nid, spr, x, y, facing, wander) in NPCS:
        level["npcs"].append({"id": nid, "sprite": f"res://assets/chars/{spr}.png", "x": x, "y": y, "facing": facing, "wander": wander})
    # fx & misc
    fxs = {
        "shadow": props.shadow(16, 6), "shadow_big": props.shadow(22, 7), "shuriken": props.shuriken_proj(), "leaf": props.leaf(),
        "petal": props.petal(), "spark": props.spark(), "sky_lantern": props.sky_lantern(), "glow": props.glow(64),
        "glow_small": props.glow(24), "light": props.light_tex(256), "marker_quest": props.marker("!"),
        "marker_hint": props.marker("?"), "marker_talk": props.marker("..."),
    }
    for k, v in fxs.items():
        save(v, "fx", f"{k}.png")
    sm = props.smoke_frames()
    strip = Canvas(32 * len(sm), 32)
    for i, f in enumerate(sm):
        strip.blit(f, i * 32, 0)
    save(strip, "fx", "smoke.png")
    fb = props.fireball_frames()
    strip = Canvas(20 * len(fb), 20)
    for i, f in enumerate(fb):
        strip.blit(f, i * 20, 0)
    save(strip, "fx", "fireball.png")
    for k in ("small_lantern_rd", "small_lantern_au", "small_lantern_wh"):
        cv = Canvas(8, 12)
        c = k.split("_")[-1]
        env.paper_lantern(cv, 0, 0, 8, 12, {"rd": "rd", "au": "au", "wh": "pp"}[c] if c != "wh" else "rd", True)
        if c == "au":
            cv.recolor({env.P["rd_l"]: env.P["au_l"], env.P["rd_h"]: env.P["au_h"], env.P["rd_m"]: env.P["au_m"]})
        if c == "wh":
            cv.recolor({env.P["rd_l"]: env.P["pp_l"], env.P["rd_h"]: env.P["pp_h"], env.P["rd_m"]: env.P["pp_m"]})
        save(cv, "fx", f"{k}.png")
    # icons from blender
    for k in ("icon_ramen", "icon_shuriken", "icon_scroll", "icon_kunai", "ramen_bowl_sign"):
        save(bl(k), "icons" if k.startswith("icon") else "props", f"{k}.png")
    # kitten hint etc
    # ground
    g = paint_ground()
    apply_shadows(g, shadows)
    os.makedirs(os.path.join(ASSETS, "ground"), exist_ok=True)
    chunks = []
    for cy in range(0, MAP_H, CHUNK):
        for cx in range(0, MAP_W, CHUNK):
            sub = g[cy:cy + CHUNK, cx:cx + CHUNK]
            Image.fromarray(sub, "RGBA").save(os.path.join(ASSETS, "ground", f"g_{cx // CHUNK}_{cy // CHUNK}.png"))
            chunks.append({"tex": f"res://assets/ground/g_{cx // CHUNK}_{cy // CHUNK}.png", "x": cx, "y": cy})
    level["ground"] = chunks
    # water overlay mask (for the shader)
    os.makedirs(os.path.join(GAME, "data"), exist_ok=True)
    with open(os.path.join(GAME, "data", "level.json"), "w") as f:
        json.dump(level, f, indent=1)
    if preview:
        make_preview(g, level)
    return level


def _stool():
    cv = Canvas(8, 9)
    env.stool(cv, 0, 0)
    return cv


def _pot(kind, flower):
    cv = Canvas(12, 28)
    env.potted_plant(cv, 1, 27, kind, flower)
    return cv


def make_preview(g, level, night=True):
    """Compose the whole map (ground + y-sorted sprites) and fake the night lighting."""
    base = Image.fromarray(g, "RGBA")
    items = []
    for b in level["buildings"]:
        im = Image.open(os.path.join(GAME, b["tex"].replace("res://", "")))
        items.append((b["y"], im, b["x"] - b["w"] // 2, b["y"] - b["h"]))
        for dc in b.get("decor", []):
            dim = Image.open(os.path.join(GAME, dc["tex"].replace("res://", "")))
            items.append((b["y"] + 0.5, dim, b["x"] + dc["x"], b["y"] + dc["y"]))
    for p in level["props"]:
        im = Image.open(os.path.join(GAME, p["tex"].replace("res://", "")))
        if p.get("left_anchor"):
            x0 = p["x"]
        else:
            x0 = p["x"] - im.width // 2
        items.append((p["y"] if not p.get("flat") else -1, im, x0, p["y"] - im.height))
    for n in level["npcs"]:
        im = Image.open(os.path.join(GAME, n["sprite"].replace("res://", ""))).crop((24, 0, 48, 48))
        items.append((n["y"], im, n["x"] - 12, n["y"] - 45))
    ren = Image.open(os.path.join(ASSETS, "chars", "ren.png")).crop((24, 0, 48, 48))
    px, py = level["player"]
    items.append((py, ren, px - 12, py - 45))
    items.sort(key=lambda t: t[0])
    for (_, im, x, y) in items:
        base.alpha_composite(im, (int(x), int(y)))
    base.save(os.path.join(HERE, "_preview", "map_day.png"))
    if night:
        a = np.array(base).astype(np.float32) / 255.0
        amb = np.array([0.36, 0.42, 0.70])
        light = np.zeros(a.shape[:2] + (3,), np.float32)
        H, W = a.shape[:2]
        yy, xx = np.mgrid[0:H, 0:W]
        pts = []
        for b in level["buildings"]:
            for (lx, ly, kind) in b["lights"]:
                pts.append((b["x"] - b["w"] // 2 + lx, b["y"] - b["h"] + ly, kind))
        for p in level["props"]:
            if p["kind"] in ("lamp_post",):
                pts.append((p["x"] + 6, p["y"] - 30, "lantern"))
            if p["kind"] in ("toro_deco", "sacred_lantern"):
                pts.append((p["x"], p["y"] - 26, "lantern"))
        for (lx, ly, kind) in pts:
            rad, en, colr = {"window": (46, 0.7, (1.0, 0.78, 0.45)), "door": (62, 0.85, (1.0, 0.75, 0.42)),
                             "lantern": (72, 1.0, (1.0, 0.62, 0.32)), "sign": (34, 0.5, (1.0, 0.85, 0.6))}[kind]
            x0, x1 = max(0, int(lx - rad)), min(W, int(lx + rad))
            y0, y1 = max(0, int(ly - rad)), min(H, int(ly + rad))
            d = np.sqrt((xx[y0:y1, x0:x1] - lx) ** 2 + (yy[y0:y1, x0:x1] - ly) ** 2) / rad
            v = np.clip(1 - d, 0, 1) ** 1.35
            v = np.round(v * 7) / 7
            light[y0:y1, x0:x1] += v[..., None] * en * np.array(colr)
        out = a[:, :, :3] * (amb + light)
        out = np.clip(out, 0, 1)
        Image.fromarray((out * 255).astype(np.uint8)).save(os.path.join(HERE, "_preview", "map_night.png"))


if __name__ == "__main__":
    export_all()
    print("exported")
