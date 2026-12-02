"""Chibi character sprite sheets (RPG-style: 3 walk frames x 4 directions).

Layout of every sheet: frame 24x48, rows = down, left, right, up;
columns = step A, stand, step B.  Feet touch row 45 (origin x=12, y=45).

Templates use semantic letters which each character maps to colours, so one
set of hand-made templates gives many original characters.  Hair, headbands,
scarves and beards are built from polygons and auto-shaded.
"""
from __future__ import annotations

import math
from typing import Dict, List, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw

from pixel import C, Canvas, RGBA, from_ascii, sheet, mix

FW, FH = 24, 48
OX, OY = 3, 8  # where the 17-wide body grid is placed inside the frame


def mirror(half_rows: List[str]) -> List[str]:
    out = []
    for h in half_rows:
        assert len(h) == 9, (h, len(h))
        out.append(h + h[:-1][::-1])
    return out


def chk(rows: List[str], w: int = 17) -> List[str]:
    for r in rows:
        assert len(r) == w, (r, len(r))
    return rows


def flip_rows(rows: List[str]) -> List[str]:
    return [r[::-1] for r in rows]


# ----------------------------------------------------------------- heads
HEAD_FRONT = mirror([
    "......KKK",
    "....KKSSS",
    "...KSSSSS",
    "..KsSSSSS",
    "..KsSSSSS",
    ".KssSSSSS",
    ".KssSSSSS",
    ".KdssSSSS",
    "KddsLLLss",
    "KsdsL14sS",
    ".Kdss25ss",
    "..Kdb36SS",
    "...KdsSSS",
    "....KkdsS",
])

HEAD_BACK = mirror([
    "......KKK",
    "....KKSSS",
    "...KSSSSS",
    "..KsSSSSS",
    "..KsSSSSS",
    ".KssSSSSS",
    ".KssssSSS",
    ".Kdssssss",
    "Kddssssss",
    "Ksdssssss",
    ".Kdddssss",
    "..Kdddsss",
    "...Kddsss",
    "....Kkdds",
])

HEAD_SIDE = chk([  # facing left
    "......KKKKK......",
    "....KKSSSSSKK....",
    "...KSSSSSSSSsK...",
    "..KSSSSSSSSSssK..",
    "..KSSSSSSSSSssK..",
    ".KSSSSSSSSSSsssK.",
    ".KSSSSSSSSSSsssK.",
    ".KSSSssssssssdsK.",
    ".KLLLssssKKdddsK.",
    ".K41LssssKsddsK..",
    ".K52sssssKddsK...",
    "..63bssssdKKK....",
    "..KSSsssdddK.....",
    "...KKkddddK......",
])

# ----------------------------------------------------------------- bodies
# Letters: O outline(clothes)  A/B/C top dark/base/light  I/i inner
#          E/e belt  P/p/q pants  W/w wraps  N/n sandal  K/S/s/d skin
#          R/r trim/accent  G emblem
BODY_FRONT = mirror([
    ".....OKds",
    "...OOAKKi",
    "..OBBBAiI",
    ".OBBCBBAi",
    ".OBCOBBBA",
    "OBCBOBBRA",
    "OBCBOBBRA",
    "OBCBOABRA",
    "OACBOEEEE",
    "OAABOeeEe",
    "KssKOBBBA",
    "KsdKOAABA",
    ".KKOOOOOO",
])

BODY_BACK = mirror([
    ".....OKdd",
    "...OOAAAA",
    "..OBBBBBB",
    ".OBBCBBBB",
    ".OBCOBBGG",
    "OBCBOBGBB",
    "OBCBOBGBG",
    "OBCBOABGG",
    "OACBOEEEE",
    "OAABOeeEe",
    "KssKOBBBA",
    "KsdKOAABA",
    ".KKOOOOOO",
])

# side (facing left): three arm poses
_SIDE_TORSO_TOP = [
    "......OKddK......",
    ".....OAAKKAO.....",
    "....OBBiIBBBO....",
    "....OBBiABBBBO...",
]
BODY_SIDE = {
    "mid": chk(_SIDE_TORSO_TOP + [
        "....OBOOOOBBBO...",
        "....OBOCBOBBBO...",
        "....OBOCBOBBBO...",
        "....OBOBBOBBBO...",
        "....OEOBBOEEEO...",
        "....OeOAAOeeeO...",
        "....OBKssKBBBO...",
        "....OAKsdKAABO...",
        ".....OOKKOOOO....",
    ]),
    "fwd": chk(_SIDE_TORSO_TOP + [
        "....OOOOBBBBBO...",
        "...OCBOOBBBBBO...",
        "...OCBBOBBBBBO...",
        "..OCBBOBBBBBBO...",
        "..OBBOOEEEEEEO...",
        ".KssKOAeeeeeeO...",
        ".KsdKOBBBBBBBO...",
        "..KKOOAAAAAABO...",
        ".....OOOOOOOO....",
    ]),
    "back": chk(_SIDE_TORSO_TOP + [
        "....OBBBOOOOBO...",
        "....OBBBOCBOBO...",
        "....OBBBBOCBOO...",
        "....OBBBBOCBBO...",
        "....OEEEEOOBBO...",
        "....OeeeeeOKssK..",
        "....OBBBBBOKsdK..",
        "....OAAAAABOKK...",
        ".....OOOOOOOO....",
    ]),
}

# legs ---------------------------------------------------------------
LEGS_FRONT_STAND = mirror([
    "...OppppO",
    "...OpqpPO",
    "...OpqPO.",
    "...OppPO.",
    "...OwwWO.",
    "...OWwwO.",
    "...OwwWO.",
    "...OnNnO.",
    "..OsSsnO.",
    "..ONnnNO.",
    "..OOOOOO.",
])
LEGS_FRONT_STEP = chk([
    "...OppppOppppO...",
    "...OpqpPOPpqpO...",
    "...OpqPO.OPqpO...",
    "...OppPO.OPppO...",
    "...OwwWO.OWwwO...",
    "...OWwwO.OnNnO...",
    "...OwwWO.OnsSsO..",
    "...OWwwO.ONnnNO..",
    "...OnNnO.OOOOOO..",
    "..OsSsnO.........",
    "..ONnnNO.........",
    "..OOOOOO.........",
])
LEGS_BACK_STAND = mirror([
    "...OppppO",
    "...OpPpPO",
    "...OpPPO.",
    "...OppPO.",
    "...OwwWO.",
    "...OWwwO.",
    "...OwwWO.",
    "...OnNnO.",
    "...OddnO.",
    "...ONnNO.",
    "...OOOOO.",
])
LEGS_BACK_STEP = chk([
    "...OppppOppppO...",
    "...OpPpPOPpPpO...",
    "...OpPPO.OPPpO...",
    "...OppPO.OPppO...",
    "...OwwWO.OWwwO...",
    "...OWwwO.OnNnO...",
    "...OwwWO.OnddO...",
    "...OWwwO.ONnNO...",
    "...OnNnO.OOOOO...",
    "...OddnO.........",
    "...ONnNO.........",
    "...OOOOO.........",
])
LEGS_SIDE = {
    "stand": chk([
        ".....OppPpPO.....",
        ".....OqpPppO.....",
        "......OpPpO......",
        "......OpPpO......",
        "......OwWwO......",
        "......OWwwO......",
        "......OwWwO......",
        "......OnNnO......",
        ".....OsnNnO......",
        "....OnnNnNO......",
        "....OOOOOOO......",
    ]),
    "stepA": chk([
        ".....OppPpPO.....",
        "....OqpPOPPPO....",
        "....OpPO.OPPPO...",
        "...OpPO...OPPO...",
        "...OwWO...OWWO...",
        "..OwWO.....OWWO..",
        "..OWwO.....OWWO..",
        ".OnNO.......ONNO.",
        "OsnNO......ONNNO.",
        "OnnNO......ONNNO.",
        "OOOO.......OOOOO.",
    ]),
    "stepB": chk([
        ".....OppPpPO.....",
        ".....OPPOqpO.....",
        "....OPPO.OpPO....",
        "....OPPO..OpPO...",
        "...OWWO...OwWO...",
        "...OWWO....OwWO..",
        "..OWWO.....OWwwO.",
        "..ONNO.....OnNnO.",
        ".ONNNO.....OnnNO.",
        ".ONNNO.....OnNNO.",
        ".OOOO......OOOOO.",
    ]),
}

# robe (kimono) lower body -------------------------------------------------
ROBE_FRONT = {
    "stand": mirror([
        "...OBBBBA",
        "...OBCBBA",
        "...OBCBBA",
        "..OBBCBBA",
        "..OBBBBBA",
        "..OBBBBBA",
        "..OABBBBA",
        "..OAABBBA",
        "..ORRRRRR",
        "..OOnNnOO",
        "...OOOOO.",
    ]),
    "step": chk([
        "...OBBBBABBBBO...",
        "...OBCBBABBBBO...",
        "...OBCBBABBBBO...",
        "..OBBCBBABBBBBO..",
        "..OBBBBBABBBBBO..",
        "..OBBBBBABBBBBO..",
        "..OABBBBABBBBAO..",
        "..OAABBBABBBAAO..",
        "..ORRRRRRRRRRRO..",
        "..OOnNnOOOOOOOO..",
        "..OsSsnO.........",
        "..OOOOOO.........",
    ]),
}
ROBE_BACK = ROBE_FRONT
ROBE_SIDE = {
    "stand": chk([
        ".....OBBBBBO.....",
        ".....OCBBBBO.....",
        ".....OCBBBBAO....",
        "....OBCBBBBAO....",
        "....OBBBBBBAO....",
        "....OBBBBBBAO....",
        "....OABBBBBAO....",
        "...OABBBBBBAO....",
        "...ORRRRRRRRO....",
        "..OnNnOOOOOOO....",
        "..OOOOO..........",
    ]),
    "stepA": chk([
        ".....OBBBBBO.....",
        ".....OCBBBBO.....",
        ".....OCBBBBAO....",
        "....OBCBBBBAO....",
        "....OBBBBBBAO....",
        "...OBBBBBBBAAO...",
        "...OABBBBBBBAO...",
        "..OABBBBBBBBAAO..",
        "..ORRRRRRRRRRRO..",
        ".OnNnOOOOOOONNO..",
        ".OOOOO.....OOO...",
    ]),
    "stepB": chk([
        ".....OBBBBBO.....",
        ".....OCBBBBO.....",
        ".....OCBBBBAO....",
        "....OBCBBBBAO....",
        "....OBBBBBBAO....",
        "....OBBBBBBAO....",
        "...OABBBBBBBAO...",
        "...OABBBBBBBAO...",
        "...ORRRRRRRRRO...",
        "...OOOnNnOOOOO...",
        "....OOOOOO.......",
    ]),
}

# ----------------------------------------------------------------- colours
SKIN = {
    "K": C("77432e"), "k": C("572e1d"), "S": C("ffebc6"), "s": C("fad2a9"),
    "d": C("d78b64"), "L": C("492a1e"), "b": C("f4a98c"),
}
SKIN_TAN = {
    "K": C("6a3824"), "k": C("4a2516"), "S": C("f1c79a"), "s": C("dfa878"),
    "d": C("b8724a"), "L": C("3e2217"), "b": C("e08f6e"),
}
EYES = {
    "blue": {"1": C("add1e5"), "2": C("bfdaeb"), "3": C("ddebf4"), "4": C("145569"), "5": C("19708c"), "6": C("1a7cb9")},
    "brown": {"1": C("d9b48a"), "2": C("e7c9a2"), "3": C("f3e3cc"), "4": C("4a2a1a"), "5": C("6e3f22"), "6": C("9a5a2c")},
    "green": {"1": C("b9e0b0"), "2": C("cfeac6"), "3": C("e6f4df"), "4": C("1d4f32"), "5": C("2d7046"), "6": C("3f9a5a")},
    "amber": {"1": C("f5d38a"), "2": C("f8e0a8"), "3": C("fcf0d2"), "4": C("6b3a10"), "5": C("a35c17"), "6": C("d98a1e")},
    "gray": {"1": C("c9ccd6"), "2": C("d9dbe2"), "3": C("eceef2"), "4": C("33384a"), "5": C("4e5568"), "6": C("6c7488")},
    "violet": {"1": C("d6c3ee"), "2": C("e3d6f3"), "3": C("f1eaf9"), "4": C("3b2463"), "5": C("57368c"), "6": C("7a52b8")},
}


def ramp(dark: str, base: str, light: str) -> Tuple[RGBA, RGBA, RGBA]:
    return C(dark), C(base), C(light)


class Look:
    """All colour/feature choices for one character."""

    def __init__(self, name: str, *, top=("2b3040", "3d4459", "566079"), inner=("16131c", "2a2833"),
                 belt=("5a2a24", "8a3b2c"), pants=("1f1d27", "2e2c38", "403e4c"), wraps=("a7a3a8", "d8d4d6"),
                 sandal=("2a2430", "443a4c"), trim=("9c2f2b", "c9473b"), emblem="c9473b", outline="16131c",
                 skin=SKIN, eyes="blue", hair=None, hair_col=("1b1b2e", "2f3150", "4a4f7a", "7a85b8"),
                 headband=None, scarf=None, beard=False, apron=None, robe=False, blush=True, glasses=False,
                 hat=None, band_plate=True, emblem_on=None):
        self.name = name
        m: Dict[str, RGBA] = {}
        m.update(skin)
        m.update(EYES[eyes])
        m["O"] = C(outline)
        m["A"], m["B"], m["C"] = (C(x) for x in top)
        m["I"], m["i"] = (C(x) for x in inner)
        m["E"], m["e"] = (C(x) for x in belt)
        m["P"], m["p"], m["q"] = (C(x) for x in pants)
        m["W"], m["w"] = (C(x) for x in wraps)
        m["N"], m["n"] = (C(x) for x in sandal)
        m["R"], m["r"] = (C(x) for x in trim)
        m["G"] = C(emblem)
        if not blush:
            m["b"] = m["s"]
        if emblem_on is None:
            emblem_on = headband is not None and band_plate
        if not emblem_on:
            m["G"] = m["B"]
        self.band_plate = band_plate
        self.map = m
        self.hair = hair
        self.hair_col = [C(x) for x in hair_col]
        self.headband = headband
        self.scarf = scarf
        self.beard = beard
        self.apron = apron
        self.robe = robe
        self.glasses = glasses
        self.hat = hat


# ----------------------------------------------------------------- hair
# polygons in head-grid coordinates (front: cols 0..16, rows 0..13)
Poly = Sequence[Tuple[float, float]]


def _mask(polys: Sequence[Poly], w=FW, h=FH, dx=OX, dy=OY, subtract: Sequence[Poly] = ()) -> np.ndarray:
    im = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(im)
    for p in polys:
        d.polygon([(x + dx, y + dy) for x, y in p], fill=255)
    for p in subtract:
        d.polygon([(x + dx, y + dy) for x, y in p], fill=0)
    return np.array(im) > 0


def _shade_hair(mask: np.ndarray, cols: List[RGBA], light=(-0.6, -1.0), shine: Tuple[float, float, float] | None = None,
                outline: RGBA | None = None, no_outline: bool = False) -> Canvas:
    """cols = [darkest/outline, dark, base, light]."""
    dark_o, dark, base, light_c = cols
    hh, ww = mask.shape
    out = np.zeros((hh, ww, 4), np.uint8)
    ys, xs = np.where(mask)
    if len(ys) == 0:
        cv = Canvas(ww, hh)
        return cv
    y0, y1 = ys.min(), ys.max()
    x0, x1 = xs.min(), xs.max()
    for y, x in zip(ys, xs):
        ty = (y - y0) / max(1, (y1 - y0))
        tx = (x - x0) / max(1, (x1 - x0))
        v = 0.55 - ty * 0.7 + (0.5 - tx) * 0.35
        col = base
        if v > 0.35:
            col = light_c
        elif v < -0.12:
            col = dark
        below = y + 1 < hh and mask[y + 1, x]
        if not below:
            col = dark
        if shine is not None:
            cx, cy, r = shine
            dd = math.hypot(x - (cx + OX), (y - (cy + OY)) * 1.4)
            if abs(dd - r) < 0.6 and ty < 0.6:
                col = mix(light_c, C("ffffff"), 0.35)
        out[y, x] = col
    cv = Canvas(ww, hh)
    cv.set_array(out)
    if no_outline:
        return cv
    if outline is not None:
        cv.outline(outline)
    else:
        cv.outline(dark_o)
    return cv


def _ell(cx, cy, rx, ry, n=16):
    return [(cx + rx * math.cos(2 * math.pi * i / n), cy + ry * math.sin(2 * math.pi * i / n)) for i in range(n)]


def hair_parts(style: str, view: str):
    """Return (parts, shine).  parts = list of polygon-lists, drawn in order.
    Head grid: front cols 0..16 / rows 0..13 (eyes rows 8-11, keep bangs <= 7.5)."""
    if style == "spiky":
        spikes_f = [
            [(0.5, 3), (-3.5, 0.5), (3, 0.5)],
            [(3, 0.2), (2, -4.2), (7, -1)],
            [(6.5, -1.2), (9.5, -5.8), (11, -1)],
            [(10.5, -0.8), (15, -3.8), (14.5, 1.2)],
            [(15, 2), (19.5, 2.5), (17, 5.5)],
            [(-0.8, 5), (-3, 7.5), (0, 7.5)],
        ]
        if view == "front":
            cap = [(-1, 8), (-1.5, 5), (0, 2), (3, -0.5), (8, -1.5), (13, -0.5), (16, 2), (17.5, 5), (17, 8), (15.8, 10), (14.8, 6.5),
                   (13.2, 7.6), (11.8, 6), (10.2, 7.2), (8.6, 6), (7.4, 8.2), (6, 6), (4.6, 7.2), (3.2, 6), (2.2, 7.6), (1, 10)]
            return [[cap] + spikes_f], (6.0, 2.5, 4.0)
        if view == "back":
            cap = [(-1, 8), (-1.5, 5), (0, 2), (3, -0.5), (8, -1.5), (13, -0.5), (16, 2), (17.5, 5), (17, 8), (16, 11), (13, 12),
                   (11, 11), (8, 12.5), (5, 11), (3, 12), (0, 11)]
            return [[cap] + spikes_f], None
        if view == "side":
            cap = [(1, 8), (0.5, 4), (2, 1), (5, -0.8), (9, -1.2), (13, 0.5), (15.5, 3), (16.5, 7), (15.5, 11), (13, 12.5), (11.8, 10.5),
                   (12, 8), (10, 7), (8.5, 7.6), (7, 6), (5, 7.4), (3.5, 6), (2.4, 8.2)]
            spikes = [
                [(3, 0.5), (1.5, -4), (7, -0.8)],
                [(6.5, -1), (10, -5.5), (11.5, -0.5)],
                [(10.5, -0.6), (16, -3.5), (14.5, 1.5)],
                [(14.5, 1.5), (19.5, 1.5), (16.5, 5.5)],
                [(15.5, 6), (19.5, 8), (15.8, 9.8)],
                [(1, 3), (-2.5, 3.2), (1.2, 5.6)],
            ]
            return [[cap] + spikes], (6, 2.5, 4.0)
    if style == "short":
        if view == "front":
            cap = [(0, 9), (-0.5, 5), (1, 1.5), (4, -0.5), (8, -1), (12, -0.5), (15, 1.5), (16.5, 5), (16, 9), (15, 9.5), (14.5, 6),
                   (12, 5.2), (9, 5.8), (8, 4.8), (7, 5.8), (4, 5.2), (2.5, 6), (2, 9.5)]
            return [[cap]], (6, 2.5, 3.6)
        if view == "back":
            cap = [(0, 9), (-0.5, 5), (1, 1.5), (4, -0.5), (8, -1), (12, -0.5), (15, 1.5), (16.5, 5), (16, 9), (14.5, 11), (11, 11.8),
                   (8, 12), (5, 11.8), (2, 11)]
            return [[cap]], None
        if view == "side":
            cap = [(1, 7), (1, 4), (2.5, 1), (6, -0.8), (10, -0.8), (13.5, 1), (15.5, 4), (16, 8), (15, 11), (12.2, 11.5), (11.8, 8.5),
                   (10, 6.2), (6, 5.2), (3, 5.6), (2, 7.2)]
            return [[cap]], (6, 2.5, 3.6)
    if style == "ponytail":
        if view == "front":
            cap = [(-0.5, 10), (-0.8, 5), (1, 1.5), (4, -0.8), (8, -1.2), (12, -0.8), (15, 1.5), (16.8, 5), (16.5, 10), (15, 10.5), (14.5, 6.5),
                   (12.5, 7.4), (11, 6), (9, 7), (8, 5.5), (7, 7), (5, 6), (3.5, 7.4), (2.5, 6.5), (2, 10.5)]
            tail = [(12, -0.2), (15.5, -2.8), (18, -1.5), (17.2, 2.5)]
            return [[tail], [cap]], (6, 2.5, 3.8)
        if view == "back":
            cap = [(-0.5, 10), (-0.8, 5), (1, 1.5), (4, -0.8), (8, -1.2), (12, -0.8), (15, 1.5), (16.8, 5), (16.5, 10), (15, 12), (8, 12.5), (1, 12)]
            tail = [(6, 1), (10, 1), (11, 5), (10.5, 11), (9, 15), (8, 16), (7, 15), (5.5, 11), (5, 5)]
            return [[cap], [tail]], None
        if view == "side":
            cap = [(1, 7), (1, 4), (2.5, 1), (6, -1), (10, -1), (13.5, 1), (15.5, 4), (16, 8), (15, 11), (12.2, 11.5), (11.8, 8.5),
                   (10, 6.4), (6, 5.8), (3, 6.4), (2, 7.8)]
            tail = [(12.5, 0.5), (16.5, -1), (19, 1.5), (18.8, 7), (17.5, 12), (16.5, 8), (15, 4)]
            return [[tail], [cap]], (6, 2.5, 3.8)
    if style == "bun":
        if view in ("front", "back"):
            if view == "front":
                cap = [(0, 8), (-0.5, 5), (1, 1.5), (4, -0.5), (8, -1), (12, -0.5), (15, 1.5), (16.5, 5), (16, 8), (14.6, 9), (13.5, 5.2),
                       (8, 4.4), (3, 5.2), (1.6, 9)]
            else:
                cap = [(0, 8), (-0.5, 5), (1, 1.5), (4, -0.5), (8, -1), (12, -0.5), (15, 1.5), (16.5, 5), (16, 8), (14.5, 11.5), (8, 12), (1.5, 11.5)]
            bun = _ell(8, -2.2, 3.6, 2.9)
            return [[bun], [cap]], ((5.5, 1.5, 3.0) if view == "front" else None)
        if view == "side":
            cap = [(1, 7), (1, 4), (2.5, 1), (6, -0.8), (10, -0.8), (13.5, 1), (15.5, 4), (16, 8), (15, 10.5), (12.2, 11), (11.8, 8.5),
                   (10, 6), (6, 5), (3, 5.4), (2, 7.2)]
            bun = _ell(13.2, -1.2, 3.3, 2.8)
            return [[bun], [cap]], (6, 1.5, 3.0)
    if style == "elder":
        if view == "front":
            l = [(-0.8, 4), (2, 3.5), (2.5, 9.5), (0.5, 11), (-1, 9)]
            r = [(16.8, 4), (14, 3.5), (13.5, 9.5), (15.5, 11), (17, 9)]
            return [[l, r]], None
        if view == "back":
            band = [(-0.8, 4), (2, 3.5), (8, 4.5), (14, 3.5), (16.8, 4), (17, 9), (15, 11.5), (8, 12), (1, 11.5), (-1, 9)]
            return [[band]], None
        if view == "side":
            back = [(8.5, 4), (15.8, 4), (16, 9), (14, 11.5), (11.8, 11), (11.8, 7.5), (10, 6)]
            return [[back]], None
    if style == "kid":
        if view == "front":
            cap = [(-0.5, 9), (-0.8, 5), (1, 1.5), (4, -0.8), (8, -1.2), (12, -0.8), (15, 1.5), (16.8, 5), (16.5, 9), (15, 9.5), (14.5, 6.6),
                   (11, 6.2), (8, 6.8), (5, 6.2), (2.5, 6.6), (2, 9.5)]
            lick = [(9.5, -0.9), (10.5, -2.6), (12.6, -3.0), (11.4, -1.8), (11.2, -0.5)]
            return [[cap, lick]], (6, 2.5, 3.6)
        if view == "back":
            cap = [(-0.5, 9), (-0.8, 5), (1, 1.5), (4, -0.8), (8, -1.2), (12, -0.8), (15, 1.5), (16.8, 5), (16.5, 9), (15, 11.5), (8, 12), (1.5, 11.5)]
            lick = [(9.5, -0.9), (10.5, -2.6), (12.6, -3.0), (11.4, -1.8), (11.2, -0.5)]
            return [[cap, lick]], None
        if view == "side":
            cap = [(1, 7), (0.8, 4), (2.5, 1), (6, -1), (10, -1), (13.5, 1), (15.5, 4), (16, 8), (15, 11), (12.2, 11.5), (11.8, 8.5),
                   (10, 6.6), (2, 6.6)]
            lick = [(8.5, -1), (9.5, -2.6), (11.6, -3.0), (10.4, -1.8), (10.2, -0.6)]
            return [[cap, lick]], (6, 2.5, 3.6)
    if style == "long":
        if view == "front":
            cap = [(-1, 14), (-1, 5), (1, 1.5), (4, -0.8), (8, -1.2), (12, -0.8), (15, 1.5), (17, 5), (17, 14), (15, 14), (14.5, 6.5),
                   (8.5, 5.5), (8, 6.5), (7.5, 5.5), (2.5, 6.5), (2, 14)]
            return [[cap]], (6, 2.5, 3.8)
        if view == "back":
            cap = [(-1, 15), (-1, 5), (1, 1.5), (4, -0.8), (8, -1.2), (12, -0.8), (15, 1.5), (17, 5), (17, 15), (8, 16)]
            return [[cap]], None
        if view == "side":
            cap = [(1, 7), (1, 4), (2.5, 1), (6, -1), (10, -1), (13.5, 1), (15.5, 4), (16.5, 9), (16.5, 15), (11.5, 15), (11.8, 8.5),
                   (10, 6.4), (6, 5.5), (3, 6.4), (2, 8)]
            return [[cap]], (6, 2.5, 3.8)
    if style == "wild":
        spikes = [[(1, 1), (-2.5, -2), (4, -0.5)], [(5, -1), (6.5, -4.6), (9, -1.5)], [(9, -1.5), (13, -4.2), (13, -0.5)],
                  [(14, 0.5), (18.5, -0.5), (16.5, 3)]]
        if view == "front":
            cap = [(-0.5, 8), (-1, 5), (0.5, 1.5), (4, -1), (8, -1.5), (12, -1), (15.5, 1.5), (17, 5), (16.5, 8), (15, 8), (14, 5.5),
                   (11, 4.6), (8, 5.6), (5, 4.6), (2, 5.5), (1, 8)]
            return [[cap] + spikes], (6, 2, 3.4)
        if view == "back":
            cap = [(-0.5, 8), (-1, 5), (0.5, 1.5), (4, -1), (8, -1.5), (12, -1), (15.5, 1.5), (17, 5), (16.5, 8), (15, 11), (8, 11.5), (1, 11)]
            tail = [(6.5, 8), (9.5, 8), (10, 13), (8, 16), (6, 13)]
            return [[cap] + spikes, [tail]], None
        if view == "side":
            cap = [(1.5, 6), (1, 3.5), (3, 0.5), (7, -1.2), (11, -1), (14, 1), (16, 4), (16.5, 8), (15, 11), (12.2, 11), (11.8, 8),
                   (10, 5.5), (6, 4.6), (3, 5)]
            sp = [[(4, -0.5), (3, -4.5), (8, -1)], [(9, -1), (14, -4), (13, 0.5)], [(14, 1), (19.5, 1), (16.5, 5)]]
            tail = [(15, 7), (19.5, 9), (20, 13), (16.5, 11)]
            return [[tail], [cap] + sp], (6, 2, 3.4)
    raise ValueError(style + " " + view)


def _dilate(m: np.ndarray) -> np.ndarray:
    g = m.copy()
    g[1:, :] |= m[:-1, :]
    g[:-1, :] |= m[1:, :]
    g[:, 1:] |= m[:, :-1]
    g[:, :-1] |= m[:, 1:]
    return g


def hair_layer(look: Look, view: str, face_mask: np.ndarray) -> Canvas:
    parts, shine = hair_parts(look.hair, view)
    hc = look.hair_col
    out = np.zeros((FH, FW, 4), np.uint8)
    occupied = np.zeros((FH, FW), bool)
    for polys in parts:
        m = _mask(polys)
        shaded = _shade_hair(m, hc, shine=shine, no_outline=True).array()
        out[m] = shaded[m]
        ring = _dilate(m) & ~m
        ol = ring & (~face_mask | occupied)
        out[ol] = hc[0]
        occupied |= m
    cv = Canvas(FW, FH)
    cv.set_array(out)
    return cv


def headband_layer(look: Look, view: str) -> Canvas:
    """Forehead protector (cloth band + metal plate with an ORIGINAL lantern emblem),
    or a plain cloth hachimaki when look.band_plate is False."""
    cloth_d, cloth = C(look.headband[0]), C(look.headband[1])
    mo, md, mb, mh = C("2e3242"), C("7d8699"), C("b3bccb"), C("eef2f8")
    gold = C("f0b848")
    cv = Canvas(FW, FH)
    y = OY + 3  # band rows 3..4 of the head grid
    plate = look.band_plate
    if view == "front":
        cv.rect(OX - 1, y, 19, 2, cloth)
        cv.hline(OX - 1, OX + 17, y + 1, cloth_d)
        if plate:
            cv.rect(OX + 4, y - 1, 9, 4, mo)
            cv.rect(OX + 5, y, 7, 2, mb)
            cv.hline(OX + 5, OX + 11, y, mh)
            cv.px(OX + 8, y, mo)
            cv.px(OX + 8, y + 1, gold)
            cv.px(OX + 7, y + 1, md)
            cv.px(OX + 9, y + 1, md)
    elif view == "back":
        cv.rect(OX - 1, y, 19, 2, cloth)
        cv.hline(OX - 1, OX + 17, y + 1, cloth_d)
        cv.rect(OX + 7, y - 1, 3, 3, cloth_d)
        cv.poly([(OX + 7, y + 2), (OX + 8, y + 2), (OX + 6, y + 7), (OX + 5, y + 7)], cloth)
        cv.poly([(OX + 9, y + 2), (OX + 10, y + 2), (OX + 12, y + 6), (OX + 11, y + 7)], cloth_d)
    elif view == "side":
        cv.rect(OX + 1, y, 15, 2, cloth)
        cv.hline(OX + 1, OX + 15, y + 1, cloth_d)
        if plate:
            cv.rect(OX + 1, y - 1, 5, 4, mo)
            cv.rect(OX + 1, y, 4, 2, mb)
            cv.hline(OX + 1, OX + 4, y, mh)
            cv.px(OX + 3, y + 1, gold)
        cv.poly([(OX + 15, y), (OX + 19, y + 2), (OX + 18, y + 3), (OX + 15, y + 2)], cloth)
        cv.poly([(OX + 15, y + 1), (OX + 18, y + 5), (OX + 17, y + 6), (OX + 15, y + 2)], cloth_d)
    a = cv.array()
    tmp = Canvas(FW, FH)
    tmp.set_array(a)
    tmp.outline(C("16131c"))
    return tmp


def scarf_layer(look: Look, view: str, frame: int) -> Canvas:
    d, b, l = (C(x) for x in look.scarf)
    cv = Canvas(FW, FH)
    y = OY + 13  # neck row
    sway = [1, 0, -1][frame % 3]
    if view == "front":
        cv.rect(OX + 4, y, 9, 2, b)
        cv.hline(OX + 5, OX + 11, y, l)
        cv.hline(OX + 4, OX + 12, y + 1, d)
        cv.poly([(OX + 10, y + 2), (OX + 12, y + 2), (OX + 12 + sway, y + 6), (OX + 11 + sway, y + 6)], b)
        cv.px(OX + 12 + sway, y + 6, d)
    elif view == "back":
        cv.rect(OX + 4, y, 9, 2, b)
        cv.hline(OX + 4, OX + 12, y + 1, d)
        cv.poly([(OX + 7, y + 2), (OX + 9, y + 2), (OX + 8 - sway, y + 8), (OX + 6 - sway, y + 8)], b)
        cv.vline(OX + 7 - sway, y + 4, y + 8, d)
    elif view == "side":
        cv.rect(OX + 5, y, 6, 2, b)
        cv.hline(OX + 6, OX + 9, y, l)
        cv.hline(OX + 5, OX + 10, y + 1, d)
        cv.poly([(OX + 10, y), (OX + 16, y + 1 + sway), (OX + 16, y + 3 + sway), (OX + 10, y + 2)], b)
        cv.hline(OX + 11, OX + 16, y + 3 + sway, d)
    cv.outline(C("16131c"))
    return cv


def beard_layer(look: Look, view: str) -> Canvas:
    hc = look.hair_col
    cv = Canvas(FW, FH)
    if view == "front":
        m = _mask([[(3, 11), (5, 12), (8, 12.5), (11, 12), (13, 11), (13, 13), (11, 16), (8, 19), (5, 16), (3, 13)],
                   [(5.5, 10.6), (8, 10), (10.5, 10.6), (10, 11.6), (8, 11.2), (6, 11.6)]])
        cv = _shade_hair(m, hc)
    elif view == "side":
        m = _mask([[(1, 10.6), (3.5, 10.3), (6, 11), (8, 12), (7, 14), (5, 17), (3, 19), (1.5, 15), (0.5, 12)]])
        cv = _shade_hair(m, hc)
    return cv


def apron_layer(look: Look, view: str) -> Canvas:
    d, b = C(look.apron[0]), C(look.apron[1])
    cv = Canvas(FW, FH)
    y0 = OY + 16
    if view == "front":
        cv.rect(OX + 5, y0, 7, 9, b)
        cv.vline(OX + 5, y0, y0 + 8, d)
        cv.hline(OX + 5, OX + 11, y0 + 8, d)
        cv.rect(OX + 5, y0 + 6, 7, 1, d)
        cv.outline(C("16131c"))
    elif view == "side":
        cv.rect(OX + 3, y0 + 4, 3, 7, b)
        cv.vline(OX + 3, y0 + 4, y0 + 10, d)
        cv.outline(C("16131c"))
    elif view == "back":
        cv.rect(OX + 7, y0 + 4, 3, 2, b)
        cv.px(OX + 6, y0 + 6, b)
        cv.px(OX + 10, y0 + 6, b)
        cv.outline(C("16131c"))
    return cv


def glasses_layer(view: str) -> Canvas:
    cv = Canvas(FW, FH)
    g = C("2a2430")
    y = OY + 9
    if view == "front":
        cv.frame(OX + 4, y - 1, 4, 4, g)
        cv.frame(OX + 9, y - 1, 4, 4, g)
        cv.px(OX + 8, y, g)
    elif view == "side":
        cv.frame(OX + 1, y - 1, 3, 4, g)
        cv.hline(OX + 4, OX + 9, y, g)
    return cv


def hat_layer(look: Look, view: str) -> Canvas:
    """Wide straw hat (kasa) for travellers/merchants."""
    d, b, l = C("8a6a3a"), C("c49a55"), C("e2c07a")
    cv = Canvas(FW, FH)
    if view in ("front", "back"):
        cv.poly([(OX - 3, OY + 5), (OX + 8, OY - 4), (OX + 19, OY + 5)], b)
        cv.hline(OX - 3, OX + 19, OY + 5, d)
        cv.line(OX + 8, OY - 3, OX + 2, OY + 3, l)
        cv.line(OX + 8, OY - 3, OX + 14, OY + 3, d)
    else:
        cv.poly([(OX - 3, OY + 4), (OX + 8, OY - 4), (OX + 20, OY + 4)], b)
        cv.hline(OX - 3, OX + 20, OY + 4, d)
        cv.line(OX + 8, OY - 3, OX + 1, OY + 2, l)
    cv.outline(C("16131c"))
    return cv


# ----------------------------------------------------------------- compose
def _draw(rows: List[str], look: Look, dx=0, dy=0) -> Canvas:
    fr = Canvas(FW, FH)
    fr.blit(from_ascii(rows, look.map), OX + dx, OY + dy)
    return fr


def make_frame(look: Look, direction: str, step: int) -> Canvas:
    """direction in down/up/left/right; step 0=A,1=stand,2=B."""
    flip = direction == "right"
    view = {"down": "front", "up": "back", "left": "side", "right": "side"}[direction]
    bob = 0 if step == 1 else -1  # body rises slightly on step frames
    if view == "front":
        head, body = HEAD_FRONT, BODY_FRONT
        if look.robe:
            legs = ROBE_FRONT["stand"] if step == 1 else ROBE_FRONT["step"]
        else:
            legs = LEGS_FRONT_STAND if step == 1 else LEGS_FRONT_STEP
        if step == 2:
            legs = flip_rows(legs) if True else legs
    elif view == "back":
        head, body = HEAD_BACK, BODY_BACK
        if look.robe:
            legs = ROBE_BACK["stand"] if step == 1 else ROBE_BACK["step"]
        else:
            legs = LEGS_BACK_STAND if step == 1 else LEGS_BACK_STEP
        if step == 2:
            legs = flip_rows(legs)
    else:
        head = HEAD_SIDE
        body = BODY_SIDE[["fwd", "mid", "back"][step]]
        src = ROBE_SIDE if look.robe else LEGS_SIDE
        legs = src[["stepA", "stand", "stepB"][step]]
    fr = Canvas(FW, FH)
    upper = from_ascii(head + body, look.map)
    lower = from_ascii(legs, look.map)
    fr.blit(lower, OX, OY + len(head) + len(body))
    fr.blit(upper, OX, OY + bob)
    face = np.zeros((FH, FW), bool)
    hm = np.array(from_ascii(head, look.map).img)[:, :, 3] > 0
    face[OY + bob:OY + bob + hm.shape[0], OX:OX + hm.shape[1]] = hm
    # overlays
    over = []
    if look.apron:
        over.append(apron_layer(look, view))
    if look.scarf:
        over.append(scarf_layer(look, view, step))
    if look.beard:
        over.append(beard_layer(look, view))
    if look.hair:
        hl = hair_layer(look, view, np.roll(face, -bob, axis=0))
        over.append(hl)
    if look.headband:
        over.append(headband_layer(look, view))
    if look.glasses:
        over.append(glasses_layer(view))
    if look.hat:
        over.append(hat_layer(look, view))
    for o in over:
        fr.blit(o, 0, bob)
    if flip:
        fr = fr.flip_h()
    return fr


def make_sheet(look: Look) -> Canvas:
    rows = []
    for d in ("down", "left", "right", "up"):
        rows.append([make_frame(look, d, s) for s in (0, 1, 2)])
    return sheet(rows, FW, FH)


# ----------------------------------------------------------------- cats
CAT_FRONT = [
    "..KK.......KK..",
    ".KwK.......KwK.",
    ".KpwKKKKKKKwpK.",
    ".KwwwwwwwwwwwK.",
    "KwwwWwwwwwWwwwK",
    "KwwwwwwwwwwwwwK",
    "KwwwLLwwwLLwwwK",
    "KwbwL4wwwL4wbwK",
    "KwwwwwwnwwwwwwK",
    ".KwwwwmwmwwwwK.",
    "..KKwwwwwwwKK..",
    "...KRRRRRRRK...",
    "..KRrRRRRRrRK..",
    "..KwRaaaaaRwK..",
    ".KwKRaAAAaRKwK.",
    ".KwKRaaaaaRKwK.",
    "..KKRRRRRRRKK..",
    "...KwwKKKwwK...",
    "...KwwK.KwwK...",
    "...KKK...KKK...",
]
CAT_BACK = [
    "..KK.......KK..",
    ".KwK.......KwK.",
    ".KWwKKKKKKKwWK.",
    ".KwwwwwwwwwwwK.",
    "KwwwwwwwwwwwwwK",
    "KwwwwwwwwwwwwwK",
    "KwwwwwwwwwwwwwK",
    "KwwwwwwwwwwwwwK",
    "KWwwwwwwwwwwwWK",
    ".KWwwwwwwwwwWK.",
    "..KKwwwwwwwKK..",
    "...KRRRRRRRK...",
    "..KRRRRaRRRRK..",
    "..KwRRaAaRRwK..",
    ".KwKRRRaRRRKwK.",
    ".KwKRRRRRRRKwK.",
    "..KKRRRRRRRKKwK",
    "...KwwKKKwwK.Kw",
    "...KwwK.KwwK..K",
    "...KKK...KKK...",
]
CAT_SIDE = [
    "...KK......KK..",
    "..KwK.....KwK..",
    "..KpwKKKKKwwK..",
    ".KwwwwwwwwwwwK.",
    "KwwwwwwwwwwwwK.",
    "KwwwwwwwwwwwwwK",
    "KLLwwwwwwwwwwwK",
    "K4LwwwwwwwwwwwK",
    "nwwwwwwwwwwwWK.",
    "KmwwwwwwwwwWK..",
    ".KKwwwwwwwKK...",
    "...KRRRRRRK....",
    "..KRRRRRRRRK...",
    "..KwwKaaaRRK..K",
    "..KwwKaAaRRK.Kw",
    "...KKRaaaRRKKwK",
    "....KRRRRRRKwK.",
    "....KwwKKwwKK..",
    "....KwwK.KwwK..",
    "....KKK...KKK..",
]

CAT_MAP = {
    "K": C("5a4a5e"), "w": C("f4f1ec"), "W": C("d9d3cf"), "p": C("f2a7b5"), "L": C("2a2230"), "4": C("3f8f6a"),
    "b": C("f6b7b0"), "n": C("e07a8a"), "m": C("5a4a5e"),
    "R": C("b8333a"), "r": C("e0574d"), "a": C("f1e4c8"), "A": C("d8b26a"),
}


def make_cat_sheet(fur=("f4f1ec", "d9d3cf"), apron=("b8333a", "e0574d")) -> Canvas:
    mp = dict(CAT_MAP)
    mp["w"], mp["W"] = C(fur[0]), C(fur[1])
    mp["R"], mp["r"] = C(apron[0]), C(apron[1])
    rows = []
    for d in ("down", "left", "right", "up"):
        tpl = {"down": CAT_FRONT, "up": CAT_BACK, "left": CAT_SIDE, "right": CAT_SIDE}[d]
        r = []
        for s in (0, 1, 2):
            fr = Canvas(FW, FH)
            spr = from_ascii(tpl, mp)
            bob = 0 if s == 1 else -1
            fr.blit(spr, (FW - spr.w) // 2, FH - 3 - spr.h + bob)
            if s != 1:
                # little feet shuffle
                a = fr.array()
                fy = FH - 3
                if s == 0:
                    a[fy - 1:fy + 1, :FW // 2] = np.roll(a[fy - 1:fy + 1, :FW // 2], -1, axis=0)
                else:
                    a[fy - 1:fy + 1, FW // 2:] = np.roll(a[fy - 1:fy + 1, FW // 2:], -1, axis=0)
                fr.set_array(a)
            if d == "right":
                fr = fr.flip_h()
            r.append(fr)
        rows.append(r)
    return sheet(rows, FW, FH)


KITTEN = {
    "side": [
        ".K.K.......",
        "KwKwK......",
        "KwwwwK...K.",
        "KLwwwKKKKwK",
        "nwwwoowwwK.",
        ".KwwoowwwK.",
        "..KwKKKwK..",
        "..KK...KK..",
    ],
    "side2": [
        ".K.K.......",
        "KwKwK......",
        "KwwwwK..K..",
        "KLwwwKKKwK.",
        "nwwwoowwwK.",
        ".KwwoowwwK.",
        ".KwK..KwK..",
        ".KK....KK..",
    ],
}


def make_kitten_sheet() -> Canvas:
    mp = {"K": C("4a3a40"), "w": C("fbf6ee"), "o": C("e8a05a"), "L": C("2a2230"), "n": C("e07a8a")}
    fw, fh = 16, 12
    rows = []
    for d in ("left", "right"):
        r = []
        for k in ("side", "side2"):
            fr = Canvas(fw, fh)
            spr = from_ascii(KITTEN[k], mp)
            fr.blit(spr, 2, fh - spr.h - 1)
            if d == "right":
                fr = fr.flip_h()
            r.append(fr)
        rows.append(r)
    return sheet(rows, fw, fh)


# ----------------------------------------------------------------- cast
CAST: Dict[str, Look] = {
    # player: an original young ninja of the Lantern Village
    "ren": Look("ren", top=("27406a", "335a91", "4f7fbf"), trim=("a12c2c", "d24b3c"), belt=("1d1b26", "302c3c"),
                inner=("16131c", "262433"), pants=("1c1a24", "2a2836", "3b3a4a"), hair="spiky",
                hair_col=("120f1c", "231c33", "3a2f55", "5f5390"), headband=("1d2a4a", "2d4170"),
                scarf=("8f1f24", "c4312f", "ec6a4e"), eyes="amber"),
    "elder": Look("elder", top=("3b2350", "583577", "7b54a3"), trim=("b48a2c", "e8c35a"), belt=("b48a2c", "e8c35a"),
                  robe=True, hair="elder", hair_col=("8c8fa0", "c9ccd8", "e7e9f0", "ffffff"), beard=True, eyes="gray",
                  emblem_on=True, emblem="e8c35a"),
    "chef": Look("chef", top=("b9b3aa", "e9e4da", "fffdf6"), inner=("2e2a33", "3e3a44"), belt=("2a3a5a", "3d5482"),
                 pants=("27303f", "36445a", "4b5d78"), trim=("2a3a5a", "3d5482"), hair="short",
                 hair_col=("2b1a12", "4a2e1e", "6b4630", "8f6646"), headband=("b9b3aa", "f4f0e8"), band_plate=False,
                 apron=("27303f", "36445a"), eyes="brown", skin=SKIN_TAN),
    "yui": Look("yui", top=("b4506b", "e07a94", "f4a8bc"), robe=True, trim=("6b2a3e", "a0405c"), belt=("e8c35a", "f6e08a"),
                hair="ponytail", hair_col=("2b1810", "5a3220", "8a5233", "b47a50"), apron=("cfc8bc", "f6f2ea"), eyes="brown"),
    "sensei": Look("sensei", top=("2f3a2a", "455638", "647a4f"), trim=("6e5a2a", "a08640"), belt=("2a2418", "4a3f2a"),
                   pants=("1f2219", "2d3124", "404634"), hair="wild", hair_col=("4a1c12", "7a3220", "a8502e", "d27a48"),
                   headband=("2a2418", "4a3f2a"), eyes="green", skin=SKIN_TAN),
    "fuji": Look("fuji", top=("3a3f5a", "4f5878", "6c779c"), robe=True, trim=("5a2a24", "8a3b2c"), belt=("8a3b2c", "b8553e"),
                 hair="bun", hair_col=("6b6876", "a19dab", "cbc8d2", "eeedf2"), eyes="brown", glasses=True),
    "kenta": Look("kenta", top=("2f5a3a", "3f7a4c", "5fa064"), trim=("e8c35a", "f6e08a"), belt=("6b4a2a", "8c6440"),
                  pants=("4a3a2a", "6b5440", "8a7058"), wraps=("a7a3a8", "d8d4d6"), hair="kid",
                  hair_col=("3a2412", "6b4220", "9a6230", "c88a4a"), eyes="brown"),
    "aiko": Look("aiko", top=("e8a03a", "f6c45a", "fde08a"), robe=True, trim=("b84a2a", "e07040"), belt=("b84a2a", "e07040"),
                 hair="long", hair_col=("101018", "23233a", "3a3a5c", "6a6a9a"), eyes="violet"),
    "guard": Look("guard", top=("2a3326", "3f4a37", "5b6a4c"), trim=("1d1b26", "302c3c"), belt=("1d1b26", "302c3c"),
                  pants=("1c1a24", "2a2836", "3b3a4a"), hair="short", hair_col=("15151c", "26262f", "3b3b48", "5c5c70"),
                  headband=("1d2a4a", "2d4170"), eyes="gray", skin=SKIN_TAN),
    "villager_m": Look("villager_m", top=("5a4a3a", "7a6450", "9a826a"), robe=True, trim=("3a2e24", "5a4a3a"),
                       belt=("2a3a5a", "3d5482"), hair="short", hair_col=("1a1410", "2e241c", "4a3a2e", "6b5644"), eyes="brown", hat=True),
    "villager_f": Look("villager_f", top=("3a5a8a", "4f78b0", "78a0d2"), robe=True, trim=("2a3a5a", "3d5482"),
                       belt=("e8c35a", "f6e08a"), hair="bun", hair_col=("1a1218", "33222e", "553a4a", "7a5a6a"), eyes="brown"),
    "monk": Look("monk", top=("8a4a1a", "b8662a", "dc8a40"), robe=True, trim=("5a2a10", "8a3b1a"), belt=("5a2a10", "8a3b1a"),
                 hair=None, eyes="brown", skin=SKIN_TAN, blush=False),
    "hikari": Look("hikari", top=("5a2a3a", "7a3a50", "a05068"), trim=("e8c35a", "f6e08a"), belt=("2a1a24", "4a2a3a"),
                   pants=("221a26", "302636", "443a4c"), hair="ponytail", hair_col=("1c2a24", "2a4a3a", "3f6e54", "6aa080"),
                   headband=("5a2a3a", "7a3a50"), eyes="green"),
}


def build(outdir: str):
    import os
    os.makedirs(outdir, exist_ok=True)
    for key, lk in CAST.items():
        make_sheet(lk).save(os.path.join(outdir, f"{key}.png"))
    make_cat_sheet().save(os.path.join(outdir, "mikan.png"))
    make_kitten_sheet().save(os.path.join(outdir, "mochi.png"))


if __name__ == "__main__":
    import os
    out = os.path.join(os.path.dirname(__file__), "_preview")
    os.makedirs(out, exist_ok=True)
    sheets = [make_sheet(CAST[k]) for k in ("ren", "elder", "chef", "yui")]
    big = Canvas(sum(s.w for s in sheets) + 8 * len(sheets), sheets[0].h, C("bdb6a6"))
    x = 0
    for s in sheets:
        big.blit(s, x, 0)
        x += s.w + 8
    big.save(os.path.join(out, "cast1.png"), 4)
    sheets = [make_sheet(CAST[k]) for k in ("sensei", "fuji", "kenta", "aiko")] + [make_cat_sheet()]
    big = Canvas(sum(s.w for s in sheets) + 8 * len(sheets), sheets[0].h, C("bdb6a6"))
    x = 0
    for s in sheets:
        big.blit(s, x, 0)
        x += s.w + 8
    big.save(os.path.join(out, "cast2.png"), 4)
    sheets = [make_sheet(CAST[k]) for k in ("guard", "villager_m", "villager_f", "monk", "hikari")]
    big = Canvas(sum(s.w for s in sheets) + 8 * len(sheets), sheets[0].h, C("bdb6a6"))
    x = 0
    for s in sheets:
        big.blit(s, x, 0)
        x += s.w + 8
    big.save(os.path.join(out, "cast3.png"), 4)
    make_kitten_sheet().save(os.path.join(out, "kitten.png"), 8)
