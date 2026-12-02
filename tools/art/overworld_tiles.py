"""16x16 overworld tileset + per-tile assignment for the global map.

Outputs (via build()):
  game/assets/overworld/tiles.png        tile atlas (16 columns)
  game/assets/overworld/walk.png         W x H walk grid (0 blocked, 1 walk, 2 slow, 3 road)
  game/assets/overworld/corners.png      (W+1) x (H+1) land corners (for smooth coast collision)
  game/data/world/cells.json             ground / decor atlas indices (used by the Godot builder)
  game/data/world/world.json             nations, locations, labels
"""
from __future__ import annotations

import json
import math
import os
import random
from typing import Dict, List, Tuple

import numpy as np
from PIL import Image

import overworld as ow

T = 16
COLS = 16
rng = random.Random(4242)

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
GAME = os.path.join(ROOT, "game")


def C(h, a=255):
    h = h.lstrip("#")
    return np.array([int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a], np.uint8)


PAL = {
    "grass": ["#3d6e30", "#4f8a3c", "#6aa84f", "#84c25e"],
    "farm": ["#4a7a30", "#5e9a3a", "#78b04a", "#a8c860"],
    "steppe": ["#7a7e40", "#949a52", "#b5b96a", "#c9cc80"],
    "desert": ["#b8904f", "#c9a35f", "#e3c27e", "#f0d69a"],
    "snow": ["#a9bbd0", "#cdd9e6", "#eef3f8", "#ffffff"],
    "swamp": ["#3e4a2c", "#4e5a36", "#6b7a4a", "#7f8f58"],
    "volcanic": ["#2e2826", "#3e3836", "#5a5250", "#6e6560"],
    "tropical": ["#3a8a3e", "#43a048", "#5fbf58", "#80d670"],
    "bamboo": ["#4f8a38", "#62a044", "#7cb456", "#a0c870"],
    "autumn": ["#8a7038", "#a08442", "#b89a52", "#ccb06a"],
    "deepforest": ["#2a4a2a", "#365c34", "#4a7a46", "#5e9050"],
    "sakura": ["#4f8a3c", "#5f9a46", "#76b454", "#90c868"],
    "beach": ["#c9a86c", "#d9bf84", "#efd9a0", "#fbecc0"],
    "sea": ["#21558f", "#275f9e", "#2e6fb6", "#3a80c4"],
    "shallow": ["#2f78b8", "#3a88c4", "#4aa0d8", "#6cb8e6"],
    "rock": ["#3e3832", "#645c54", "#8a8278", "#b0a89a"],
    "road": ["#8a6a40", "#a88450", "#c8a46a", "#dcc088"],
    "wood": ["#3a2618", "#5a3b24", "#7a5232", "#9c7048"],
}


def pal(name):
    return [C(h) for h in PAL[name]]


def new():
    return np.zeros((T, T, 4), np.uint8)


def tile_noise(seed, scale=4):
    r = np.random.RandomState(seed)
    g = r.rand(T // scale + 2, T // scale + 2)
    im = Image.fromarray((g * 255).astype(np.uint8)).resize(((T // scale + 2) * scale, (T // scale + 2) * scale), Image.BICUBIC)
    a = np.array(im).astype(np.float32) / 255
    return a[scale // 2:scale // 2 + T, scale // 2:scale // 2 + T]


def tileable_noise(seed, k=2):
    """Periodic value noise (tiles seamlessly, no diagonal stripes)."""
    r = np.random.RandomState(seed)
    out = np.zeros((T, T), np.float32)
    amp = 1.0
    for cells in (2, 4, 8):
        g = r.rand(cells, cells).astype(np.float32)
        g = np.tile(g, (3, 3))
        im = Image.fromarray((g * 255).astype(np.uint8)).resize((T * 3, T * 3), Image.BICUBIC)
        a = np.array(im).astype(np.float32)[T:2 * T, T:2 * T] / 255
        out += a * amp
        amp *= 0.5
    out = (out - out.min()) / (out.max() - out.min() + 1e-6)
    return out


# ------------------------------------------------------------------ ground tiles
def ground(kind, var):
    p = pal(kind)
    t = new()
    n = tileable_noise(hash((kind, var)) % 10000)
    t[:] = p[2]
    t[n < 0.2] = p[1]
    t[n > 0.86] = p[3]
    r = random.Random(hash((kind, var, 1)))
    if kind in ("grass", "farm", "tropical", "sakura", "bamboo", "steppe", "deepforest", "autumn"):
        for _ in range(7):
            x, y = r.randrange(T), r.randrange(T - 1)
            t[y, x] = p[3]
            t[y + 1, x] = p[1]
        if kind == "sakura" and var % 2 == 0:
            for _ in range(3):
                x, y = r.randrange(T), r.randrange(T)
                t[y, x] = C("#f4a9c2")
        if kind == "autumn":
            for _ in range(5):
                x, y = r.randrange(T), r.randrange(T)
                t[y, x] = C(r.choice(["#d8783a", "#e8a048", "#b85030"]))
        if kind == "farm" and var >= 2:  # crop rows
            for y in range(1, T, 4):
                t[y, :] = p[1]
                t[y + 1, ::2] = p[3]
    elif kind == "desert":
        for y in range(2, T, 5):
            off = (var * 3 + y) % 5
            for x in range(T):
                if (x + off) % 7 < 4:
                    t[(y + (x // 4) % 2) % T, x] = p[1]
        if var == 3:
            t[7:9, 7:9] = p[0]
    elif kind == "snow":
        for _ in range(5):
            x, y = r.randrange(T), r.randrange(T)
            t[y, x] = p[1]
        for _ in range(2):
            x, y = r.randrange(T), r.randrange(T)
            t[y, x] = p[3]
    elif kind == "swamp":
        for _ in range(2):
            cx, cy = r.randrange(3, 13), r.randrange(3, 13)
            for dy in range(-1, 2):
                for dx in range(-2, 3):
                    if abs(dx) + abs(dy) < 3:
                        t[(cy + dy) % T, (cx + dx) % T] = C("#4f6a5a")
            t[cy - 1, cx - 1] = C("#7a9a88")
    elif kind == "volcanic":
        for _ in range(3):
            x, y = r.randrange(T), r.randrange(T)
            L = r.randrange(2, 5)
            for k in range(L):
                t[(y + k) % T, (x + k // 2) % T] = p[0]
        if var % 2 == 0:
            t[r.randrange(T), r.randrange(T)] = C("#c0482a")
    elif kind == "sea":
        for _ in range(3):
            x, y = r.randrange(T - 3), r.randrange(T)
            t[y, x:x + 3] = p[3]
    elif kind == "shallow":
        for _ in range(3):
            x, y = r.randrange(T - 3), r.randrange(T)
            t[y, x:x + 2] = p[3]
    elif kind == "beach":
        for _ in range(4):
            t[r.randrange(T), r.randrange(T)] = p[1]
    return t


def lava(var):
    t = new()
    n = tileable_noise(900 + var)
    t[:] = C("#e8602a")
    t[n > 0.62] = C("#f8a040")
    t[n > 0.82] = C("#ffe08a")
    t[n < 0.25] = C("#5a2a1e")
    t[(n >= 0.25) & (n < 0.3)] = C("#a83a20")
    return t


# ------------------------------------------------------------------ coast (marching squares)
def coast(mask4: Tuple[int, int, int, int], land_kind="beach"):
    """mask4 = (tl, tr, bl, br) 1 = land.  Water part stays transparent (the sea shader shows)."""
    tl, tr, bl, br = mask4
    t = new()
    lp = pal(land_kind)
    yy, xx = np.mgrid[0:T, 0:T].astype(np.float32)
    u = (xx + 0.5) / T
    v = (yy + 0.5) / T
    val = tl * (1 - u) * (1 - v) + tr * u * (1 - v) + bl * (1 - u) * v + br * u * v
    nz = (tileable_noise(hash(mask4) % 1000 + 77) - 0.5) * 0.5 * np.sin(np.pi * u) * np.sin(np.pi * v)
    val = val + nz
    landm = val > 0.5
    foam = (val > 0.43) & ~landm
    wet = (val > 0.5) & (val < 0.57)
    t[foam] = C("#eaf6fc", 230)
    t[landm] = lp[2]
    ln = tileable_noise(55)
    t[landm & (ln > 0.7)] = lp[3]
    t[wet] = lp[1]
    return t, landm


# ------------------------------------------------------------------ connectors (rivers / roads)
def connector(mask, kind):
    """mask bits: 1=N, 2=E, 4=S, 8=W.  Transparent background."""
    t = new()
    c = 8
    if kind == "river":
        w = 3  # half width
        body, edge, hi = C("#4aa0d8"), C("#7a6040"), C("#9cd0f0")
    else:
        w = 2
        body, edge, hi = C("#c8a46a"), C("#a88450"), C("#dcc088")
    segs = []
    if mask & 1:
        segs.append((c, 0, c, c))
    if mask & 2:
        segs.append((c, c, T, c))
    if mask & 4:
        segs.append((c, c, c, T))
    if mask & 8:
        segs.append((0, c, c, c))
    if not segs:
        segs.append((c, c, c, c))
    m = np.zeros((T, T), bool)
    yy, xx = np.mgrid[0:T, 0:T]
    for (x0, y0, x1, y1) in segs:
        xa, xb = sorted((x0, x1))
        ya, yb = sorted((y0, y1))
        m |= (xx >= xa - w) & (xx < xb + w) & (yy >= ya - w) & (yy < yb + w)
    # edges
    g = m.copy()
    g[1:, :] |= m[:-1, :]
    g[:-1, :] |= m[1:, :]
    g[:, 1:] |= m[:, :-1]
    g[:, :-1] |= m[:, 1:]
    t[g & ~m] = edge
    t[m] = body
    r = random.Random(mask + (100 if kind == "road" else 0))
    for _ in range(5):
        y, x = r.randrange(T), r.randrange(T)
        if m[y, x]:
            t[y, x] = hi
    if kind == "road":
        # keep road edges soft at tile borders (no edge on the open ends)
        pass
    return t


def bridge(horizontal=True):
    t = new()
    wp = pal("wood")
    if horizontal:  # crossing a vertical river, road runs W-E
        t[4:12, :] = wp[2]
        for x in range(0, T, 3):
            t[4:12, x] = wp[1]
        t[3, :] = wp[0]
        t[12, :] = wp[0]
        t[4, :] = wp[3]
        t[2, ::4] = wp[1]
        t[13, ::4] = wp[1]
    else:
        t[:, 4:12] = wp[2]
        for y in range(0, T, 3):
            t[y, 4:12] = wp[1]
        t[:, 3] = wp[0]
        t[:, 12] = wp[0]
        t[:, 4] = wp[3]
    return t


# ------------------------------------------------------------------ decor (transparent)
def outline(t, col=C("#1d1418")):
    a = t[:, :, 3] > 0
    g = a.copy()
    g[1:, :] |= a[:-1, :]
    g[:-1, :] |= a[1:, :]
    g[:, 1:] |= a[:, :-1]
    g[:, :-1] |= a[:, 1:]
    e = g & ~a
    t[e] = col
    return t


def blob(t, cx, cy, rx, ry, cols, seed=0):
    yy, xx = np.mgrid[0:T, 0:T].astype(np.float32)
    d = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2
    m = d <= 1.0
    lv = 1 - (((xx - (cx - rx * 0.35)) / (rx * 1.1)) ** 2 + ((yy - (cy - ry * 0.4)) / (ry * 1.1)) ** 2)
    r = np.random.RandomState(seed)
    lv = lv + (r.rand(T, T) - 0.5) * 0.18
    out = np.where(lv > 0.55, 3, np.where(lv > 0.2, 2, np.where(lv > -0.2, 1, 0)))
    for i in range(4):
        t[m & (out == i)] = cols[i]
    return m


def tree(kind, var):
    t = new()
    trunk = C("#5a3b24")
    if kind == "round":
        cols = [C(h) for h in ("#24482a", "#2f6a34", "#45883e", "#68aa50")]
        t[11:15, 7:9] = trunk
        blob(t, 8 + (var % 2) - 0.5, 6.5, 6, 5.5, cols, var)
    elif kind == "dark":
        cols = [C(h) for h in ("#14301c", "#1f4426", "#2f5e34", "#477c46")]
        t[11:15, 7:9] = C("#3a2618")
        blob(t, 7.5, 6, 7, 6, cols, var + 5)
        blob(t, 10, 4, 4, 3.5, cols, var + 6)
    elif kind in ("pine", "snowpine"):
        dark, mid, light = (C("#1c4030"), C("#2a5a40"), C("#3f7a52"))
        t[13:15, 7:9] = trunk
        for i, (y0, hw) in enumerate(((1, 1), (3, 2), (5, 3), (7, 4), (9, 5), (11, 6))):
            for y in range(y0, y0 + 2):
                for x in range(8 - hw, 8 + hw):
                    t[y, x] = mid if x < 8 else dark
                t[y, 8 - hw] = light
        if kind == "snowpine":
            for (y0, hw) in ((1, 1), (3, 2), (5, 3), (7, 4), (9, 5), (11, 6)):
                t[y0, 8 - hw:8 + hw - 1] = C("#f4f8fc")
    elif kind == "palm":
        t[6:15, 7:9] = C("#8a6a40")
        t[6:15:2, 7] = C("#a88450")
        lc = [C("#2f8a3a"), C("#4fae4a")]
        for dx, dy in ((-6, 1), (-4, -1), (4, -1), (6, 1), (-2, -3), (2, -3)):
            for k in range(6):
                x = 8 + int(dx * k / 6)
                y = 5 + int(dy * k / 6) + (k * k) // 12
                if 0 <= x < T and 0 <= y < T:
                    t[y, x] = lc[k % 2]
        t[5:7, 7:9] = C("#6a4a2a")
    elif kind == "bamboo":
        for x in (3, 7, 11):
            t[1 + var:15, x:x + 2] = C("#6aa84a")
            t[1 + var:15, x] = C("#8cc860")
            for y in range(4 + var, 15, 4):
                t[y, x:x + 2] = C("#3e7030")
        for (x, y) in ((1, 3), (5, 2), (10, 4), (13, 2), (9, 1)):
            t[y, x:x + 3] = C("#5a9a40")
    elif kind == "sakura":
        cols = [C(h) for h in ("#b8577a", "#e07ea0", "#f4a9c2", "#ffd8e6")]
        t[11:15, 7:9] = C("#4a3226")
        blob(t, 8, 6.5, 6.5, 5.5, cols, var + 9)
    elif kind == "autumn":
        cols = [C(h) for h in ("#7a2e1a", "#b8452a", "#e07a3a", "#f8b060")] if var % 2 else [C(h) for h in ("#8a5a1a", "#c88a2a", "#e8b048", "#f8d878")]
        t[11:15, 7:9] = trunk
        blob(t, 8, 6.5, 6.5, 5.5, cols, var + 12)
    elif kind == "dead":
        c = C("#4a3a30")
        t[5:15, 7:9] = c
        for (x0, y0, x1, y1) in ((8, 8, 3, 3), (8, 7, 13, 2), (8, 10, 12, 7)):
            for k in range(8):
                x = int(x0 + (x1 - x0) * k / 7)
                y = int(y0 + (y1 - y0) * k / 7)
                t[y, x] = c
        t[13:15, 5:11] = C("#3a4a30")
    elif kind == "cactus":
        g, l = C("#3f8a48"), C("#6ab860")
        t[3:15, 7:10] = g
        t[3:15, 7] = l
        t[6:9, 3:5] = g
        t[8:10, 3:8] = g
        t[4:7, 11:13] = g
        t[7:9, 9:13] = g
    return outline(t)


TREE_COLS = {
    "round": ("#24482a", "#2f6a34", "#45883e", "#68aa50"),
    "dark": ("#14301c", "#1f4426", "#2f5e34", "#477c46"),
    "pine": ("#163626", "#1f4a32", "#2f6a46", "#4a8a5a"),
    "snowpine": ("#4a6a72", "#6a8a90", "#cfe0ea", "#ffffff"),
    "palm": ("#1f6a2e", "#2f8a3a", "#4fae4a", "#7ccc60"),
    "bamboo": ("#3e7030", "#5a9a40", "#7cb456", "#a8d878"),
    "sakura": ("#b8577a", "#e07ea0", "#f4a9c2", "#ffd8e6"),
    "autumn": ("#7a2e1a", "#c0502a", "#e8883a", "#f8c060"),
    "dead": ("#2e3424", "#3e4a30", "#56603e", "#6e7a4e"),
    "cactus": ("#8a7038", "#a08442", "#b89a52", "#ccb06a"),
}


def canopy(kind, var):
    """Seamless dense forest canopy: overlapping crowns that tile in every direction."""
    cols = [C(h) for h in TREE_COLS[kind]]
    t = new()
    t[:] = cols[0]
    r = random.Random(hash((kind, var, "can")))
    yy, xx = np.mgrid[0:T, 0:T].astype(np.float32)
    crowns = [(r.uniform(0, T), r.uniform(0, T), r.uniform(3.2, 4.6)) for _ in range(7)]
    best = np.full((T, T), 9.0)
    shade = np.zeros((T, T))
    for (cx, cy, rad) in crowns:
        for ox in (-T, 0, T):
            for oy in (-T, 0, T):
                dx = xx - (cx + ox)
                dy = yy - (cy + oy)
                d = np.sqrt(dx * dx + dy * dy) / rad
                m = d < 1.0
                lv = 1 - np.sqrt((dx + rad * 0.35) ** 2 + (dy + rad * 0.45) ** 2) / rad
                upd = m & (d < best)
                best = np.where(upd, d, best)
                shade = np.where(upd, lv, shade)
    lvl = np.where(shade > 0.45, 3, np.where(shade > 0.05, 2, 1))
    lvl = np.where(best < 1.0, lvl, 0)
    for i in range(4):
        t[lvl == i] = cols[i]
    if kind == "sakura":
        for _ in range(4):
            t[r.randrange(T), r.randrange(T)] = C("#fff0f6")
    return t


def mountain_body(kind, var):
    p = {"rock": ("#4a443e", "#6a625a", "#8e867a", "#a89f92"), "snow": ("#8a96aa", "#b4c0d0", "#dce6f0", "#ffffff"),
         "volcanic": ("#1e1818", "#2e2624", "#463c3a", "#5a4e4a"), "desert": ("#7a5a3a", "#9a7650", "#b8946a", "#d4b488")}[kind]
    cols = [C(h) for h in p]
    t = new()
    n = tileable_noise(hash((kind, var, "mb")) % 5000, 2)
    t[:] = cols[1]
    t[n > 0.55] = cols[2]
    t[n > 0.8] = cols[3]
    t[n < 0.22] = cols[0]
    r = random.Random(hash((kind, var)))
    for _ in range(3):  # crags
        x, y = r.randrange(T), r.randrange(T)
        for k in range(4):
            t[(y + k) % T, (x - k // 2) % T] = cols[0]
            t[(y + k) % T, (x - k // 2 + 1) % T] = cols[3]
    return t


def mountain_peak(kind, var):
    """Peak sitting on top of a mountain body tile (body continues below)."""
    t = mountain_body(kind, var + 7)
    p = {"rock": ("#4a443e", "#6a625a", "#8e867a", "#b4ac9e"), "snow": ("#5a6274", "#8a96aa", "#dce6f0", "#ffffff"),
         "volcanic": ("#241e1e", "#3a302e", "#544846", "#6e605c"), "desert": ("#7a5a3a", "#9a7650", "#b8946a", "#d4b488")}[kind]
    cols = [C(h) for h in p]
    peak = 6 + var * 2
    top = 1 + (var % 2)
    sky = np.zeros((T, T), bool)
    for y in range(T):
        for x in range(T):
            if y < top + abs(x - peak) * 0.9 - 1:
                sky[y, x] = True
    t[sky] = (0, 0, 0, 0)
    # ridge light / shadow faces
    for y in range(top, T):
        for x in range(T):
            if sky[y, x]:
                continue
            if x < peak and y < top + 8:
                t[y, x] = cols[3] if (x + y) % 5 else cols[2]
            elif x > peak and y < top + 8:
                t[y, x] = cols[1]
    if kind in ("snow", "rock"):
        for y in range(top, top + 4):
            for x in range(T):
                if not sky[y, x]:
                    t[y, x] = C("#ffffff") if x <= peak else C("#d4dfeb")
    if kind == "volcanic" and var == 0:
        t[top:top + 2, peak - 1:peak + 2] = C("#e85a28")
    # outline only along the sky edge
    a = ~sky
    edge = np.zeros_like(a)
    edge[1:, :] |= a[1:, :] & sky[:-1, :]
    edge[:, 1:] |= a[:, 1:] & sky[:, :-1]
    edge[:, :-1] |= a[:, :-1] & sky[:, 1:]
    t[edge] = C("#2a2420")
    return t


def mountain(kind, var):
    t = new()
    if kind == "volcanic":
        p = [C(h) for h in ("#241e1e", "#3a302e", "#544846", "#6e605c")]
    elif kind == "snow":
        p = [C(h) for h in ("#5a6274", "#7a8496", "#a2acbc", "#d8e0ea")]
    elif kind == "desert":
        p = [C(h) for h in ("#7a5a3a", "#9a7650", "#b8946a", "#d4b488")]
    else:
        p = [C(h) for h in ("#4a443e", "#6a625a", "#8e867a", "#b4ac9e")]
    peak = 7 + (var % 3) - 1
    top = 1 + (var % 2)
    for y in range(top, T):
        hw = int((y - top) * 0.75) + 1
        for x in range(peak - hw, peak + hw + 1):
            if 0 <= x < T:
                t[y, x] = p[2] if x < peak else p[1]
        if peak - hw >= 0:
            t[y, max(0, peak - hw)] = p[3]
    # ridge highlight + shading
    for y in range(top, T):
        t[y, peak] = p[3] if y < top + 5 else p[2]
    for y in range(top + 6, T, 3):
        for x in range(peak + 1, min(T, peak + (y - top) // 2)):
            if t[y, x, 3]:
                t[y, x] = p[0]
    if kind in ("snow", "rock") and (kind == "snow" or var == 0):
        for y in range(top, top + 4):
            hw = int((y - top) * 0.75) + 1
            for x in range(peak - hw, peak + hw + 1):
                if 0 <= x < T and t[y, x, 3]:
                    t[y, x] = C("#ffffff") if x <= peak else C("#d8e4f0")
    if kind == "volcanic" and var == 0:
        t[top:top + 2, peak - 1:peak + 2] = C("#e85a28")
        t[top, peak] = C("#ffd27a")
    return outline(t)


def small_decor(kind, var):
    t = new()
    r = random.Random(hash((kind, var)))
    if kind == "hill":
        p = [C(h) for h in ("#2f6a34", "#45883e", "#5e9e48", "#7ab85a")]
        blob(t, 8, 11, 7, 4.5, p, var)
    elif kind == "rock":
        p = [C(h) for h in ("#4a4a56", "#6a6a78", "#8e8e9c", "#b2b2be")]
        blob(t, 6 + var, 10, 4, 3, p, var)
        blob(t, 11, 12, 3, 2.2, p, var + 1)
    elif kind == "dune":
        p = [C(h) for h in ("#b8904f", "#c9a35f", "#e3c27e", "#f0d69a")]
        for x in range(T):
            y = int(9 + 3 * math.sin((x + var * 3) / 2.6))
            t[y:y + 3, x] = p[3]
            t[y + 3:min(T, y + 5), x] = p[1]
        return t
    elif kind == "reeds":
        for _ in range(7):
            x = r.randrange(2, 14)
            h = r.randrange(4, 9)
            t[15 - h:15, x] = C("#5a7a3a")
            t[15 - h, x] = C("#8a6a3a")
        return t
    elif kind == "flowers":
        for _ in range(9):
            x, y = r.randrange(1, 15), r.randrange(2, 15)
            t[y, x] = C("#3a7a30")
            t[y - 1, x] = C(r.choice(["#f4f0e8", "#f2d060", "#f0a0b8", "#b884d8"]))
        return t
    elif kind == "paddy":
        t[2:14, 2:14] = C("#5a9ac0")
        for y in range(3, 13, 3):
            for x in range(3, 13, 3):
                t[y, x] = C("#7ac060")
                t[y + 1, x] = C("#5a9a40")
        t[2, 2:14] = C("#8a6a40")
        t[13, 2:14] = C("#8a6a40")
        t[2:14, 2] = C("#8a6a40")
        t[2:14, 13] = C("#8a6a40")
        return t
    elif kind == "shell":
        t[10:13, 6:10] = C("#f6d8e0")
        t[10, 7:9] = C("#ffffff")
        t[12, 6:10] = C("#d8a8b8")
        t[6:8, 11:13] = C("#f8f0e0")
        return t
    elif kind == "ice":
        t[9:14, 3:13] = C("#cfe6f6")
        t[9, 4:12] = C("#ffffff")
        t[13, 3:13] = C("#9ac0dc")
        return t
    return outline(t)


# ------------------------------------------------------------------ atlas
class Atlas:
    def __init__(self):
        self.tiles: List[np.ndarray] = []
        self.index: Dict[str, int] = {}

    def add(self, name, arr):
        self.index[name] = len(self.tiles)
        self.tiles.append(arr)
        return self.index[name]

    def image(self):
        rows = (len(self.tiles) + COLS - 1) // COLS
        im = np.zeros((rows * T, COLS * T, 4), np.uint8)
        for i, t in enumerate(self.tiles):
            r, c = divmod(i, COLS)
            im[r * T:(r + 1) * T, c * T:(c + 1) * T] = t
        return Image.fromarray(im, "RGBA")


GROUND_KINDS = ["grass", "farm", "steppe", "desert", "snow", "swamp", "volcanic", "tropical", "bamboo", "autumn",
                "deepforest", "sakura", "beach"]
BIOME_GROUND = {"sakura": "sakura", "desert": "desert", "snow": "snow", "farm": "farm", "volcanic": "volcanic",
                "tropical": "tropical", "bamboo": "bamboo", "swamp": "swamp", "autumn": "autumn", "steppe": "steppe",
                "deepforest": "deepforest"}
BIOME_TREE = {"sakura": ["sakura", "round"], "desert": ["cactus", "palm"], "snow": ["snowpine", "pine"], "farm": ["round", "round"],
              "volcanic": ["dead", "dead"], "tropical": ["palm", "round"], "bamboo": ["bamboo", "bamboo"], "swamp": ["dead", "round"],
              "autumn": ["autumn", "autumn"], "steppe": ["round", "pine"], "deepforest": ["dark", "dark"]}
BIOME_COAST = {"snow": "snow", "volcanic": "volcanic"}


def build_atlas():
    at = Atlas()
    for k in GROUND_KINDS:
        for v in range(4):
            at.add(f"g_{k}_{v}", ground(k, v))
    for v in range(2):
        at.add(f"lava_{v}", lava(v))
    for land_kind in ("beach", "snow", "volcanic"):
        for m in range(16):
            mask4 = ((m >> 3) & 1, (m >> 2) & 1, (m >> 1) & 1, m & 1)
            t, _ = coast(mask4, land_kind)
            at.add(f"coast_{land_kind}_{m}", t)
    for m in range(16):
        at.add(f"river_{m}", connector(m, "river"))
        at.add(f"road_{m}", connector(m, "road"))
    at.add("bridge_h", bridge(True))
    at.add("bridge_v", bridge(False))
    for kind in ("round", "dark", "pine", "snowpine", "palm", "bamboo", "sakura", "autumn", "dead", "cactus"):
        for v in range(2):
            at.add(f"tree_{kind}_{v}", tree(kind, v))
    for kind in ("rock", "snow", "volcanic", "desert"):
        for v in range(3):
            at.add(f"mtn_{kind}_{v}", mountain(kind, v))
            at.add(f"peak_{kind}_{v}", mountain_peak(kind, v))
        for v in range(2):
            at.add(f"mbody_{kind}_{v}", mountain_body(kind, v))
    for kind in TREE_COLS:
        for v in range(2):
            at.add(f"canopy_{kind}_{v}", canopy(kind, v))
    for kind in ("hill", "rock", "dune", "reeds", "flowers", "paddy", "shell", "ice"):
        for v in range(2):
            at.add(f"d_{kind}_{v}", small_decor(kind, v))
    return at


def assign(d, at: Atlas):
    W, H = ow.W, ow.H
    land, mountain, rivers, lakes = d["land"], d["mountain"], d["rivers"], d["lakes"]
    roads, bridges, forest, hills = d["roads"], d["bridges"], d["forest"], d["hills"]
    biome = d["biome"]
    r = random.Random(99)
    solid_land = land & ~lakes
    pad = np.zeros((H + 2, W + 2), np.int32)
    pad[1:-1, 1:-1] = solid_land.astype(np.int32)
    corners = (pad[:-1, :-1] + pad[:-1, 1:] + pad[1:, :-1] + pad[1:, 1:]) >= 2  # (H+1, W+1)
    ground = np.full((H, W), -1, np.int32)
    decor = np.full((H, W), -1, np.int32)
    walk = np.zeros((H, W), np.uint8)
    coastal = np.zeros((H, W), bool)
    for y in range(H):
        for x in range(W):
            tl, tr, bl, br = corners[y, x], corners[y, x + 1], corners[y + 1, x], corners[y + 1, x + 1]
            m = (int(tl) << 3) | (int(tr) << 2) | (int(bl) << 1) | int(br)
            if m == 15 and solid_land[y, x]:
                kind = BIOME_GROUND.get(biome[y, x], "grass")
                ground[y, x] = at.index[f"g_{kind}_{r.randrange(4)}"]
                walk[y, x] = 1
            elif m == 0:
                walk[y, x] = 0  # open water: drawn by the sea shader
            else:
                nb = None
                for dy in (0, -1, 1, -2, 2):
                    for dx in (0, -1, 1, -2, 2):
                        yy2, xx2 = y + dy, x + dx
                        if 0 <= yy2 < H and 0 <= xx2 < W and solid_land[yy2, xx2]:
                            nb = biome[yy2, xx2]
                            break
                    if nb:
                        break
                lk = BIOME_COAST.get(nb, "beach")
                ground[y, x] = at.index[f"coast_{lk}_{m}"]
                walk[y, x] = 4
                coastal[y, x] = True

    # rivers from recorded paths (clean single-line connections)
    rmask = np.zeros((H, W), np.int32)
    DIRB = {(0, -1): 1, (1, 0): 2, (0, 1): 4, (-1, 0): 8}
    for path in d.get("river_paths", []):
        pts = [(x, y) for (x, y, k) in path]
        for i in range(len(pts) - 1):
            (x0, y0), (x1, y1) = pts[i], pts[i + 1]
            dx, dy = x1 - x0, y1 - y0
            if (dx, dy) in DIRB:
                rmask[y0, x0] |= DIRB[(dx, dy)]
                rmask[y1, x1] |= DIRB[(-dx, -dy)]
    for y in range(H):
        for x in range(W):
            if not rivers[y, x] or coastal[y, x]:
                continue
            m = int(rmask[y, x])
            if bridges[y, x]:
                decor[y, x] = at.index["bridge_h" if (m & 1 or m & 4) else "bridge_v"]
                walk[y, x] = 3
            else:
                decor[y, x] = at.index[f"river_{m}"]
                walk[y, x] = 0

    def conn_mask(grid, x, y):
        m = 0
        for bit, (dx, dy) in ((1, (0, -1)), (2, (1, 0)), (4, (0, 1)), (8, (-1, 0))):
            nx, ny = x + dx, y + dy
            if 0 <= nx < W and 0 <= ny < H and grid[ny, nx]:
                m |= bit
        return m

    for y in range(H):
        for x in range(W):
            if decor[y, x] != -1:
                continue
            if roads[y, x] and solid_land[y, x] and not coastal[y, x]:
                decor[y, x] = at.index[f"road_{conn_mask(roads, x, y)}"]
                walk[y, x] = 3

    # mountains: peaks on the upper edge of each range, rock body below
    def mkind(y, x):
        b = biome[y, x]
        if b == "snow" or d["snowy"][y, x]:
            return "snow"
        if b == "volcanic":
            return "volcanic"
        if b == "desert":
            return "desert"
        return "rock"

    for y in range(H):
        for x in range(W):
            if decor[y, x] != -1 or not solid_land[y, x] or coastal[y, x]:
                continue
            if mountain[y, x]:
                above = y > 0 and mountain[y - 1, x] and not coastal[y - 1, x]
                k = mkind(y, x)
                if above:
                    decor[y, x] = at.index[f"mbody_{k}_{r.randrange(2)}"]
                else:
                    decor[y, x] = at.index[f"peak_{k}_{r.randrange(3)}"]
                walk[y, x] = 0
    # forests: dense canopy inside, single trees on the edges
    def is_forest(y, x):
        return 0 <= y < H and 0 <= x < W and forest[y, x] and solid_land[y, x] and not coastal[y, x] and decor[y, x] == -1
    fmask = np.zeros((H, W), bool)
    for y in range(H):
        for x in range(W):
            fmask[y, x] = is_forest(y, x)
    for y in range(H):
        for x in range(W):
            if not fmask[y, x]:
                continue
            kinds = BIOME_TREE.get(biome[y, x], ["round", "round"])
            if kinds[0] in ("cactus", "dead") and r.random() < 0.7:
                walk[y, x] = 1
                continue
            inner = all(0 <= y + dy < H and 0 <= x + dx < W and fmask[y + dy, x + dx]
                        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
            if inner and kinds[0] not in ("cactus", "palm", "dead"):
                decor[y, x] = at.index[f"canopy_{kinds[0]}_{r.randrange(2)}"]
            else:
                decor[y, x] = at.index[f"tree_{r.choice(kinds)}_{r.randrange(2)}"]
            walk[y, x] = 2
    # small decor by biome
    for y in range(H):
        for x in range(W):
            if decor[y, x] != -1 or not solid_land[y, x] or coastal[y, x]:
                continue
            b = biome[y, x]
            roll = r.random()
            if hills[y, x] and roll < 0.07 and b in ("sakura", "farm", "tropical", "bamboo", "deepforest", "steppe"):
                decor[y, x] = at.index[f"d_hill_{r.randrange(2)}"]
            elif b == "desert" and roll < 0.10:
                decor[y, x] = at.index[f"d_dune_{r.randrange(2)}"]
            elif b == "swamp" and roll < 0.16:
                decor[y, x] = at.index[f"d_reeds_{r.randrange(2)}"]
            elif b in ("sakura", "farm", "steppe", "tropical") and roll < 0.035:
                decor[y, x] = at.index[f"d_flowers_{r.randrange(2)}"]
            elif b == "farm" and roll < 0.10:
                decor[y, x] = at.index[f"d_paddy_{r.randrange(2)}"]
                walk[y, x] = 2
            elif b == "snow" and roll < 0.04:
                decor[y, x] = at.index[f"d_ice_{r.randrange(2)}"]
            elif b == "tropical" and roll < 0.05:
                decor[y, x] = at.index[f"d_shell_{r.randrange(2)}"]
            elif b in ("volcanic", "desert", "steppe", "snow") and roll < 0.02:
                decor[y, x] = at.index[f"d_rock_{r.randrange(2)}"]
                walk[y, x] = 0
    # volcano crater: lava pool with a dark rim
    cx, cy = 228, 31
    for y in range(cy - 4, cy + 5):
        for x in range(cx - 5, cx + 6):
            if not (0 <= x < W and 0 <= y < H) or not solid_land[y, x]:
                continue
            dd = ((x - cx) / 4.2) ** 2 + ((y - cy) / 3.2) ** 2
            if dd <= 0.45:
                ground[y, x] = at.index[f"lava_{r.randrange(2)}"]
                decor[y, x] = -1
                walk[y, x] = 0
            elif dd <= 1.0:
                ground[y, x] = at.index[f"g_volcanic_{r.randrange(4)}"]
                decor[y, x] = at.index[f"mbody_volcanic_{r.randrange(2)}"]
                walk[y, x] = 0
    # every location tile walkable & clear (and a little clearing around)
    for loc in ow.LOCATIONS:
        x, y = loc["pos"]
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                xx2, yy2 = x + dx, y + dy
                if 0 <= xx2 < W and 0 <= yy2 < H and solid_land[yy2, xx2] and walk[yy2, xx2] in (0, 2) and decor[yy2, xx2] != -1:
                    if not (mountain[yy2, xx2] and (dx, dy) != (0, 0)):
                        decor[yy2, xx2] = -1
                        walk[yy2, xx2] = 1
        if walk[y, x] == 0:
            walk[y, x] = 1
    return ground, decor, walk, corners


def build():
    d = ow.generate()
    at = build_atlas()
    ground, decor, walk, corners = assign(d, at)
    odir = os.path.join(GAME, "assets", "overworld")
    ddir = os.path.join(GAME, "data", "world")
    os.makedirs(odir, exist_ok=True)
    os.makedirs(ddir, exist_ok=True)
    at.image().save(os.path.join(odir, "tiles.png"))
    Image.fromarray(walk * 60, "L").save(os.path.join(odir, "walk.png"))
    Image.fromarray(corners.astype(np.uint8) * 255, "L").save(os.path.join(odir, "corners.png"))
    from scipy.ndimage import distance_transform_edt
    solid = d["land"] & ~d["lakes"]
    dist = distance_transform_edt(~solid)
    Image.fromarray((np.clip(dist / 12.0, 0, 1) * 255).astype(np.uint8), "L").save(os.path.join(odir, "sea_dist.png"))
    with open(os.path.join(ddir, "cells.json"), "w") as f:
        json.dump({"w": ow.W, "h": ow.H, "cols": COLS, "ground": ground.flatten().tolist(), "decor": decor.flatten().tolist()}, f)
    world = {
        "w": ow.W, "h": ow.H, "tile": T,
        "nations": {k: {"name": v["name"], "jp": v["jp"], "color": v["color"]} for k, v in ow.NATIONS.items()},
        "nation_ids": d["nation_ids"],
        "locations": ow.LOCATIONS,
        "seas": ow.SEAS,
    }
    with open(os.path.join(ddir, "world.json"), "w") as f:
        json.dump(world, f, ensure_ascii=False, indent=1)
    write_world_data(world)
    np.save(os.path.join(ddir, "owner.npy"), d["owner"])
    Image.fromarray((d["owner"] + 1).astype(np.uint8), "L").save(os.path.join(odir, "owner.png"))
    return d, at, ground, decor, walk, corners


def write_world_data(world):
    """Static GDScript copy of the world description (no JSON needed at runtime)."""
    def gd(v, ind=0):
        pad = "\t" * ind
        if isinstance(v, dict):
            items = [f'{pad}\t"{k}": {gd(x, ind + 1).lstrip()}' for k, x in v.items()]
            return "{\n" + ",\n".join(items) + f"\n{pad}}}"
        if isinstance(v, (list, tuple)):
            return "[" + ", ".join(gd(x, ind).strip() for x in v) + "]"
        if isinstance(v, str):
            return '"' + v.replace('"', '\\"') + '"'
        return str(v)
    locs = [{"id": l["id"], "kind": l["kind"], "name": l["name"], "pos": list(l["pos"]), "nation": l.get("nation", ""),
             "to": l.get("to", [])} for l in world["locations"]]
    nations = {k: {"name": v["name"], "jp": v["jp"]} for k, v in world["nations"].items()}
    src = ("class_name WorldData\n## Generated by tools/art/overworld_tiles.py: static data of the global map.\n\n"
           f"const TILE := 16\nconst SIZE := Vector2i({world['w']}, {world['h']})\n"
           f"const NATION_IDS := {gd(world['nation_ids'])}\nconst NATIONS := {gd(nations)}\nconst LOCATIONS := {gd(locs)}\n")
    with open(os.path.join(GAME, "scripts", "world_data.gd"), "w") as f:
        f.write(src)


def sea_pixels(x0, y0, x1, y1):
    """Python twin of shaders/sea.gdshader (for previews and the world map)."""
    dimg = np.array(Image.open(os.path.join(GAME, "assets", "overworld", "sea_dist.png"))).astype(np.float32) / 255 * 12
    big = np.array(Image.fromarray(dimg).resize((dimg.shape[1] * T, dimg.shape[0] * T), Image.BILINEAR))
    big = big[y0 * T:y1 * T, x0 * T:x1 * T]
    out = np.zeros(big.shape + (4,), np.uint8)
    out[:] = C("#235a98")
    out[big < 6.0] = C("#2a68ab")
    out[big < 3.2] = C("#3380c2")
    out[big < 1.4] = C("#4aa0d8")
    edge = (big > 1.25) & (big < 1.42)
    out[edge] = C("#6cb8e6")
    return out


def render_full(at, ground, decor, path, crop=None):
    """Compose the tilemap into one image (for previews / the world map screen)."""
    atl = np.array(at.image())
    H, W = ground.shape
    x0, y0, x1, y1 = crop if crop else (0, 0, W, H)
    out = sea_pixels(x0, y0, x1, y1)
    for y in range(y0, y1):
        for x in range(x0, x1):
            for layer in (ground, decor):
                i = layer[y, x]
                if i < 0:
                    continue
                r, c = divmod(int(i), COLS)
                tile = atl[r * T:(r + 1) * T, c * T:(c + 1) * T]
                dst = out[(y - y0) * T:(y - y0 + 1) * T, (x - x0) * T:(x - x0 + 1) * T]
                a = tile[:, :, 3:4].astype(np.float32) / 255
                dst[:, :, :3] = (dst[:, :, :3] * (1 - a) + tile[:, :, :3] * a).astype(np.uint8)
                dst[:, :, 3] = np.maximum(dst[:, :, 3], tile[:, :, 3])
    Image.fromarray(out, "RGBA").save(path)


if __name__ == "__main__":
    d, at, ground, decor, walk, corners = build()
    out = os.path.join(os.path.dirname(__file__), "_preview")
    at.image().resize((COLS * T * 3, ((len(at.tiles) + COLS - 1) // COLS) * T * 3), Image.NEAREST).save(os.path.join(out, "ow_atlas.png"))
    render_full(at, ground, decor, os.path.join(out, "ow_crop_center.png"), (118, 82, 168, 116))
    render_full(at, ground, decor, os.path.join(out, "ow_crop_ne.png"), (190, 14, 240, 48))
    render_full(at, ground, decor, os.path.join(out, "ow_crop_w.png"), (20, 100, 70, 134))
    print("tiles:", len(at.tiles))
