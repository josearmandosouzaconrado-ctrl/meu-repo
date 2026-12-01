# Gera o ícone do app (pôr do sol com palmeira) em várias densidades: python3 make_icon.py app/res
import math
import os
import sys

from PIL import Image, ImageDraw


def icon(S):
    im = Image.new('RGBA', (S, S))
    d = ImageDraw.Draw(im)
    top, mid, bot = (138, 60, 255), (255, 79, 163), (255, 179, 92)
    for y in range(S):
        t = y / S
        if t < 0.62:
            c = [int(top[i] + (mid[i] - top[i]) * min(1, t * 1.6)) for i in range(3)]
        else:
            c = [int(mid[i] + (bot[i] - mid[i]) * (t - 0.62) / 0.38) for i in range(3)]
        d.line([(0, y), (S, y)], fill=tuple(c) + (255,))
    r = S * 0.2
    d.ellipse([S * 0.5 - r, S * 0.62 - r, S * 0.5 + r, S * 0.62 + r], fill=(255, 236, 170, 255))
    d.rectangle([0, S * 0.7, S, S], fill=(18, 40, 70, 255))
    for k in range(4):
        y = S * (0.76 + k * 0.05)
        d.line([(S * 0.25, y), (S * 0.75, y)], fill=(255, 190, 120, 160), width=max(1, S // 64))
    pts = [(S * (0.2 + 0.05 * math.sin(t * 2)), S * (0.98 - 0.7 * t)) for t in [i / 20 for i in range(21)]]
    d.line(pts, fill=(25, 15, 30, 255), width=max(2, S // 22))
    cx, cy = pts[-1]
    for a in range(0, 360, 40):
        ar = math.radians(a)
        ex, ey = cx + math.cos(ar) * S * 0.24, cy + math.sin(ar) * S * 0.12 + S * 0.06
        d.line([(cx, cy), ((cx + ex) / 2, min(cy, ey) - S * 0.04), (ex, ey)], fill=(25, 15, 30, 255), width=max(2, S // 28), joint='curve')
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=S // 5, fill=255)
    im.putalpha(mask)
    return im


out = sys.argv[1]
for name, S in [('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)]:
    os.makedirs(f'{out}/mipmap-{name}', exist_ok=True)
    icon(S * 4).resize((S, S), Image.LANCZOS).save(f'{out}/mipmap-{name}/ic_launcher.png')
