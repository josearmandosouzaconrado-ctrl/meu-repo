"""Overworld location icons (villages, landmarks, piers), the mini Ren sprite and
the illustrated world map image ("Mapa Global")."""
from __future__ import annotations

import math
import os
import random

import numpy as np
from PIL import Image, ImageDraw

from pixel import C, Canvas, text_mask, tint_mask, font
import overworld as ow

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
GAME = os.path.join(ROOT, "game")
OL = C("1d1418")


def _outline(cv: Canvas, col=OL) -> Canvas:
    cv.outline(col)
    return cv


def mini_house(cv: Canvas, x, y, w=12, roof=("2a3246", "3a4560", "56627e"), wall="ebe2cc", door="5a3b24", lit=True):
    rd, rm, rl = (C(h) for h in roof)
    cv.rect(x + 1, y + 4, w - 2, 5, C(wall))
    cv.vline(x + 1, y + 4, y + 8, C("b3a68e"))
    cv.rect(x + w // 2 - 1, y + 6, 2, 3, C(door) if not lit else C("f6cf78"))
    cv.poly([(x, y + 4), (x + 2, y + 1), (x + w - 3, y + 1), (x + w - 1, y + 4)], rm)
    cv.hline(x + 2, x + w - 3, y + 1, rl)
    cv.hline(x, x + w - 1, y + 4, rd)
    cv.rect(x + 2, y, w - 4, 1, rd)


def icon_home():
    cv = Canvas(44, 40)
    # pagoda (3 tiers)
    px = 18
    for i, (yy, ww) in enumerate(((2, 8), (9, 12), (17, 16))):
        cv.poly([(px + 4 - ww // 2 - 1, yy + 4), (px + 4 - ww // 2 + 1, yy), (px + 4 + ww // 2 - 1, yy), (px + 4 + ww // 2 + 1, yy + 4)], C("3a4560"))
        cv.hline(px + 4 - ww // 2 + 1, px + 4 + ww // 2 - 1, yy, C("56627e"))
        cv.rect(px + 4 - ww // 2 + 2, yy + 4, ww - 4, 3, C("b8322a"))
        cv.px(px + 4, yy + 5, C("f6cf78"))
    cv.rect(px + 3, 0, 2, 3, C("cf9a2e"))
    mini_house(cv, 2, 22, 13)
    mini_house(cv, 29, 22, 13, roof=("82201e", "b8322a", "da5038"))
    mini_house(cv, 12, 29, 12)
    for (lx, ly) in ((8, 20), (35, 20), (24, 28)):
        cv.ellipse(lx, ly, 3, 4, C("e8603e"))
        cv.px(lx + 1, ly + 1, C("ffe0a0"))
    return _outline(cv)


def icon_oasis():
    cv = Canvas(44, 34)
    cv.ellipse(10, 22, 24, 10, C("3a88c4"))
    cv.ellipse(12, 23, 18, 6, C("6cb8e6"))
    for (tx, col) in ((4, "d8442f"), (16, "f2c85a"), (30, "4f78b0")):
        cv.poly([(tx, 20), (tx + 6, 10), (tx + 12, 20)], C(col))
        cv.line(tx + 6, 10, tx + 6, 20, C("fdf3d6"))
        cv.rect(tx + 5, 16, 3, 4, C("3a2618"))
    for (px0, py0) in ((2, 6), (36, 4)):
        cv.vline(px0 + 3, py0 + 4, py0 + 16, C("8a6a40"))
        for dx, dy in ((-4, 1), (4, 1), (-3, -2), (3, -2)):
            cv.line(px0 + 3, py0 + 4, px0 + 3 + dx, py0 + 4 + dy, C("3f9a4a"))
    return _outline(cv)


def icon_monastery():
    cv = Canvas(40, 40)
    cv.poly([(2, 39), (8, 22), (20, 16), (32, 22), (38, 39)], C("8e867a"))
    cv.poly([(8, 22), (20, 16), (32, 22), (26, 24), (14, 24)], C("dce6f0"))
    for i, (yy, ww) in enumerate(((4, 10), (11, 14))):
        cv.poly([(20 - ww // 2 - 2, yy + 4), (20 - ww // 2, yy), (20 + ww // 2, yy), (20 + ww // 2 + 2, yy + 4)], C("eef3f8"))
        cv.hline(20 - ww // 2, 20 + ww // 2, yy + 4, C("a9bbd0"))
        cv.rect(20 - ww // 2 + 1, yy + 5, ww - 2, 3, C("8a3b2c"))
    cv.rect(17, 19, 6, 4, C("f6cf78"))
    cv.rect(19, 0, 2, 4, C("cf9a2e"))
    for y in range(26, 38, 3):
        cv.hline(18, 22, y, C("b4ac9e"))
    return _outline(cv)


def icon_mills():
    cv = Canvas(44, 34)
    cv.rect(0, 26, 44, 6, C("4aa0d8"))
    cv.hline(0, 43, 26, C("9cd0f0"))
    mini_house(cv, 2, 14, 14, roof=("6a4528", "8f633b", "b2834f"))
    mini_house(cv, 26, 12, 14)
    cx, cy = 20, 22
    cv.ellipse(cx - 6, cy - 6, 13, 13, C("7a5232"))
    cv.ellipse(cx - 4, cy - 4, 9, 9, (0, 0, 0, 0))
    for k in range(8):
        a = k * math.pi / 4
        cv.line(cx, cy, int(cx + math.cos(a) * 6), int(cy + math.sin(a) * 6), C("9c7048"))
    cv.ellipse(cx - 1, cy - 1, 3, 3, C("3a2618"))
    return _outline(cv)


def icon_forge():
    cv = Canvas(40, 36)
    cv.rect(26, 4, 6, 18, C("6a6a78"))
    cv.hline(26, 31, 4, C("9a9aa6"))
    for (sx, sy, r) in ((28, 0, 3), (31, 0, 2)):
        cv.ellipse(sx - r, sy - r + 1, r * 2, r * 2, C("b8b6c8"))
    mini_house(cv, 2, 18, 14, roof=("2e2624", "463c3a", "5a4e4a"), wall="a2a2ae")
    mini_house(cv, 18, 20, 18, roof=("2e2624", "463c3a", "5a4e4a"), wall="a2a2ae")
    cv.rect(22, 27, 6, 3, C("e85a28"))
    cv.px(24, 27, C("ffd27a"))
    return _outline(cv)


def icon_lighthouse():
    cv = Canvas(36, 44)
    for i, y in enumerate(range(10, 36, 4)):
        cv.rect(14, y, 8, 4, C("f4f0e8") if i % 2 == 0 else C("d8442f"))
    cv.rect(13, 6, 10, 4, C("3a2618"))
    cv.rect(15, 3, 6, 4, C("ffe08a"))
    cv.px(17, 4, C("ffffff"))
    cv.poly([(12, 3), (18, 0), (24, 3)], C("b8322a"))
    mini_house(cv, 0, 30, 12)
    mini_house(cv, 24, 31, 12, roof=("82201e", "b8322a", "da5038"))
    return _outline(cv)


def icon_bamboo():
    cv = Canvas(40, 40)
    for x in (2, 8, 30, 36):
        cv.rect(x, 2, 2, 38, C("6aa84a"))
        cv.vline(x, 2, 39, C("8cc860"))
        for y in range(6, 38, 6):
            cv.hline(x, x + 1, y, C("3e7030"))
    cv.rect(12, 18, 16, 3, C("7a5232"))
    for x in (13, 26):
        cv.vline(x, 21, 38, C("5a3b24"))
    mini_house(cv, 12, 8, 16, roof=("4f8a38", "62a044", "8cc860"), wall="d0a46a")
    return _outline(cv)


def icon_stilts():
    cv = Canvas(44, 32)
    cv.ellipse(0, 20, 44, 12, C("4f6a5a"))
    cv.ellipse(4, 22, 36, 7, C("6a8a78"))
    for hx in (4, 24):
        for sx in (hx + 2, hx + 12):
            cv.vline(sx, 16, 27, C("5a3b24"))
        cv.poly([(hx, 10), (hx + 7, 4), (hx + 14, 10)], C("c2a04a"))
        cv.rect(hx + 2, 10, 10, 6, C("9c7048"))
        cv.rect(hx + 6, 12, 2, 3, C("f6cf78"))
    for (fx, fy) in ((20, 6), (38, 12), (2, 4)):
        cv.px(fx, fy, C("b8f0ff"))
        cv.px(fx + 1, fy, C("ffffff"))
    return _outline(cv)


def icon_shrine():
    cv = Canvas(44, 34)
    cv.poly([(0, 33), (14, 14), (30, 14), (43, 33)], C("b8452a"))
    for i, (tx, ty) in enumerate(((4, 22), (12, 16), (20, 10))):
        cv.rect(tx, ty, 12, 2, C("d8442f"))
        cv.rect(tx + 2, ty + 3, 8, 1, C("d8442f"))
        cv.vline(tx + 2, ty, ty + 9, C("d8442f"))
        cv.vline(tx + 9, ty, ty + 9, C("d8442f"))
    mini_house(cv, 28, 4, 14, roof=("3a4560", "4f5c7c", "6c7a9c"), wall="d0a46a")
    cv.px(33, 2, C("f8c060"))
    cv.px(36, 2, C("f8c060"))
    return _outline(cv)


def icon_pearl():
    cv = Canvas(40, 30)
    cv.ellipse(0, 18, 40, 12, C("efd9a0"))
    for (hx, hy) in ((2, 8), (22, 10)):
        cv.poly([(hx, hy + 6), (hx + 8, hy), (hx + 16, hy + 6)], C("c2a04a"))
        cv.rect(hx + 2, hy + 6, 12, 6, C("d0a46a"))
        cv.rect(hx + 7, hy + 8, 2, 4, C("5a3b24"))
    for (sx, sy) in ((18, 24), (8, 26), (32, 25)):
        cv.ellipse(sx, sy, 4, 3, C("f6d8e0"))
    cv.ellipse(14, 4, 4, 4, C("ffffff"))
    return _outline(cv)


def icon_yurts():
    cv = Canvas(44, 30)
    for (x, y) in ((2, 12), (16, 8), (30, 13)):
        cv.ellipse(x, y + 4, 12, 12, C("f1ece4"))
        cv.rect(x, y + 10, 12, 6, C("f1ece4"))
        cv.poly([(x, y + 6), (x + 6, y), (x + 12, y + 6)], C("c23a2e"))
        cv.hline(x, x + 11, y + 10, C("c23a2e"))
        cv.rect(x + 5, y + 12, 3, 4, C("5a3b24"))
    cv.vline(28, 0, 10, C("5a3b24"))
    cv.rect(29, 0, 6, 4, C("2b3854"))
    return _outline(cv)


def icon_treehouse():
    cv = Canvas(44, 48)
    cv.rect(18, 20, 8, 28, C("5a3b24"))
    cv.vline(19, 20, 47, C("7a5232"))
    cv.ellipse(2, 0, 40, 26, C("2f5e34"))
    cv.ellipse(6, 2, 28, 16, C("477c46"))
    cv.ellipse(10, 3, 12, 8, C("5e9050"))
    for (hx, hy) in ((4, 20), (26, 28)):
        cv.rect(hx, hy + 6, 14, 2, C("7a5232"))
        mini_house(cv, hx + 1, hy, 12, roof=("3a2618", "5a3b24", "7a5232"), wall="d0a46a")
    cv.px(14, 10, C("f8e8a0"))
    cv.px(30, 8, C("f8e8a0"))
    return _outline(cv)


def icon_lake():
    cv = Canvas(24, 26)
    cv.rect(2, 4, 20, 3, C("d8442f"))
    cv.rect(4, 8, 16, 2, C("d8442f"))
    cv.vline(5, 4, 22, C("d8442f"))
    cv.vline(18, 4, 22, C("d8442f"))
    cv.hline(1, 22, 3, C("2a1d1c"))
    cv.ellipse(0, 20, 24, 6, C("9cd0f0"))
    return _outline(cv)


def icon_bigtree():
    cv = Canvas(48, 52)
    cv.poly([(18, 51), (20, 26), (28, 26), (30, 51)], C("5a3b24"))
    cv.line(20, 50, 12, 51, C("5a3b24"))
    cv.line(28, 50, 36, 51, C("5a3b24"))
    cv.ellipse(0, 2, 48, 30, C("1f4426"))
    cv.ellipse(4, 0, 40, 24, C("2f6a34"))
    cv.ellipse(10, 2, 24, 14, C("45883e"))
    cv.ellipse(14, 3, 10, 6, C("68aa50"))
    for (gx, gy) in ((8, 12), (36, 10), (22, 20), (30, 4)):
        cv.px(gx, gy, C("fff6b0"))
    return _outline(cv)


def icon_statues():
    cv = Canvas(40, 30)
    for (x, h) in ((2, 18), (15, 24), (28, 16)):
        cv.rect(x, 30 - h, 10, h, C("8e8e9c"))
        cv.rect(x + 1, 30 - h + 1, 8, 6, C("b2b2be"))
        cv.px(x + 3, 30 - h + 3, C("4a4a56"))
        cv.px(x + 6, 30 - h + 3, C("4a4a56"))
        cv.hline(x + 3, x + 6, 30 - h + 6, C("6a6a78"))
        cv.vline(x + 9, 30 - h, 29, C("6a6a78"))
    return _outline(cv)


def icon_wall():
    cv = Canvas(44, 24)
    cv.rect(0, 8, 44, 16, C("a29c8e"))
    for x in range(0, 44, 6):
        cv.rect(x, 4, 4, 4, C("b6b0a2"))
    for y in range(10, 24, 4):
        cv.hline(0, 43, y, C("8a8478"))
    cv.rect(17, 12, 10, 12, C("3a2618"))
    cv.ellipse(17, 9, 10, 7, C("3a2618"))
    return _outline(cv)


def icon_ruins():
    cv = Canvas(34, 38)
    cv.poly([(10, 37), (12, 6), (16, 2), (22, 8), (24, 37)], C("b6b0a2"))
    cv.poly([(16, 2), (22, 8), (22, 14), (16, 10)], C("8a8478"))
    for y in range(10, 36, 5):
        cv.hline(12, 22, y, C("8a8478"))
    cv.rect(0, 28, 6, 10, C("a29c8e"))
    cv.rect(28, 24, 6, 14, C("a29c8e"))
    cv.rect(26, 34, 8, 4, C("6a6a78"))
    return _outline(cv)


def icon_crater():
    cv = Canvas(28, 26)
    cv.ellipse(2, 12, 24, 12, C("3a302e"))
    cv.ellipse(6, 14, 16, 7, C("e85a28"))
    cv.ellipse(9, 15, 8, 3, C("ffd27a"))
    for (sx, sy, r) in ((12, 2, 4), (16, 6, 3), (10, 7, 3)):
        cv.ellipse(sx - r, sy, r * 2, r * 2, C("8c8aa0"))
    return _outline(cv)


def icon_pier():
    cv = Canvas(32, 22)
    cv.rect(2, 6, 18, 5, C("9c7048"))
    for x in range(2, 20, 3):
        cv.vline(x, 6, 10, C("7a5232"))
    for x in (4, 12, 18):
        cv.vline(x, 11, 16, C("5a3b24"))
    cv.poly([(16, 14), (30, 14), (27, 19), (19, 19)], C("7a5232"))
    cv.vline(23, 4, 14, C("5a3b24"))
    cv.poly([(24, 4), (30, 11), (24, 11)], C("f4f0e8"))
    return _outline(cv)


ICONS = {
    "home": icon_home, "oasis": icon_oasis, "monastery": icon_monastery, "mills": icon_mills, "forge": icon_forge,
    "lighthouse": icon_lighthouse, "bamboo": icon_bamboo, "stilts": icon_stilts, "shrine": icon_shrine, "pearl": icon_pearl,
    "yurts": icon_yurts, "treehouse": icon_treehouse, "lake_mark": icon_lake, "bigtree": icon_bigtree, "statues": icon_statues,
    "wall": icon_wall, "ruins": icon_ruins, "crater": icon_crater, "pier": icon_pier,
}


# ------------------------------------------------------------------ mini Ren (16x20, 4 dirs x 2 frames)
MINI = {
    "down": [
        "......HHHH......",
        "....HHhHHhHH....",
        "...HhhhhhhhhH...",
        "...BBBBMMBBBB...",
        "...HsssssssH....",
        "...HsEsssEsH....",
        "....sssssss.....",
        "....RRRRRRR.....",
        "...JJRRJJJJJ....",
        "..sJJJRJJJJJs...",
        "..sJJJJJJJJJs...",
        "...JJJJJJJJJ....",
        "...bbbbbbbbb....",
        "....PPP.PPP.....",
        "....PPP.PPP.....",
        "....WWW.WWW.....",
        "....NNN.NNN.....",
    ],
    "up": [
        "......HHHH......",
        "....HHhHHhHH....",
        "...HhhhhhhhhH...",
        "...BBBBBBBBBB...",
        "...HhhhhhhhhH...",
        "...HhhhhhhhhH...",
        "....HhhhhhH.....",
        "....RRRRRRR.....",
        "...JJJRRJJJJ....",
        "..sJJJRRJJJJs...",
        "..sJJJJRJJJJs...",
        "...JJJJJJJJJ....",
        "...bbbbbbbbb....",
        "....PPP.PPP.....",
        "....PPP.PPP.....",
        "....WWW.WWW.....",
        "....NNN.NNN.....",
    ],
    "left": [
        ".....HHHH.......",
        "....HhhHHhH.....",
        "...HhhhhhhhH....",
        "...MBBBBBBBBB...",
        "...sssshhhhH....",
        "...Essshhhh.....",
        "....ssssss......",
        "....RRRRRRRRR...",
        "....JJJJJJ.RR...",
        "....JsJJJJ......",
        "....JsJJJJ......",
        "....JJJJJJ......",
        "....bbbbbb......",
        ".....PPPP.......",
        ".....PPPP.......",
        ".....WWWW.......",
        "....NNNNN.......",
    ],
}
MINI_COLS = {"H": "231c33", "h": "3a2f55", "B": "2d4170", "M": "b3bccb", "s": "fad2a9", "E": "1a1016", "R": "c4312f",
             "J": "335a91", "b": "1d1b26", "P": "2a2836", "W": "d8d4d6", "N": "443a4c"}


def mini_frame(direction, frame):
    rows = MINI["left" if direction in ("left", "right") else direction]
    cv = Canvas(16, 20)
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch != ".":
                cv.px(x, y + 2, C(MINI_COLS[ch]))
    # walk: alternate legs
    a = cv.array()
    if frame == 1:
        legs = a[15:19].copy()
        a[15:19] = 0
        if direction in ("left", "right"):
            a[15:19, :] = np.roll(legs, 1, axis=1)
            a[17:19, 3:6] = legs[2:4, 5:8]
        else:
            a[15:18, :] = legs[1:4, :]
            a[18, :8] = legs[3, :8]
    cv.set_array(a)
    cv.outline(OL)
    if direction == "right":
        cv = cv.flip_h()
    return cv


def mini_sheet():
    out = Canvas(16 * 2, 20 * 4)
    for r, dname in enumerate(("down", "left", "right", "up")):
        for f in range(2):
            out.blit(mini_frame(dname, f), f * 16, r * 20)
    return out


def boat():
    cv = Canvas(32, 18)
    cv.poly([(0, 9), (31, 9), (26, 16), (5, 16)], C("7a5232"))
    cv.hline(0, 31, 9, C("9c7048"))
    cv.hline(5, 26, 15, C("5a3b24"))
    cv.vline(15, 0, 9, C("5a3b24"))
    cv.poly([(16, 0), (27, 8), (16, 8)], C("f4f0e8"))
    cv.poly([(16, 1), (20, 4), (16, 4)], C("d8442f"))
    return _outline(cv)


# ------------------------------------------------------------------ world map screen image
def world_map_image(d, scale=3, path=None):
    W, H = ow.W, ow.H
    from scipy.ndimage import distance_transform_edt, binary_dilation
    land = d["land"] & ~d["lakes"]
    dist = distance_transform_edt(~land)
    img = np.zeros((H, W, 3), np.uint8)
    img[:] = (36, 92, 154)
    img[dist < 6] = (44, 104, 171)
    img[dist < 3.2] = (52, 124, 192)
    img[dist < 1.5] = (74, 160, 216)
    biome_col = {"sakura": (122, 178, 92), "desert": (228, 196, 128), "snow": (236, 241, 247), "farm": (128, 182, 86),
                 "volcanic": (98, 86, 82), "tropical": (110, 190, 98), "bamboo": (110, 168, 84), "swamp": (100, 116, 78),
                 "autumn": (204, 160, 90), "steppe": (186, 184, 112), "deepforest": (76, 126, 80)}
    for b, c in biome_col.items():
        img[(d["biome"] == b) & land] = c
    f = d["forest"] & land
    img[f] = (img[f].astype(np.float32) * 0.72).astype(np.uint8)
    big = Image.fromarray(img).resize((W * scale, H * scale), Image.NEAREST)
    dr = ImageDraw.Draw(big)
    # coast outline
    coast = land & binary_dilation(~land, iterations=1)
    for y, x in zip(*np.where(coast)):
        pass
    a = np.array(big)
    landb = np.array(Image.fromarray(land.astype(np.uint8) * 255).resize((W * scale, H * scale), Image.NEAREST)) > 0
    edge = landb & ~np.roll(landb, 1, 0) | landb & ~np.roll(landb, -1, 0) | landb & ~np.roll(landb, 1, 1) | landb & ~np.roll(landb, -1, 1)
    a[edge] = (60, 50, 40)
    big = Image.fromarray(a)
    dr = ImageDraw.Draw(big)
    # mountains as little peaks, forests as dots
    rr = random.Random(5)
    for y in range(0, H, 2):
        for x in range(0, W, 2):
            if d["mountain"][y, x]:
                cx, cy = x * scale + 1, y * scale + 2
                col = (244, 248, 252) if (d["biome"][y, x] == "snow" or d["snowy"][y, x]) else (120, 108, 98)
                dr.polygon([(cx - 4, cy + 4), (cx, cy - 3), (cx + 4, cy + 4)], fill=col, outline=(54, 46, 40))
            elif f[y, x] and rr.random() < 0.55:
                cx, cy = x * scale + 1, y * scale + 1
                dr.ellipse([cx - 2, cy - 2, cx + 2, cy + 2], fill=tuple(int(v * 0.8) for v in img[y, x]))
    # rivers & roads
    for y, x in zip(*np.where(d["rivers"])):
        dr.rectangle([x * scale, y * scale, x * scale + scale - 1, y * scale + scale - 1], fill=(74, 150, 216))
    for y, x in zip(*np.where(d["roads"] & ~d["rivers"])):
        dr.rectangle([x * scale + 1, y * scale + 1, x * scale + 1, y * scale + 1], fill=(150, 104, 62))
    # borders (dashed)
    own = d["owner"]
    for y in range(1, H):
        for x in range(1, W):
            if own[y, x] >= 0 and own[y, x - 1] >= 0 and own[y, x] != own[y, x - 1] and (y % 2 == 0):
                dr.rectangle([x * scale - 1, y * scale, x * scale, y * scale + scale - 1], fill=(190, 40, 40))
            if own[y, x] >= 0 and own[y - 1, x] >= 0 and own[y, x] != own[y - 1, x] and (x % 2 == 0):
                dr.rectangle([x * scale, y * scale - 1, x * scale + scale - 1, y * scale], fill=(190, 40, 40))
    labels = []

    def label(text, cx, cy, size, fill, outline=(26, 16, 22)):
        tm = text_mask(text, size)
        im = tint_mask(tm, C("%02x%02x%02x" % fill)).img
        ol = tint_mask(tm, C("%02x%02x%02x" % outline)).img
        x0, y0 = int(cx - tm.w / 2), int(cy - tm.h / 2)
        for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (1, 1), (-1, 1), (1, -1)):
            big.alpha_composite(ol, (x0 + dx, y0 + dy)) if big.mode == "RGBA" else None
        return im, ol, x0, y0

    big = big.convert("RGBA")
    # nation labels at territory centroids
    for ni, nid in enumerate(d["nation_ids"]):
        ys, xs = np.where(own == ni)
        if len(xs) == 0:
            continue
        cx, cy = xs.mean() * scale, ys.mean() * scale
        nm = ow.NATIONS[nid]["name"].replace("Terra d", "T. d").replace("Arquipélago", "Arq.")
        tm = text_mask(nm, 16)
        x0, y0 = int(cx - tm.w / 2), int(cy - tm.h / 2) - 8
        x0 = max(2, min(big.width - tm.w - 2, x0))
        ol = tint_mask(tm, C("1a1016")).img
        for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (1, 1), (-1, 1), (1, -1)):
            big.alpha_composite(ol, (x0 + dx, y0 + dy))
        big.alpha_composite(tint_mask(tm, C("fff4d6")).img, (x0, y0))
    for (name, (sx, sy)) in ow.SEAS:
        tm = text_mask(name, 12)
        x0, y0 = int(sx * scale - tm.w / 2), int(sy * scale - tm.h / 2)
        x0 = max(2, min(big.width - tm.w - 2, x0))
        big.alpha_composite(tint_mask(tm, C("bfe0f8")).img, (x0, y0))
    if path:
        big.save(path)
    return big


def build():
    idir = os.path.join(GAME, "assets", "overworld", "icons")
    os.makedirs(idir, exist_ok=True)
    for k, fn in ICONS.items():
        fn().save(os.path.join(idir, f"{k}.png"))
    mini_sheet().save(os.path.join(GAME, "assets", "overworld", "ren_mini.png"))
    boat().save(os.path.join(GAME, "assets", "overworld", "boat.png"))
    d = ow.generate()
    world_map_image(d, 3, os.path.join(GAME, "assets", "overworld", "worldmap.png"))


if __name__ == "__main__":
    build()
    out = os.path.join(os.path.dirname(__file__), "_preview")
    icons = [ICONS[k]() for k in ICONS]
    W = sum(i.w for i in icons) + 4 * len(icons)
    sheet = Canvas(W, 54, C("6aa84f"))
    x = 0
    for i in icons:
        sheet.blit(i, x, 54 - i.h)
        x += i.w + 4
    sheet.save(os.path.join(out, "ow_icons.png"), 3)
    ms = mini_sheet()
    bg = Canvas(ms.w, ms.h, C("6aa84f"))
    bg.blit(ms, 0, 0)
    bg.save(os.path.join(out, "ren_mini.png"), 8)
    print("ok")
