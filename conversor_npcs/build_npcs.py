#!/usr/bin/env python3
"""Build a Bedrock add-on that recreates Custom NPCs (Noppes, 1.16.5) and includes
Wolff's soldier name pools.

usage: python3 build_npcs.py <customnpcs_jar_dir> <wolffsmodnpcs_jar_dir_or_-> <out_dir> <blocksJ2B.json>
"""
import json
import os
import re
import shutil
import struct
import sys
import uuid

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "conversor"))
import nbt  # noqa: E402
import structures  # noqa: E402
from nbt import C, I, S, L  # noqa: E402

SRC, WOLFF, OUT, J2B = sys.argv[1:5]
NS = "customnpcs"
A = os.path.join(SRC, "assets", NS)
D = os.path.join(SRC, "data", NS)
BP = os.path.join(OUT, "CustomNPCs_BP")
RP = os.path.join(OUT, "CustomNPCs_RP")
VERSION = [1, 0, 0]
MIN_ENGINE = [1, 21, 90]


def uid(n):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, "customnpcs_bedrock/" + n))


def wj(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1, ensure_ascii=False)


def safe(n):
    return re.sub(r"[^a-z0-9_]+", "_", n.lower()).strip("_") or "x"


if os.path.exists(OUT):
    shutil.rmtree(OUT)
os.makedirs(BP)
os.makedirs(RP)

# ---------------------------------------------------------------- skins
# folder -> (geometry key, category label PT, default size %)
SKIN_FOLDERS = [
    ("humanmale", "steve", "Humano (homem)", 100),
    ("humanfemale", "steve", "Humano (mulher)", 95),
    ("alex_skins", "slim", "Humano (braço fino)", 100),
    ("importantpeople", "steve", "Pessoas importantes", 100),
    ("dwarfmale", "steve", "Anão (homem)", 75),
    ("dwarffemale", "steve", "Anã (mulher)", 72),
    ("elfmale", "steve", "Elfo (homem)", 105),
    ("elffemale", "steve", "Elfa (mulher)", 100),
    ("orcmale", "steve", "Orc (homem)", 115),
    ("orcfemale", "steve", "Orc (mulher)", 108),
    ("monstermale", "steve", "Monstro (homem)", 100),
    ("monsterfemale", "steve", "Monstro (mulher)", 100),
    ("furrymale", "steve", "Furry (homem)", 100),
    ("furryfemale", "steve", "Furry (mulher)", 100),
    ("nagamale", "steve", "Naga (homem)", 100),
    ("nagafemale", "steve", "Naga (mulher)", 100),
    ("villagers", "villager", "Aldeão", 100),
    ("skeleton", "skeleton", "Esqueleto", 100),
    ("enderman", "enderman", "Enderman", 100),
    ("golem", "golem", "Golem", 100),
]
SKIPPED = ["ponies", "dragon", "crystal", "slime", "enderchibi"]

GEO_IDS = {
    "steve": "geometry.customnpcs.steve", "slim": "geometry.customnpcs.slim", "legacy": "geometry.customnpcs.legacy",
    "skeleton": "geometry.customnpcs.skeleton", "villager": "geometry.customnpcs.villager",
    "enderman": "geometry.enderman", "golem": "geometry.irongolem",
}

skins = []  # dicts: tex path, geo key, cat index, label
categories = []
tex_root = os.path.join(RP, "textures", NS, "skins")
for folder, geo, label, size in SKIN_FOLDERS:
    src = os.path.join(A, "textures", "entity", folder)
    if not os.path.isdir(src):
        continue
    files = sorted(f for f in os.listdir(src) if f.endswith(".png"))
    if not files:
        continue
    cat = {"label": label, "first": len(skins), "count": 0, "size": size, "female": "female" in folder}
    os.makedirs(os.path.join(tex_root, folder), exist_ok=True)
    used = set()
    for f in files:
        im = Image.open(os.path.join(src, f))
        w, h = im.size
        g = geo
        if geo in ("steve", "slim") and h == w // 2:
            g = "legacy"
        name = safe(f[:-4])
        while name in used:
            name += "_"
        used.add(name)
        shutil.copy(os.path.join(src, f), os.path.join(tex_root, folder, name + ".png"))
        skins.append({"tex": f"textures/{NS}/skins/{folder}/{name}", "geo": g, "label": f[:-4].strip().replace("_", " ").title()})
        cat["count"] += 1
    categories.append(cat)
N_SKINS = len(skins)


# ---------------------------------------------------------------- geometry
def cube(o, s, uv, infl=0, mirror=False):
    c = {"origin": o, "size": s, "uv": uv}
    if infl:
        c["inflate"] = infl
    if mirror:
        c["mirror"] = True
    return c


def humanoid(ident, kind):
    """kind: steve (64x64), slim (64x64 3px arms), legacy (64x32), skeleton (64x32 thin limbs)"""
    th = 64 if kind in ("steve", "slim") else 32
    b = [{"name": "root", "pivot": [0, 0, 0]}]
    b.append({"name": "body", "parent": "root", "pivot": [0, 24, 0], "cubes": [cube([-4, 12, -2], [8, 12, 4], [16, 16])]
              + ([cube([-4, 12, -2], [8, 12, 4], [16, 32], 0.25)] if th == 64 else [])})
    b.append({"name": "head", "parent": "body", "pivot": [0, 24, 0], "cubes": [cube([-4, 24, -4], [8, 8, 8], [0, 0]), cube([-4, 24, -4], [8, 8, 8], [32, 0], 0.5)]})
    if kind == "skeleton":
        b.append({"name": "rightArm", "parent": "body", "pivot": [-5, 22, 0], "cubes": [cube([-6, 12, -1], [2, 12, 2], [40, 16])]})
        b.append({"name": "leftArm", "parent": "body", "pivot": [5, 22, 0], "cubes": [cube([4, 12, -1], [2, 12, 2], [40, 16], 0, True)]})
        b.append({"name": "rightLeg", "parent": "root", "pivot": [-2, 12, 0], "cubes": [cube([-3, 0, -1], [2, 12, 2], [0, 16])]})
        b.append({"name": "leftLeg", "parent": "root", "pivot": [2, 12, 0], "cubes": [cube([1, 0, -1], [2, 12, 2], [0, 16], 0, True)]})
    else:
        aw = 3 if kind == "slim" else 4
        ra = [cube([-4 - aw, 12, -2], [aw, 12, 4], [40, 16])]
        if th == 64:
            ra.append(cube([-4 - aw, 12, -2], [aw, 12, 4], [40, 32], 0.25))
            la = [cube([4, 12, -2], [aw, 12, 4], [32, 48]), cube([4, 12, -2], [aw, 12, 4], [48, 48], 0.25)]
            rl = [cube([-3.9, 0, -2], [4, 12, 4], [0, 16]), cube([-3.9, 0, -2], [4, 12, 4], [0, 32], 0.25)]
            ll = [cube([-0.1, 0, -2], [4, 12, 4], [16, 48]), cube([-0.1, 0, -2], [4, 12, 4], [0, 48], 0.25)]
        else:
            la = [cube([4, 12, -2], [aw, 12, 4], [40, 16], 0, True)]
            rl = [cube([-3.9, 0, -2], [4, 12, 4], [0, 16])]
            ll = [cube([-0.1, 0, -2], [4, 12, 4], [0, 16], 0, True)]
        b.append({"name": "rightArm", "parent": "body", "pivot": [-5, 22, 0], "cubes": ra})
        b.append({"name": "leftArm", "parent": "body", "pivot": [5, 22, 0], "cubes": la})
        b.append({"name": "rightLeg", "parent": "root", "pivot": [-1.9, 12, 0], "cubes": rl})
        b.append({"name": "leftLeg", "parent": "root", "pivot": [1.9, 12, 0], "cubes": ll})
    b.append({"name": "rightItem", "parent": "rightArm", "pivot": [-6, 15, 1]})
    b.append({"name": "leftItem", "parent": "leftArm", "pivot": [6, 15, 1]})
    return {"description": {"identifier": ident, "texture_width": 64, "texture_height": th,
                            "visible_bounds_width": 3, "visible_bounds_height": 3.5, "visible_bounds_offset": [0, 1.5, 0]}, "bones": b}


def villager(ident):
    b = [{"name": "root", "pivot": [0, 0, 0]},
         {"name": "body", "parent": "root", "pivot": [0, 24, 0], "cubes": [cube([-4, 12, -3], [8, 12, 6], [16, 20]), cube([-4, 6, -3], [8, 18, 6], [0, 38], 0.5)]},
         {"name": "head", "parent": "body", "pivot": [0, 24, 0], "cubes": [cube([-4, 24, -4], [8, 10, 8], [0, 0])]},
         {"name": "nose", "parent": "head", "pivot": [0, 26, 0], "cubes": [cube([-1, 23, -6], [2, 4, 2], [24, 0])]},
         {"name": "arms", "parent": "body", "pivot": [0, 22, 0], "rotation": [-42.97, 0, 0],
          "cubes": [cube([-8, 16, -2], [4, 8, 4], [44, 22]), cube([4, 16, -2], [4, 8, 4], [44, 22], 0, True), cube([-4, 16, -2], [8, 4, 4], [40, 38])]},
         {"name": "rightLeg", "parent": "root", "pivot": [-2, 12, 0], "cubes": [cube([-4, 0, -2], [4, 12, 4], [0, 22])]},
         {"name": "leftLeg", "parent": "root", "pivot": [2, 12, 0], "cubes": [cube([0, 0, -2], [4, 12, 4], [0, 22], 0, True)]}]
    return {"description": {"identifier": ident, "texture_width": 64, "texture_height": 64,
                            "visible_bounds_width": 3, "visible_bounds_height": 3.5, "visible_bounds_offset": [0, 1.5, 0]}, "bones": b}


wj(os.path.join(RP, "models", "entity", "customnpcs.geo.json"), {"format_version": "1.12.0", "minecraft:geometry": [
    humanoid(GEO_IDS["steve"], "steve"), humanoid(GEO_IDS["slim"], "slim"), humanoid(GEO_IDS["legacy"], "legacy"),
    humanoid(GEO_IDS["skeleton"], "skeleton"), villager(GEO_IDS["villager"])]})

WALK = "math.cos(query.modified_distance_moved*38.17)"
anims = {
    "animation.customnpcs.move": {"loop": True, "bones": {
        "head": {"rotation": ["query.target_x_rotation", "query.target_y_rotation", 0]},
        "rightArm": {"rotation": [f"-{WALK}*50*query.modified_move_speed", 0, 0]},
        "leftArm": {"rotation": [f"{WALK}*50*query.modified_move_speed", 0, 0]},
        "rightLeg": {"rotation": [f"{WALK}*70*query.modified_move_speed", 0, 0]},
        "leftLeg": {"rotation": [f"-{WALK}*70*query.modified_move_speed", 0, 0]},
        "leg0": {"rotation": [f"{WALK}*45*query.modified_move_speed", 0, 0]},
        "leg1": {"rotation": [f"-{WALK}*45*query.modified_move_speed", 0, 0]},
        "arm0": {"rotation": [f"-{WALK}*40*query.modified_move_speed", 0, 0]},
        "arm1": {"rotation": [f"{WALK}*40*query.modified_move_speed", 0, 0]},
    }},
    "animation.customnpcs.scale": {"loop": True, "bones": {
        "root": {"scale": "q.property('customnpcs:size')/100"}}},
    "animation.customnpcs.attack": {"loop": False, "animation_length": 0.3, "bones": {
        "rightArm": {"rotation": ["-math.sin(variable.attack_time*180)*80", 0, 0]},
        "arm0": {"rotation": ["-math.sin(variable.attack_time*180)*90", 0, 0]}}},
    "animation.customnpcs.aim": {"loop": True, "bones": {
        "rightArm": {"rotation": ["query.target_x_rotation-85", "query.target_y_rotation*0.5-5", 0]},
        "leftArm": {"rotation": ["query.target_x_rotation-85", "query.target_y_rotation*0.5+35", 0]}}},
}
wj(os.path.join(RP, "animations", "customnpcs.animation.json"), {"format_version": "1.8.0", "animations": anims})

geo_keys = list(GEO_IDS)
textures = {f"s{i}": s["tex"] for i, s in enumerate(skins)}
wj(os.path.join(RP, "render_controllers", "customnpcs.render_controllers.json"), {"format_version": "1.10.0", "render_controllers": {
    "controller.render.customnpcs.npc": {
        "arrays": {
            "textures": {"Array.skins": [f"Texture.s{i}" for i in range(N_SKINS)]},
            "geometries": {"Array.geos": [f"Geometry.{s['geo']}" for s in skins]},
        },
        "geometry": "Array.geos[q.property('customnpcs:skin')]",
        "materials": [{"*": "Material.default"}],
        "textures": ["Array.skins[q.property('customnpcs:skin')]"],
    }}})
wj(os.path.join(RP, "entity", "npc.entity.json"), {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
    "identifier": f"{NS}:npc",
    "materials": {"default": "entity_alphatest"},
    "textures": textures,
    "geometry": {k: v for k, v in GEO_IDS.items()},
    "render_controllers": ["controller.render.customnpcs.npc"],
    "enable_attachables": True,
    "spawn_egg": {"base_color": "#2e6db4", "overlay_color": "#e8c07a"},
    "animations": {"move": "animation.customnpcs.move", "scale": "animation.customnpcs.scale",
                   "attack": "animation.customnpcs.attack", "aim": "animation.customnpcs.aim"},
    "scripts": {"animate": ["move", "scale", {"attack": "variable.attack_time > 0"}, {"aim": "q.property('customnpcs:ranged')"}]},
}}})

# ---------------------------------------------------------------- projectiles
PROJ = {
    "bullet": dict(dmg=5, power=3.5, gravity=0.01, sound="bullet.hit"),
    "heavy_bullet": dict(dmg=10, power=4.0, gravity=0.01, sound="bullet.hit"),
}
for pid, p in PROJ.items():
    ident = f"{NS}:{pid}"
    wj(os.path.join(BP, "entities", f"{pid}.json"), {"format_version": "1.21.0", "minecraft:entity": {
        "description": {"identifier": ident, "is_spawnable": False, "is_summonable": True, "runtime_identifier": "minecraft:snowball"},
        "component_groups": {"despawn": {"minecraft:instant_despawn": {}}},
        "components": {
            "minecraft:collision_box": {"width": 0.15, "height": 0.15},
            "minecraft:projectile": {"on_hit": {"impact_damage": {"damage": p["dmg"], "knockback": True, "destroy_on_hit": True},
                                                "remove_on_hit": {}},
                                     "power": p["power"], "gravity": p["gravity"], "uncertainty_base": 2, "uncertainty_multiplier": 0,
                                     "anchor": 1, "offset": [0, -0.1, 0], "hit_sound": p["sound"]},
            "minecraft:physics": {},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:timer": {"looping": False, "time": 3, "time_down_event": {"event": "customnpcs:despawn"}},
        },
        "events": {"customnpcs:despawn": {"add": {"component_groups": ["despawn"]}}}}})
    wj(os.path.join(RP, "entity", f"{pid}.entity.json"), {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": ident, "materials": {"default": "entity_alphatest"},
        "textures": {"default": "textures/entity/shulker/spark"}, "geometry": {"default": "geometry.customnpcs.bullet"},
        "render_controllers": ["controller.render.default"]}}})
wj(os.path.join(RP, "models", "entity", "bullet.geo.json"), {"format_version": "1.12.0", "minecraft:geometry": [{
    "description": {"identifier": "geometry.customnpcs.bullet", "texture_width": 16, "texture_height": 16},
    "bones": [{"name": "b", "pivot": [0, 0, 0], "cubes": [{"origin": [-0.5, -0.5, -1.5], "size": [1, 1, 3], "uv": [0, 0]}]}]}]})

# ---------------------------------------------------------------- NPC behaviour entity
def group_set(prefix, groups):
    return groups


HP = {"hp_20": 20, "hp_50": 50, "hp_100": 100, "hp_250": 250, "hp_1000": 1000}
DMG = {"dmg_2": 2, "dmg_5": 5, "dmg_10": 10, "dmg_20": 20}
SPD = {"spd_none": 0.0, "spd_slow": 0.2, "spd_normal": 0.3, "spd_fast": 0.42}
BASE_FAM = ["customnpcs_npc", "npc", "mob"]


def target(fams, prio=2, rng=24):
    return {"minecraft:behavior.nearest_attackable_target": {
        "priority": prio, "reselect_targets": True, "within_radius": rng, "must_see": True, "must_see_forget_duration": 6,
        "entity_types": [{"filters": {"test": "is_family", "subject": "other", "value": f}, "max_dist": rng} for f in fams]}}


TEAMS = ["1", "2", "3", "4"]
groups = {}
for k, v in HP.items():
    groups[k] = {"minecraft:health": {"value": v, "max": v}}
for k, v in DMG.items():
    groups[k] = {"minecraft:attack": {"damage": v}}
for k, v in SPD.items():
    groups[k] = {"minecraft:movement": {"value": v}}
groups["mov_stand"] = {"minecraft:behavior.look_at_player": {"priority": 7, "look_distance": 8, "probability": 0.6},
                       "minecraft:behavior.random_look_around": {"priority": 8}}
groups["mov_wander"] = {"minecraft:behavior.random_stroll": {"priority": 6, "speed_multiplier": 0.8, "interval": 80},
                        "minecraft:behavior.look_at_player": {"priority": 7, "look_distance": 8},
                        "minecraft:behavior.random_look_around": {"priority": 8}}
groups["mov_follow"] = {"minecraft:behavior.follow_owner": {"priority": 4, "speed_multiplier": 1.1, "start_distance": 6, "stop_distance": 3, "can_teleport": True},
                        "minecraft:behavior.owner_hurt_by_target": {"priority": 1},
                        "minecraft:behavior.owner_hurt_target": {"priority": 2},
                        "minecraft:behavior.look_at_player": {"priority": 7, "look_distance": 8}}
groups["fac_friendly"] = {"minecraft:type_family": {"family": BASE_FAM + ["npc_friendly"]},
                          "minecraft:behavior.hurt_by_target": {"priority": 1}, **target(["monster", "npc_hostile"])}
groups["fac_neutral"] = {"minecraft:type_family": {"family": BASE_FAM + ["npc_neutral"]},
                         "minecraft:behavior.hurt_by_target": {"priority": 1}}
groups["fac_passive"] = {"minecraft:type_family": {"family": BASE_FAM + ["npc_passive"]},
                         "minecraft:behavior.panic": {"priority": 1, "speed_multiplier": 1.3}}
groups["fac_hostile"] = {"minecraft:type_family": {"family": BASE_FAM + ["npc_hostile", "monster"]},
                         "minecraft:behavior.hurt_by_target": {"priority": 1}, **target(["player", "npc_friendly", "villager", "irongolem"] + [f"npc_team_{t}" for t in TEAMS])}
for t in TEAMS:
    groups[f"fac_team_{t}"] = {"minecraft:type_family": {"family": BASE_FAM + [f"npc_team_{t}"]},
                               "minecraft:behavior.hurt_by_target": {"priority": 1},
                               **target([f"npc_team_{o}" for o in TEAMS if o != t] + ["npc_hostile", "monster"], 2, 32)}
groups["cmb_none"] = {}
groups["cmb_melee"] = {"minecraft:behavior.melee_attack": {"priority": 3, "speed_multiplier": 1.2, "track_target": True}}
RANGED = {"arrow": "minecraft:arrow", "bullet": f"{NS}:bullet", "heavy": f"{NS}:heavy_bullet",
          "fireball": "minecraft:small_fireball", "snowball": "minecraft:snowball"}
for k, d in RANGED.items():
    interval = (0.4, 0.9) if k == "bullet" else (1.0, 2.0)
    groups[f"cmb_{k}"] = {"minecraft:shooter": {"def": d},
                          "minecraft:behavior.ranged_attack": {"priority": 3, "speed_multiplier": 1.0, "attack_interval_min": interval[0],
                                                               "attack_interval_max": interval[1], "attack_radius": 20}}
groups["invulnerable"] = {"minecraft:damage_sensor": {"triggers": [{"cause": "all", "deals_damage": False}]}}
groups["vulnerable"] = {}
groups["name_shown"] = {"minecraft:nameable": {"always_show": True, "allow_name_tag_renaming": False}}
groups["name_hidden"] = {"minecraft:nameable": {"always_show": False, "allow_name_tag_renaming": False}}

PREFIXES = ["hp", "dmg", "spd", "mov", "fac", "cmb"]
events = {}
for g in groups:
    pre = g.split("_")[0]
    if pre in PREFIXES:
        others = [o for o in groups if o.split("_")[0] == pre and o != g]
    elif g in ("invulnerable", "vulnerable"):
        others = [o for o in ("invulnerable", "vulnerable") if o != g]
    else:
        others = [o for o in ("name_shown", "name_hidden") if o != g]
    events[f"{NS}:{g}"] = {"remove": {"component_groups": others}, "add": {"component_groups": [g]}}
DEFAULT = ["hp_20", "dmg_5", "spd_normal", "mov_stand", "fac_friendly", "cmb_none", "vulnerable", "name_shown"]
events["minecraft:entity_spawned"] = {"add": {"component_groups": DEFAULT}}

wj(os.path.join(BP, "entities", "npc.json"), {"format_version": "1.21.0", "minecraft:entity": {
    "description": {"identifier": f"{NS}:npc", "is_spawnable": True, "is_summonable": True,
                    "properties": {
                        f"{NS}:skin": {"type": "int", "range": [0, max(1, N_SKINS - 1)], "default": 0, "client_sync": True},
                        f"{NS}:size": {"type": "int", "range": [25, 400], "default": 100, "client_sync": True},
                        f"{NS}:ranged": {"type": "bool", "default": False, "client_sync": True},
                    }},
    "component_groups": groups,
    "components": {
        "minecraft:type_family": {"family": BASE_FAM},
        "minecraft:health": {"value": 20, "max": 20},
        "minecraft:attack": {"damage": 5},
        "minecraft:collision_box": {"width": 0.6, "height": 1.9},
        "minecraft:movement": {"value": 0.3},
        "minecraft:movement.basic": {},
        "minecraft:navigation.walk": {"can_path_over_water": True, "can_open_doors": True, "avoid_damage_blocks": True},
        "minecraft:jump.static": {},
        "minecraft:can_climb": {},
        "minecraft:physics": {},
        "minecraft:pushable": {"is_pushable": True, "is_pushable_by_piston": True},
        "minecraft:persistent": {},
        "minecraft:nameable": {"always_show": True, "allow_name_tag_renaming": False},
        "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0},
        "minecraft:behavior.float": {"priority": 0},
        "minecraft:tameable": {"probability": 0.0, "tame_items": "minecraft:structure_void"},
        "minecraft:conditional_bandwidth_optimization": {},
        "minecraft:balloonable": {},
        "minecraft:leashable": {"soft_distance": 4, "hard_distance": 6, "max_distance": 10},
    },
    "events": events}})

# ---------------------------------------------------------------- items
ITEMS = {
    "npcwand": ("npcwand", "Varinha de NPC", "NPC Wand"),
    "npcmobcloner": ("npcmobcloner", "Clonador de NPC", "NPC Cloner"),
    "npcsoulstoneempty": ("npcsoulstoneempty", "Pedra da Alma (vazia)", "Soulstone (empty)"),
    "npcsoulstonefilled": ("npcsoulstonefilled", "Pedra da Alma (cheia)", "Soulstone (filled)"),
    "npcbuilder": ("npcbuilderblock", "Construtor de NPC", "NPC Builder"),
    "npcteleporter": ("npcteleporter", "Teleportador", "Teleporter"),
}
item_tex = {}


def item_texture(model_name):
    mp = os.path.join(A, "models", "item", model_name + ".json")
    ref = None
    if os.path.exists(mp):
        m = json.load(open(mp))
        t = m.get("textures", {})
        ref = t.get("layer0") or next(iter(t.values()), None)
    if not ref:
        return None
    ns, _, p = ref.partition(":") if ":" in ref else ("minecraft", "", ref)
    if ns == "minecraft" and p.startswith("item/"):
        return "textures/items/" + p[5:]  # Bedrock vanilla item texture
    src = os.path.join(SRC, "assets", ns, "textures", p + ".png")
    if not os.path.exists(src):
        return None
    dst = os.path.join(RP, "textures", NS, "items", os.path.basename(p) + ".png")
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    im = Image.open(src)
    if im.height > im.width:
        im = im.crop((0, 0, im.width, im.width))
    im.save(dst)
    return f"textures/{NS}/items/" + os.path.basename(p)


LANG = {"en_US": {}, "pt_BR": {}}
for iid, (model, pt, en) in ITEMS.items():
    tex = item_texture(model)
    if not tex and os.path.exists(os.path.join(A, "textures", "blocks", "builder_block.png")) and iid == "npcbuilder":
        os.makedirs(os.path.join(RP, "textures", NS, "items"), exist_ok=True)
        shutil.copy(os.path.join(A, "textures", "blocks", "builder_block.png"), os.path.join(RP, "textures", NS, "items", "builder_block.png"))
        tex = f"textures/{NS}/items/builder_block"
    tex = tex or "textures/items/stick"
    item_tex[f"{NS}_{iid}"] = {"textures": tex}
    comps = {"minecraft:icon": f"{NS}_{iid}", "minecraft:display_name": {"value": f"item.{NS}:{iid}.name"},
             "minecraft:max_stack_size": 1 if iid != "npcsoulstoneempty" else 16, "minecraft:hand_equipped": iid == "npcwand",
             "minecraft:cooldown": {"category": f"{NS}_{iid}", "duration": 0.3}}
    if iid == "npcsoulstonefilled":
        comps["minecraft:glint"] = True
    wj(os.path.join(BP, "items", iid + ".json"), {"format_version": "1.21.40", "minecraft:item": {
        "description": {"identifier": f"{NS}:{iid}", "menu_category": {"category": "equipment"}}, "components": comps}})
    LANG["pt_BR"][f"item.{NS}:{iid}.name"] = pt
    LANG["en_US"][f"item.{NS}:{iid}.name"] = en

# outfits from the CustomNPCs armor textures (wearable by players and NPCs)
OUTFITS = []
adir = os.path.join(A, "textures", "armor")
os.makedirs(os.path.join(RP, "textures", NS, "armor"), exist_ok=True)
SLOTS = [("helmet", "slot.armor.head", "geometry.humanoid.armor.helmet", "helmet", 1, "Capacete", "Helmet"),
         ("chestplate", "slot.armor.chest", "geometry.humanoid.armor.chestplate", "chest", 1, "Peitoral", "Chestplate"),
         ("leggings", "slot.armor.legs", "geometry.humanoid.armor.leggings", "leg", 2, "Calças", "Leggings"),
         ("boots", "slot.armor.feet", "geometry.humanoid.armor.boots", "boot", 1, "Botas", "Boots")]
ICON_COLORS = {}
for f in sorted(os.listdir(adir)) if os.path.isdir(adir) else []:
    m = re.match(r"(.+)_([12])\.png$", f)
    if not m:
        continue
    shutil.copy(os.path.join(adir, f), os.path.join(RP, "textures", NS, "armor", f))
sets = sorted({re.match(r"(.+)_[12]\.png$", f).group(1) for f in os.listdir(adir) if re.match(r"(.+)_[12]\.png$", f)})
for s in sets:
    has2 = os.path.exists(os.path.join(adir, f"{s}_2.png"))
    for slot, sname, geo, var, layer, pt, en in SLOTS:
        if layer == 2 and not has2:
            continue
        iid = f"outfit_{safe(s)}_{slot}"
        tex = f"textures/{NS}/armor/{s}_{layer}"
        # icon: crop the relevant part of the armor texture
        im = Image.open(os.path.join(adir, f"{s}_{layer}.png")).convert("RGBA")
        box = {"helmet": (8, 8, 16, 16), "chestplate": (20, 20, 28, 32), "leggings": (4, 20, 8, 32), "boots": (4, 26, 8, 32)}[slot]
        sx = im.width / 64
        crop = im.crop(tuple(int(v * sx) for v in box)).resize((16, 16), Image.NEAREST)
        os.makedirs(os.path.join(RP, "textures", NS, "items"), exist_ok=True)
        crop.save(os.path.join(RP, "textures", NS, "items", iid + ".png"))
        item_tex[f"{NS}_{iid}"] = {"textures": f"textures/{NS}/items/{iid}"}
        wj(os.path.join(BP, "items", "outfits", iid + ".json"), {"format_version": "1.21.40", "minecraft:item": {
            "description": {"identifier": f"{NS}:{iid}", "menu_category": {"category": "equipment", "group": "minecraft:itemGroup.name.chestplate" if slot == "chestplate" else None} if False else {"category": "equipment"}},
            "components": {"minecraft:icon": f"{NS}_{iid}", "minecraft:display_name": {"value": f"item.{NS}:{iid}.name"},
                           "minecraft:max_stack_size": 1, "minecraft:wearable": {"slot": sname, "protection": 2 if slot == "chestplate" else 1},
                           "minecraft:durability": {"max_durability": 300}}}})
        wj(os.path.join(RP, "attachables", iid + ".json"), {"format_version": "1.10.0", "minecraft:attachable": {"description": {
            "identifier": f"{NS}:{iid}", "materials": {"default": "armor", "enchanted": "armor_enchanted"},
            "textures": {"default": tex, "enchanted": "textures/misc/enchanted_item_glint"},
            "geometry": {"default": geo}, "scripts": {"parent_setup": f"variable.{var}_layer_visible = 0.0;"},
            "render_controllers": ["controller.render.armor"]}}})
        nice = s.replace("_", " ").title()
        LANG["pt_BR"][f"item.{NS}:{iid}.name"] = f"{pt} {nice}"
        LANG["en_US"][f"item.{NS}:{iid}.name"] = f"{nice} {en}"
        OUTFITS.append(iid)

# ---------------------------------------------------------------- sounds
java_s = json.load(open(os.path.join(A, "sounds.json")))
shutil.copytree(os.path.join(A, "sounds"), os.path.join(RP, "sounds", NS))
sdefs = {}
for ev, d in java_s.items():
    files = []
    for s in d.get("sounds", []):
        nm = (s if isinstance(s, str) else s["name"]).split(":")[-1]
        files.append({"name": f"sounds/{NS}/{nm}", "stream": ev.startswith("songs")})
    sdefs[f"{NS}.{ev}"] = {"category": "neutral" if not ev.startswith("songs") else "record", "max_distance": 32.0, "sounds": files}
wj(os.path.join(RP, "sounds", "sound_definitions.json"), {"format_version": "1.14.0", "sound_definitions": sdefs})
voices = {}
for ev in java_s:
    m = re.match(r"human\.(\w+)\.(\w+)\.(\w+)$", ev)
    if m:
        key = f"{m.group(1)}.{m.group(2)}"
        v = voices.setdefault(key, {"attack": [], "hurt": [], "death": [], "talk": []})
        kind = m.group(3) if m.group(3) in ("attack", "hurt", "death") else "talk"
        v[kind].append(f"{NS}.{ev}")

# ---------------------------------------------------------------- schematics -> mcstructure
legacy = json.load(open(os.path.join(D, "legacy_blockids.json")))["blocks"]
j2b = structures.load_j2b(J2B)
schem_list = []
sdir = os.path.join(D, "schematics")
for f in sorted(os.listdir(sdir)):
    if not f.endswith(".schematic"):
        continue
    d = nbt.read_java(os.path.join(sdir, f))
    W, H, Ln = d["Width"], d["Height"], d["Length"]
    blocks, data = d["Blocks"], d["Data"]
    add = d.get("AddBlocks")
    pal, pidx, blist = [], {}, []
    for y in range(H):
        for z in range(Ln):
            for x in range(W):
                i = (y * Ln + z) * W + x
                bid = blocks[i] & 0xFF
                if add:
                    nib = add[i >> 1]
                    bid |= ((nib & 0x0F) if i & 1 else (nib >> 4)) << 8
                meta = data[i] & 0x0F
                key = f"{bid}:{meta}"
                st = legacy.get(key) or legacy.get(f"{bid}:0") or "minecraft:air"
                if st not in pidx:
                    name, props = structures.parse_state(st)
                    pidx[st] = len(pal)
                    pal.append({"Name": name, "Properties": props})
                blist.append({"pos": [x, y, z], "state": pidx[st]})
    jd = {"size": [W, H, Ln], "palette": pal, "blocks": blist, "entities": []}
    raw, missing = structures.convert(jd, j2b, {}, lambda e: e, set())
    name = safe(f[:-10])
    os.makedirs(os.path.join(BP, "structures", NS), exist_ok=True)
    with open(os.path.join(BP, "structures", NS, name + ".mcstructure"), "wb") as fh:
        fh.write(raw)
    schem_list.append({"id": f"{NS}:{name}", "label": f[:-10].replace("_", " ").title(), "size": [W, H, Ln]})

# ---------------------------------------------------------------- names
markov = {}
mdir = os.path.join(D, "markovnames")
for f in sorted(os.listdir(mdir)):
    if f.endswith(".txt"):
        names = [l.strip() for l in open(os.path.join(mdir, f), encoding="utf-8", errors="ignore") if l.strip() and not l.startswith("#")]
        markov[f[:-4]] = names
soldier = {}
if WOLFF != "-":
    wdir = os.path.join(WOLFF, "data", "wolffsmodnpcs", "names")
    wl = {}
    lp = os.path.join(WOLFF, "assets", "wolffsmodnpcs", "lang", "en_us.json")
    if os.path.exists(lp):
        wl = json.load(open(lp, encoding="utf-8"))
    for f in sorted(os.listdir(wdir)):
        if not f.endswith(".json"):
            continue
        d = json.load(open(os.path.join(wdir, f), encoding="utf-8"))
        pid = d["id"]
        entry = {"label": wl.get(f"wolffsmodnpcs.names.{pid}", pid.replace("_", " ").title())}

        def wlist(names, weights):
            weights = weights or {}
            return [[n, weights.get(n, 1)] for n in names]
        if "groups" in d:
            entry["groups"] = []
            for g in d["groups"]:
                entry["groups"].append({
                    "w": g.get("weight", 1),
                    "m": wlist(g.get("male", []), g.get("maleWeights")),
                    "f": wlist(g.get("female", []), g.get("femaleWeights")),
                    "s": wlist(g.get("surnames", []), g.get("surnameWeights")),
                    "fs": wlist(g["femaleSurnames"], g.get("femaleSurnameWeights")) if g.get("femaleSurnames") else None,
                    "sf": bool(g.get("surnameFirst")),
                })
        elif "designations" in d:
            entry["patterns"] = d["designations"]
        elif "fixedNames" in d:
            entry["fixed"] = d["fixedNames"]
        elif "serials" in d:
            ser = d["serials"]
            entry["patterns"] = ser if isinstance(ser, list) and all(isinstance(x, str) for x in ser) else ["####"]
        soldier[pid] = entry

# ---------------------------------------------------------------- script data
os.makedirs(os.path.join(BP, "scripts"), exist_ok=True)
with open(os.path.join(BP, "scripts", "data.js"), "w", encoding="utf-8") as fh:
    out = {
        "SKINS": [[s["label"], s["geo"]] for s in skins],
        "CATEGORIES": categories,
        "VOICES": voices,
        "SCHEMATICS": schem_list,
        "MARKOV": markov,
        "SOLDIER_NAMES": soldier,
        "OUTFITS": OUTFITS,
    }
    for k, v in out.items():
        fh.write(f"export const {k} = {json.dumps(v, ensure_ascii=False, separators=(',', ':'))};\n")
shutil.copy(os.path.join(HERE, "main.js"), os.path.join(BP, "scripts", "main.js"))

# ---------------------------------------------------------------- RP misc
wj(os.path.join(RP, "textures", "item_texture.json"), {"resource_pack_name": NS, "texture_name": "atlas.items", "texture_data": item_tex})
LANG["pt_BR"][f"entity.{NS}:npc.name"] = "NPC Personalizado"
LANG["en_US"][f"entity.{NS}:npc.name"] = "Custom NPC"
LANG["pt_BR"][f"item.spawn_egg.entity.{NS}:npc.name"] = "Gerar NPC Personalizado"
LANG["en_US"][f"item.spawn_egg.entity.{NS}:npc.name"] = "Spawn Custom NPC"
for pid in PROJ:
    LANG["pt_BR"][f"entity.{NS}:{pid}.name"] = "Bala"
    LANG["en_US"][f"entity.{NS}:{pid}.name"] = "Bullet"
os.makedirs(os.path.join(RP, "texts"), exist_ok=True)
for lc, d in LANG.items():
    with open(os.path.join(RP, "texts", f"{lc}.lang"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(f"{k}={v}" for k, v in sorted(d.items())) + "\n")
wj(os.path.join(RP, "texts", "languages.json"), ["en_US", "pt_BR"])

ic = None
p0 = os.path.join(RP, skins[0]["tex"] + ".png") if skins else None
icon = Image.new("RGBA", (128, 128), (46, 109, 180, 255))
if p0 and os.path.exists(p0):
    face = Image.open(p0).convert("RGBA")
    k = face.width / 64
    head = face.crop((int(8 * k), int(8 * k), int(16 * k), int(16 * k))).resize((96, 96), Image.NEAREST)
    icon.alpha_composite(head, (16, 16))
icon.save(os.path.join(RP, "pack_icon.png"))
icon.save(os.path.join(BP, "pack_icon.png"))

bp_uuid, rp_uuid = uid("bp"), uid("rp")
lic = "CC BY-NC-SA (Custom NPCs by Noppes: CC BY-NC; soldier name pools by Wolff: CC BY-NC-SA 3.0)"
wj(os.path.join(BP, "manifest.json"), {"format_version": 2,
    "header": {"name": "Custom NPCs (Bedrock) - Behavior", "description": "Recriação do Custom NPCs (Noppes) para Bedrock + nomes de soldados (Wolff)",
               "uuid": bp_uuid, "version": VERSION, "min_engine_version": MIN_ENGINE},
    "modules": [{"type": "data", "uuid": uid("bp-data"), "version": VERSION},
                {"type": "script", "language": "javascript", "uuid": uid("bp-script"), "version": VERSION, "entry": "scripts/main.js"}],
    "dependencies": [{"uuid": rp_uuid, "version": VERSION}, {"module_name": "@minecraft/server", "version": "2.0.0"},
                     {"module_name": "@minecraft/server-ui", "version": "2.0.0"}],
    "metadata": {"authors": ["Noppes (Custom NPCs)", "Wolff (name pools)", "Bedrock port"], "license": lic}})
wj(os.path.join(RP, "manifest.json"), {"format_version": 2,
    "header": {"name": "Custom NPCs (Bedrock) - Resources", "description": "Skins, modelos e vozes do Custom NPCs",
               "uuid": rp_uuid, "version": VERSION, "min_engine_version": MIN_ENGINE},
    "modules": [{"type": "resources", "uuid": uid("rp-res"), "version": VERSION}],
    "dependencies": [{"uuid": bp_uuid, "version": VERSION}]})

print(json.dumps({"skins": N_SKINS, "categories": len(categories), "skipped_skin_folders": SKIPPED, "voices": len(voices),
                  "sounds": len(sdefs), "schematics": len(schem_list), "outfit_items": len(OUTFITS),
                  "markov_lists": len(markov), "soldier_name_pools": len(soldier)}, indent=1))
