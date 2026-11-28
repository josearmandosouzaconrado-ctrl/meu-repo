"""Convert Java block/item JSON models (elements) to Bedrock geometry, building a texture atlas."""
import json
import os
from PIL import Image

FACES = ("north", "south", "east", "west", "up", "down")


class ModelLoader:
    def __init__(self, assets_root, ns):
        self.root = assets_root
        self.ns = ns
        self.cache = {}

    def _path(self, ref):
        ns, _, p = ref.partition(":") if ":" in ref else ("minecraft", "", ref)
        return os.path.join(self.root, ns, "models", p + ".json")

    def load(self, ref):
        """Resolve parents; return dict(textures, elements, parent_chain)."""
        if ref in self.cache:
            return self.cache[ref]
        path = self._path(ref)
        if not os.path.exists(path):
            res = {"textures": {}, "elements": None, "chain": [ref]}
            self.cache[ref] = res
            return res
        data = json.load(open(path))
        res = {"textures": {}, "elements": None, "chain": [ref], "display": data.get("display")}
        if "parent" in data:
            par = self.load(data["parent"])
            res["textures"].update(par["textures"])
            res["elements"] = par["elements"]
            res["chain"] += par["chain"]
            res["display"] = res["display"] or par.get("display")
        res["textures"].update(data.get("textures", {}))
        if "elements" in data:
            res["elements"] = data["elements"]
        self.cache[ref] = res
        return res


def resolve_tex(textures, key, depth=0):
    v = textures.get(key.lstrip("#"))
    if v is None or depth > 8:
        return None
    if v.startswith("#"):
        return resolve_tex(textures, v, depth + 1)
    return v


VANILLA_SHAPES = {
    "block/cube_all": {"all": ["all"] * 6},
}


def simple_cube_faces(model):
    """If the model is a plain full cube (cube_all/cube/cube_column...), return face->texture."""
    t = model["textures"]
    chain = model["chain"]
    names = [c.split(":")[-1] for c in chain]
    if model["elements"] is not None:
        # check single full cube element
        els = model["elements"]
        if len(els) == 1 and els[0]["from"] == [0, 0, 0] and els[0]["to"] == [16, 16, 16] and not els[0].get("rotation"):
            faces = {}
            for f in FACES:
                fd = els[0].get("faces", {}).get(f)
                if fd:
                    faces[f] = resolve_tex(t, fd["texture"])
            if len(faces) == 6:
                return faces
        return None
    if "block/cube_all" in names:
        a = resolve_tex(t, "all")
        return {f: a for f in FACES}
    if "block/cube_column" in names or "block/cube_column_horizontal" in names:
        side, end = resolve_tex(t, "side"), resolve_tex(t, "end")
        return {"north": side, "south": side, "east": side, "west": side, "up": end, "down": end}
    if "block/cube_bottom_top" in names:
        side = resolve_tex(t, "side")
        return {"north": side, "south": side, "east": side, "west": side, "up": resolve_tex(t, "top"), "down": resolve_tex(t, "bottom")}
    if "block/cube" in names or "block/orientable" in names:
        m = {"north": "north", "south": "south", "east": "east", "west": "west", "up": "up", "down": "down"}
        if "block/orientable" in names:
            m = {"north": "front", "south": "side", "east": "side", "west": "side", "up": "top", "down": "top"}
        return {f: resolve_tex(t, k) for f, k in m.items()}
    return None


def default_uv(face, fr, to):
    x1, y1, z1 = fr
    x2, y2, z2 = to
    return {
        "north": [16 - x2, 16 - y2, 16 - x1, 16 - y1],
        "south": [x1, 16 - y2, x2, 16 - y1],
        "east": [16 - z2, 16 - y2, 16 - z1, 16 - y1],
        "west": [z1, 16 - y2, z2, 16 - y1],
        "up": [x1, z1, x2, z2],
        "down": [x1, 16 - z2, x2, 16 - z1],
    }[face]


class Atlas:
    """Pack a set of textures (by path) into one image."""

    def __init__(self, tex_path_fn):
        self.fn = tex_path_fn
        self.slots = {}
        self.images = []

    def add(self, ref):
        if ref in self.slots:
            return
        p = self.fn(ref)
        if p and os.path.exists(p):
            im = Image.open(p).convert("RGBA")
            # animated strips: keep first frame
            if im.height > im.width and im.height % im.width == 0:
                im = im.crop((0, 0, im.width, im.width))
        else:
            im = Image.new("RGBA", (16, 16), (255, 0, 255, 255))
        self.slots[ref] = len(self.images)
        self.images.append(im)

    def build(self):
        size = max([max(i.width, i.height) for i in self.images] + [16])
        n = max(1, len(self.images))
        cols = 1
        while cols * cols < n:
            cols *= 2
        rows = (n + cols - 1) // cols
        atlas = Image.new("RGBA", (cols * size, rows * size), (0, 0, 0, 0))
        self.rect = {}
        for ref, idx in self.slots.items():
            im = self.images[idx]
            if im.size != (size, size):
                im = im.resize((size, size), Image.NEAREST)
            x, y = (idx % cols) * size, (idx // cols) * size
            atlas.paste(im, (x, y))
            self.rect[ref] = (x, y, size)
        self.image = atlas
        return atlas


def convert_elements(model, ident, tex_path_fn, kind="block"):
    """Return (geometry_json, atlas_image, bounds) for a model with elements.
    kind 'block' -> origin at block bottom center (x,z in -8..8); 'item' -> same."""
    t = model["textures"]
    els = model["elements"] or []
    atlas = Atlas(tex_path_fn)
    for el in els:
        for f, fd in el.get("faces", {}).items():
            ref = resolve_tex(t, fd.get("texture", ""))
            if ref:
                atlas.add(ref)
    if not atlas.slots:
        atlas.add(resolve_tex(t, "particle") or "missing")
    img = atlas.build()
    cubes = []
    mn = [1e9] * 3
    mx = [-1e9] * 3
    for el in els:
        fr, to = el["from"], el["to"]
        origin = [8 - to[0], fr[1], fr[2] - 8]
        size = [to[i] - fr[i] for i in range(3)]
        cube = {"origin": rn(origin), "size": rn(size)}
        rot = el.get("rotation")
        if rot and rot.get("angle"):
            o = rot.get("origin", [8, 8, 8])
            cube["pivot"] = rn([8 - o[0], o[1], o[2] - 8])
            a = rot["angle"]
            ax = rot.get("axis", "y")
            r = [0, 0, 0]
            if ax == "x":
                r[0] = -a
            elif ax == "y":
                r[1] = -a
            else:
                r[2] = a
            cube["rotation"] = r
        uv = {}
        for f, fd in el.get("faces", {}).items():
            ref = resolve_tex(t, fd.get("texture", ""))
            if ref not in atlas.rect:
                continue
            x0, y0, sz = atlas.rect[ref]
            u1, v1, u2, v2 = fd.get("uv") or default_uv(f, fr, to)
            k = sz / 16.0
            pu, pv = x0 + u1 * k, y0 + v1 * k
            su, sv = (u2 - u1) * k, (v2 - v1) * k
            if f in ("up", "down"):
                pu, pv, su, sv = pu + su, pv + sv, -su, -sv
            uv[f] = {"uv": rn([pu, pv]), "uv_size": rn([su, sv])}
        if uv:
            cube["uv"] = uv
        cubes.append(cube)
        for i in range(3):
            lo = origin[i]; hi = origin[i] + size[i]
            mn[i] = min(mn[i], lo); mx[i] = max(mx[i], hi)
    geo = {
        "format_version": "1.12.0",
        "minecraft:geometry": [{
            "description": {
                "identifier": ident,
                "texture_width": img.width,
                "texture_height": img.height,
                "visible_bounds_width": 3,
                "visible_bounds_height": 3,
                "visible_bounds_offset": [0, 0.75, 0],
            },
            "bones": [{"name": "block" if kind == "block" else "item", "pivot": [0, 0, 0], "cubes": cubes}],
        }],
    }
    return geo, img, (mn, mx)


def fit_block_bounds(geo, bounds):
    """Bedrock block geometry must stay within x,z [-15,15] (abs) / y [-7,23] roughly (30px).
    Scale whole model about (0,0,0) bottom-center if it exceeds."""
    mn, mx = bounds
    if mn[0] == 1e9:
        return 1.0
    ext = max(-mn[0], mx[0], -mn[2], mx[2])
    s = 1.0
    if ext > 15:
        s = min(s, 15.0 / ext)
    if mx[1] > 23:
        s = min(s, 23.0 / mx[1])
    if mn[1] < -7:
        s = min(s, 7.0 / -mn[1])
    if s < 1.0:
        for b in geo["minecraft:geometry"][0]["bones"]:
            for c in b.get("cubes", []):
                c["origin"] = rn([v * s for v in c["origin"]])
                c["size"] = rn([v * s for v in c["size"]])
                if "pivot" in c:
                    c["pivot"] = rn([v * s for v in c["pivot"]])
    return s


def rn(v):
    out = []
    for x in v:
        x = round(float(x), 4)
        out.append(int(x) if x == int(x) else x)
    return out
