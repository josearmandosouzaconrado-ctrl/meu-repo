"""2D props, trees, FX and UI pieces for the Lantern Village."""
from __future__ import annotations

import math
import random
from typing import List, Tuple

import numpy as np

from pixel import C, Canvas, RGBA, mix, text_mask, tint_mask
from env import P, paper_lantern, wood_post, wood_beam, stool


def _blob_canopy(cv: Canvas, blobs: List[Tuple[int, int, int, int]], ramp: List[RGBA], outline: RGBA, seed=0,
                 sparkle: RGBA | None = None, density=0.0):
    """Union of ellipses shaded by a light from the top-left; ramp = [dark, mid, light, highlight]."""
    r = random.Random(seed)
    h, w = cv.h, cv.w
    mask = np.zeros((h, w), bool)
    shade = np.zeros((h, w), np.float32)
    yy, xx = np.mgrid[0:h, 0:w]
    for (bx, by, bw, bh) in blobs:
        cx, cy = bx + bw / 2, by + bh / 2
        d = ((xx - cx) / (bw / 2)) ** 2 + ((yy - cy) / (bh / 2)) ** 2
        m = d <= 1.0
        # light: top-left of each blob is brighter
        lv = 1.0 - (((xx - (cx - bw * 0.22)) / (bw * 0.75)) ** 2 + ((yy - (cy - bh * 0.28)) / (bh * 0.75)) ** 2)
        shade = np.where(m, np.maximum(shade if False else lv, np.where(mask & m, shade, -9)), shade)
        mask |= m
    a = cv.array()
    for y in range(h):
        for x in range(w):
            if not mask[y, x]:
                continue
            v = shade[y, x] + r.uniform(-0.08, 0.08)
            if v > 0.62:
                c = ramp[3]
            elif v > 0.3:
                c = ramp[2]
            elif v > -0.1:
                c = ramp[1]
            else:
                c = ramp[0]
            a[y, x] = c
    # bottom edge darker
    for y in range(h - 1):
        for x in range(w):
            if mask[y, x] and not mask[y + 1, x]:
                a[y, x] = ramp[0]
    if sparkle is not None:
        ys, xs = np.where(mask)
        for _ in range(int(len(ys) * density)):
            i = r.randrange(len(ys))
            a[ys[i], xs[i]] = sparkle
    cv.set_array(a)
    # outline
    m2 = mask
    g = np.zeros_like(m2)
    g[1:, :] |= m2[:-1, :]
    g[:-1, :] |= m2[1:, :]
    g[:, 1:] |= m2[:, :-1]
    g[:, :-1] |= m2[:, 1:]
    edge = g & ~m2
    a = cv.array()
    a[edge] = outline
    cv.set_array(a)


def _trunk(cv: Canvas, x: int, y0: int, y1: int, w: int = 6, lean: float = 0.0, ramp=None):
    ramp = ramp or [C("2e1e18"), C("4a3226"), C("6a4a36"), C("8a6648")]
    for y in range(y0, y1 + 1):
        t = (y1 - y) / max(1, (y1 - y0))
        cx = x + lean * t * t * 8
        ww = w + (2 if y > y1 - 3 else 0)
        lx = int(round(cx - ww / 2))
        for i in range(ww):
            c = ramp[1]
            if i == 1:
                c = ramp[2]
            if i == 2 and ww > 5:
                c = ramp[3] if (y % 5) else ramp[2]
            if i >= ww - 2:
                c = ramp[0]
            cv.px(lx + i, y, c)
        cv.px(lx - 1, y, C("1d1418"))
        cv.px(lx + ww, y, C("1d1418"))
    cv.hline(int(x - w / 2) - 2, int(x + w / 2) + 2, y1 + 1, C("1d1418"))


def tree_sakura(seed=0) -> Canvas:
    r = random.Random(seed)
    W, H = 80, 88
    cv = Canvas(W, H)
    _trunk(cv, 40, 46, 84, 7, lean=r.uniform(-0.6, 0.6))
    # branches
    for bx, by in ((30, 50), (52, 48), (40, 44)):
        cv.line(40, 62, bx, by, C("4a3226"))
        cv.line(41, 62, bx + 1, by, C("2e1e18"))
    canopy = Canvas(W, H)
    blobs = [(6, 22, 34, 26), (40, 20, 34, 26), (16, 6, 30, 26), (36, 4, 28, 24), (24, 26, 34, 26), (2, 36, 26, 18), (54, 36, 24, 18)]
    ramp = [C("b8577a"), C("e07ea0"), C("f4a9c2"), C("ffd8e6")]
    _blob_canopy(canopy, blobs, ramp, C("5a2038"), seed, sparkle=C("fff4f8"), density=0.04)
    cv.blit(canopy, 0, 0)
    # falling petals on the ground area
    for _ in range(6):
        px, py = r.randrange(10, 70), r.randrange(64, 86)
        cv.px(px, py, C("f4a9c2"))
    return cv


def tree_pine(seed=0) -> Canvas:
    """Japanese black pine with cloud-like needle pads."""
    r = random.Random(seed)
    W, H = 80, 92
    cv = Canvas(W, H)
    ramp_t = [C("2a2226"), C("443a3c"), C("62585a"), C("80767a")]
    lean = r.choice([-1, 1]) * r.uniform(0.6, 1.2)
    _trunk(cv, 40, 30, 88, 7, lean=lean, ramp=ramp_t)
    for (sx, sy, ex, ey) in ((40, 60, 20, 48), (40, 52, 60, 40), (40, 44, 26, 26), (40, 38, 54, 20)):
        cv.line(sx, sy, ex, ey, ramp_t[1])
        cv.line(sx, sy + 1, ex, ey + 1, ramp_t[0])
    pads = Canvas(W, H)
    blobs = [(4, 38, 34, 14), (42, 28, 34, 14), (12, 18, 30, 13), (36, 8, 30, 13), (22, 0, 28, 12), (26, 44, 30, 12)]
    ramp = [C("1c3426"), C("2a4a32"), C("3d6a42"), C("5a8a52")]
    _blob_canopy(pads, blobs, ramp, C("0e1a12"), seed + 3, sparkle=C("6e9e5e"), density=0.05)
    cv.blit(pads, 0, 0)
    return cv


def tree_maple(seed=0) -> Canvas:
    r = random.Random(seed)
    W, H = 64, 76
    cv = Canvas(W, H)
    _trunk(cv, 32, 40, 72, 6, lean=r.uniform(-0.5, 0.5))
    can = Canvas(W, H)
    blobs = [(4, 18, 28, 24), (30, 16, 30, 24), (12, 4, 40, 26), (14, 28, 36, 20)]
    ramp = [C("7a1e1a"), C("b8352a"), C("e0603a"), C("f8a060")]
    _blob_canopy(can, blobs, ramp, C("3a0e0e"), seed, sparkle=C("ffd080"), density=0.03)
    cv.blit(can, 0, 0)
    return cv


def tree_round(seed=0, w=64, h=72, dark=False) -> Canvas:
    r = random.Random(seed)
    cv = Canvas(w, h)
    _trunk(cv, w // 2, h // 2, h - 4, 6, lean=r.uniform(-0.4, 0.4))
    can = Canvas(w, h)
    blobs = []
    for _ in range(6):
        bw = r.randrange(w // 3, w // 2 + 4)
        bh = r.randrange(h // 4, h // 3 + 6)
        blobs.append((r.randrange(0, w - bw), r.randrange(0, h // 2 + 2 - bh // 2), bw, bh))
    blobs.append((w // 6, h // 6, w * 2 // 3, h // 2))
    ramp = [C("17301f"), C("24472c"), C("356538"), C("4f8646")] if dark else [C("21402a"), C("315c36"), C("467e44"), C("68a458")]
    _blob_canopy(can, blobs, ramp, C("0c1810"), seed + 5, sparkle=None)
    cv.blit(can, 0, 0)
    return cv


def bamboo(seed=0) -> Canvas:
    r = random.Random(seed)
    W, H = 40, 96
    cv = Canvas(W, H)
    stalks = sorted([r.randrange(4, W - 6) for _ in range(5)])
    for i, sx in enumerate(stalks):
        top = r.randrange(4, 24)
        base = H - 2 - r.randrange(0, 4)
        for y in range(top, base):
            cv.px(sx, y, C("2e5a2a"))
            cv.px(sx + 1, y, C("5f9a44"))
            cv.px(sx + 2, y, C("82b858"))
            cv.px(sx + 3, y, C("3f7434"))
        for y in range(top + r.randrange(4, 10), base, r.randrange(9, 13)):
            cv.hline(sx, sx + 3, y, C("2a4a24"))
            cv.px(sx + 2, y - 1, C("a8d878"))
        # leaves
        for _ in range(4):
            ly = r.randrange(top, top + 30)
            d = r.choice([-1, 1])
            for k in range(6):
                cv.px(sx + 2 + d * k, ly + k // 2, C("4a8a3a") if k % 2 else C("6aa84a"))
                cv.px(sx + 2 + d * k, ly + k // 2 + 1, C("2e5a2a"))
    a = cv.array()
    tmp = Canvas(W, H)
    tmp.set_array(a)
    tmp.outline(C("10200e"))
    return tmp


def bush(seed=0, w=24, h=18, flowers=None) -> Canvas:
    cv = Canvas(w, h)
    r = random.Random(seed)
    blobs = [(0, h // 3, w // 2 + 2, h * 2 // 3), (w // 3, 0, w // 2 + 2, h * 2 // 3 + 2), (w // 2 - 2, h // 3, w // 2 + 2, h * 2 // 3)]
    ramp = [C("1f3c26"), C("2f5a34"), C("447c42"), C("62a052")]
    _blob_canopy(cv, blobs, ramp, C("0c1810"), seed, sparkle=C(flowers) if flowers else None, density=0.12 if flowers else 0)
    return cv


def rock(seed=0, w=18, h=12) -> Canvas:
    cv = Canvas(w, h)
    blobs = [(0, 2, w, h - 2), (2, 0, w - 6, h - 3)]
    _blob_canopy(cv, blobs, [C("4a4a56"), C("6a6a78"), C("8e8e9c"), C("b2b2be")], C("1d1418"), seed)
    return cv


def bench(w=28) -> Canvas:
    cv = Canvas(w, 14)
    cv.rect(2, 8, 2, 6, P["wd_d"])
    cv.rect(w - 4, 8, 2, 6, P["wd_d"])
    cv.rect(0, 4, w, 5, P["lw_m"])
    cv.hline(0, w - 1, 4, P["lw_h"])
    cv.hline(0, w - 1, 6, P["lw_d"])
    cv.hline(0, w - 1, 8, P["lw_d"])
    cv.frame(0, 4, w, 5, P["wd_o"])
    return cv


def red_bench(w=34) -> Canvas:
    cv = Canvas(w, 14)
    cv.rect(2, 8, 2, 6, P["wd_d"])
    cv.rect(w - 4, 8, 2, 6, P["wd_d"])
    cv.rect(0, 3, w, 6, P["rd_m"])
    cv.hline(0, w - 1, 3, P["rd_h"])
    cv.hline(0, w - 1, 4, P["rd_l"])
    cv.hline(0, w - 1, 8, P["rd_d"])
    cv.frame(0, 3, w, 6, P["rd_o"])
    return cv


def parasol() -> Canvas:
    W, H = 48, 56
    cv = Canvas(W, H)
    cv.vline(24, 14, 55, P["wd_d"])
    cv.vline(25, 14, 55, P["lw_l"])
    cv.poly([(2, 18), (24, 2), (46, 18), (40, 21), (24, 20), (8, 21)], P["rd_m"])
    for k in range(-20, 21, 5):
        cv.line(24, 3, 24 + k, 19, P["rd_l"] if k < 0 else P["rd_d"])
    cv.line(2, 18, 24, 2, P["rd_h"])
    cv.poly([(2, 18), (24, 2), (46, 18), (40, 21), (24, 20), (8, 21)], None, outline=P["rd_o"])
    cv.rect(22, 0, 5, 3, P["au_m"])
    return cv


def crate() -> Canvas:
    cv = Canvas(14, 14)
    cv.rect(0, 2, 14, 12, P["lw_m"])
    cv.rect(0, 0, 14, 3, P["lw_l"])
    cv.hline(0, 13, 0, P["lw_h"])
    cv.vline(4, 3, 13, P["lw_d"])
    cv.vline(9, 3, 13, P["lw_d"])
    cv.hline(0, 13, 7, P["lw_d"])
    cv.frame(0, 0, 14, 14, P["wd_o"])
    return cv


def menu_board() -> Canvas:
    cv = Canvas(18, 26)
    cv.line(2, 25, 5, 2, P["wd_d"])
    cv.line(15, 25, 12, 2, P["wd_d"])
    cv.rect(3, 3, 12, 16, P["wd_d"])
    cv.rect(4, 4, 10, 14, P["gn_d"])
    for j in range(6, 17, 3):
        cv.hline(5, 12, j, P["pl_l"])
        cv.px(12, j, P["au_l"])
    cv.frame(3, 3, 12, 16, P["wd_o"])
    return cv


def target(hit=False) -> Canvas:
    cv = Canvas(20, 38)
    wood_post(cv, 8, 14, 23, 4)
    cv.ellipse(1, 2, 18, 18, P["lw_l"], outline=P["wd_o"])
    cv.ellipse(3, 4, 14, 14, P["wh_m"])
    cv.ellipse(5, 6, 10, 10, P["rd_m"])
    cv.ellipse(7, 8, 6, 6, P["wh_l"])
    cv.ellipse(8, 9, 4, 4, P["rd_d"])
    if hit:
        cv.line(10, 11, 16, 5, P["st_l"])
        cv.line(10, 12, 16, 6, P["st_d"])
        cv.rect(15, 4, 3, 2, P["st_h"])
    for k in range(3, 18, 3):
        cv.px(k, 3 + abs(10 - k) // 3, P["lw_h"])
    return cv


def dummy() -> Canvas:
    cv = Canvas(20, 40)
    wood_post(cv, 7, 6, 33, 6, pal="lw")
    for y in range(10, 30, 3):
        cv.hline(6, 13, y, P["au_m"])
        cv.hline(6, 13, y + 1, P["au_d"])
    wood_beam(cv, 0, 14, 20, 3, pal="lw")
    cv.ellipse(5, 0, 10, 9, P["au_l"], outline=P["wd_o"])
    cv.rect(6, 38, 8, 2, P["wd_o"])
    return cv


def logs() -> Canvas:
    cv = Canvas(36, 22)
    for (x, y) in ((0, 10), (12, 10), (24, 10), (6, 2), (18, 2)):
        cv.rect(x + 3, y, 9, 10, P["lw_m"])
        cv.ellipse(x, y, 7, 10, P["lw_h"], outline=P["wd_o"])
        cv.ellipse(x + 2, y + 3, 3, 4, P["lw_l"])
        cv.hline(x + 3, x + 11, y, P["wd_o"])
        cv.hline(x + 3, x + 11, y + 9, P["wd_o"])
        cv.vline(x + 12, y, y + 9, P["wd_o"])
    return cv


def fence_h(w=48) -> Canvas:
    """Low wooden lattice railing running horizontally."""
    cv = Canvas(w, 16)
    for x in range(0, w, 16):
        wood_post(cv, x, 0, 16, 3)
    wood_beam(cv, 0, 2, w, 3)
    for x in range(2, w - 1, 4):
        cv.vline(x, 5, 13, P["wd_m"])
        cv.px(x, 5, P["wd_l"])
    wood_beam(cv, 0, 12, w, 3)
    wood_post(cv, w - 3, 0, 16, 3)
    return cv


def bamboo_fence(w=48) -> Canvas:
    cv = Canvas(w, 20)
    for x in range(0, w, 3):
        cv.rect(x, 2, 3, 18, C("a8b060"))
        cv.vline(x, 2, 19, C("6a7a3a"))
        cv.px(x + 1, 2, C("d8d890"))
        cv.px(x + 1, 10, C("6a7a3a"))
    for yy in (6, 14):
        cv.rect(0, yy, w, 2, C("5a3a22"))
        cv.hline(0, w - 1, yy, C("8a5a32"))
    cv.frame(0, 2, w, 18, C("2a2a14"))
    return cv


def yagura() -> Canvas:
    """Festival tower: wooden legs, platform with red/white curtain, roof."""
    W, H = 96, 112
    cv = Canvas(W, H)
    # legs
    for x in (10, 82):
        wood_post(cv, x, 40, 70, 5)
    for x in (24, 68):
        wood_post(cv, x, 46, 62, 4)
    cv.line(14, 104, 82, 60, P["wd_d"])
    cv.line(82, 104, 14, 60, P["wd_d"])
    cv.line(14, 105, 82, 61, P["wd_o"])
    cv.line(82, 105, 14, 61, P["wd_o"])
    # stairs
    for k in range(6):
        cv.rect(40, 66 + k * 7, 16, 2, P["lw_l"])
        cv.hline(40, 55, 67 + k * 7, P["wd_o"])
    cv.vline(39, 64, 108, P["wd_d"])
    cv.vline(56, 64, 108, P["wd_d"])
    # platform + kohaku curtain
    wood_beam(cv, 4, 40, 88, 4)
    for x in range(6, 90, 8):
        c = P["rd_m"] if (x // 8) % 2 == 0 else P["wh_l"]
        cv.rect(x, 44, 8, 16, c)
        cv.vline(x, 44, 59, mix(c, C("000000"), 0.15))
    for x in range(6, 90, 4):
        cv.px(x, 59, P["rd_o"])
    cv.hline(6, 89, 60, P["wd_o"])
    # posts above platform + roof
    for x in (8, 84):
        wood_post(cv, x, 14, 27, 4)
    cv.poly([(0, 16), (12, 4), (84, 4), (95, 16), (95, 19), (0, 19)], P["rf_m"])
    for i in range(2, 94, 4):
        cv.vline(i, 7, 17, P["rf_l"])
        cv.vline(i + 1, 7, 17, P["rf_d"])
    cv.poly([(0, 16), (12, 4), (84, 4), (95, 16), (95, 19), (0, 19)], None, outline=P["rf_o"])
    cv.rect(10, 1, 76, 4, P["rf_d"])
    cv.frame(10, 1, 76, 4, P["rf_o"])
    # small lanterns along the platform rail
    for x in (14, 30, 62, 78):
        paper_lantern(cv, x, 22, 7, 10, "rd", True)
    return cv


def lantern_string(w=320, n=11, sag=14, seed=0) -> Tuple[Canvas, List[Tuple[int, int]]]:
    """Catenary rope with small lit paper lanterns. Returns canvas and lantern centres."""
    r = random.Random(seed)
    H = sag + 20
    cv = Canvas(w, H)
    pts = []
    for x in range(w):
        t = x / (w - 1)
        y = int(2 + sag * 4 * t * (1 - t))
        cv.px(x, y, C("2a1d1c"))
        pts.append(y)
    centres = []
    cols = ["rd", "rd", "au", "rd", "wh"]
    for i in range(n):
        x = int((i + 0.5) * w / n)
        y = pts[min(w - 1, x)]
        c = cols[i % len(cols)]
        ccol = {"rd": ("rd_m", "rd_l", "rd_h"), "au": ("au_m", "au_l", "au_h"), "wh": ("pp_m", "pp_l", "pp_h")}[c]
        cv.vline(x, y, y + 2, C("2a1d1c"))
        cv.ellipse(x - 3, y + 2, 7, 9, P[ccol[1]])
        cv.vline(x - 1, y + 4, y + 8, P[ccol[2]])
        cv.hline(x - 2, x + 2, y + 5, P[ccol[0]])
        cv.hline(x - 2, x + 2, y + 8, P[ccol[0]])
        cv.ellipse(x - 3, y + 2, 7, 9, None, outline=C("3e0f12"))
        cv.hline(x - 1, x + 1, y + 2, C("1d1418"))
        cv.hline(x - 1, x + 1, y + 10, C("1d1418"))
        centres.append((x, y + 6))
    return cv, centres


def bridge_rail(h=72) -> Canvas:
    """Vertical (north-south) red bridge railing seen from above."""
    cv = Canvas(8, h)
    for y in range(0, h, 12):
        cv.rect(1, y, 6, 6, P["rd_m"])
        cv.hline(1, 6, y, P["rd_h"])
        cv.frame(1, y, 6, 6, P["rd_o"])
    cv.rect(3, 0, 2, h, P["rd_d"])
    cv.vline(3, 0, h - 1, P["rd_l"])
    for y in range(0, h, 12):
        cv.rect(1, y, 6, 6, P["rd_m"])
        cv.hline(1, 6, y, P["rd_h"])
        cv.px(2, y + 1, P["au_l"])
        cv.frame(1, y, 6, 6, P["rd_o"])
    return cv


def well() -> Canvas:
    cv = Canvas(32, 40)
    wood_post(cv, 3, 4, 28, 3)
    wood_post(cv, 26, 4, 28, 3)
    cv.poly([(0, 6), (16, 0), (31, 6), (31, 9), (0, 9)], P["rf_m"], outline=P["rf_o"])
    cv.ellipse(2, 24, 28, 14, P["st_m"], outline=P["st_o"])
    cv.ellipse(6, 26, 20, 8, C("1a2236"))
    cv.hline(8, 23, 25, P["st_h"])
    cv.rect(14, 10, 4, 6, P["lw_m"])
    cv.frame(14, 10, 4, 6, P["wd_o"])
    return cv


def stone_steps(w=40, n=5) -> Canvas:
    cv = Canvas(w, n * 6 + 2)
    for i in range(n):
        y = i * 6
        cv.rect(0, y, w, 6, P["st_m"])
        cv.hline(0, w - 1, y, P["st_h"])
        cv.hline(0, w - 1, y + 1, P["st_l"])
        cv.hline(0, w - 1, y + 5, P["st_d"])
        cv.frame(0, y, w, 6, P["st_o"])
    return cv


def flower_patch(seed=0, w=24, h=12, colors=("fl_p", "fl_y", "fl_pk")) -> Canvas:
    r = random.Random(seed)
    cv = Canvas(w, h)
    for _ in range(18):
        x, y = r.randrange(1, w - 2), r.randrange(3, h - 1)
        cv.vline(x, y, y + 2, P["gn_d"])
        cv.px(x + 1, y + 1, P["gn_l"])
    for _ in range(10):
        x, y = r.randrange(1, w - 2), r.randrange(1, h - 3)
        c = P[r.choice(colors)]
        cv.px(x, y, c)
        cv.px(x + 1, y, c)
        cv.px(x, y + 1, c)
        cv.px(x + 1, y + 1, mix(c, C("ffffff"), 0.4))
    return cv


# ---------------------------------------------------------------- FX
def smoke_frames() -> List[Canvas]:
    frames = []
    for i in range(6):
        cv = Canvas(32, 32)
        t = i / 5
        r = random.Random(7)
        blobs = []
        for k in range(6):
            a = k / 6 * math.tau + 0.4
            rad = 4 + t * 9
            bx = 16 + math.cos(a) * rad
            by = 18 + math.sin(a) * rad * 0.7 - t * 4
            s = max(2, int(10 - t * 6 + r.uniform(-1, 1)))
            blobs.append((int(bx - s / 2), int(by - s / 2), s, s))
        if i < 3:
            blobs.append((16 - 7 + i, 14 - 6, 14 - i * 2, 12 - i * 2))
        ramp = [C("8c8aa0"), C("b8b6c8"), C("dcdbe6"), C("f6f6fa")]
        if i >= 4:
            ramp = [C("6c6a80"), C("8c8aa0"), C("acaabc"), C("cccbd8")]
        _blob_canopy(cv, blobs, ramp, C("4a4860") if i < 5 else C("6c6a80"), seed=i)
        frames.append(cv)
    return frames


def fireball_frames() -> List[Canvas]:
    frames = []
    for i in range(4):
        cv = Canvas(20, 20)
        r = random.Random(i)
        cv.ellipse(3, 3, 14, 14, C("c2361e"))
        cv.ellipse(4, 4, 12, 12, C("f0702a"))
        cv.ellipse(6, 5, 9, 9, C("f8b040"))
        cv.ellipse(7, 7, 6, 5, C("fff0b0"))
        for _ in range(8):
            a = r.uniform(0, math.tau)
            x = int(10 + math.cos(a) * 8)
            y = int(10 + math.sin(a) * 8)
            cv.px(x, y, C("f8b040") if r.random() < 0.5 else C("f0702a"))
        frames.append(cv)
    return frames


def shuriken_proj() -> Canvas:
    cv = Canvas(9, 9)
    s = [
        "....a....",
        "....b....",
        "...bcd...",
        ".a.cec.d.",
        "abbeoeedd",
        ".b.cec.d.",
        "...bcd...",
        "....d....",
        "....d....",
    ]
    m = {"a": C("eef2f8"), "b": C("b3bccb"), "c": C("7d8699"), "d": C("4a5064"), "e": C("9aa4b8"), "o": C("1d1418")}
    for y, row in enumerate(s):
        for x, ch in enumerate(row):
            if ch != ".":
                cv.px(x, y, m[ch])
    return cv


def leaf() -> Canvas:
    cv = Canvas(4, 3)
    cv.px(1, 0, C("6ea85a")); cv.px(2, 0, C("4b8248"))
    cv.px(0, 1, C("4b8248")); cv.px(1, 1, C("6ea85a")); cv.px(2, 1, C("34603a")); cv.px(3, 1, C("34603a"))
    cv.px(1, 2, C("34603a"))
    return cv


def petal() -> Canvas:
    cv = Canvas(3, 2)
    cv.px(0, 0, C("ffd8e6")); cv.px(1, 0, C("f4a9c2")); cv.px(1, 1, C("e07ea0")); cv.px(2, 1, C("f4a9c2"))
    return cv


def spark() -> Canvas:
    cv = Canvas(3, 3)
    cv.px(1, 0, C("fff6d0")); cv.px(0, 1, C("fff6d0")); cv.px(1, 1, C("ffffff")); cv.px(2, 1, C("fff6d0")); cv.px(1, 2, C("fff6d0"))
    return cv


def glow(size=64, color=(255, 210, 140), bands=5) -> Canvas:
    """Soft radial glow (posterised) for additive halos and light textures."""
    cv = Canvas(size, size)
    a = np.zeros((size, size, 4), np.uint8)
    yy, xx = np.mgrid[0:size, 0:size]
    d = np.sqrt((xx - size / 2 + 0.5) ** 2 + (yy - size / 2 + 0.5) ** 2) / (size / 2)
    v = np.clip(1 - d, 0, 1) ** 1.6
    v = np.floor(v * bands) / bands
    a[:, :, 0] = color[0]
    a[:, :, 1] = color[1]
    a[:, :, 2] = color[2]
    a[:, :, 3] = (v * 255).astype(np.uint8)
    cv.set_array(a)
    return cv


def light_tex(size=256, bands=7) -> Canvas:
    """White radial texture for PointLight2D (banded for a pixel-art feel)."""
    cv = Canvas(size, size)
    a = np.zeros((size, size, 4), np.uint8)
    yy, xx = np.mgrid[0:size, 0:size]
    d = np.sqrt((xx - size / 2 + 0.5) ** 2 + (yy - size / 2 + 0.5) ** 2) / (size / 2)
    v = np.clip(1 - d, 0, 1) ** 1.35
    v = np.round(v * bands) / bands
    a[:, :, :3] = 255
    a[:, :, 3] = (v * 255).astype(np.uint8)
    cv.set_array(a)
    return cv


def sky_lantern() -> Canvas:
    cv = Canvas(8, 11)
    cv.rect(1, 0, 6, 9, C("f8c060"))
    cv.rect(2, 1, 4, 7, C("ffe6a0"))
    cv.vline(3, 2, 6, C("fff8e0"))
    cv.rect(2, 9, 4, 2, C("f07a2a"))
    cv.frame(1, 0, 6, 9, C("b8602a"))
    return cv


def shadow(w=16, h=6) -> Canvas:
    cv = Canvas(w, h)
    cv.ellipse(0, 0, w, h, (10, 8, 24, 110))
    return cv


def marker(kind="!") -> Canvas:
    cv = Canvas(11, 14)
    col = P["au_l"] if kind == "!" else C("9ad0ff")
    cv.ellipse(0, 0, 11, 11, C("1d1418"))
    cv.ellipse(1, 1, 9, 9, col)
    cv.poly([(3, 9), (8, 9), (5, 13)], C("1d1418"))
    cv.px(5, 11, col); cv.px(4, 10, col); cv.px(5, 10, col); cv.px(6, 10, col)
    if kind == "!":
        cv.vline(5, 2, 5, C("1d1418"))
        cv.px(5, 7, C("1d1418"))
    elif kind == "?":
        cv.hline(4, 6, 2, C("1d1418")); cv.px(7, 3, C("1d1418")); cv.px(6, 4, C("1d1418")); cv.px(5, 5, C("1d1418"))
        cv.px(5, 7, C("1d1418"))
    else:  # talk bubble dots
        for x in (3, 5, 7):
            cv.px(x, 5, C("1d1418"))
    return cv


def kitten_hint() -> Canvas:
    return marker("?")
