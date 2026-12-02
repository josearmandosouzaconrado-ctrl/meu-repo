"""Tiny pixel-art toolkit used to generate every sprite of the game.

All art is drawn procedurally (shapes, ASCII templates, palettes) so the whole
asset set can be regenerated with `python3 tools/art/build_all.py`.
"""
from __future__ import annotations

import random
from typing import Dict, Iterable, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFont

RGBA = Tuple[int, int, int, int]
CLEAR: RGBA = (0, 0, 0, 0)


def C(h: str, a: int = 255) -> RGBA:
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def mix(c1: RGBA, c2: RGBA, t: float) -> RGBA:
    return tuple(int(round(a + (b - a) * t)) for a, b in zip(c1, c2))  # type: ignore


def shade(c: RGBA, f: float) -> RGBA:
    """f<1 darkens (towards a cool purple), f>1 lightens (towards warm white)."""
    if f < 1:
        target = (40, 30, 60, c[3])
        return mix(c, target, 1 - f)
    target = (255, 248, 225, c[3])
    return mix(c, target, f - 1)


class Canvas:
    def __init__(self, w: int, h: int, fill: RGBA = CLEAR):
        self.w, self.h = w, h
        self.img = Image.new("RGBA", (w, h), fill)
        self.d = ImageDraw.Draw(self.img)

    # ------------------------------------------------------------ basics
    def px(self, x: int, y: int, c: RGBA):
        if 0 <= x < self.w and 0 <= y < self.h:
            if c[3] == 255 or c[3] == 0:
                self.img.putpixel((x, y), c)
            else:
                base = self.img.getpixel((x, y))
                a = c[3] / 255
                if base[3] == 0:
                    self.img.putpixel((x, y), c)
                else:
                    self.img.putpixel((x, y), (int(base[0] * (1 - a) + c[0] * a), int(base[1] * (1 - a) + c[1] * a), int(base[2] * (1 - a) + c[2] * a), 255))

    def get(self, x: int, y: int) -> RGBA:
        if 0 <= x < self.w and 0 <= y < self.h:
            return self.img.getpixel((x, y))
        return CLEAR

    def rect(self, x: int, y: int, w: int, h: int, c: RGBA):
        if w <= 0 or h <= 0:
            return
        self.d.rectangle([x, y, x + w - 1, y + h - 1], fill=c)

    def frame(self, x: int, y: int, w: int, h: int, c: RGBA):
        self.d.rectangle([x, y, x + w - 1, y + h - 1], outline=c)

    def hline(self, x0: int, x1: int, y: int, c: RGBA):
        if x1 < x0:
            x0, x1 = x1, x0
        self.d.line([x0, y, x1, y], fill=c)

    def vline(self, x: int, y0: int, y1: int, c: RGBA):
        if y1 < y0:
            y0, y1 = y1, y0
        self.d.line([x, y0, x, y1], fill=c)

    def line(self, x0, y0, x1, y1, c):
        self.d.line([x0, y0, x1, y1], fill=c)

    def ellipse(self, x: int, y: int, w: int, h: int, c: RGBA | None, outline: RGBA | None = None):
        if c is not None and len(c) == 4 and c[3] == 0:
            c = None
        self.d.ellipse([x, y, x + w - 1, y + h - 1], fill=c, outline=outline)

    def poly(self, pts: Sequence[Tuple[int, int]], c: RGBA | None, outline: RGBA | None = None):
        if c is not None and len(c) == 4 and c[3] == 0:
            c = None
        self.d.polygon(list(pts), fill=c, outline=outline)

    def blit(self, other: "Canvas | Image.Image", x: int, y: int):
        im = other.img if isinstance(other, Canvas) else other
        self.img.alpha_composite(im, (x, y)) if x >= 0 and y >= 0 else self._blit_clip(im, x, y)

    def _blit_clip(self, im: Image.Image, x: int, y: int):
        sx, sy = max(0, -x), max(0, -y)
        crop = im.crop((sx, sy, im.width, im.height))
        self.img.alpha_composite(crop, (max(0, x), max(0, y)))

    def text(self, x, y, s, font, c):
        self.d.fontmode = "1"
        self.d.text((x, y), s, font=font, fill=c)

    # ---------------------------------------------------------- helpers
    def array(self) -> np.ndarray:
        return np.array(self.img)

    def set_array(self, a: np.ndarray):
        self.img = Image.fromarray(a.astype(np.uint8), "RGBA")
        self.d = ImageDraw.Draw(self.img)

    def outline(self, c: RGBA, diagonal: bool = False, only_outside=True):
        """Draw a 1px outline around every opaque pixel."""
        a = self.array()
        alpha = a[:, :, 3] > 0
        grow = np.zeros_like(alpha)
        grow[1:, :] |= alpha[:-1, :]
        grow[:-1, :] |= alpha[1:, :]
        grow[:, 1:] |= alpha[:, :-1]
        grow[:, :-1] |= alpha[:, 1:]
        if diagonal:
            grow[1:, 1:] |= alpha[:-1, :-1]
            grow[:-1, :-1] |= alpha[1:, 1:]
            grow[1:, :-1] |= alpha[:-1, 1:]
            grow[:-1, 1:] |= alpha[1:, :-1]
        edge = grow & ~alpha
        a[edge] = c
        self.set_array(a)

    def recolor(self, mapping: Dict[RGBA, RGBA]):
        a = self.array()
        out = a.copy()
        for src, dst in mapping.items():
            m = np.all(a == np.array(src, dtype=np.uint8), axis=2)
            out[m] = dst
        self.set_array(out)

    def flip_h(self) -> "Canvas":
        c = Canvas(self.w, self.h)
        c.img = self.img.transpose(Image.FLIP_LEFT_RIGHT)
        c.d = ImageDraw.Draw(c.img)
        return c

    def crop(self, x, y, w, h) -> "Canvas":
        c = Canvas(w, h)
        c.img = self.img.crop((x, y, x + w, y + h))
        c.d = ImageDraw.Draw(c.img)
        return c

    def save(self, path: str, scale: int = 1):
        im = self.img
        if scale != 1:
            im = im.resize((self.w * scale, self.h * scale), Image.NEAREST)
        im.save(path)


def from_ascii(rows: Sequence[str], mapping: Dict[str, RGBA]) -> Canvas:
    h = len(rows)
    w = max(len(r) for r in rows)
    cv = Canvas(w, h)
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch in (".", " "):
                continue
            col = mapping.get(ch)
            if col is None:
                raise KeyError(f"no color for {ch!r}")
            if col[3] == 0:
                continue
            cv.img.putpixel((x, y), col)
    return cv


def rng(seed) -> random.Random:
    return random.Random(seed)


_font_cache: Dict[Tuple[str, int], ImageFont.FreeTypeFont] = {}


def font(size: int = 16, name: str = "/opt/fonts/DotGothic16-Regular.ttf"):
    key = (name, size)
    if key not in _font_cache:
        _font_cache[key] = ImageFont.truetype(name, size)
    return _font_cache[key]


def text_mask(s: str, size: int = 16, vertical: bool = False) -> Canvas:
    """Render text (1-bit) and return a tightly cropped canvas with white pixels."""
    f = font(size)
    if vertical:
        chars = [text_mask(ch, size) for ch in s]
        w = max(c.w for c in chars)
        h = sum(c.h for c in chars) + (len(chars) - 1)
        cv = Canvas(w, h)
        y = 0
        for c in chars:
            cv.blit(c, (w - c.w) // 2, y)
            y += c.h + 1
        return cv
    tmp = Image.new("RGBA", (size * (len(s) + 2), size * 2), CLEAR)
    d = ImageDraw.Draw(tmp)
    d.fontmode = "1"
    d.text((size // 2, size // 2), s, font=f, fill=(255, 255, 255, 255))
    bb = tmp.getbbox()
    cv = Canvas(1, 1)
    if bb:
        cv.img = tmp.crop(bb)
    else:
        cv.img = tmp.crop((0, 0, 1, 1))
    cv.w, cv.h = cv.img.size
    cv.d = ImageDraw.Draw(cv.img)
    return cv


def tint_mask(mask: Canvas, c: RGBA) -> Canvas:
    a = mask.array()
    m = a[:, :, 3] > 0
    a[m] = c
    out = Canvas(mask.w, mask.h)
    out.set_array(a)
    return out


def sheet(frames: Sequence[Sequence[Canvas]], fw: int, fh: int) -> Canvas:
    rows = len(frames)
    cols = max(len(r) for r in frames)
    cv = Canvas(fw * cols, fh * rows)
    for r, row in enumerate(frames):
        for c, fr in enumerate(row):
            cv.blit(fr, c * fw, r * fh)
    return cv


BAYER4 = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16.0
