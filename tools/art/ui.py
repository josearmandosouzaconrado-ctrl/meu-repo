"""UI textures: dialog frame, panels, touch buttons, joystick, logo, app icon."""
from __future__ import annotations

import os

import numpy as np
from PIL import Image

from pixel import C, Canvas, font, text_mask, tint_mask, mix
from env import P, paper_lantern

HERE = os.path.dirname(os.path.abspath(__file__))
UI = os.path.join(HERE, "..", "..", "game", "assets", "ui")


def dialog_frame() -> Canvas:
    """48x48 nine-patch (margins 12): dark lacquered wood border with gold corners and paper inside."""
    cv = Canvas(48, 48)
    cv.rect(0, 0, 48, 48, C("1a1016"))
    cv.rect(1, 1, 46, 46, C("3a2218"))
    cv.rect(2, 2, 44, 44, C("5a3424"))
    cv.hline(2, 45, 2, C("7a4a30"))
    cv.rect(4, 4, 40, 40, C("2a1810"))
    # paper
    cv.rect(5, 5, 38, 38, C("f3e8d0"))
    cv.hline(5, 42, 5, C("fff8e8"))
    cv.vline(5, 5, 42, C("fff8e8"))
    cv.hline(5, 42, 42, C("d8c8a6"))
    cv.vline(42, 5, 42, C("d8c8a6"))
    # gold corners
    for (x, y) in ((0, 0), (42, 0), (0, 42), (42, 42)):
        cv.rect(x, y, 6, 6, C("8e5f16"))
        cv.rect(x + 1, y + 1, 4, 4, C("e8b84a"))
        cv.px(x + 2, y + 2, C("fde39a"))
    # red cord accents in the middle of edges
    cv.rect(22, 0, 4, 3, C("b8322a"))
    cv.rect(22, 45, 4, 3, C("b8322a"))
    return cv


def panel() -> Canvas:
    """32x32 nine-patch (margins 8): translucent navy with thin gold line."""
    cv = Canvas(32, 32)
    cv.rect(0, 0, 32, 32, (14, 16, 32, 210))
    cv.frame(0, 0, 32, 32, C("0a0a14"))
    cv.frame(2, 2, 28, 28, C("c89a3a"))
    for (x, y) in ((2, 2), (29, 2), (2, 29), (29, 29)):
        cv.px(x, y, C("fde39a"))
    return cv


def name_plate() -> Canvas:
    cv = Canvas(24, 16)
    cv.rect(0, 0, 24, 16, C("3e0f12"))
    cv.rect(1, 1, 22, 14, C("b8322a"))
    cv.hline(1, 22, 1, C("e05a40"))
    cv.hline(1, 22, 14, C("82201e"))
    cv.rect(0, 0, 3, 3, C("e8b84a"))
    cv.rect(21, 0, 3, 3, C("e8b84a"))
    cv.rect(0, 13, 3, 3, C("e8b84a"))
    cv.rect(21, 13, 3, 3, C("e8b84a"))
    return cv


def round_button(r=22, base=(184, 50, 42), letter="A", pressed=False) -> Canvas:
    s = r * 2 + 2
    cv = Canvas(s, s)
    a = np.zeros((s, s, 4), np.uint8)
    yy, xx = np.mgrid[0:s, 0:s]
    d = np.sqrt((xx - r) ** 2 + (yy - r) ** 2)
    b = np.array(base, np.float32)
    ring = (d <= r) & (d > r - 2)
    inner = d <= r - 2
    shade = np.clip(1.15 - (yy - (r - r * 0.6)) / (r * 2.4), 0.6, 1.2)
    if pressed:
        shade = shade * 0.75
    col = np.clip(b[None, None, :] * shade[..., None], 0, 255)
    a[inner, :3] = col[inner]
    a[inner, 3] = 170
    a[ring] = (20, 12, 16, 220)
    hl = (d <= r - 4) & (d > r - 6) & (yy < r - 4)
    a[hl, :3] = np.clip(b * 1.45, 0, 255)
    a[hl, 3] = 200
    cv.set_array(a)
    if letter:
        tm = text_mask(letter, 16)
        cv.blit(tint_mask(tm, C("1a1016")), r - tm.w // 2 + 1, r - tm.h // 2 + 1 + (1 if pressed else 0))
        cv.blit(tint_mask(tm, C("fff8e8")), r - tm.w // 2, r - tm.h // 2 + (1 if pressed else 0))
    return cv


def joystick_base() -> Canvas:
    s = 72
    cv = Canvas(s, s)
    a = np.zeros((s, s, 4), np.uint8)
    yy, xx = np.mgrid[0:s, 0:s]
    d = np.sqrt((xx - 35.5) ** 2 + (yy - 35.5) ** 2)
    a[(d <= 35)] = (20, 22, 40, 90)
    a[(d <= 35) & (d > 33)] = (240, 220, 180, 150)
    a[(d <= 24) & (d > 23)] = (240, 220, 180, 60)
    cv.set_array(a)
    # direction ticks
    for (x, y) in ((35, 5), (35, 65), (5, 35), (65, 35)):
        cv.rect(x - 1, y - 1, 3, 3, (240, 220, 180, 160))
    return cv


def joystick_knob() -> Canvas:
    s = 30
    cv = Canvas(s, s)
    a = np.zeros((s, s, 4), np.uint8)
    yy, xx = np.mgrid[0:s, 0:s]
    d = np.sqrt((xx - 14.5) ** 2 + (yy - 14.5) ** 2)
    a[d <= 14] = (230, 210, 170, 200)
    a[(d <= 14) & (d > 12.5)] = (40, 26, 20, 230)
    a[(d <= 9) & (yy < 13)] = (255, 244, 220, 210)
    cv.set_array(a)
    return cv


def small_button(icon: str) -> Canvas:
    cv = Canvas(22, 22)
    cv.rect(0, 0, 22, 22, (14, 16, 32, 190))
    cv.frame(0, 0, 22, 22, C("0a0a14"))
    cv.frame(1, 1, 20, 20, C("c89a3a"))
    w = C("f3e8d0")
    if icon == "pause":
        cv.rect(7, 6, 3, 10, w)
        cv.rect(12, 6, 3, 10, w)
    elif icon == "swap":
        cv.hline(6, 15, 8, w); cv.px(14, 7, w); cv.px(14, 9, w); cv.px(13, 6, w); cv.px(13, 10, w)
        cv.hline(6, 15, 14, w); cv.px(7, 13, w); cv.px(7, 15, w); cv.px(8, 12, w); cv.px(8, 16, w)
    elif icon == "music":
        cv.vline(13, 5, 14, w); cv.rect(9, 13, 4, 3, w); cv.hline(13, 16, 5, w); cv.hline(14, 16, 6, w)
    return cv


def icon_fire() -> Canvas:
    cv = Canvas(16, 16)
    cv.poly([(8, 1), (12, 6), (13, 10), (11, 14), (5, 14), (3, 10), (5, 6), (6, 8)], C("e04a20"))
    cv.poly([(8, 5), (11, 9), (10, 13), (6, 13), (5, 10), (7, 9)], C("f8a030"))
    cv.poly([(8, 9), (9, 11), (9, 13), (7, 13), (7, 11)], C("fff0a0"))
    cv.outline(C("3a0e0e"))
    return cv


def icon_dash() -> Canvas:
    cv = Canvas(16, 16)
    for i, y in enumerate((4, 8, 12)):
        cv.hline(2 + i, 9 + i, y, C("b8c8e8"))
    cv.ellipse(8, 3, 7, 10, C("eef2f8"))
    cv.ellipse(10, 5, 4, 6, C("9ab0d8"))
    cv.outline(C("1d1418"))
    return cv


def logo() -> Canvas:
    """Game logo: 'LANTERNA SHINOBI' + Japanese subtitle + lantern."""
    big = _tm("LANTERNA")
    big2 = _tm("SHINOBI")
    S = 3
    W = max(big.w, big2.w) * S + 80
    H = big.h * S + big2.h * S + 40
    cv = Canvas(W, H)

    def stamp(mask, x, y):
        m = np.array(mask.img)[:, :, 3] > 0
        hh, ww = m.shape
        a = cv.array()
        # scaled mask
        sm = np.kron(m, np.ones((S, S), bool))
        # gradient fill
        for yy in range(sm.shape[0]):
            t = yy / sm.shape[0]
            c = mix(C("fff0b0"), C("f08a2a"), t) if t < 0.85 else C("c2361e")
            row = sm[yy]
            xs = np.where(row)[0]
            a[y + yy, x + xs] = c
        cv.set_array(a)
        # outline 2px
        tmp = Canvas(cv.w, cv.h)
        aa = np.zeros_like(a)
        mm = np.zeros(a.shape[:2], bool)
        mm[y:y + sm.shape[0], x:x + sm.shape[1]] = sm
        return mm

    mm1 = stamp(big, 40, 6)
    mm2 = stamp(big2, 40 + (big.w - big2.w) * S // 2, 6 + big.h * S + 6)
    mm = mm1 | mm2
    a = cv.array()
    for k, colr in ((1, C("3e0f12")), (2, C("1a1016"))):
        g = mm.copy()
        for _ in range(k):
            gg = g.copy()
            gg[1:, :] |= g[:-1, :]
            gg[:-1, :] |= g[1:, :]
            gg[:, 1:] |= g[:, :-1]
            gg[:, :-1] |= g[:, 1:]
            g = gg
        edge = g & ~mm & (a[:, :, 3] == 0)
        a[edge] = colr
    # drop shadow
    sh = np.zeros_like(mm)
    sh[3:, 2:] = mm[:-3, :-2]
    sh &= (a[:, :, 3] == 0)
    a[sh] = (10, 6, 16, 160)
    cv.set_array(a)
    # lanterns on both sides
    for x in (6, W - 30):
        lc = Canvas(24, 34)
        paper_lantern(lc, 0, 0, 24, 34, "rd", True)
        cv.blit(lc, x, 20)
    sub = text_mask("灯籠隠れの里", 16)
    cv.blit(tint_mask(sub, C("1a1016")), W // 2 - sub.w // 2 + 1, H - 20 + 1)
    cv.blit(tint_mask(sub, C("fde39a")), W // 2 - sub.w // 2, H - 20)
    return cv


def _tm(s):
    from PIL import ImageDraw, ImageFont
    f = ImageFont.truetype("/opt/fonts/PixelifySans.ttf", 16)
    try:
        f.set_variation_by_name("Bold")
    except Exception:
        pass
    tmp = Image.new("RGBA", (16 * len(s) + 16, 32), (0, 0, 0, 0))
    d = ImageDraw.Draw(tmp)
    d.fontmode = "1"
    d.text((4, 4), s, font=f, fill=(255, 255, 255, 255))
    bb = tmp.getbbox()
    cv = Canvas(1, 1)
    cv.img = tmp.crop(bb)
    cv.w, cv.h = cv.img.size
    from PIL import ImageDraw as _D
    cv.d = _D.Draw(cv.img)
    return cv


def app_icon(size=192) -> Image.Image:
    base = Canvas(48, 48, C("1c2440"))
    a = base.array()
    yy, xx = np.mgrid[0:48, 0:48]
    d = np.sqrt((xx - 24) ** 2 + (yy - 26) ** 2)
    glowm = d < 20
    a[glowm, :3] = np.clip(a[glowm, :3] + (np.clip(1 - d[glowm] / 20, 0, 1)[..., None] * np.array([140, 90, 30])), 0, 255)
    base.set_array(a)
    lc = Canvas(24, 32)
    paper_lantern(lc, 0, 0, 24, 32, "rd", True)
    base.blit(lc, 12, 9)
    # moon
    base.ellipse(34, 4, 9, 9, C("fde39a"))
    base.ellipse(36, 3, 8, 8, C("1c2440"))
    base.frame(0, 0, 48, 48, C("0a0a14"))
    return base.img.resize((size, size), Image.NEAREST)


def build():
    os.makedirs(UI, exist_ok=True)
    dialog_frame().save(os.path.join(UI, "dialog_frame.png"))
    panel().save(os.path.join(UI, "panel.png"))
    name_plate().save(os.path.join(UI, "name_plate.png"))
    round_button(22, (184, 50, 42), "A").save(os.path.join(UI, "btn_a.png"))
    round_button(22, (184, 50, 42), "A", True).save(os.path.join(UI, "btn_a_pressed.png"))
    round_button(20, (52, 90, 160), "").save(os.path.join(UI, "btn_b.png"))
    round_button(20, (52, 90, 160), "", True).save(os.path.join(UI, "btn_b_pressed.png"))
    joystick_base().save(os.path.join(UI, "joy_base.png"))
    joystick_knob().save(os.path.join(UI, "joy_knob.png"))
    for k in ("pause", "swap", "music"):
        small_button(k).save(os.path.join(UI, f"btn_{k}.png"))
    icons = os.path.join(UI, "..", "icons")
    os.makedirs(icons, exist_ok=True)
    icon_fire().save(os.path.join(icons, "icon_fire.png"))
    icon_dash().save(os.path.join(icons, "icon_dash.png"))
    logo().save(os.path.join(UI, "logo.png"))
    game = os.path.join(UI, "..", "..")
    app_icon(192).save(os.path.join(game, "icon.png"))
    app_icon(432).save(os.path.join(game, "icon_432.png"))
    # adaptive icon foreground/background
    fg = Canvas(108, 108)
    lc = Canvas(36, 48)
    paper_lantern(lc, 0, 0, 36, 48, "rd", True)
    fg.blit(lc, 36, 30)
    fg.img.resize((432, 432), Image.NEAREST).save(os.path.join(game, "icon_fg.png"))
    Image.new("RGBA", (432, 432), (28, 36, 64, 255)).save(os.path.join(game, "icon_bg.png"))


if __name__ == "__main__":
    build()
    print("ui ok")
