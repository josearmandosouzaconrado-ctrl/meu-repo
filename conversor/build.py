#!/usr/bin/env python3
"""Build a Minecraft Bedrock add-on from the CBs WW2 Frontlines Forge 1.16.5 mod.

usage: python3 build.py <extracted_jar_dir> <javap_dump.txt> <out_dir> <blocksJ2B.json>
"""
import json
import math
import os
import re
import shutil
import sys
import uuid
from collections import Counter, defaultdict

from PIL import Image

import analyze as A
import jclass
import javamodel
import models
import nbt
import structures

NS = A.NS
SRC, DIS, OUT, J2B = sys.argv[1:5]
ASSETS = os.path.join(SRC, "assets")
MOD = os.path.join(ASSETS, NS)
BP = os.path.join(OUT, "CBs_WW2_BP")
RP = os.path.join(OUT, "CBs_WW2_RP")
VERSION = [1, 0, 0]
MIN_ENGINE = [1, 21, 90]

report = defaultdict(list)


def uid(name):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, "cbs_ww2_bedrock/" + name))


def wj(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)


def tex_rel(ref):
    """'cbs_ww2:items/x' or 'cbs_ww2:textures/x.png' -> 'textures/cbs_ww2/items/x'"""
    ns, _, p = ref.partition(":") if ":" in ref else ("minecraft", "", ref)
    p = p.replace(".png", "")
    if p.startswith("textures/"):
        p = p[len("textures/"):]
    if ns != NS:
        return None
    return f"textures/{NS}/{p}"


def tex_src(ref):
    ns, _, p = ref.partition(":") if ":" in ref else ("minecraft", "", ref)
    p = p.replace(".png", "")
    if p.startswith("textures/"):
        p = p[len("textures/"):]
    return os.path.join(ASSETS, ns, "textures", p + ".png")


def color(i):
    return "#%06x" % (i & 0xFFFFFF)


def has_alpha(path):
    try:
        im = Image.open(path).convert("RGBA")
        return im.getextrema()[3][0] < 255
    except Exception:
        return False


# ------------------------------------------------------------------ setup
if os.path.exists(OUT):
    shutil.rmtree(OUT)
os.makedirs(BP)
os.makedirs(RP)

J = jclass.parse(DIS)
lang_java = json.load(open(os.path.join(MOD, "lang", "en_us.json"), encoding="utf-8"))
LANG = {}

ENTS = A.analyze_entities(J)
ITEMS = A.analyze_items(J)
BLOCKS = A.analyze_blocks(J)
PCACHE = {}

ent_by_cls = {e["cls"]: e for e in ENTS.values()}
item_id_by_cls = {}
for it in ITEMS.values():
    main = [i for i in it["ids"] if not i.startswith("entitybullet")]
    it["id"] = main[0] if main else it["ids"][0]
    for i in main:
        item_id_by_cls[it["cls"]] = it["id"]
for b in BLOCKS.values():
    item_id_by_cls[b["cls"]] = b["id"]


def eid(cls):
    e = ent_by_cls.get(cls)
    return f"{NS}:{e['id']}" if e else None


def sname(n):
    return re.sub(r"[^a-z0-9_]", "_", n.lower())


def fix_structs(lst):
    return [(sname(n), o) for n, o in lst]


def uniq(seq):
    out = []
    for x in seq:
        if x not in out:
            out.append(x)
    return out


def name_of(kind, i):
    return lang_java.get(f"{kind}.{NS}.{i}", i.replace("_", " ").title()).strip() or i


# ------------------------------------------------------------------ textures & sounds
shutil.copytree(os.path.join(MOD, "textures"), os.path.join(RP, "textures", NS))
os.makedirs(os.path.join(RP, "textures", NS, "misc"), exist_ok=True)
Image.new("RGBA", (16, 16), (0, 0, 0, 0)).save(os.path.join(RP, "textures", NS, "misc", "empty.png"))

SOUND_CAT = {"master": "neutral", "hostile": "hostile", "neutral": "neutral", "player": "player", "ambient": "ambient",
             "block": "block", "music": "music", "record": "record", "weather": "weather", "voice": "neutral"}
java_sounds = json.load(open(os.path.join(MOD, "sounds.json")))
shutil.copytree(os.path.join(MOD, "sounds"), os.path.join(RP, "sounds", NS))
sound_defs = {}
for ev, d in java_sounds.items():
    files = []
    for s in d.get("sounds", []):
        nm = s if isinstance(s, str) else s.get("name")
        nm = nm.split(":")[-1]
        files.append({"name": f"sounds/{NS}/{nm}", "stream": bool(isinstance(s, dict) and s.get("stream")), "volume": 1.0})
    sound_defs[f"{NS}.{ev}"] = {"category": SOUND_CAT.get(d.get("category", "master"), "neutral"),
                                "min_distance": 1.0, "max_distance": 48.0, "sounds": files}
wj(os.path.join(RP, "sounds", "sound_definitions.json"), {"format_version": "1.14.0", "sound_definitions": sound_defs})


def snd(java_name):
    """'cbs_ww2:machinegun1' -> 'cbs_ww2.machinegun1' (only for mod sounds)."""
    if not java_name or not java_name.startswith(NS + ":"):
        return None
    ev = java_name.split(":")[1]
    return f"{NS}.{ev}" if ev in java_sounds else None


# ------------------------------------------------------------------ biome mapping
BIOME_TAGS = {
    "occupied_france": ["plains"], "forest_germany": ["forest"], "german_highlands": ["extreme_hills", "taiga"],
    "north_africa_desert": ["desert"], "german_berlin": ["plains"], "frontlines_one": ["plains", "savanna"],
    "plains": ["plains"], "forest": ["forest"], "desert": ["desert"], "taiga": ["taiga"], "savanna": ["savanna"],
    "jungle": ["jungle"], "swamp": ["swamp"], "mountains": ["extreme_hills"], "birch_forest": ["forest"],
    "dark_forest": ["roofed"], "beach": ["beach"], "ocean": ["ocean"], "river": ["river"], "badlands": ["mesa"],
}


def biome_filter(names):
    tags = []
    for n in names:
        for t in BIOME_TAGS.get(n.split(":")[-1], []):
            if t not in tags:
                tags.append(t)
    if not tags:
        return [{"test": "has_biome_tag", "operator": "==", "value": "overworld"},
                {"test": "has_biome_tag", "operator": "!=", "value": "ocean"}]
    return [{"any_of": [{"test": "has_biome_tag", "operator": "==", "value": t} for t in tags]}]


# ------------------------------------------------------------------ factions
def target_families(e):
    fams = []
    for g in e["goals"]:
        if g["kind"] == "NearestAttackableTargetGoal":
            c = next((a for a in g["args"] if isinstance(a, jclass.ClassRef)), None)
            if not c:
                continue
            m = re.search(A.SL + r"/entity/(\w+Entity)\$CustomEntity", c)
            if m:
                t = ent_by_cls.get(m.group(1))
                if t:
                    fams.append(("ww2_" + t["id"], g))
            else:
                fam = A.VANILLA_FAMILY.get(A.short(c))
                if fam:
                    fams.append((fam, g))
    return fams


for e in ENTS.values():
    e["targets"] = target_families(e)
    e["procs"] = A.procedures_by_trigger(J, e["inner"], A.TRIGGERS, PCACHE)
    e["r"] = A.analyze_renderer(J, e["base"])
    tick = e["procs"].get("tick")
    e["is_flea"] = bool(tick and tick.removes_self and (tick.summons or tick.structures))
for e in ENTS.values():
    fams = [f for f, _ in e["targets"]]
    if e["is_flea"]:
        e["faction"] = "ww2_flea"
    elif "player" in fams:
        e["faction"] = "ww2_axis"
    else:
        e["faction"] = None
for e in ENTS.values():  # allies = those targeting axis units
    if e["faction"] is None:
        fams = [f for f, _ in e["targets"]]
        axis_ids = {"ww2_" + x["id"] for x in ENTS.values() if x["faction"] == "ww2_axis"}
        e["faction"] = "ww2_allies" if any(f in axis_ids for f in fams) else "ww2_neutral"


# ------------------------------------------------------------------ projectiles (guns, grenades)
PROJ = {}  # item cls -> projectile info
for it in ITEMS.values():
    r = it.get("ranged")
    if not r:
        continue
    pid = f"{NS}:{it['id']}_projectile"
    hit = A.procedures_by_trigger(J, r["proc_classes"], A.PROJ_TRIGGERS, PCACHE)
    allp = A.ProcInfo()
    for p in hit.values():
        for attr in ("summons", "structures", "sounds", "messages", "effects", "explosions", "gives"):
            getattr(allp, attr).extend(getattr(p, attr))
    vel = max(0.8, r["power"] * 2)
    dmg = r["damage"]
    PROJ[it["cls"]] = dict(id=pid, item=it, velocity=vel, damage=int(math.ceil(vel * dmg)), knock=r["knockback"],
                           sound=snd(r.get("sound")), explode=max(allp.explosions) if allp.explosions else 0,
                           actions=allp, grenade=r["power"] <= 1.0)


def projectile_entity(p):
    comps = {
        "minecraft:collision_box": {"width": 0.15, "height": 0.15},
        "minecraft:physics": {},
        "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
        "minecraft:conditional_bandwidth_optimization": {"default_values": {"max_optimized_distance": 80, "max_dropped_ticks": 5, "use_motion_prediction_hints": True}},
        "minecraft:timer": {"looping": False, "time": 3 if not p["grenade"] else 8, "time_down_event": {"event": "cbs_ww2:despawn"}},
        "minecraft:type_family": {"family": ["ww2_projectile", "projectile"]},
    }
    on_hit = {"impact_damage": {"damage": min(p["damage"], 40), "knockback": p["knock"] > 0, "destroy_on_hit": True}}
    if p["explode"]:
        on_hit["definition_event"] = {"affect_projectile": True, "event_trigger": {"event": "cbs_ww2:explode", "target": "self"}}
    else:
        on_hit["remove_on_hit"] = {}
        on_hit["particle_on_hit"] = {"particle_type": "smoke", "num_particles": 2, "on_entity_hit": False, "on_other_hit": True}
    comps["minecraft:projectile"] = {
        "on_hit": on_hit,
        "power": round(min(p["velocity"], 5.0), 2),
        "gravity": 0.05 if p["grenade"] else 0.015,
        "inertia": 1.0, "liquid_inertia": 0.6,
        "uncertainty_base": 1.0 if not p["grenade"] else 4.0, "uncertainty_multiplier": 0.0,
        "anchor": 1, "offset": [0, -0.1, 0], "should_bounce": False,
        "hit_sound": "bullet.hit" if not p["grenade"] else "bow.hit",
        "reflect_on_hurt": False,
    }
    groups = {"despawn": {"minecraft:instant_despawn": {}}}
    events = {"cbs_ww2:despawn": {"add": {"component_groups": ["despawn"]}}}
    if p["explode"]:
        groups["explode"] = {"minecraft:explode": {"fuse_length": 0, "fuse_lit": True, "power": min(p["explode"], 6),
                                                   "causes_fire": False, "destroy_affected_by_griefing": True}}
        events["cbs_ww2:explode"] = {"add": {"component_groups": ["explode"]}}
    return {"format_version": "1.21.0", "minecraft:entity": {
        "description": {"identifier": p["id"], "is_spawnable": False, "is_summonable": True,
                        "runtime_identifier": "minecraft:snowball"},
        "component_groups": groups, "components": comps, "events": events}}


for p in PROJ.values():
    wj(os.path.join(BP, "entities", "projectiles", p["id"].split(":")[1] + ".json"), projectile_entity(p))
    icon = item_icon_ref = None
    wj(os.path.join(RP, "entity", "projectiles", p["id"].split(":")[1] + ".entity.json"), {
        "format_version": "1.10.0", "minecraft:client_entity": {"description": {
            "identifier": p["id"],
            "materials": {"default": "entity_alphatest"},
            "textures": {"default": f"textures/{NS}/bullet_t" if not p["grenade"] else f"textures/{NS}/items/" + "PLACEHOLDER"},
            "geometry": {"default": f"geometry.{NS}.bullet" if not p["grenade"] else f"geometry.{NS}.grenade"},
            "render_controllers": ["controller.render.default"]}}})

wj(os.path.join(RP, "models", "entity", "projectiles.geo.json"), {"format_version": "1.12.0", "minecraft:geometry": [
    {"description": {"identifier": f"geometry.{NS}.bullet", "texture_width": 16, "texture_height": 16,
                     "visible_bounds_width": 1, "visible_bounds_height": 1, "visible_bounds_offset": [0, 0, 0]},
     "bones": [{"name": "b", "pivot": [0, 0, 0], "cubes": [{"origin": [-0.5, -0.5, -2], "size": [1, 1, 4], "uv": [0, 0]}]}]},
    {"description": {"identifier": f"geometry.{NS}.grenade", "texture_width": 16, "texture_height": 16,
                     "visible_bounds_width": 1, "visible_bounds_height": 1, "visible_bounds_offset": [0, 0, 0]},
     "bones": [{"name": "b", "pivot": [0, 0, 0], "cubes": [{"origin": [-1.5, -1.5, -1.5], "size": [3, 3, 3], "uv": [0, 0]}]}]},
]})


# ------------------------------------------------------------------ vanilla-like model builders
def make_bone(name, rp, cubes, uv=(0, 0), mirror=False, parent=None):
    b = models.Bone()
    b.name = name
    b.rp = list(rp)
    for o, s, u, infl, mir in cubes:
        b.cubes.append(dict(o=list(o), s=list(s), uv=list(u), inflate=infl, mirror=mir))
    if parent:
        parent.children.append(b); b.parent = parent
    return b


def biped_model():
    head = make_bone("head", (0, 0, 0), [((-4, -8, -4), (8, 8, 8), (0, 0), 0, False)])
    make_bone("hat", (0, 0, 0), [((-4, -8, -4), (8, 8, 8), (32, 0), 0.5, False)], parent=head)
    body = make_bone("body", (0, 0, 0), [((-4, 0, -2), (8, 12, 4), (16, 16), 0, False)])
    ra = make_bone("rightArm", (-5, 2, 0), [((-3, -2, -2), (4, 12, 4), (40, 16), 0, False)])
    la = make_bone("leftArm", (5, 2, 0), [((-1, -2, -2), (4, 12, 4), (40, 16), 0, True)])
    rl = make_bone("rightLeg", (-1.9, 12, 0), [((-2, 0, -2), (4, 12, 4), (0, 16), 0, False)])
    ll = make_bone("leftLeg", (1.9, 12, 0), [((-2, 0, -2), (4, 12, 4), (0, 16), 0, True)])
    fields = {b.name: b for b in [head, body, ra, la, rl, ll]}
    fields["hat"] = head.children[0]
    return dict(fields=fields, tw=64, th=32, roots=["head", "body", "rightArm", "leftArm", "rightLeg", "leftLeg"])


def villager_model():
    head = make_bone("head", (0, 0, 0), [((-4, -10, -4), (8, 10, 8), (0, 0), 0, False)])
    make_bone("nose", (0, -2, 0), [((-1, -1, -6), (2, 4, 2), (24, 0), 0, False)], parent=head)
    body = make_bone("body", (0, 0, 0), [((-4, 0, -3), (8, 12, 6), (16, 20), 0, False), ((-4, 0, -3), (8, 18, 6), (0, 38), 0.5, False)])
    arms = make_bone("arms", (0, 2, 0), [((-8, -2, -2), (4, 8, 4), (44, 22), 0, False), ((4, -2, -2), (4, 8, 4), (44, 22), 0, True),
                                         ((-4, 2, -2), (8, 4, 4), (40, 38), 0, False)])
    arms.rot = [-0.75, 0, 0]
    rl = make_bone("rightLeg", (-2, 12, 0), [((-2, 0, -2), (4, 12, 4), (0, 22), 0, False)])
    ll = make_bone("leftLeg", (2, 12, 0), [((-2, 0, -2), (4, 12, 4), (0, 22), 0, True)])
    fields = {b.name: b for b in [head, body, arms, rl, ll]}
    fields["nose"] = head.children[0]
    return dict(fields=fields, tw=64, th=64, roots=["head", "body", "arms", "rightLeg", "leftLeg"])


BIPED_ANIM = {
    "head": ["query.target_x_rotation", "query.target_y_rotation", "0"],
    "rightArm": ["math.cos(query.modified_distance_moved*38.17+180)*57.3*query.modified_move_speed", "0", "0"],
    "leftArm": ["math.cos(query.modified_distance_moved*38.17)*57.3*query.modified_move_speed", "0", "0"],
    "rightLeg": ["math.cos(query.modified_distance_moved*38.17)*80*query.modified_move_speed", "0", "0"],
    "leftLeg": ["math.cos(query.modified_distance_moved*38.17+180)*80*query.modified_move_speed", "0", "0"],
}
VILLAGER_ANIM = {"head": BIPED_ANIM["head"], "rightLeg": BIPED_ANIM["rightLeg"], "leftLeg": BIPED_ANIM["leftLeg"]}


# ------------------------------------------------------------------ entities
GOAL_MAP = {
    "SwimGoal": lambda g: ("minecraft:behavior.float", {}),
    "RandomWalkingGoal": lambda g: ("minecraft:behavior.random_stroll", {"speed_multiplier": num(g, 0, 1.0), "interval": 100}),
    "WaterAvoidingRandomWalkingGoal": lambda g: ("minecraft:behavior.random_stroll", {"speed_multiplier": num(g, 0, 1.0)}),
    "LookRandomlyGoal": lambda g: ("minecraft:behavior.random_look_around", {}),
    "LookAtGoal": lambda g: ("minecraft:behavior.look_at_player", {"look_distance": 8}),
    "PanicGoal": lambda g: ("minecraft:behavior.panic", {"speed_multiplier": num(g, 0, 1.2)}),
    "HurtByTargetGoal": lambda g: ("minecraft:behavior.hurt_by_target", {}),
    "FollowOwnerGoal": lambda g: ("minecraft:behavior.follow_owner", {"speed_multiplier": num(g, 0, 1.0), "start_distance": 10, "stop_distance": 2}),
    "OwnerHurtByTargetGoal": lambda g: ("minecraft:behavior.owner_hurt_by_target", {}),
    "OwnerHurtTargetGoal": lambda g: ("minecraft:behavior.owner_hurt_target", {}),
}


def num(g, i, d):
    ns = [a for a in g["args"] if isinstance(a, (int, float)) and not isinstance(a, (jclass.Str,))]
    return round(float(ns[i]), 3) if len(ns) > i else d


def entity_bp(e):
    ident = f"{NS}:{e['id']}"
    at = e["attrs"]
    hp = at.get("max_health", 20)
    speed = at.get("movement_speed", 0.25)
    follow = min(at.get("follow_range", 24), 48)
    w, h = (e.get("size") or [0.6, 1.8])
    comps = {
        "minecraft:type_family": {"family": sorted({"ww2_" + e["id"], e["faction"], "ww2", "mob"})},
        "minecraft:health": {"value": hp, "max": hp},
        "minecraft:collision_box": {"width": round(min(w, 4.0), 2), "height": round(min(h, 4.0), 2)},
        "minecraft:physics": {},
        "minecraft:pushable": {"is_pushable": w < 2, "is_pushable_by_piston": True},
        "minecraft:jump.static": {},
        "minecraft:can_climb": {},
        "minecraft:nameable": {},
        "minecraft:breathable": {"total_supply": 15, "suffocate_time": 0},
        "minecraft:conditional_bandwidth_optimization": {},
        "minecraft:experience_reward": {"on_death": "query.last_hit_by_player ? 5 : 0"},
    }
    if speed > 0:
        comps["minecraft:movement"] = {"value": round(speed, 3)}
        comps["minecraft:movement.basic"] = {}
        comps["minecraft:navigation.walk"] = {"can_path_over_water": True, "avoid_damage_blocks": True, "can_open_doors": True}
    else:
        comps["minecraft:movement"] = {"value": 0}
    if at.get("armor"):
        comps["minecraft:damage_sensor"] = None  # set below
    if at.get("knockback_resistance"):
        comps["minecraft:knockback_resistance"] = {"value": min(1.0, at["knockback_resistance"])}
    if e.get("fire_immune"):
        comps["minecraft:fire_immune"] = {}
    if e["boss"]:
        comps["minecraft:boss"] = {"should_darken_sky": False, "hud_range": 40}
        comps["minecraft:persistent"] = {}
    elif not e["rideable"] and not e["tameable"]:
        comps["minecraft:despawn"] = {"despawn_from_distance": {"min_distance": 48, "max_distance": 96}}
    # damage immunity
    triggers = [{"cause": c, "deals_damage": False} for c in e["immune"] if c not in ("none",)]
    if e.get("invulnerable") and e["is_flea"]:
        triggers.append({"cause": "all", "deals_damage": False})
    if at.get("armor"):
        # emulate armor points: reduce damage (approx. 4% per point, max 80%)
        red = min(0.8, at["armor"] * 0.04)
        triggers.append({"cause": "all", "damage_multiplier": round(1 - red, 2)})
    if triggers:
        comps["minecraft:damage_sensor"] = {"triggers": triggers}
    else:
        comps.pop("minecraft:damage_sensor", None)
    # behaviours
    has_ranged = any(g["kind"] == "RangedAttackGoal" for g in e["goals"]) and e.get("ranged_item") in PROJ
    tprio = None
    for g in e["goals"]:
        k = g["kind"]
        pr = g["prio"]
        if k == "NearestAttackableTargetGoal":
            tprio = pr if tprio is None else min(tprio, pr)
            continue
        if k == "MeleeAttackGoal":
            if has_ranged:
                continue
            comps["minecraft:attack"] = {"damage": at.get("attack_damage", 2)}
            comps["minecraft:behavior.melee_attack"] = {"priority": pr, "speed_multiplier": min(num(g, 0, 1.0), 2.0),
                                                        "track_target": True, "reach_multiplier": 1.5 if w < 2 else w}
            continue
        if k == "RangedAttackGoal" and has_ranged:
            p = PROJ[e["ranged_item"]]
            ns = [a for a in g["args"] if isinstance(a, (int, float))]
            sp, interval, radius = (ns + [1.0, 20, 10.0])[:3] if len(ns) >= 3 else (1.0, 20, 10.0)
            comps["minecraft:shooter"] = {"def": p["id"]}
            comps["minecraft:behavior.ranged_attack"] = {"priority": pr, "speed_multiplier": min(float(sp), 1.5),
                                                         "attack_interval_min": max(0.5, interval / 20), "attack_interval_max": max(0.5, interval / 20) + 0.5,
                                                         "attack_radius": max(6.0, float(radius) * 1.5)}
            continue
        if k == "AvoidEntityGoal":
            c = next((a for a in g["args"] if isinstance(a, jclass.ClassRef)), "")
            fam = A.VANILLA_FAMILY.get(A.short(c), "player")
            comps["minecraft:behavior.avoid_mob_type"] = {"priority": pr, "entity_types": [{
                "filters": {"test": "is_family", "subject": "other", "value": fam}, "max_dist": num(g, 0, 8),
                "walk_speed_multiplier": num(g, 1, 1.0), "sprint_speed_multiplier": num(g, 2, 1.2)}]}
            continue
        f = GOAL_MAP.get(k)
        if f and speed > 0 or k in ("HurtByTargetGoal", "LookRandomlyGoal") and f:
            key, val = f(g)
            val["priority"] = pr
            comps.setdefault(key, val)
    if e["targets"]:
        types = []
        for fam, g in e["targets"]:
            must = bool([a for a in g["args"] if isinstance(a, int)][:1] == [1])
            types.append({"filters": {"test": "is_family", "subject": "other", "value": fam}, "max_dist": follow, "must_see": must})
        comps["minecraft:behavior.nearest_attackable_target"] = {"priority": tprio or 2, "reselect_targets": True,
                                                                 "within_radius": follow, "entity_types": types,
                                                                 "must_see_forget_duration": 5}
        if "minecraft:attack" not in comps:
            comps["minecraft:attack"] = {"damage": at.get("attack_damage", 2)}
    if "minecraft:behavior.random_look_around" in comps and "minecraft:behavior.look_at_player" not in comps:
        comps["minecraft:behavior.look_at_player"] = {"priority": 9, "look_distance": 8}
    if e["sounds"].get("ambient") and snd(e["sounds"]["ambient"]):
        comps["minecraft:ambient_sound_interval"] = {"value": 12, "range": 16, "event_name": "ambient"}
    groups, events = {}, {}
    # vehicles
    if e["rideable"]:
        seat_y = round(h * 0.55, 2)
        comps["minecraft:rideable"] = {"seat_count": 1, "family_types": ["player"], "interact_text": "action.interact.ride.horse",
                                       "pull_in_entities": False, "seats": [{"position": [0, seat_y, 0]}]}
        if e["controllable"]:
            comps["minecraft:input_ground_controlled"] = {}
            comps["minecraft:behavior.controlled_by_player"] = {"priority": 0, "mount_speed_multiplier": 2.0}
            comps["minecraft:persistent"] = {}
            comps.pop("minecraft:despawn", None)
    # tameable
    if e["tameable"]:
        items = [f"{NS}:{item_id_by_cls[c]}" for c in e["interact_items"] if c in item_id_by_cls] or [f"{NS}:field_ration"]
        groups["tame"] = {"minecraft:is_tamed": {}, "minecraft:persistent": {},
                          "minecraft:behavior.follow_owner": {"priority": 4, "speed_multiplier": 1.0, "start_distance": 10, "stop_distance": 2},
                          "minecraft:behavior.owner_hurt_by_target": {"priority": 1}, "minecraft:behavior.owner_hurt_target": {"priority": 2},
                          "minecraft:sittable": {}}
        groups["wild"] = {"minecraft:tameable": {"probability": 0.5, "tame_items": items, "tame_event": {"event": "cbs_ww2:on_tame", "target": "self"}}}
        events["cbs_ww2:on_tame"] = {"remove": {"component_groups": ["wild"]}, "add": {"component_groups": ["tame"]}}
        events["minecraft:entity_spawned"] = {"add": {"component_groups": ["wild"]}}
    if e["held"] or (e.get("ranged_item") and e["r"] and e["r"]["model"] == "BIPED"):
        hid = None
        for c in e["held"] + [e.get("ranged_item")]:
            if c in item_id_by_cls:
                hid = item_id_by_cls[c]; break
        if hid:
            lt = f"loot_tables/entities/{NS}_{e['id']}_gear.json"
            wj(os.path.join(BP, lt), {"pools": [{"rolls": 1, "entries": [{"type": "item", "name": f"{NS}:{hid}", "weight": 1}]}]})
            comps["minecraft:equipment"] = {"table": lt, "slot_drop_chance": [{"slot": "slot.weapon.mainhand", "drop_chance": 0.05}]}
    return {"format_version": "1.21.0", "minecraft:entity": {
        "description": {"identifier": ident, "is_spawnable": True, "is_summonable": True, "is_experimental": False},
        "component_groups": groups, "components": comps, "events": events}}


entity_sounds = {}
anim_files = {}
for base, e in sorted(ENTS.items()):
    ident = f"{NS}:{e['id']}"
    wj(os.path.join(BP, "entities", e["id"] + ".json"), entity_bp(e))
    r = e["r"] or {}
    geo_id = f"geometry.{NS}.{e['id']}"
    anim = {}
    model = None
    if r.get("model") == "BIPED":
        model = biped_model(); anim = BIPED_ANIM
    elif r.get("model") == "VILLAGER":
        model = villager_model(); anim = VILLAGER_ANIM
    elif r.get("model") and r["model"] in J:
        jc = J[r["model"]]
        model = models.extract_model(jc)
        anim = models.extract_animation(jc, model) if model else {}
    geo = None
    if model:
        geo, gw, gh = models.to_bedrock_geometry(model, geo_id)
        if geo and r.get("model") == "BIPED":
            geo["minecraft:geometry"][0]["bones"].append({"name": "rightItem", "parent": "rightArm", "pivot": [-6, 15, 1]})
    if not geo:
        report["entity_no_model"].append(e["id"])
        model = biped_model(); anim = BIPED_ANIM
        geo, gw, gh = models.to_bedrock_geometry(model, geo_id)
    wj(os.path.join(RP, "models", "entity", e["id"] + ".geo.json"), geo)
    tex = tex_rel(r.get("texture") or f"{NS}:textures/flea.png")
    desc = {
        "identifier": ident,
        "materials": {"default": "entity_alphatest"},
        "textures": {"default": tex},
        "geometry": {"default": geo_id},
        "render_controllers": ["controller.render.default"],
        "enable_attachables": True,
    }
    egg = e.get("egg")
    if egg:
        desc["spawn_egg"] = {"base_color": color(egg[0]), "overlay_color": color(egg[1])}
    else:
        desc["spawn_egg"] = {"base_color": "#556b2f", "overlay_color": "#222222"}
    if anim:
        an = f"animation.{NS}.{e['id']}.move"
        anim_files[an] = {"loop": True, "bones": {b: {"rotation": v} for b, v in anim.items()}}
        desc["animations"] = {"move": an}
        desc["scripts"] = {"animate": ["move"]}
    shadow = r.get("shadow", 0.5)
    wj(os.path.join(RP, "entity", e["id"] + ".entity.json"), {"format_version": "1.10.0", "minecraft:client_entity": {"description": desc}})
    ev = {}
    for k, v in e["sounds"].items():
        s = snd(v)
        if s:
            ev[k] = s
    if ev:
        entity_sounds[ident] = {"volume": 1.0, "pitch": [0.9, 1.1], "events": ev}
    nm = name_of("entity", e["id"])
    LANG[f"entity.{ident}.name"] = nm
    LANG[f"item.spawn_egg.entity.{ident}.name"] = name_of("item", e["id"] + "_spawn_egg") if f"item.{NS}.{e['id']}_spawn_egg" in lang_java else nm + " Spawn Egg"
    # spawn rules
    if e.get("spawn") and not e["is_flea"] or (e.get("spawn") and e["is_flea"]):
        wgt, mn, mx = (e["spawn"] + [1, 1, 1])[:3]
        cls = e.get("classification", "MONSTER")
        cond = {
            "minecraft:spawns_on_surface": {},
            "minecraft:spawns_on_block_filter": ["minecraft:grass_block", "minecraft:dirt", "minecraft:sand", "minecraft:coarse_dirt", "minecraft:podzol", "minecraft:snow_layer", "minecraft:stone", "minecraft:gravel"],
            "minecraft:weight": {"default": max(1, int(wgt // 5) if wgt >= 10 else int(wgt))},
            "minecraft:herd": {"min_size": int(mn), "max_size": int(max(mn, mx))},
            "minecraft:density_limit": {"surface": 2 if e["is_flea"] else 4},
            "minecraft:biome_filter": biome_filter(e.get("spawn_biomes") or []),
        }
        if cls == "MONSTER" and not e["is_flea"] and e["faction"] == "ww2_axis":
            cond["minecraft:difficulty_filter"] = {"min": "easy", "max": "hard"}
        if cls == "MONSTER" and "day" not in e["id"]:
            cond["minecraft:brightness_filter"] = {"min": 0, "max": 7, "adjust_for_weather": True}
        wj(os.path.join(BP, "spawn_rules", e["id"] + ".json"), {"format_version": "1.8.0", "minecraft:spawn_rules": {
            "description": {"identifier": ident, "population_control": "monster" if cls == "MONSTER" else "animal"},
            "conditions": [cond]}})

wj(os.path.join(RP, "animations", f"{NS}.animation.json"), {"format_version": "1.8.0", "animations": anim_files})

# projectile textures: grenades use their item icon
item_models = javamodel.ModelLoader(ASSETS, NS)

# ------------------------------------------------------------------ items
item_textures = {}
LANG_items = {}


def item_icon(iid):
    m = item_models.load(f"{NS}:item/{iid}")
    t = m["textures"]
    ref = t.get("layer0") or t.get("particle")
    if not ref:
        for v in t.values():
            if not v.startswith("#"):
                ref = v; break
    if ref and ":" not in ref:
        ref = "minecraft:" + ref
    return ref


ARMOR_SLOTS = {"helmet": ("slot.armor.head", "geometry.humanoid.armor.helmet", 2),
               "chestplate": ("slot.armor.chest", "geometry.humanoid.armor.chestplate", 5),
               "leggings": ("slot.armor.legs", "geometry.humanoid.armor.leggings", 4),
               "boots": ("slot.armor.feet", "geometry.humanoid.armor.boots", 1)}

GUNS = {}
ITEM_ACTIONS = {}
for base, it in sorted(ITEMS.items()):
    ids = [i for i in it["ids"] if not i.startswith("entitybullet")]
    for iid in ids:
        ident = f"{NS}:{iid}"
        icon_ref = item_icon(iid)
        short = f"{NS}_{iid}"
        rel = tex_rel(icon_ref) if icon_ref else None
        if not rel or not os.path.exists(os.path.join(RP, rel + ".png")):
            rel = f"textures/{NS}/items/mp40" if os.path.exists(os.path.join(RP, f"textures/{NS}/items/mp40.png")) else f"textures/{NS}/misc/empty"
            report["item_icon_fallback"].append(iid)
        item_textures[short] = {"textures": rel}
        comps = {
            "minecraft:icon": short,
            "minecraft:display_name": {"value": f"item.{ident}.name"},
            "minecraft:max_stack_size": it["stack"],
        }
        cat = "items"
        if it["kind"] == "ranged" and it["cls"] in PROJ:
            p = PROJ[it["cls"]]
            p["icon"] = rel
            comps["minecraft:max_stack_size"] = 1
            comps["minecraft:hand_equipped"] = True
            if it["dur"]:
                comps["minecraft:durability"] = {"max_durability": it["dur"]}
            comps["minecraft:cooldown"] = {"category": f"{NS}_{iid}", "duration": 0.15 if not p["grenade"] else 0.8}
            cat = "equipment"
            GUNS[ident] = {"projectile": p["id"], "power": round(min(p["velocity"], 5.0), 2), "sound": p["sound"],
                           "grenade": p["grenade"], "cooldown": 3 if not p["grenade"] else 15,
                           "ammo": f"{NS}:{item_id_by_cls[it['ranged']['ammo']]}" if it["ranged"].get("ammo") in item_id_by_cls else None}
        elif it["kind"] == "armor":
            slot = next((k for k in ARMOR_SLOTS if iid.endswith(k) or iid.endswith("_" + k) or k in iid), "chestplate")
            slot_name, geo, prot = ARMOR_SLOTS[slot]
            comps["minecraft:wearable"] = {"slot": slot_name, "protection": prot}
            comps["minecraft:max_stack_size"] = 1
            comps["minecraft:durability"] = {"max_durability": 165}
            cat = "equipment"
            # armor texture
            layer = "2" if slot == "leggings" else "1"
            cands = [f for f in os.listdir(os.path.join(MOD, "textures", "models", "armor"))] if os.path.isdir(os.path.join(MOD, "textures", "models", "armor")) else []
            tex = None
            for s in it.get("armor_tex", []):
                pth = tex_rel(s + layer + ".png") if s.endswith("_") else tex_rel(s)
                if pth and os.path.exists(os.path.join(RP, pth + ".png")):
                    tex = pth
            if not tex and slot == "helmet":
                tex = rel  # fall back: icon-coloured helmet
            if tex:
                wj(os.path.join(RP, "attachables", iid + ".json"), {"format_version": "1.10.0", "minecraft:attachable": {"description": {
                    "identifier": ident, "materials": {"default": "armor", "enchanted": "armor_enchanted"},
                    "textures": {"default": tex, "enchanted": "textures/misc/enchanted_item_glint"},
                    "geometry": {"default": geo},
                    "scripts": {"parent_setup": f"variable.{'helmet' if slot == 'helmet' else 'chest' if slot == 'chestplate' else 'leg' if slot == 'leggings' else 'boot'}_layer_visible = 0.0;"},
                    "render_controllers": ["controller.render.armor"]}}})
        elif it["food"]:
            f = it["food"]
            comps["minecraft:food"] = {"nutrition": f.get("nutrition", 4), "saturation_modifier": f.get("saturation", 0.3),
                                       "can_always_eat": bool(f.get("always"))}
            comps["minecraft:use_modifiers"] = {"use_duration": 1.6, "movement_modifier": 0.35}
            comps["minecraft:use_animation"] = "eat"
            cat = "equipment"
        elif "knife" in iid:
            comps["minecraft:damage"] = {"value": 6}
            comps["minecraft:hand_equipped"] = True
            comps["minecraft:durability"] = {"max_durability": 250}
            comps["minecraft:max_stack_size"] = 1
            comps["minecraft:can_destroy_in_creative"] = {"value": False}
            cat = "equipment"
        # item use procedures
        pt = A.procedures_by_trigger(J, it["inner"], A.ITEM_TRIGGERS, PCACHE)
        acts = {}
        for trig, p in pt.items():
            a = action_dict = {"summons": [eid(s) for s in p.summons if eid(s)][:12], "structures": uniq(fix_structs(p.structures))[:6],
                                "effects": uniq(p.effects)[:6], "messages": uniq(p.messages)[:4], "sounds": uniq([snd(s) for s in p.sounds if snd(s)])[:2],
                                "explode": max(p.explosions) if p.explosions else 0, "heal": p.heal,
                                "gives": uniq([f"{NS}:{item_id_by_cls[g]}" for g in p.gives if g in item_id_by_cls])[:4]}
            if any(a[k] for k in a):
                acts[trig] = a
        if acts and ident not in GUNS:
            ITEM_ACTIONS[ident] = acts
            if "use" in acts and not it["food"]:
                comps["minecraft:cooldown"] = {"category": f"{NS}_{iid}", "duration": 1.0}
        if iid == "bandage" and ident not in ITEM_ACTIONS:
            ITEM_ACTIONS[ident] = {"use": {"heal": True, "effects": [("regeneration", 100, 1)], "summons": [], "structures": [], "messages": [], "sounds": [snd(f"{NS}:bandage")] if snd(f"{NS}:bandage") else [], "explode": 0, "gives": [], "consume": True}}
        if ident in ITEM_ACTIONS and "use" in ITEM_ACTIONS[ident] and iid in ("bandage",):
            ITEM_ACTIONS[ident]["use"]["consume"] = True
        wj(os.path.join(BP, "items", iid + ".json"), {"format_version": "1.21.40", "minecraft:item": {
            "description": {"identifier": ident, "menu_category": {"category": cat}}, "components": comps}})
        LANG[f"item.{ident}.name"] = name_of("item", iid)

# grenade projectile textures -> their icon
for p in PROJ.values():
    if p["grenade"]:
        path = os.path.join(RP, "entity", "projectiles", p["id"].split(":")[1] + ".entity.json")
        d = json.load(open(path))
        d["minecraft:client_entity"]["description"]["textures"]["default"] = p.get("icon", f"textures/{NS}/items/mp40")
        wj(path, d)

# ------------------------------------------------------------------ blocks
terrain = {}
blocks_json = {"format_version": "1.1.0"}
BLOCK_SOUND = {"field_185848_a": "wood", "field_185849_b": "gravel", "field_185850_c": "grass", "field_185851_d": "stone",
               "field_185852_e": "metal", "field_185853_f": "glass", "field_185854_g": "cloth", "field_185855_h": "sand",
               "field_185856_i": "snow", "field_185857_j": "ladder", "field_185858_k": "anvil", "field_185859_l": "slime"}
BLOCK_ACTIONS = {}
os.makedirs(os.path.join(RP, "textures", NS, "atlas"), exist_ok=True)


def java_block_variants(bid):
    path = os.path.join(MOD, "blockstates", bid + ".json")
    if not os.path.exists(path):
        return {}
    d = json.load(open(path))
    out = {}
    for k, v in (d.get("variants") or {}).items():
        if isinstance(v, list):
            v = v[0]
        out[k] = v
    return out


FACING_KEYS = ["north", "south", "east", "west"]
for bid, b in sorted(BLOCKS.items()):
    ident = f"{NS}:{bid}"
    variants = java_block_variants(bid)
    facing_rot = {}
    model_ref = None
    for k, v in variants.items():
        m = re.search(r"facing=(\w+)", k)
        model_ref = model_ref or v.get("model")
        if m:
            facing_rot[m.group(1)] = v.get("y", 0)
    if not model_ref:
        model_ref = f"{NS}:block/{bid}"
    model = item_models.load(model_ref)
    comps = {
        "minecraft:display_name": f"tile.{ident}.name",
        "minecraft:destructible_by_mining": {"seconds_to_destroy": round(max(0.2, b["hardness"] * 1.5), 2)},
        "minecraft:destructible_by_explosion": {"explosion_resistance": round(b["resistance"], 1)},
        "minecraft:map_color": "#6b6b6b",
    }
    if b["light"]:
        comps["minecraft:light_emission"] = min(15, int(b["light"]))
    faces = javamodel.simple_cube_faces(model)
    transparent = False
    if faces:
        comps["minecraft:geometry"] = "minecraft:geometry.full_block"
        mi = {}
        for f in javamodel.FACES:
            ref = faces[f]
            rel = tex_rel(ref) if ref else None
            if not rel:
                rel = f"textures/{NS}/misc/empty"
            sh = f"{NS}_" + rel.split(f"textures/{NS}/")[1].replace("/", "_")
            terrain[sh] = {"textures": rel}
            alpha = has_alpha(os.path.join(RP, rel + ".png"))
            transparent |= alpha
            mi[f] = {"texture": sh, "render_method": "alpha_test" if alpha else "opaque"}
        if len({v["texture"] for v in mi.values()}) == 1:
            mi = {"*": mi["up"]}
        comps["minecraft:material_instances"] = mi
    elif model["elements"]:
        geo_id = f"geometry.{NS}.block.{bid}"
        geo, img, bounds = javamodel.convert_elements(model, geo_id, tex_src, "block")
        scale = javamodel.fit_block_bounds(geo, bounds)
        if scale < 1:
            report["block_scaled_to_fit"].append(f"{bid} x{round(scale, 2)}")
        img.save(os.path.join(RP, "textures", NS, "atlas", f"{bid}.png"))
        wj(os.path.join(RP, "models", "blocks", bid + ".geo.json"), geo)
        sh = f"{NS}_atlas_{bid}"
        terrain[sh] = {"textures": f"textures/{NS}/atlas/{bid}"}
        comps["minecraft:geometry"] = geo_id
        comps["minecraft:material_instances"] = {"*": {"texture": sh, "render_method": "alpha_test", "ambient_occlusion": False}}
        transparent = True
    else:
        report["block_no_model"].append(bid)
        comps["minecraft:geometry"] = "minecraft:geometry.full_block"
        comps["minecraft:material_instances"] = {"*": {"texture": f"{NS}_misc_empty", "render_method": "alpha_test"}}
        terrain[f"{NS}_misc_empty"] = {"textures": f"textures/{NS}/misc/empty"}
    # collision / selection
    if b["nocollide"]:
        comps["minecraft:collision_box"] = False
    elif b.get("shapes"):
        mn = [16, 16, 16]; mx = [0, 0, 0]
        for bx in b["shapes"]:
            for i in range(3):
                lo, hi = sorted([bx[i], bx[i + 3]])
                mn[i] = min(mn[i], max(0, lo)); mx[i] = max(mx[i], min(16, hi))
        size = [max(1, mx[i] - mn[i]) for i in range(3)]
        box = {"origin": [round(8 - mx[0], 2) if False else round(mn[0] - 8, 2), round(mn[1], 2), round(mn[2] - 8, 2)], "size": [round(s, 2) for s in size]}
        comps["minecraft:collision_box"] = box
        comps["minecraft:selection_box"] = box
    if transparent or b["notsolid"] or b["nocollide"]:
        comps["minecraft:light_dampening"] = 0
    desc = {"identifier": ident, "menu_category": {"category": "construction"}}
    perms = []
    if facing_rot and len(facing_rot) >= 4:
        desc["traits"] = {"minecraft:placement_direction": {"enabled_states": ["minecraft:cardinal_direction"], "y_rotation_offset": 180}}
        for f, yr in facing_rot.items():
            if f not in FACING_KEYS:
                continue
            perms.append({"condition": f"q.block_state('minecraft:cardinal_direction') == '{f}'",
                          "components": {"minecraft:transformation": {"rotation": [0, (-yr) % 360, 0]}}})
        b["facing"] = True
    else:
        b["facing"] = False
    # procedures / actions
    pt = A.procedures_by_trigger(J, b["inner"], A.BLOCK_TRIGGERS, PCACHE)
    acts = {}
    for trig, p in pt.items():
        a = {"summons": [eid(s) for s in p.summons if eid(s)][:12], "structures": uniq(fix_structs(p.structures))[:6], "effects": uniq(p.effects)[:6],
             "messages": uniq(p.messages)[:4], "sounds": uniq([snd(s) for s in p.sounds if snd(s)])[:2],
             "explode": max(p.explosions) if p.explosions else 0, "heal": p.heal, "remove": p.removes_self,
             "gives": uniq([f"{NS}:{item_id_by_cls[g]}" for g in p.gives if g in item_id_by_cls])[:4]}
        if any(a[k] for k in a if k != "remove"):
            acts[trig] = a
    if acts:
        BLOCK_ACTIONS[ident] = acts
        comps[f"{NS}:actions"] = {}
        if "step" in acts and comps.get("minecraft:collision_box") is False:
            comps["minecraft:collision_box"] = {"origin": [-8, 0, -8], "size": [16, 1, 16]}
    block_json = {"format_version": "1.21.90", "minecraft:block": {"description": desc, "components": comps}}
    if perms:
        block_json["minecraft:block"]["permutations"] = perms
    wj(os.path.join(BP, "blocks", bid + ".json"), block_json)
    blocks_json[ident] = {"sound": BLOCK_SOUND.get(b["sound"], "stone")}
    LANG[f"tile.{ident}.name"] = name_of("block", bid)

# ------------------------------------------------------------------ structures + spawn markers
j2b = structures.load_j2b(J2B)
STRUCT_DIR = os.path.join(MOD.replace("assets", "data"), "structures")
custom_blocks = {f"{NS}:{bid}": {"facing": b["facing"]} for bid, b in BLOCKS.items()}
marker_ids = {}


def marker_for(entity_id):
    if entity_id not in marker_ids:
        mid = f"{NS}:spawn_" + entity_id.split(":")[1] if entity_id.startswith(NS + ":") else f"{NS}:spawnv_" + entity_id.split(":")[-1]
        marker_ids[entity_id] = mid
    return marker_ids[entity_id]


struct_stats = Counter()
for fn in sorted(os.listdir(STRUCT_DIR)):
    if not fn.endswith(".nbt"):
        continue
    name = sname(fn[:-4])
    data = nbt.read_java(os.path.join(STRUCT_DIR, fn))
    raw, missing = structures.convert(data, j2b, custom_blocks, marker_for, ENTS_IDS={f"{NS}:{e['id']}" for e in ENTS.values()})
    os.makedirs(os.path.join(BP, "structures", NS), exist_ok=True)
    with open(os.path.join(BP, "structures", NS, name + ".mcstructure"), "wb") as f:
        f.write(raw)
    for m in missing:
        struct_stats[m] += 1

if struct_stats:
    report["structure_unmapped_blocks"] = [f"{k} x{v}" for k, v in struct_stats.most_common(40)]

for ent, mid in marker_ids.items():
    wj(os.path.join(BP, "blocks", "markers", mid.split(":")[1] + ".json"), {"format_version": "1.21.90", "minecraft:block": {
        "description": {"identifier": mid, "menu_category": {"category": "none", "is_hidden_in_commands": False}},
        "components": {
            "minecraft:geometry": "minecraft:geometry.full_block",
            "minecraft:material_instances": {"*": {"texture": f"{NS}_misc_empty", "render_method": "alpha_test"}},
            "minecraft:collision_box": False, "minecraft:selection_box": False, "minecraft:light_dampening": 0,
            "minecraft:destructible_by_mining": {"seconds_to_destroy": 0}, "minecraft:loot": "loot_tables/empty.json",
            "minecraft:tick": {"interval_range": [20, 40], "looping": True},
            f"{NS}:spawner": {},
        }}})
wj(os.path.join(BP, "loot_tables", "empty.json"), {"pools": []})
terrain[f"{NS}_misc_empty"] = {"textures": f"textures/{NS}/misc/empty"}

# world-gen features
FEATURES = structures.world_features(J)
for f in FEATURES:
    sname_ = sname(f["structure"])
    if not os.path.exists(os.path.join(BP, "structures", NS, sname_ + ".mcstructure")):
        report["feature_missing_structure"].append(sname_)
        continue
    fid = f"{NS}:{sname_}_feature"
    wj(os.path.join(BP, "features", f"{sname_}_feature.json"), {"format_version": "1.13.0", "minecraft:structure_template_feature": {
        "description": {"identifier": fid}, "structure_name": f"{NS}:{sname_}", "adjustment_radius": 2,
        "facing_direction": "random", "constraints": {"grounded": {}}}})
    num_, den = f["chance"]
    wj(os.path.join(BP, "feature_rules", f"{sname_}_rule.json"), {"format_version": "1.13.0", "minecraft:feature_rules": {
        "description": {"identifier": f"{NS}:{sname_}_rule", "places_feature": fid},
        "conditions": {"placement_pass": "surface_pass", "minecraft:biome_filter": biome_filter(f["biomes"])},
        "distribution": {"iterations": 1, "scatter_chance": {"numerator": num_, "denominator": den},
                         "x": {"distribution": "uniform", "extent": [0, 15]},
                         "y": "query.heightmap(variable.worldx, variable.worldz)",
                         "z": {"distribution": "uniform", "extent": [0, 15]}}}})

# ------------------------------------------------------------------ recipes
rdir = os.path.join(SRC, "data", NS, "recipes")
for fn in sorted(os.listdir(rdir)) if os.path.isdir(rdir) else []:
    r = json.load(open(os.path.join(rdir, fn)))
    if r.get("type") != "minecraft:crafting_shaped":
        continue
    key = {k: {"item": v["item"]} for k, v in r["key"].items() if "item" in v}
    wj(os.path.join(BP, "recipes", fn), {"format_version": "1.20.10", "minecraft:recipe_shaped": {
        "description": {"identifier": f"{NS}:{fn[:-5]}"}, "tags": ["crafting_table"], "pattern": r["pattern"], "key": key,
        "result": {"item": r["result"]["item"], "count": r["result"].get("count", 1)}}})

# ------------------------------------------------------------------ script data
ENTITY_ACTIONS = {}
for e in ENTS.values():
    ident = f"{NS}:{e['id']}"
    acts = {}
    for trig, p in e["procs"].items():
        if trig == "tick" and not e["is_flea"]:
            continue
        a = {"summons": [eid(s) for s in p.summons if eid(s)][:16], "structures": uniq(fix_structs(p.structures))[:8], "effects": uniq(p.effects)[:6],
             "messages": uniq(p.messages)[:4], "sounds": uniq([snd(s) for s in p.sounds if snd(s)])[:2],
             "explode": max(p.explosions) if p.explosions else 0, "heal": False, "remove": p.removes_self,
             "gives": uniq([f"{NS}:{item_id_by_cls[g]}" for g in p.gives if g in item_id_by_cls])[:4],
             "radius": min(p.player_radius or 32, 64)}
        if trig == "hurt":
            continue
        if any(a[k] for k in ("summons", "structures", "effects", "messages", "sounds", "explode", "gives")):
            acts[trig] = a
    if acts:
        ENTITY_ACTIONS[ident] = acts
PROJ_ACTIONS = {}
for p in PROJ.values():
    a = p["actions"]
    d = {"summons": [eid(s) for s in a.summons if eid(s)][:12], "structures": fix_structs(a.structures)[:4], "effects": uniq(a.effects)[:6],
         "messages": [], "sounds": uniq([snd(s) for s in a.sounds if snd(s)])[:2], "explode": 0, "gives": []}
    if any(d.values()):
        PROJ_ACTIONS[p["id"]] = {"hit": d}
MARKERS = {mid: ent for ent, mid in marker_ids.items()}

os.makedirs(os.path.join(BP, "scripts"), exist_ok=True)
with open(os.path.join(BP, "scripts", "data.js"), "w") as f:
    for nm, val in (("GUNS", GUNS), ("ITEM_ACTIONS", ITEM_ACTIONS), ("BLOCK_ACTIONS", BLOCK_ACTIONS),
                    ("ENTITY_ACTIONS", ENTITY_ACTIONS), ("PROJ_ACTIONS", PROJ_ACTIONS), ("MARKERS", MARKERS)):
        f.write(f"export const {nm} = {json.dumps(val, ensure_ascii=False)};\n")
shutil.copy(os.path.join(os.path.dirname(os.path.abspath(__file__)), "main.js"), os.path.join(BP, "scripts", "main.js"))

# ------------------------------------------------------------------ RP misc files
wj(os.path.join(RP, "textures", "item_texture.json"), {"resource_pack_name": NS, "texture_name": "atlas.items", "texture_data": item_textures})
wj(os.path.join(RP, "textures", "terrain_texture.json"), {"resource_pack_name": NS, "texture_name": "atlas.terrain", "padding": 8,
                                                          "num_mip_levels": 4, "texture_data": terrain})
wj(os.path.join(RP, "blocks.json"), blocks_json)
wj(os.path.join(RP, "sounds.json"), {"entity_sounds": {"entities": entity_sounds}})
os.makedirs(os.path.join(RP, "texts"), exist_ok=True)
lines = "\n".join(f"{k}={v}" for k, v in sorted(LANG.items())) + "\n"
for lc in ("en_US", "pt_BR"):
    with open(os.path.join(RP, "texts", f"{lc}.lang"), "w", encoding="utf-8") as f:
        f.write(lines)
wj(os.path.join(RP, "texts", "languages.json"), ["en_US", "pt_BR"])
with open(os.path.join(BP, "texts_placeholder"), "w") as f:
    pass
os.remove(os.path.join(BP, "texts_placeholder"))

# pack icons
icon_src = os.path.join(RP, f"textures/{NS}/cb_us2.png")
ic = Image.open(icon_src).convert("RGBA").crop((8, 8, 16, 16)).resize((128, 128), Image.NEAREST) if os.path.exists(icon_src) else Image.new("RGBA", (128, 128), (85, 107, 47, 255))
bg = Image.new("RGBA", (128, 128), (60, 70, 40, 255)); bg.alpha_composite(ic)
bg.save(os.path.join(RP, "pack_icon.png")); bg.save(os.path.join(BP, "pack_icon.png"))

# manifests
bp_uuid, rp_uuid = uid("bp"), uid("rp")
wj(os.path.join(BP, "manifest.json"), {
    "format_version": 2,
    "header": {"name": "CBs WW2 Frontlines (Bedrock) - Behavior", "description": "Port of the CBs WW2 Frontlines mod by ChewyBullets (AFL-3.0) to Bedrock",
               "uuid": bp_uuid, "version": VERSION, "min_engine_version": MIN_ENGINE},
    "modules": [{"type": "data", "uuid": uid("bp-data"), "version": VERSION},
                {"type": "script", "language": "javascript", "uuid": uid("bp-script"), "version": VERSION, "entry": "scripts/main.js"}],
    "dependencies": [{"uuid": rp_uuid, "version": VERSION}, {"module_name": "@minecraft/server", "version": "2.0.0"}],
    "metadata": {"authors": ["ChewyBullets (original mod)", "auto-port"], "license": "AFL-3.0"},
})
wj(os.path.join(RP, "manifest.json"), {
    "format_version": 2,
    "header": {"name": "CBs WW2 Frontlines (Bedrock) - Resources", "description": "Models, textures and sounds of CBs WW2 Frontlines",
               "uuid": rp_uuid, "version": VERSION, "min_engine_version": MIN_ENGINE},
    "modules": [{"type": "resources", "uuid": uid("rp-res"), "version": VERSION}],
    "dependencies": [{"uuid": bp_uuid, "version": VERSION}],
})

summary = {
    "entities": len(ENTS), "projectiles": len(PROJ), "items": sum(len([i for i in it["ids"] if not i.startswith("entitybullet")]) for it in ITEMS.values()),
    "blocks": len(BLOCKS), "spawn_markers": len(marker_ids), "structures": len([f for f in os.listdir(STRUCT_DIR) if f.endswith(".nbt")]),
    "worldgen_features": len(FEATURES), "sounds": len(sound_defs), "entity_actions": len(ENTITY_ACTIONS),
    "block_actions": len(BLOCK_ACTIONS), "item_actions": len(ITEM_ACTIONS), "guns": len(GUNS),
}
wj(os.path.join(OUT, "conversion_report.json"), {"summary": summary, "notes": report})
print(json.dumps(summary, indent=1))
for k, v in report.items():
    print(k, len(v), v[:12])
