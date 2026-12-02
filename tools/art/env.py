"""Environment pixel art: buildings, props and ground for the Lantern Village.

Everything is drawn in "neutral evening" colours.  The night mood (blue
ambient + warm lantern light) is applied in Godot with CanvasModulate and
PointLight2D, exactly like the reference screenshots.
"""
from __future__ import annotations

import math
import random
from typing import Dict, List, Tuple

import numpy as np

from pixel import C, Canvas, RGBA, mix, text_mask, tint_mask

P: Dict[str, RGBA] = {
    # outlines
    "ol": C("1d1418"), "ol2": C("2a1d1c"),
    # slate roof
    "rf_o": C("1b1f2e"), "rf_d": C("2a3246"), "rf_m": C("3a4560"), "rf_l": C("4f5c7c"), "rf_h": C("6c7a9c"),
    # terracotta roof
    "tc_o": C("4a1a12"), "tc_d": C("8a3420"), "tc_m": C("b64c2c"), "tc_l": C("d8703e"), "tc_h": C("f09a5c"),
    # dark wood
    "wd_o": C("1e130d"), "wd_d": C("34221a"), "wd_m": C("543623"), "wd_l": C("764d30"), "wd_h": C("966641"),
    # natural wood
    "lw_d": C("6a4528"), "lw_m": C("8f633b"), "lw_l": C("b2834f"), "lw_h": C("d0a46a"),
    # plaster
    "pl_d": C("b3a68e"), "pl_m": C("d8cdb4"), "pl_l": C("ebe2cc"), "pl_h": C("f8f2e2"),
    # lit paper / warm light
    "pp_d": C("e2a54c"), "pp_m": C("f6cf78"), "pp_l": C("ffe6a6"), "pp_h": C("fff5d6"),
    # unlit paper
    "pu_d": C("b8ab90"), "pu_m": C("d6ccb4"), "pu_l": C("e8e0cc"),
    # reds
    "rd_o": C("3e0f12"), "rd_d": C("82201e"), "rd_m": C("b8322a"), "rd_l": C("da5038"), "rd_h": C("f28660"),
    # stone
    "st_o": C("24242c"), "st_d": C("54545f"), "st_m": C("767682"), "st_l": C("9a9aa6"), "st_h": C("bebec8"),
    # greens
    "gn_o": C("142218"), "gn_d": C("244028"), "gn_m": C("34603a"), "gn_l": C("4b8248"), "gn_h": C("6ea85a"),
    # white cloth
    "wh_d": C("bfb6a8"), "wh_m": C("e8e2d6"), "wh_l": C("fbf8f2"),
    # navy cloth
    "nv_d": C("1c2438"), "nv_m": C("2b3854"), "nv_l": C("3f5276"),
    # gold
    "au_d": C("8e5f16"), "au_m": C("cf9a2e"), "au_l": C("f2c85a"), "au_h": C("fde39a"),
    # purple flowers
    "fl_p": C("8a4fb0"), "fl_pl": C("b884d8"), "fl_r": C("d8404a"), "fl_rl": C("f07a6a"), "fl_y": C("f2d060"),
    "fl_pk": C("f0a0b8"), "fl_w": C("f6f0f6"),
}


def col(k: str) -> RGBA:
    return P[k]


# ---------------------------------------------------------------- primitives
def wood_post(cv: Canvas, x: int, y: int, h: int, w: int = 3, pal="wd"):
    o, d, m, l = P[pal + "_o"] if pal + "_o" in P else P["wd_o"], P[pal + "_d"], P[pal + "_m"], P[pal + "_l"]
    cv.rect(x, y, w, h, m)
    cv.vline(x, y, y + h - 1, o)
    cv.vline(x + w - 1, y, y + h - 1, o)
    if w >= 3:
        cv.vline(x + 1, y, y + h - 1, l)
    if w >= 4:
        cv.vline(x + w - 2, y, y + h - 1, d)


def wood_beam(cv: Canvas, x: int, y: int, w: int, h: int = 3, pal="wd"):
    o, d, m, l = P["wd_o"], P[pal + "_d"], P[pal + "_m"], P[pal + "_l"]
    cv.rect(x, y, w, h, m)
    cv.hline(x, x + w - 1, y, o)
    cv.hline(x, x + w - 1, y + h - 1, o)
    if h >= 3:
        cv.hline(x, x + w - 1, y + 1, l)
    if h >= 4:
        cv.hline(x, x + w - 1, y + h - 2, d)


def plaster(cv: Canvas, x: int, y: int, w: int, h: int, seed=0, eave_shadow=3):
    cv.rect(x, y, w, h, P["pl_m"])
    r = random.Random(seed)
    # top shadow from eaves
    for i in range(eave_shadow):
        cv.hline(x, x + w - 1, y + i, mix(P["pl_d"], P["pl_m"], i / eave_shadow))
    # soft speckles
    for _ in range(w * h // 40):
        px, py = r.randrange(x, x + w), r.randrange(y + eave_shadow, y + h)
        cv.px(px, py, P["pl_l"])
    cv.hline(x, x + w - 1, y + h - 1, P["pl_d"])


def planks(cv: Canvas, x: int, y: int, w: int, h: int, pal="wd", vertical=True, seed=0):
    r = random.Random(seed)
    d, m, l = P[pal + "_d"], P[pal + "_m"], P[pal + "_l"]
    cv.rect(x, y, w, h, m)
    if vertical:
        for i in range(x, x + w, 4):
            cv.vline(i, y, y + h - 1, d)
            if i + 1 < x + w:
                cv.vline(i + 1, y, y + h - 1, l)
            # knots / grain
            for _ in range(h // 10):
                gy = r.randrange(y, y + h)
                if i + 2 < x + w:
                    cv.px(i + 2, gy, d)
    else:
        for j in range(y, y + h, 4):
            cv.hline(x, x + w - 1, j, d)
            if j + 1 < y + h:
                cv.hline(x, x + w - 1, j + 1, l)
            for _ in range(w // 10):
                gx = r.randrange(x, x + w)
                if j + 2 < y + h:
                    cv.px(gx, j + 2, d)


def roof_slate(cv: Canvas, x: int, y: int, w: int, h: int, inset: int = 6, pal="rf", ridge=True, tile_w=4,
               ends=True, eave_round=True):
    """3/4-view tiled roof (trapezoid) with vertical tile ridges and a ridge beam."""
    o, d, m, l, hi = (P[pal + s] for s in ("_o", "_d", "_m", "_l", "_h"))
    top = y + (4 if ridge else 0)
    poly = [(x + inset, top), (x + w - 1 - inset, top), (x + w - 1, y + h - 4), (x, y + h - 4)]
    cv.poly(poly, m)
    # tile columns
    for i in range(x, x + w, tile_w):
        for yy in range(top, y + h - 4):
            t = (yy - top) / max(1, (y + h - 4 - top))
            lx = x + inset * (1 - t)
            rx = x + w - 1 - inset * (1 - t)
            if lx <= i <= rx:
                cv.px(i, yy, d)
            if lx <= i + 1 <= rx:
                cv.px(i + 1, yy, l)
    # horizontal tile overlap bands
    for yy in range(top + 4, y + h - 4, 5):
        t = (yy - top) / max(1, (y + h - 4 - top))
        lx = int(x + inset * (1 - t))
        rx = int(x + w - 1 - inset * (1 - t))
        cv.hline(lx, rx, yy, d)
        for i in range(lx, rx, tile_w):
            cv.px(i + 1, yy - 1, hi)
    # light gradient near the ridge
    for yy in range(top, min(top + 3, y + h - 4)):
        t = (yy - top) / max(1, (y + h - 4 - top))
        lx = int(x + inset * (1 - t))
        rx = int(x + w - 1 - inset * (1 - t))
        for i in range(lx, rx + 1):
            if cv.get(i, yy) == m:
                cv.px(i, yy, l)
    # edges
    cv.line(x + inset, top, x, y + h - 4, o)
    cv.line(x + w - 1 - inset, top, x + w - 1, y + h - 4, o)
    # eave tile ends (round)
    ey = y + h - 4
    cv.rect(x, ey, w, 3, d)
    if eave_round:
        for i in range(x + 1, x + w - 1, tile_w):
            cv.px(i, ey, hi)
            cv.px(i + 1, ey, l)
            cv.px(i, ey + 1, l)
            cv.px(i + 1, ey + 1, m)
            cv.px(i + 2, ey + 1, d)
            cv.px(i + 3 if i + 3 < x + w else i, ey + 2, o)
    cv.hline(x, x + w - 1, ey + 2, o)
    # fascia board below
    cv.hline(x, x + w - 1, ey + 3, P["wd_d"])
    if ridge:
        cv.rect(x + inset - 2, y, w - 2 * inset + 4, 5, d)
        cv.hline(x + inset - 2, x + w - inset + 1, y, o)
        cv.hline(x + inset - 1, x + w - inset, y + 1, hi)
        cv.hline(x + inset - 1, x + w - inset, y + 2, l)
        cv.hline(x + inset - 2, x + w - inset + 1, y + 4, o)
        if ends:
            for ex in (x + inset - 4, x + w - inset - 1):
                cv.rect(ex, y - 2, 5, 6, m)
                cv.frame(ex, y - 2, 5, 6, o)
                cv.px(ex + 1, y - 1, hi)
                cv.px(ex + 2, y - 1, l)
                cv.px(ex + 2, y + 1, d)


def roof_awning(cv: Canvas, x: int, y: int, w: int, h: int, pal="tc"):
    """Short tiled awning seen from the front, with a scalloped edge."""
    o, d, m, l, hi = (P[pal + s] for s in ("_o", "_d", "_m", "_l", "_h"))
    cv.rect(x, y, w, h, m)
    for yy in range(y, y + h - 3, 3):
        cv.hline(x, x + w - 1, yy, d)
        for i in range(x + (yy // 3) % 2 * 2, x + w, 4):
            cv.px(i, yy + 1, l)
            cv.px(i + 1, yy + 1, hi)
    # scallops
    ey = y + h - 3
    for i in range(x, x + w, 4):
        cv.rect(i, ey, 4, 2, m)
        cv.px(i + 1, ey, hi)
        cv.px(i + 2, ey, l)
        cv.px(i, ey + 2, o)
        cv.px(i + 3, ey + 1, d)
        cv.px(i + 1, ey + 2, d)
        cv.px(i + 2, ey + 2, d)
    cv.hline(x, x + w - 1, y, o)
    cv.vline(x, y, y + h - 1, o)
    cv.vline(x + w - 1, y, y + h - 1, o)
    cv.hline(x, x + w - 1, y + h, o)


def lattice_window(cv: Canvas, x: int, y: int, w: int, h: int, lit=True, kind="koshi"):
    """Wooden lattice window or sliding door with warm paper behind."""
    pd, pm, pl = (P["pp_d"], P["pp_m"], P["pp_l"]) if lit else (P["pu_d"], P["pu_m"], P["pu_l"])
    cv.rect(x, y, w, h, pm)
    # light gradient (brighter in the middle)
    for yy in range(y, y + h):
        t = abs((yy - y) / max(1, h - 1) - 0.45)
        if t < 0.2:
            cv.hline(x, x + w - 1, yy, pl)
    cv.hline(x, x + w - 1, y + h - 1, pd)
    if kind == "koshi":  # thin vertical slats
        for i in range(x + 1, x + w - 1, 2):
            cv.vline(i, y, y + h - 1, P["wd_m"])
    elif kind == "shoji":  # grid
        for i in range(x + 3, x + w - 1, 4):
            cv.vline(i, y, y + h - 1, P["wd_l"])
        for j in range(y + 4, y + h - 1, 5):
            cv.hline(x, x + w - 1, j, P["wd_l"])
    elif kind == "round":
        pass
    cv.frame(x - 1, y - 1, w + 2, h + 2, P["wd_d"])
    cv.frame(x - 2, y - 2, w + 4, h + 4, P["wd_o"])


def sliding_doors(cv: Canvas, x: int, y: int, w: int, h: int, lit=True, panels=2):
    pw = w // panels
    for i in range(panels):
        px = x + i * pw
        cv.rect(px, y, pw, h, P["wd_m"])
        lattice_window(cv, px + 2, y + 2, pw - 4, h - 9, lit, "shoji")
        cv.rect(px + 2, y + h - 6, pw - 4, 5, P["wd_d"])
        cv.hline(px + 2, px + pw - 3, y + h - 6, P["wd_l"])
        cv.frame(px, y, pw, h, P["wd_o"])


def noren(cv: Canvas, x: int, y: int, w: int, h: int, base="rd", text: str = "", text_col=None, panels=3):
    d, m, l = P[base + "_d"], P[base + "_m"], P[base + "_l"]
    cv.rect(x - 1, y - 1, w + 2, 2, P["wd_d"])  # rod
    pw = w // panels
    for i in range(panels):
        px = x + i * pw
        cv.rect(px, y, pw - 1, h, m)
        cv.vline(px, y, y + h - 1, l)
        cv.vline(px + pw - 2, y, y + h - 1, d)
        cv.hline(px, px + pw - 2, y + h - 1, d)
    if text:
        tm = text_mask(text, 12 if h < 16 else 16)
        tc = text_col or P["wh_l"]
        cv.blit(tint_mask(tm, tc), x + (w - tm.w) // 2, y + max(1, (h - tm.h) // 2))
    # outline
    cv.frame(x - 1, y - 1, w + 2, h + 1, P["ol"])


def kanban(cv: Canvas, x: int, y: int, text: str, size=16, board="wd", text_col=None, pad=3, vertical=False,
           frame_col=None) -> Tuple[int, int]:
    tm = text_mask(text, size, vertical=vertical)
    w, h = tm.w + pad * 2, tm.h + pad * 2
    d, m, l = P[board + "_d"], P[board + "_m"], P[board + "_l"]
    cv.rect(x, y, w, h, d)
    cv.rect(x + 1, y + 1, w - 2, h - 2, m)
    cv.hline(x + 1, x + w - 2, y + 1, l)
    cv.frame(x, y, w, h, frame_col or P["wd_o"])
    cv.blit(tint_mask(tm, text_col or P["pl_h"]), x + pad, y + pad)
    return w, h


def paper_lantern(cv: Canvas, x: int, y: int, w: int = 8, h: int = 11, color="rd", lit=True, text: str = ""):
    """Chochin paper lantern; (x, y) = top-left."""
    if lit:
        d, m, l, hi = P[color + "_m"], P[color + "_l"], P[color + "_h"], P["pp_h"]
    else:
        d, m, l, hi = P[color + "_d"], P[color + "_m"], P[color + "_l"], P[color + "_l"]
    cv.rect(x + 1, y, w - 2, 2, P["wd_o"])
    cv.ellipse(x, y + 1, w, h - 2, m)
    for j in range(y + 3, y + h - 2, 2):  # ribs
        cv.hline(x + 1, x + w - 2, j, d)
    cv.vline(x + w // 2 - 1, y + 3, y + h - 4, l)
    if lit:
        cv.px(x + w // 2 - 1, y + h // 2, hi)
    cv.ellipse(x, y + 1, w, h - 2, (0, 0, 0, 0), outline=P["rd_o"] if color == "rd" else P["ol"])
    cv.rect(x + 1, y + h - 2, w - 2, 2, P["wd_o"])


def nobori(cv: Canvas, x: int, y: int, h: int, base="rd", text="", emblem=True):
    """Tall vertical banner on a pole; (x,y) = top of pole."""
    cv.vline(x, y, y + h, P["wd_d"])
    cv.vline(x + 1, y, y + h, P["wd_l"])
    w = 9
    bx = x + 2
    cv.rect(bx, y + 2, w, h - 14, P[base + "_m"])
    cv.vline(bx, y + 2, y + h - 13, P[base + "_l"])
    cv.vline(bx + w - 1, y + 2, y + h - 13, P[base + "_d"])
    cv.hline(bx, bx + w - 1, y + 2, P["wh_m"])
    cv.hline(x, bx + w, y + 1, P["wd_d"])
    if emblem:
        cv.ellipse(bx + 1, y + 5, 7, 7, P["wh_l"])
        cv.ellipse(bx + 2, y + 6, 5, 5, P[base + "_m"])
        cv.px(bx + 4, y + 8, P["wh_l"])
    if text:
        tm = text_mask(text, 12, vertical=True)
        cv.blit(tint_mask(tm, P["wh_l"]), bx + (w - tm.w) // 2, y + 14)
    cv.frame(bx - 1, y + 1, w + 2, h - 13, P["rd_o"] if base == "rd" else P["ol"])


def foundation(cv: Canvas, x: int, y: int, w: int, h: int = 4):
    cv.rect(x, y, w, h, P["st_m"])
    cv.hline(x, x + w - 1, y, P["st_l"])
    cv.hline(x, x + w - 1, y + h - 1, P["st_d"])
    for i in range(x + 3, x + w, 7):
        cv.vline(i, y + 1, y + h - 2, P["st_d"])
    cv.frame(x, y, w, h, P["st_o"])


def potted_plant(cv: Canvas, x: int, y: int, kind="flower", flower="fl_p"):
    """Small wooden planter with plant. (x,y) bottom-left corner of pot."""
    pw, ph = 10, 6
    cv.rect(x, y - ph, pw, ph, P["lw_m"])
    cv.hline(x, x + pw - 1, y - ph, P["lw_h"])
    cv.vline(x + 3, y - ph + 1, y - 1, P["lw_d"])
    cv.vline(x + 6, y - ph + 1, y - 1, P["lw_d"])
    cv.frame(x, y - ph, pw, ph, P["wd_o"])
    if kind == "flower":
        r = random.Random(x * 7 + y)
        cv.ellipse(x - 1, y - ph - 9, pw + 2, 11, P["gn_m"])
        for _ in range(10):
            fx, fy = x + r.randrange(0, pw), y - ph - 8 + r.randrange(0, 8)
            cv.px(fx, fy, P[flower])
            cv.px(fx + 1, fy, P[flower + "l"] if flower + "l" in P else P["fl_w"])
        for _ in range(6):
            cv.px(x + r.randrange(0, pw), y - ph - r.randrange(1, 4), P["gn_d"])
        cv.ellipse(x - 1, y - ph - 9, pw + 2, 11, (0, 0, 0, 0), outline=P["gn_o"])
    elif kind == "pine":
        cv.vline(x + 4, y - ph - 6, y - ph, P["wd_m"])
        cv.vline(x + 5, y - ph - 4, y - ph, P["wd_d"])
        for (cx, cy, rw) in ((x - 2, y - ph - 10, 8), (x + 4, y - ph - 14, 9), (x + 1, y - ph - 18, 8)):
            cv.ellipse(cx, cy, rw, 5, P["gn_m"])
            cv.hline(cx + 1, cx + rw - 2, cy + 1, P["gn_l"])
            cv.hline(cx + 2, cx + rw - 3, cy + 4, P["gn_d"])
            cv.ellipse(cx, cy, rw, 5, (0, 0, 0, 0), outline=P["gn_o"])


def stool(cv: Canvas, x: int, y: int):
    """Round wooden stool, (x,y) top-left; 8x8."""
    cv.rect(x + 1, y + 3, 1, 5, P["wd_d"])
    cv.rect(x + 6, y + 3, 1, 5, P["wd_d"])
    cv.rect(x + 3, y + 4, 1, 4, P["wd_m"])
    cv.ellipse(x, y, 8, 4, P["lw_l"], outline=P["wd_o"])
    cv.hline(x + 2, x + 5, y + 1, P["lw_h"])


# ---------------------------------------------------------------- buildings
class Building:
    def __init__(self, name: str, cv: Canvas, depth: int, lights: List[Tuple[int, int, str]] | None = None,
                 door: Tuple[int, int] | None = None, solid: Tuple[int, int, int, int] | None = None):
        self.name = name
        self.cv = cv
        self.depth = depth  # collision depth (px) measured up from the bottom edge
        self.lights = lights or []  # (x, y, kind) light anchors in image coordinates
        self.door = door
        self.solid = solid


def ramen_shop() -> Building:
    W, H = 128, 118
    cv = Canvas(W, H)
    lights = []
    # back upper structure
    roof_slate(cv, 4, 22, 120, 30, inset=8)
    plaster(cv, 10, 52, 108, 20, seed=1)
    for px in (10, 40, 64, 88, 115):
        wood_post(cv, px, 52, 20)
    wood_beam(cv, 8, 50, 112, 3)
    # long signboard
    sw, sh = kanban(cv, 30, 56, "らーめん 月見", 12, board="wd", text_col=P["pp_l"])
    lights.append((30 + sw // 2, 62, "sign"))
    # front awning (terracotta)
    roof_awning(cv, 0, 72, 128, 12)
    # shop front
    cv.rect(4, 85, 120, 28, P["wd_d"])
    plaster(cv, 4, 85, 18, 28, seed=2)
    plaster(cv, 106, 85, 18, 28, seed=3)
    # interior (warm light)
    cv.rect(22, 85, 84, 28, P["pp_d"])
    cv.rect(22, 85, 84, 10, P["pp_m"])
    for i in range(24, 104, 9):  # shelves with bowls
        cv.rect(i, 88, 6, 2, P["wh_m"])
        cv.px(i + 2, 87, P["rd_m"])
    cv.rect(22, 97, 84, 2, P["wd_m"])
    # noren with text
    noren(cv, 24, 85, 80, 12, base="wh", text="ラーメン", text_col=P["rd_m"], panels=4)
    # counter
    cv.rect(18, 102, 92, 5, P["lw_m"])
    cv.hline(18, 109, 102, P["lw_h"])
    cv.hline(18, 109, 106, P["lw_d"])
    cv.frame(18, 101, 92, 7, P["wd_o"])
    cv.rect(20, 108, 88, 5, P["wd_m"])
    for i in range(22, 108, 6):
        cv.vline(i, 108, 112, P["wd_d"])
    # bowls on the counter
    for bx in (34, 58, 84):
        cv.ellipse(bx, 99, 7, 4, P["wh_l"], outline=P["ol"])
        cv.hline(bx + 1, bx + 5, 100, P["au_l"])
    for px in (4, 22, 104, 121):
        wood_post(cv, px, 84, 30)
    foundation(cv, 2, 113, 124, 5)
    # red lanterns hanging from the awning
    for lx in (8, 112):
        paper_lantern(cv, lx, 86, 8, 11, "rd", True)
        lights.append((lx + 4, 92, "lantern"))
    lights.append((64, 96, "window"))
    return Building("ramen", cv, depth=40, lights=lights, door=(64, 118))


def ryokan() -> Building:
    W, H = 176, 168
    cv = Canvas(W, H)
    lights = []
    roof_slate(cv, 0, 6, 176, 40, inset=12)
    # 2nd floor
    plaster(cv, 8, 46, 160, 40, seed=4, eave_shadow=4)
    wood_beam(cv, 6, 44, 164, 3)
    for px in (8, 46, 86, 126, 165):
        wood_post(cv, px, 46, 40)
    for wx in (16, 54, 134):
        lattice_window(cv, wx + 2, 54, 24, 18, True, "koshi")
        lights.append((wx + 14, 63, "window"))
    # big hanging moon sign between posts (original artwork: moon + cat silhouette)
    sx, sy, sw, sh = 92, 50, 32, 30
    cv.rect(sx, sy, sw, sh, P["nv_m"])
    cv.frame(sx, sy, sw, sh, P["au_d"])
    cv.frame(sx + 1, sy + 1, sw - 2, sh - 2, P["au_m"])
    cv.ellipse(sx + 6, sy + 5, 12, 12, P["au_h"])
    cv.ellipse(sx + 9, sy + 4, 11, 11, P["nv_m"])  # crescent
    for st in ((sx + 24, sy + 6), (sx + 21, sy + 12), (sx + 26, sy + 17)):
        cv.px(st[0], st[1], P["au_l"])
    # sleeping cat silhouette (white loaf)
    cv.ellipse(sx + 6, sy + 19, 20, 8, P["wh_l"])
    cv.poly([(sx + 20, sy + 20), (sx + 22, sy + 16), (sx + 24, sy + 20)], P["wh_l"])
    cv.poly([(sx + 23, sy + 20), (sx + 25, sy + 16), (sx + 26, sy + 21)], P["wh_l"])
    cv.hline(sx + 20, sx + 23, sy + 23, P["ol"])
    lights.append((sx + 16, sy + 15, "sign"))
    # mid roof (eave between floors)
    roof_slate(cv, 0, 84, 176, 20, inset=0, ridge=False)
    # ground floor
    cv.rect(6, 104, 164, 58, P["wd_m"])
    plaster(cv, 6, 104, 164, 58, seed=5, eave_shadow=5)
    for px in (6, 40, 70, 106, 136, 167):
        wood_post(cv, px, 104, 58)
    # entrance sliding doors (lit)
    sliding_doors(cv, 72, 118, 34, 42, True, 2)
    lights.append((89, 136, "door"))
    # sign above entrance
    kw, kh = kanban(cv, 72, 105, "旅館", 12, board="wd", text_col=P["pl_h"])
    # side lattice windows
    for wx in (12, 142):
        lattice_window(cv, wx + 2, 116, 20, 26, True, "koshi")
        lights.append((wx + 12, 129, "window"))
    # small side sign
    kanban(cv, 112, 118, "宿", 12, board="lw", text_col=P["wd_o"], vertical=True)
    # price board
    bx, by = 44, 126
    cv.rect(bx, by, 22, 26, P["wd_d"])
    cv.frame(bx, by, 22, 26, P["wd_o"])
    cv.rect(bx + 2, by + 2, 18, 22, P["gn_d"])
    for j in range(by + 5, by + 23, 4):
        cv.hline(bx + 4, bx + 17, j, P["pl_l"])
        cv.px(bx + 15, j, P["au_l"])
    foundation(cv, 4, 160, 168, 6)
    # lanterns at entrance
    paper_lantern(cv, 62, 108, 8, 11, "rd", True)
    paper_lantern(cv, 108, 108, 8, 11, "rd", True)
    lights.append((66, 114, "lantern"))
    lights.append((112, 114, "lantern"))
    return Building("ryokan", cv, depth=60, lights=lights, door=(89, 168))


def tea_house() -> Building:
    W, H = 112, 104
    cv = Canvas(W, H)
    lights = []
    roof_slate(cv, 0, 10, 112, 34, inset=10, pal="rf")
    plaster(cv, 6, 44, 100, 54, seed=6)
    wood_beam(cv, 4, 42, 104, 3)
    for px in (6, 36, 72, 103):
        wood_post(cv, px, 44, 54)
    # open front with noren (indigo) and lit interior
    cv.rect(39, 52, 33, 44, P["pp_m"])
    cv.rect(39, 52, 33, 6, P["pp_d"])
    noren(cv, 40, 52, 31, 16, base="nv", text="茶", text_col=P["wh_l"], panels=3)
    cv.rect(39, 84, 33, 12, P["lw_d"])
    cv.hline(39, 71, 84, P["lw_l"])
    lights.append((55, 70, "door"))
    # round window (marumado)
    cv.ellipse(12, 52, 20, 20, P["wd_o"])
    cv.ellipse(13, 53, 18, 18, P["pp_m"])
    for i in range(15, 31, 4):
        cv.vline(i, 54, 70, P["wd_l"])
    cv.hline(13, 30, 62, P["wd_l"])
    lights.append((22, 62, "window"))
    # dango sign
    kanban(cv, 78, 50, "団子", 12, board="lw", text_col=P["wd_o"], vertical=True)
    foundation(cv, 4, 98, 104, 5)
    paper_lantern(cv, 92, 76, 8, 11, "rd", True, "")
    lights.append((96, 82, "lantern"))
    return Building("tea", cv, depth=36, lights=lights, door=(55, 104))


def weapon_shop() -> Building:
    W, H = 112, 104
    cv = Canvas(W, H)
    lights = []
    roof_slate(cv, 0, 8, 112, 34, inset=10)
    planks(cv, 6, 42, 100, 56, pal="wd", vertical=True, seed=7)
    wood_beam(cv, 4, 40, 104, 3)
    for px in (6, 103):
        wood_post(cv, px, 42, 56)
    # shop window display with weapons
    cv.rect(14, 54, 50, 30, P["pp_m"])
    cv.frame(13, 53, 52, 32, P["wd_o"])
    for i, kx in enumerate(range(18, 60, 10)):  # kunai
        cv.vline(kx, 58, 66, P["st_l"])
        cv.vline(kx + 1, 58, 66, P["st_h"])
        cv.px(kx, 57, P["st_h"])
        cv.rect(kx, 67, 2, 4, P["wd_o"])
        cv.px(kx, 71, P["au_m"])
    for sx in (22, 38, 54):  # shuriken
        cx, cy = sx, 78
        cv.rect(cx - 1, cy - 1, 3, 3, P["st_l"])
        cv.px(cx, cy - 3, P["st_h"]); cv.px(cx, cy - 2, P["st_m"])
        cv.px(cx, cy + 3, P["st_d"]); cv.px(cx, cy + 2, P["st_m"])
        cv.px(cx - 3, cy, P["st_l"]); cv.px(cx - 2, cy, P["st_m"])
        cv.px(cx + 3, cy, P["st_d"]); cv.px(cx + 2, cy, P["st_m"])
        cv.px(cx, cy, P["st_o"])
    lights.append((39, 69, "window"))
    # door with noren
    cv.rect(72, 54, 28, 42, P["pp_d"])
    noren(cv, 72, 54, 28, 18, base="nv", text="武", text_col=P["wh_l"], panels=2)
    cv.frame(71, 53, 30, 44, P["wd_o"])
    lights.append((86, 76, "door"))
    kw, kh = kanban(cv, 34, 44, "武器", 12, board="wd", text_col=P["au_l"])
    foundation(cv, 4, 98, 104, 5)
    return Building("weapons", cv, depth=36, lights=lights, door=(86, 104))


def house(seed=0, w=96, color_roof="rf", lit=True) -> Building:
    r = random.Random(seed)
    W, H = w, 96
    cv = Canvas(W, H)
    lights = []
    roof_slate(cv, 0, 8, W, 34, inset=10, pal=color_roof)
    plaster(cv, 6, 42, W - 12, 48, seed=seed)
    wood_beam(cv, 4, 40, W - 8, 3)
    posts = [6, W // 2 - 1, W - 9]
    for px in posts:
        wood_post(cv, px, 42, 48)
    # lower wooden wainscot
    planks(cv, 9, 74, W - 18, 16, pal="wd", vertical=True, seed=seed + 1)
    for px in posts:
        wood_post(cv, px, 42, 48)
    # door
    dx = W // 2 + 6 if r.random() < 0.5 else 14
    sliding_doors(cv, dx, 52, 24, 38, lit, 2)
    if lit:
        lights.append((dx + 12, 70, "door"))
    # window
    wx = 14 if dx > W // 2 else W // 2 + 8
    lattice_window(cv, wx, 52, 20, 14, lit and r.random() < 0.8, "koshi")
    if lit:
        lights.append((wx + 10, 59, "window"))
    foundation(cv, 4, 90, W - 8, 5)
    return Building(f"house{seed}", cv, depth=34, lights=lights, door=(dx + 12, 96))


def academy() -> Building:
    W, H = 192, 156
    cv = Canvas(W, H)
    lights = []
    roof_slate(cv, 0, 6, 192, 40, inset=14)
    # gable crest with the village emblem (lantern) in gold
    cx = 96
    cv.ellipse(cx - 9, 14, 18, 18, P["au_d"])
    cv.ellipse(cx - 8, 15, 16, 16, P["au_m"])
    cv.ellipse(cx - 5, 18, 10, 10, P["rd_m"])
    cv.rect(cx - 3, 17, 6, 2, P["wd_o"])
    cv.rect(cx - 3, 27, 6, 2, P["wd_o"])
    cv.px(cx - 1, 22, P["au_h"])
    plaster(cv, 8, 46, 176, 36, seed=9, eave_shadow=4)
    wood_beam(cv, 6, 44, 180, 3)
    for px in (8, 52, 94, 136, 181):
        wood_post(cv, px, 46, 36)
    for wx in (14, 58, 142):
        lattice_window(cv, wx + 4, 54, 28, 18, True, "shoji")
        lights.append((wx + 18, 63, "window"))
    kanban(cv, 100, 52, "忍", 16, board="wd", text_col=P["au_l"])
    roof_slate(cv, 0, 82, 192, 18, inset=0, ridge=False)
    plaster(cv, 6, 100, 180, 50, seed=10, eave_shadow=5)
    for px in (6, 46, 76, 112, 142, 183):
        wood_post(cv, px, 100, 50)
    sliding_doors(cv, 78, 108, 34, 42, True, 2)
    lights.append((95, 126, "door"))
    kanban(cv, 78, 101, "学校", 12, board="wd", text_col=P["pl_h"])
    for wx in (12, 148):
        lattice_window(cv, wx + 2, 112, 26, 22, True, "koshi")
        lights.append((wx + 15, 123, "window"))
    foundation(cv, 4, 150, 184, 6)
    for nx in (50, 132):
        nobori(cv, nx, 92, 54, "rd", "", True)
    return Building("academy", cv, depth=60, lights=lights, door=(95, 156))


def pagoda() -> Building:
    """Elder's tower: three stacked roofs, red lacquer posts, golden lantern crest."""
    W, H = 144, 220
    cv = Canvas(W, H)
    lights = []
    # spire
    cv.rect(70, 0, 4, 14, P["au_m"])
    cv.vline(70, 0, 13, P["au_d"])
    cv.vline(72, 0, 13, P["au_l"])
    for j in range(3, 12, 3):
        cv.rect(68, j, 8, 1, P["au_l"])
    # tier 3
    roof_slate(cv, 34, 12, 76, 26, inset=10)
    cv.rect(44, 38, 56, 26, P["rd_m"])
    for px in (44, 60, 82, 97):
        wood_post(cv, px, 38, 26, 3, pal="rd")
    lattice_window(cv, 64, 44, 16, 14, True, "shoji")
    lights.append((72, 51, "window"))
    # tier 2
    roof_slate(cv, 18, 60, 108, 30, inset=10)
    cv.rect(28, 90, 88, 34, P["pl_m"])
    plaster(cv, 28, 90, 88, 34, seed=11)
    for px in (28, 52, 90, 113):
        wood_post(cv, px, 90, 34, 3, pal="rd")
    for wx in (34, 94):
        lattice_window(cv, wx + 2, 98, 12, 16, True, "koshi")
        lights.append((wx + 8, 106, "window"))
    # emblem disc
    cv.ellipse(58, 94, 28, 28, P["au_d"])
    cv.ellipse(59, 95, 26, 26, P["au_m"])
    cv.ellipse(63, 99, 18, 18, P["rd_m"])
    tm = text_mask("灯", 16)
    cv.blit(tint_mask(tm, P["au_h"]), 72 - tm.w // 2, 108 - tm.h // 2)
    lights.append((72, 108, "sign"))
    # tier 1
    roof_slate(cv, 0, 120, 144, 34, inset=12)
    plaster(cv, 8, 154, 128, 58, seed=12, eave_shadow=5)
    for px in (8, 40, 58, 86, 104, 133):
        wood_post(cv, px, 154, 58, 3, pal="rd")
    sliding_doors(cv, 58, 166, 28, 46, True, 2)
    lights.append((72, 188, "door"))
    for wx in (14, 108):
        lattice_window(cv, wx + 2, 166, 20, 26, True, "koshi")
        lights.append((wx + 12, 179, "window"))
    foundation(cv, 4, 212, 136, 8)
    return Building("pagoda", cv, depth=70, lights=lights, door=(72, 220))


def shrine() -> Building:
    W, H = 104, 92
    cv = Canvas(W, H)
    lights = []
    roof_slate(cv, 0, 4, 104, 36, inset=12, pal="rf")
    # wooden shrine body (natural wood)
    planks(cv, 10, 40, 84, 44, pal="lw", vertical=True, seed=13)
    wood_beam(cv, 8, 38, 88, 3)
    for px in (10, 30, 70, 91):
        wood_post(cv, px, 40, 44, 3, pal="rd")
    # shimenawa rope with paper streamers
    for i in range(12, 92):
        yy = 44 + int(3 * math.sin((i - 12) / 80 * math.pi))
        cv.px(i, yy, P["au_l"])
        cv.px(i, yy + 1, P["au_m"])
    for sx in (24, 42, 60, 78):
        yy = 46 + int(3 * math.sin((sx - 12) / 80 * math.pi))
        cv.vline(sx, yy, yy + 6, P["wh_l"])
        cv.px(sx + 1, yy + 2, P["wh_m"])
        cv.px(sx - 1, yy + 4, P["wh_m"])
    # bell + rope
    cv.vline(52, 46, 66, P["rd_m"])
    cv.vline(53, 46, 66, P["wh_m"])
    cv.ellipse(48, 46, 9, 7, P["au_m"], outline=P["au_d"])
    # doors
    sliding_doors(cv, 33, 52, 37, 32, True, 3)
    lights.append((52, 66, "door"))
    # offering box
    cv.rect(38, 76, 28, 8, P["wd_m"])
    for i in range(40, 64, 3):
        cv.vline(i, 76, 80, P["wd_d"])
    cv.frame(38, 76, 28, 8, P["wd_o"])
    foundation(cv, 6, 84, 92, 6)
    return Building("shrine", cv, depth=34, lights=lights, door=(52, 92))


def gate() -> Building:
    """Village gate: big wooden portal with a small roof and a sign."""
    W, H = 128, 92
    cv = Canvas(W, H)
    roof_slate(cv, 0, 2, 128, 22, inset=6)
    wood_beam(cv, 6, 24, 116, 6)
    wood_beam(cv, 10, 36, 108, 4)
    for px in (12, 110):
        wood_post(cv, px, 24, 66, 6)
        cv.rect(px - 2, 86, 10, 5, P["st_m"])
        cv.frame(px - 2, 86, 10, 5, P["st_o"])
    kanban(cv, 46, 26, "灯籠隠れ", 12, board="wd", text_col=P["au_l"])
    return Building("gate", cv, depth=8, lights=[(20, 50, "lantern"), (108, 50, "lantern")], door=None)


def torii() -> Building:
    W, H = 88, 76
    cv = Canvas(W, H)
    red, redd, redl = P["rd_m"], P["rd_d"], P["rd_l"]
    # kasagi (top beam, curved ends)
    cv.poly([(0, 6), (6, 2), (82, 2), (87, 6), (87, 9), (0, 9)], P["wd_o"])
    cv.rect(2, 4, 84, 4, P["ol"])
    cv.hline(4, 83, 4, P["st_d"])
    cv.rect(6, 10, 76, 5, red)
    cv.hline(6, 81, 10, redl)
    cv.hline(6, 81, 14, redd)
    cv.frame(5, 9, 78, 7, P["rd_o"])
    # nuki
    cv.rect(8, 22, 72, 4, red)
    cv.hline(8, 79, 22, redl)
    cv.frame(7, 21, 74, 6, P["rd_o"])
    # gakuzuka (center plaque)
    cv.rect(40, 15, 8, 7, P["wd_d"])
    cv.frame(40, 15, 8, 7, P["wd_o"])
    cv.px(43, 17, P["au_l"]); cv.px(44, 19, P["au_l"])
    for px in (16, 66):
        cv.rect(px, 15, 6, 58, red)
        cv.vline(px + 1, 15, 72, redl)
        cv.vline(px + 4, 15, 72, redd)
        cv.frame(px, 15, 6, 58, P["rd_o"])
        cv.rect(px - 1, 68, 8, 6, P["ol"])
        cv.hline(px, px + 5, 69, P["st_d"])
    return Building("torii", cv, depth=6, lights=[], door=None,
                    solid=None)


def market_stall(seed=0, produce="veg") -> Building:
    r = random.Random(seed)
    W, H = 64, 64
    cv = Canvas(W, H)
    # awning cloth (striped)
    for i in range(0, 64, 8):
        c1 = P["wh_m"] if (i // 8) % 2 == 0 else P["rd_m"]
        cv.poly([(i, 10), (i + 8, 10), (i + 8, 22), (i, 22)], c1)
    for i in range(0, 64, 8):
        cv.ellipse(i, 19, 8, 6, P["wh_m"] if (i // 8) % 2 == 0 else P["rd_m"])
    cv.hline(0, 63, 10, P["ol"])
    cv.rect(2, 4, 60, 6, P["wd_m"])
    cv.frame(2, 4, 60, 6, P["wd_o"])
    for px in (3, 58):
        wood_post(cv, px, 22, 36, 3)
    # table with crates
    cv.rect(2, 40, 60, 18, P["lw_m"])
    cv.hline(2, 61, 40, P["lw_h"])
    for i in range(4, 60, 6):
        cv.vline(i, 44, 57, P["lw_d"])
    cv.frame(2, 40, 60, 18, P["wd_o"])
    for bx in range(4, 58, 14):
        cv.rect(bx, 32, 12, 9, P["lw_d"])
        cv.frame(bx, 32, 12, 9, P["wd_o"])
        kinds = [("fl_r", "fl_rl"), ("gn_l", "gn_h"), ("au_m", "au_l"), ("fl_p", "fl_pl")]
        k = kinds[r.randrange(len(kinds))] if produce == "mix" else kinds[(bx // 14) % 4]
        for _ in range(6):
            fx, fy = bx + 1 + r.randrange(9), 29 + r.randrange(4)
            cv.ellipse(fx, fy, 3, 3, P[k[0]])
            cv.px(fx, fy, P[k[1]])
    return Building(f"stall{seed}", cv, depth=20, lights=[(32, 30, "lantern")], door=None)


def bathhouse() -> Building:
    W, H = 128, 108
    cv = Canvas(W, H)
    lights = []
    roof_slate(cv, 0, 6, 128, 36, inset=12)
    # chimney
    cv.rect(100, 0, 10, 20, P["st_m"])
    cv.frame(100, 0, 10, 20, P["st_o"])
    cv.hline(101, 108, 1, P["st_l"])
    plaster(cv, 6, 42, 116, 58, seed=14)
    wood_beam(cv, 4, 40, 120, 3)
    for px in (6, 44, 82, 119):
        wood_post(cv, px, 42, 58)
    # noren with ゆ (hot water) in blue and red (men/women)
    cv.rect(48, 54, 32, 44, P["pp_d"])
    noren(cv, 48, 54, 15, 20, base="nv", text="ゆ", panels=1)
    noren(cv, 65, 54, 15, 20, base="rd", text="ゆ", panels=1)
    lights.append((64, 76, "door"))
    kanban(cv, 46, 44, "銭湯", 12, board="wd", text_col=P["pl_h"])
    for wx in (12, 88):
        lattice_window(cv, wx + 2, 56, 24, 18, True, "koshi")
        lights.append((wx + 14, 65, "window"))
    foundation(cv, 4, 100, 120, 6)
    return Building("bath", cv, depth=36, lights=lights, door=(64, 108))


def warehouse(seed=0) -> Building:
    W, H = 96, 100
    cv = Canvas(W, H)
    roof_slate(cv, 0, 6, 96, 34, inset=8)
    plaster(cv, 6, 40, 84, 54, seed=seed)
    # namako wall pattern (diagonal tiles) on lower part
    for yy in range(66, 92, 6):
        for xx in range(8, 88, 6):
            cv.rect(xx, yy, 5, 5, P["st_d"])
            cv.px(xx + 2, yy + 2, P["pl_l"])
            cv.px(xx + 1, yy + 2, P["pl_l"]); cv.px(xx + 3, yy + 2, P["pl_l"])
            cv.px(xx + 2, yy + 1, P["pl_l"]); cv.px(xx + 2, yy + 3, P["pl_l"])
    cv.rect(36, 50, 24, 42, P["wd_d"])
    planks(cv, 37, 51, 22, 40, pal="wd", vertical=True, seed=seed)
    cv.frame(36, 50, 24, 42, P["wd_o"])
    cv.rect(46, 66, 4, 4, P["au_m"])
    foundation(cv, 4, 94, 88, 5)
    return Building(f"store{seed}", cv, depth=34, lights=[], door=None)


ALL_BUILDINGS = {
    "ramen": ramen_shop, "ryokan": ryokan, "tea": tea_house, "weapons": weapon_shop, "academy": academy,
    "pagoda": pagoda, "shrine": shrine, "gate": gate, "torii": torii, "bath": bathhouse,
}


if __name__ == "__main__":
    import os
    out = os.path.join(os.path.dirname(__file__), "_preview")
    os.makedirs(out, exist_ok=True)
    bs = [ramen_shop(), ryokan(), tea_house(), weapon_shop(), house(1), house(2, 112)]
    W = sum(b.cv.w for b in bs) + 10 * len(bs)
    H = max(b.cv.h for b in bs)
    sheet = Canvas(W, H, C("7d86a6"))
    x = 0
    for b in bs:
        sheet.blit(b.cv, x, H - b.cv.h)
        x += b.cv.w + 10
    sheet.save(os.path.join(out, "buildings1.png"), 2)
    bs = [academy(), pagoda(), shrine(), gate(), torii(), market_stall(1), bathhouse(), warehouse(3)]
    W = sum(b.cv.w for b in bs) + 10 * len(bs)
    H = max(b.cv.h for b in bs)
    sheet = Canvas(W, H, C("7d86a6"))
    x = 0
    for b in bs:
        sheet.blit(b.cv, x, H - b.cv.h)
        x += b.cv.w + 10
    sheet.save(os.path.join(out, "buildings2.png"), 2)


def yatai(kind="takoyaki") -> Building:
    """Festival food stall with a cloth roof, noren and goods."""
    W, H = 60, 64
    cv = Canvas(W, H)
    roofc = {"takoyaki": "rd", "yakisoba": "nv", "kingyo": "nv", "omen": "rd"}[kind]
    text = {"takoyaki": "たこ焼", "yakisoba": "焼そば", "kingyo": "金魚", "omen": "お面"}[kind]
    # posts
    for px in (2, 55):
        wood_post(cv, px, 14, 48, 3)
    # cloth roof (slanted) with stripes
    for i in range(0, W, 6):
        c = P[roofc + "_m"] if (i // 6) % 2 == 0 else P["wh_m"]
        cv.poly([(i, 4), (i + 6, 4), (i + 6, 14), (i, 14)], c)
    cv.hline(0, W - 1, 4, P["ol"])
    cv.hline(0, W - 1, 14, P["ol"])
    cv.vline(0, 4, 14, P["ol"])
    cv.vline(W - 1, 4, 14, P["ol"])
    # front noren with text
    noren(cv, 6, 16, 48, 12, base=roofc, text=text, text_col=P["wh_l"], panels=3)
    # counter
    cv.rect(2, 44, 56, 18, P["lw_m"])
    cv.hline(2, 57, 44, P["lw_h"])
    for i in range(5, 56, 6):
        cv.vline(i, 47, 61, P["lw_d"])
    cv.frame(2, 44, 56, 18, P["wd_o"])
    # goods
    if kind == "takoyaki":
        cv.rect(10, 37, 40, 7, P["st_d"])
        cv.frame(10, 37, 40, 7, P["st_o"])
        for i in range(12, 48, 4):
            cv.ellipse(i, 38, 4, 4, P["lw_l"])
            cv.px(i + 1, 38, P["lw_h"])
    elif kind == "yakisoba":
        cv.ellipse(12, 37, 36, 8, P["st_d"], outline=P["st_o"])
        for i in range(16, 44, 2):
            cv.vline(i, 38, 41, P["au_l"] if i % 4 else P["au_m"])
        cv.px(22, 39, P["rd_m"]); cv.px(34, 40, P["gn_l"]); cv.px(28, 38, P["rd_m"])
    elif kind == "kingyo":
        cv.rect(8, 36, 44, 9, C("3f72a4"))
        cv.hline(8, 51, 36, C("8cc0e4"))
        cv.frame(7, 35, 46, 11, P["st_o"])
        for fx in (12, 20, 27, 35, 43):
            cv.px(fx, 39 + fx % 3, C("f07a2a"))
            cv.px(fx + 1, 39 + fx % 3, C("f8b040"))
    elif kind == "omen":
        for mx in (8, 20, 32, 44):
            cv.ellipse(mx, 30, 9, 11, P["wh_l"], outline=P["ol"])
            cv.px(mx + 2, 34, P["rd_m"]); cv.px(mx + 6, 34, P["rd_m"])
            cv.px(mx + 4, 37, P["rd_m"])
            cv.px(mx + 1, 31, P["rd_m"]); cv.px(mx + 7, 31, P["rd_m"])
    paper_lantern(cv, 52, 28, 7, 10, "rd", True)
    return Building(f"yatai_{kind}", cv, depth=14, lights=[(55, 33, "lantern"), (30, 40, "window")], door=None)
