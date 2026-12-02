"""Converte os renders do Blender em sprites pixel art para o jogo.

Uso (da raiz do repositório):  python3 art/tools/pixelize.py [--sheet caminho.png]

Para cada id em art/sprites.json lê art/build/raw/<id>_{base,team,shadow}.png e grava:
  assets/sprites/<id>.png       camada base (cores fixas + contorno + sombra)
  assets/sprites/<id>_team.png  camada da nação (tons de cinza; o jogo tinge)
  assets/sprites/manifest.json  tamanhos no mundo
Passos: reduz 4x (média), alfa binário (bordas nítidas), paleta reduzida,
sombreado da nação em 6 tons, contorno escuro de 1 pixel.
"""

import json
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SPEC = json.load(open(os.path.join(ROOT, "art", "sprites.json")))
RAW = os.path.join(ROOT, "art", "build", "raw")
OUT = os.path.join(ROOT, "assets", "sprites")
TEXELS_PER_WORLD_PX = 2

OUTLINE = np.array([20, 22, 26, 255], dtype=np.uint8)
SHADOW = np.array([0, 0, 0, 80], dtype=np.uint8)
TEAM_LEVELS = np.array([0.36, 0.5, 0.63, 0.76, 0.88, 1.0])


def load(path, size):
    if not os.path.exists(path):
        return None
    img = Image.open(path).convert("RGBA").resize((size, size), Image.BOX)
    return np.asarray(img).astype(np.float32)


def process(sprite_id, spec):
    size = int(round(spec["world_size"] * TEXELS_PER_WORLD_PX))
    base = load(os.path.join(RAW, sprite_id + "_base.png"), size)
    team = load(os.path.join(RAW, sprite_id + "_team.png"), size)
    if base is None:
        print("  sem render para", sprite_id)
        return False
    if team is None:
        team = np.zeros_like(base)
    shadow = load(os.path.join(RAW, sprite_id + "_shadow.png"), size)

    ab, at = base[..., 3], team[..., 3]
    solid = (ab + at) >= 128
    is_team = solid & (at > ab)
    is_base = solid & ~is_team

    out_base = np.zeros((size, size, 4), dtype=np.uint8)
    out_team = np.zeros((size, size, 4), dtype=np.uint8)

    # Base: desfaz a pré-multiplicação parcial da borda e reduz a paleta.
    rgb = base[..., :3] / np.maximum(ab[..., None] / 255.0, 1e-3)
    rgb = np.clip(np.round(rgb / 12.0) * 12.0, 0, 255)
    out_base[is_base, :3] = rgb[is_base].astype(np.uint8)
    out_base[is_base, 3] = 255

    # Nação: luminância normalizada em 6 tons (o jogo multiplica pela cor da nação).
    lum = (team[..., 0] * 0.3 + team[..., 1] * 0.59 + team[..., 2] * 0.11) / np.maximum(at / 255.0, 1e-3)
    if is_team.any():
        ref = np.percentile(lum[is_team], 97)
        g = np.clip(lum / max(ref, 1.0), 0, 1)
        g = 0.36 + 0.64 * g
        idx = np.abs(g[..., None] - TEAM_LEVELS[None, None, :]).argmin(axis=-1)
        g = TEAM_LEVELS[idx]
        v = (g * 255).astype(np.uint8)
        out_team[is_team, 0] = v[is_team]
        out_team[is_team, 1] = v[is_team]
        out_team[is_team, 2] = v[is_team]
        out_team[is_team, 3] = 255

    # Contorno: pixels vazios encostados (4 vizinhos) no sprite.
    pad = np.pad(solid, 1)
    near = pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]
    outline = near & ~solid
    out_base[outline] = OUTLINE

    if shadow is not None:
        sh = (shadow[..., 3] > 50) & ~solid & ~outline
        out_base[sh] = SHADOW

    Image.fromarray(out_base).save(os.path.join(OUT, sprite_id + ".png"))
    Image.fromarray(out_team).save(os.path.join(OUT, sprite_id + "_team.png"))
    return True


def contact_sheet(path, ids):
    colors = [(61, 125, 216), (216, 70, 61), (224, 176, 52), (155, 77, 216)]
    scale = 3
    tiles = []
    for sprite_id in ids:
        b = Image.open(os.path.join(OUT, sprite_id + ".png")).convert("RGBA")
        t = np.asarray(Image.open(os.path.join(OUT, sprite_id + "_team.png")).convert("RGBA")).astype(np.float32)
        row = []
        for c in colors[: (4 if SPEC[sprite_id]["kind"] == "unit" else 2)]:
            tinted = t.copy()
            tinted[..., :3] = t[..., :3] * (np.array(c) / 255.0)
            img = Image.fromarray(tinted.astype(np.uint8))
            img.alpha_composite(b)
            row.append(img.resize((img.width * scale, img.height * scale), Image.NEAREST))
        tiles.append(row)
    w = 1400
    x = y = 10
    line_h = 0
    placements = []
    for row in tiles:
        rw = sum(i.width + 6 for i in row) + 14
        if x + rw > w:
            x = 10
            y += line_h + 12
            line_h = 0
        for img in row:
            placements.append((img, x, y))
            x += img.width + 6
            line_h = max(line_h, img.height)
        x += 14
    sheet = Image.new("RGBA", (w, y + line_h + 10), (76, 127, 59, 255))
    for img, px, py in placements:
        sheet.alpha_composite(img, (px, py))
    sheet.save(path)
    print("Folha de prévia:", path)


def main():
    os.makedirs(OUT, exist_ok=True)
    manifest = {}
    for sprite_id, spec in SPEC.items():
        if sprite_id.startswith("_"):
            continue
        if process(sprite_id, spec):
            manifest[sprite_id] = {"world_size": spec["world_size"], "kind": spec["kind"]}
    with open(os.path.join(OUT, "manifest.json"), "w") as f:
        json.dump(manifest, f, indent=1)
    print("%d sprites em %s" % (len(manifest), OUT))
    if "--sheet" in sys.argv:
        contact_sheet(sys.argv[sys.argv.index("--sheet") + 1], list(manifest.keys()))


main()
