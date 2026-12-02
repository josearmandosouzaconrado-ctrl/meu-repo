"""Generate the Godot .tscn scenes from game/data/level.json.

python3 tools/gen_scenes.py
"""
from __future__ import annotations

import json
import os
import re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
GAME = os.path.join(ROOT, "game")
SCENES = os.path.join(GAME, "scenes")

LAYER_WORLD = 1     # tall solids: buildings, trees, map borders (block projectiles)
LAYER_PLAYER = 2
LAYER_NPC = 4
LAYER_LOW = 32      # low obstacles: benches, lanterns, water... (projectiles fly over)


def fmt(v):
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return repr(float(v)) if isinstance(v, float) else str(v)
    if isinstance(v, Raw):
        return v.s
    if isinstance(v, str):
        return '"' + v.replace("\\", "\\\\").replace('"', '\\"') + '"'
    if isinstance(v, (list, tuple)):
        return "[" + ", ".join(fmt(x) for x in v) + "]"
    raise TypeError(v)


class Raw:
    def __init__(self, s):
        self.s = s


def V2(x, y):
    return Raw(f"Vector2({float(x)}, {float(y)})")


def Col(r, g, b, a=1.0):
    return Raw(f"Color({r}, {g}, {b}, {a})")


class Scene:
    def __init__(self):
        self.ext = []
        self.ext_ids = {}
        self.sub = []
        self.nodes = []
        self.names = {}

    def res(self, path, typ=None):
        if path in self.ext_ids:
            return Raw(f'ExtResource("{self.ext_ids[path]}")')
        if typ is None:
            typ = {"png": "Texture2D", "gd": "Script", "tscn": "PackedScene", "gdshader": "Shader", "ttf": "FontFile"}[path.rsplit(".", 1)[1]]
        rid = f"{len(self.ext) + 1}_{re.sub('[^a-z0-9]', '', path.rsplit('/', 1)[1].lower())[:12]}"
        self.ext.append((typ, path, rid))
        self.ext_ids[path] = rid
        return Raw(f'ExtResource("{rid}")')

    def subres(self, typ, props):
        sid = f"{typ}_{len(self.sub) + 1}"
        self.sub.append((typ, sid, props))
        return Raw(f'SubResource("{sid}")')

    def node(self, name, typ=None, parent=None, instance=None, props=None, groups=None):
        name = re.sub(r"[^A-Za-z0-9_]", "_", name)
        key = (parent, name)
        if key in self.names:
            self.names[key] += 1
            name = f"{name}_{self.names[key]}"
        else:
            self.names[key] = 0
        self.nodes.append((name, typ, parent, instance, props or {}, groups))
        return name

    def write(self, path):
        out = [f"[gd_scene format=3]", ""]
        for typ, p, rid in self.ext:
            out.append(f'[ext_resource type="{typ}" path="{p}" id="{rid}"]')
        if self.ext:
            out.append("")
        for typ, sid, props in self.sub:
            out.append(f'[sub_resource type="{typ}" id="{sid}"]')
            for k, v in props.items():
                out.append(f"{k} = {fmt(v)}")
            out.append("")
        for (name, typ, parent, instance, props, groups) in self.nodes:
            head = f'[node name="{name}"'
            if typ:
                head += f' type="{typ}"'
            if parent is not None:
                head += f' parent="{parent}"'
            if instance is not None:
                head += f" instance={instance.s}"
            if groups:
                head += " groups=[" + ", ".join(f'"{g}"' for g in groups) + "]"
            head += "]"
            out.append(head)
            for k, v in props.items():
                out.append(f"{k} = {fmt(v)}")
            out.append("")
        with open(path, "w") as f:
            f.write("\n".join(out))


def additive(sc: Scene):
    return sc.subres("CanvasItemMaterial", {"blend_mode": 1})


LIGHTS = {
    "window": (0.38, 0.95, (1.0, 0.78, 0.48)),
    "door": (0.5, 1.05, (1.0, 0.74, 0.44)),
    "lantern": (0.62, 1.2, (1.0, 0.6, 0.32)),
    "sign": (0.3, 0.75, (1.0, 0.85, 0.6)),
    "toro": (0.5, 1.0, (1.0, 0.66, 0.36)),
}


def add_light(sc, parent, name, x, y, kind):
    s, e, c = LIGHTS[kind]
    sc.node(name, "PointLight2D", parent, props={
        "position": V2(x, y), "texture": sc.res("res://assets/fx/light.png"), "texture_scale": s, "energy": e,
        "color": Col(*c), "metadata/kind": kind}, groups=["flicker_light"])


# ------------------------------------------------------------------ small scenes
def player_scene():
    sc = Scene()
    sc.node("Player", "CharacterBody2D", None, props={
        "collision_layer": LAYER_PLAYER, "collision_mask": LAYER_WORLD | LAYER_NPC | LAYER_LOW, "motion_mode": 1,
        "script": sc.res("res://scripts/player.gd")})
    sc.node("Shadow", "Sprite2D", ".", props={"texture": sc.res("res://assets/fx/shadow.png"), "position": V2(0, -1)})
    sc.node("Sprite", "Sprite2D", ".", props={"texture": sc.res("res://assets/chars/ren.png"), "hframes": 3, "vframes": 4,
                                               "frame": 1, "offset": V2(0, -21)})
    sc.node("Col", "CollisionShape2D", ".", props={"position": V2(0, -2), "shape": sc.subres("CircleShape2D", {"radius": 5.0})})
    sc.node("Camera", "Camera2D", ".", props={"position": V2(0, -16), "position_smoothing_enabled": True,
                                               "position_smoothing_speed": 7.0})
    sc.node("Hint", "Sprite2D", ".", props={"texture": sc.res("res://assets/fx/marker_talk.png"), "z_index": 50})
    sc.node("Aura", "PointLight2D", ".", props={"position": V2(0, -14), "texture": sc.res("res://assets/fx/light.png"),
                                                 "texture_scale": 0.5, "energy": 0.4, "color": Col(0.72, 0.8, 1.0)})
    sc.write(os.path.join(SCENES, "player.tscn"))


def npc_scene():
    sc = Scene()
    sc.node("NPC", "CharacterBody2D", None, props={
        "collision_layer": LAYER_NPC, "collision_mask": LAYER_WORLD | LAYER_PLAYER | LAYER_LOW, "motion_mode": 1,
        "script": sc.res("res://scripts/npc.gd")})
    sc.node("Shadow", "Sprite2D", ".", props={"texture": sc.res("res://assets/fx/shadow.png"), "position": V2(0, -1)})
    sc.node("Sprite", "Sprite2D", ".", props={"hframes": 3, "vframes": 4, "frame": 1, "offset": V2(0, -21)})
    sc.node("Col", "CollisionShape2D", ".", props={"position": V2(0, -2), "shape": sc.subres("CircleShape2D", {"radius": 6.0})})
    sc.node("Marker", "Sprite2D", ".", props={"texture": sc.res("res://assets/fx/marker_quest.png"), "position": V2(0, -58),
                                               "visible": False, "z_index": 30})
    sc.write(os.path.join(SCENES, "npc.tscn"))


def kitten_scene():
    sc = Scene()
    sc.node("Kitten", "Node2D", None, props={"script": sc.res("res://scripts/kitten.gd")})
    sc.node("Shadow", "Sprite2D", ".", props={"texture": sc.res("res://assets/fx/shadow.png"), "scale": V2(0.75, 0.7)})
    sc.node("Sprite", "Sprite2D", ".", props={"texture": sc.res("res://assets/chars/mochi.png"), "hframes": 2, "vframes": 2,
                                               "position": V2(0, -5)})
    sc.node("Marker", "Sprite2D", ".", props={"texture": sc.res("res://assets/fx/marker_hint.png"), "position": V2(0, -22),
                                               "visible": False, "z_index": 30})
    sc.write(os.path.join(SCENES, "kitten.tscn"))


def lantern_scene():
    sc = Scene()
    sc.node("SacredLantern", "StaticBody2D", None, props={"collision_layer": LAYER_LOW, "collision_mask": 0,
                                                          "script": sc.res("res://scripts/sacred_lantern.gd")})
    sc.node("Sprite", "Sprite2D", ".", props={"centered": False, "position": V2(-13, -44)})
    sc.node("Col", "CollisionShape2D", ".", props={"position": V2(0, -3), "shape": sc.subres("RectangleShape2D", {"size": V2(18, 6)})})
    s, e, c = LIGHTS["toro"]
    sc.node("Light", "PointLight2D", ".", props={"position": V2(0, -28), "texture": sc.res("res://assets/fx/light.png"),
                                                  "texture_scale": 0.7, "energy": 1.25, "color": Col(*c), "enabled": False})
    grad = sc.subres("Gradient", {"offsets": Raw("PackedFloat32Array(0, 0.4, 1)"),
                                  "colors": Raw("PackedColorArray(1, 0.95, 0.6, 1, 1, 0.55, 0.15, 0.9, 0.8, 0.15, 0.05, 0)")})
    sc.node("Flame", "CPUParticles2D", ".", props={
        "position": V2(0, -27), "amount": 10, "lifetime": 0.55, "emitting": False, "texture": sc.res("res://assets/fx/spark.png"),
        "emission_shape": 3, "emission_rect_extents": V2(2, 1), "direction": V2(0, -1), "spread": 15.0, "gravity": V2(0, -25),
        "initial_velocity_min": 4.0, "initial_velocity_max": 10.0, "scale_amount_min": 0.5, "scale_amount_max": 1.0,
        "color_ramp": grad, "material": additive(sc)})
    sc.write(os.path.join(SCENES, "sacred_lantern.tscn"))


def target_scene():
    sc = Scene()
    sc.node("Target", "StaticBody2D", None, props={"collision_layer": LAYER_LOW, "collision_mask": 0,
                                                   "script": sc.res("res://scripts/target.gd")})
    sc.node("Sprite", "Sprite2D", ".", props={"centered": False, "position": V2(-10, -38)})
    sc.node("Col", "CollisionShape2D", ".", props={"position": V2(0, -3), "shape": sc.subres("RectangleShape2D", {"size": V2(10, 5)})})
    sc.write(os.path.join(SCENES, "target.tscn"))


def scroll_scene():
    sc = Scene()
    sc.node("Scroll", "Node2D", None, props={"script": sc.res("res://scripts/scroll.gd")})
    sc.node("Glow", "Sprite2D", ".", props={"texture": sc.res("res://assets/fx/glow_small.png"), "position": V2(0, -10),
                                             "modulate": Col(1.0, 0.85, 0.45, 0.5), "material": additive(sc), "scale": V2(1.4, 1.4)})
    sc.node("Sprite", "Sprite2D", ".", props={"texture": sc.res("res://assets/icons/icon_scroll.png"), "position": V2(0, -10)})
    sc.write(os.path.join(SCENES, "scroll.tscn"))


def main_scene():
    sc = Scene()
    sc.node("Main", "Node2D", None, props={"script": sc.res("res://scripts/main.gd")})
    sc.node("Village", None, ".", instance=sc.res("res://scenes/village.tscn"))
    sc.node("HUD", "CanvasLayer", ".", props={"script": sc.res("res://scripts/hud.gd")})
    sc.node("Touch", "CanvasLayer", ".", props={"script": sc.res("res://scripts/touch_controls.gd")})
    sc.node("Dialog", "CanvasLayer", ".", props={"script": sc.res("res://scripts/dialog_box.gd")})
    sc.node("Pause", "CanvasLayer", ".", props={"script": sc.res("res://scripts/pause_menu.gd")})
    sc.node("Choice", "CanvasLayer", ".", props={"script": sc.res("res://scripts/choice_menu.gd")})
    sc.node("MapScreen", "CanvasLayer", ".", props={"script": sc.res("res://scripts/world_map_screen.gd")})
    sc.write(os.path.join(SCENES, "main.tscn"))


def world_scene():
    sc = Scene()
    sc.node("World", "Node2D", None, props={"script": sc.res("res://scripts/world_main.gd")})
    sc.node("WorldMap", None, ".", instance=sc.res("res://scenes/world_map.tscn"))
    sc.node("HUD", "CanvasLayer", ".", props={"script": sc.res("res://scripts/hud.gd")})
    sc.node("Touch", "CanvasLayer", ".", props={"script": sc.res("res://scripts/touch_controls.gd")})
    sc.node("Dialog", "CanvasLayer", ".", props={"script": sc.res("res://scripts/dialog_box.gd")})
    sc.node("Pause", "CanvasLayer", ".", props={"script": sc.res("res://scripts/pause_menu.gd")})
    sc.node("Choice", "CanvasLayer", ".", props={"script": sc.res("res://scripts/choice_menu.gd")})
    sc.node("MapScreen", "CanvasLayer", ".", props={"script": sc.res("res://scripts/world_map_screen.gd")})
    sc.write(os.path.join(SCENES, "world.tscn"))


def title_scene():
    sc = Scene()
    sc.node("Title", "Node2D", None, props={"script": sc.res("res://scripts/title.gd")})
    sc.node("Village", None, ".", instance=sc.res("res://scenes/village.tscn"))
    sc.node("Camera", "Camera2D", ".", props={"position": V2(470, 470)})
    sc.node("Dialog", "CanvasLayer", ".", props={"script": sc.res("res://scripts/dialog_box.gd")})
    sc.write(os.path.join(SCENES, "title.tscn"))


# ------------------------------------------------------------------ village
def village_scene(level):
    sc = Scene()
    W, H = level["map"]
    sc.node("Village", "Node2D", None, props={"script": sc.res("res://scripts/village.gd"), "map_size": V2(W, H)})
    sc.node("Night", "CanvasModulate", ".", props={"color": Col(0.45, 0.48, 0.76)})
    sc.node("Ground", "Node2D", ".", props={"z_index": -10})
    for c in level["ground"]:
        nm = c["tex"].rsplit("/", 1)[1][:-4]
        sc.node(nm, "Sprite2D", "Ground", props={"texture": sc.res(c["tex"]), "centered": False, "position": V2(c["x"], c["y"])})
    sc.node("World", "Node2D", ".", props={"y_sort_enabled": True})

    # buildings
    for b in level["buildings"]:
        nm = sc.node(b["id"], "StaticBody2D", "World", props={"position": V2(b["x"], b["y"]), "collision_layer": LAYER_WORLD,
                                                              "collision_mask": 0})
        path = f"World/{nm}"
        sc.node("Sprite", "Sprite2D", path, props={"texture": sc.res(b["tex"]), "centered": False,
                                                   "position": V2(-(b["w"] // 2), -b["h"])})
        for i, d in enumerate(b.get("decor", [])):
            sc.node(f"Decor{i}", "Sprite2D", path, props={"texture": sc.res(d["tex"]), "centered": False, "position": V2(d["x"], d["y"])})
        if b["solid"]:
            x, y, w, h = b["solid"]
            sc.node("Col", "CollisionShape2D", path, props={
                "position": V2(x + w / 2 - b["x"], y + h / 2 - b["y"]), "shape": sc.subres("RectangleShape2D", {"size": V2(w, h)})})
        for i, (lx, ly, kind) in enumerate(b["lights"]):
            add_light(sc, path, f"L{i}", lx - b["w"] // 2, ly - b["h"], kind)

    # props
    for p in level["props"]:
        kind = p["kind"]
        x, y = p["x"], p["y"]
        if kind == "sacred_lantern" or kind == "big_lantern":
            if kind == "big_lantern":
                lid = "big"
            else:
                _LANTERN_N[0] += 1
                lid = str(_LANTERN_N[0])
            props = {"position": V2(x, y), "lantern_id": lid, "tex_on": sc.res(p["tex"]), "tex_off": sc.res(p["tex_off"]),
                     "is_big": kind == "big_lantern"}
            if kind == "big_lantern":
                props["z_index"] = 1
            sc.node(f"Lantern_{lid}", None, "World", instance=sc.res("res://scenes/sacred_lantern.tscn"), props=props)
            continue
        if kind == "target":
            sc.node(f"Target_{p['target_id']}", None, "World", instance=sc.res("res://scenes/target.tscn"), props={
                "position": V2(x, y), "target_id": p["target_id"], "tex": sc.res(p["tex"]), "tex_hit": sc.res(p["tex_hit"])})
            continue
        solid = p.get("solid")
        tall = kind in ("sakura", "pine", "maple", "round", "bamboo", "well")
        if solid:
            nm = sc.node(p["id"], "StaticBody2D", "World", props={"position": V2(x, y),
                                                                  "collision_layer": LAYER_WORLD if tall else LAYER_LOW, "collision_mask": 0})
        else:
            nm = sc.node(p["id"], "Node2D", "World", props={"position": V2(x, y)})
        path = f"World/{nm}"
        from PIL import Image
        im = Image.open(os.path.join(GAME, p["tex"].replace("res://", "")))
        w, h = im.size
        sp = {"texture": sc.res(p["tex"]), "centered": False}
        if p.get("left_anchor"):
            sp["position"] = V2(0, -h)
        else:
            sp["position"] = V2(-(w // 2), -h)
        if p.get("flip"):
            sp["flip_h"] = True
        if p.get("flat"):
            sp["z_index"] = -5
            sp["z_as_relative"] = False
        if p.get("z_above"):
            sp["z_index"] = 2
        sc.node("Sprite", "Sprite2D", path, props=sp)
        if solid:
            sx, sy, sw, sh = solid
            sc.node("Col", "CollisionShape2D", path, props={"position": V2(sx + sw / 2 - x, sy + sh / 2 - y),
                                                            "shape": sc.subres("RectangleShape2D", {"size": V2(sw, sh)})})
        if kind == "lamp_post":
            add_light(sc, path, "L", -5 if p.get("flip") else 5, -31, "lantern")
        elif kind == "toro_deco":
            add_light(sc, path, "L", 0, -27, "toro")

    # npcs
    for n in level["npcs"]:
        sc.node(f"NPC_{n['id']}", None, "World", instance=sc.res("res://scenes/npc.tscn"), props={
            "position": V2(n["x"], n["y"]), "npc_id": n["id"], "sheet": sc.res(n["sprite"]), "facing": n["facing"],
            "wander_radius": float(n["wander"])})
    kx, ky = level["kitten"]
    sc.node("Mochi", None, "World", instance=sc.res("res://scenes/kitten.tscn"), props={"position": V2(kx, ky)})
    for i, (sx, sy) in enumerate(level["scrolls"]):
        sc.node(f"Scroll{i}", None, "World", instance=sc.res("res://scenes/scroll.tscn"), props={"position": V2(sx, sy), "scroll_index": i})

    # walls
    sc.node("Walls", "StaticBody2D", ".", props={"collision_layer": LAYER_WORLD, "collision_mask": 0})
    sc.node("Water", "StaticBody2D", ".", props={"collision_layer": LAYER_LOW, "collision_mask": 0})
    canal = level["canal"]
    for i, (x, y, w, h) in enumerate(level["walls"]):
        is_water = abs(y - (canal[0] + 2)) < 1 and h == canal[1] - canal[0] - 2
        sc.node(f"W{i}", "CollisionShape2D", "Water" if is_water else "Walls", props={
            "position": V2(x + w / 2, y + h / 2), "shape": sc.subres("RectangleShape2D", {"size": V2(w, h)})})

    sc.node("Overhead", "Node2D", ".", props={"z_index": 40})
    sc.node("Glow", "CanvasLayer", ".", props={"layer": 1, "follow_viewport_enabled": True})
    px, py = level["player"]
    sc.node("PlayerStart", "Marker2D", ".", props={"position": V2(px, py)})
    sc.write(os.path.join(SCENES, "village.tscn"))


_LANTERN_N = [0]


if __name__ == "__main__":
    os.makedirs(SCENES, exist_ok=True)
    with open(os.path.join(GAME, "data", "level.json")) as f:
        level = json.load(f)
    # attach target ids from the layout
    n = 0
    for p in level["props"]:
        if p["kind"] == "target":
            n += 1
            p["target_id"] = p.get("id_num", n)
    player_scene()
    npc_scene()
    kitten_scene()
    lantern_scene()
    target_scene()
    scroll_scene()
    village_scene(level)
    main_scene()
    world_scene()
    title_scene()
    print("scenes written")
