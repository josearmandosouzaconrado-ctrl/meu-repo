#!/usr/bin/env python3
"""Build a Bedrock add-on with:
  * Khan's WWII Armory (TACZ gun pack, Bedrock-format models)     -> namespace khan:
  * Flan's Mod World War Two Pack (1.7.10, TMT models in bytecode) -> namespace flansww2:

usage: python3 build_armas.py <khan_dir> <flans_ww2_dir> <flans_javap_dump> <out_dir>
"""
import glob
import json
import math
import os
import re
import shutil
import sys
import uuid
from collections import Counter

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "..", "conversor"))
import jclass  # noqa: E402
import tmt  # noqa: E402

KHAN, FLAN, FLAN_DIS, OUT = sys.argv[1:5]
BP = os.path.join(OUT, "Armas_WW2_BP")
RP = os.path.join(OUT, "Armas_WW2_RP")
VERSION = [1, 1, 0]
MIN_ENGINE = [1, 21, 90]
report = {}


def uid(n):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, "armas_ww2_bedrock/" + n))


def wj(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))


def rj(path):
    return json.loads(re.sub(r"(?m)^\s*//.*$", "", open(path, encoding="utf-8", errors="ignore").read()))


def safe(n):
    return re.sub(r"[^a-z0-9_]+", "_", n.lower()).strip("_")


def r4(v):
    v = round(float(v), 4)
    return int(v) if v == int(v) else v


def square_icon(src, dst, size=None):
    im = Image.open(src).convert("RGBA")
    bbox = im.getbbox()
    if bbox:
        im = im.crop(bbox)
    s = max(im.size)
    sq = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    sq.paste(im, ((s - im.width) // 2, (s - im.height) // 2))
    if size:
        sq = sq.resize((size, size), Image.LANCZOS)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    sq.save(dst)


def bullet_icon(dst, color):
    im = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for i, x in enumerate((3, 7, 11)):
        d.rectangle([x, 6, x + 2, 14], fill=(200, 160, 60, 255))
        d.rectangle([x, 3, x + 2, 6], fill=color)
        d.point((x + 1, 2), fill=color)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    im.save(dst)


if os.path.exists(OUT):
    shutil.rmtree(OUT)
os.makedirs(BP)
os.makedirs(RP)

LANG = {}
ITEM_TEX = {}
SOUNDS = {}
GUNS = {}          # script data
GRENADES = {}
VEHICLES = {}
anims = {}


def hold_animation(aid, tp_scale, fp_scale):
    # Gun models point to -Z with the grip at the bone origin.
    # Third person: bound to the hand (rightitem), barrel forward.
    # First person: bound to the body, which follows the camera; first-person space is turned 180 degrees
    # (forward = +Z, right = +X, as the vanilla first-person arm offsets show), so the gun is turned around.
    anims[aid + ".tp"] = {"loop": True, "bones": {"gun": {
        "position": [0, 0, -1], "rotation": [0, 0, 0], "scale": [tp_scale, tp_scale, tp_scale]}}}
    anims[aid + ".fp"] = {"loop": True, "bones": {"gun": {
        "position": FP_POS, "rotation": FP_ROT, "scale": [fp_scale, fp_scale, fp_scale]}}}


FP_POS = [4.5, -3.5, 7.0]
FP_ROT = [0, 180, 0]
BIND = "c.is_first_person ? 'body' : q.item_slot_to_bone_name(c.item_slot)"


def attachable(item_id, geo_id, tex, anim_id):
    wj(os.path.join(RP, "attachables", item_id.replace(":", "_") + ".json"), {"format_version": "1.10.0", "minecraft:attachable": {"description": {
        "identifier": item_id,
        "materials": {"default": "entity_alphatest", "enchanted": "entity_alphatest_glint"},
        "textures": {"default": tex, "enchanted": "textures/misc/enchanted_item_glint"},
        "geometry": {"default": geo_id},
        "animations": {"hold_tp": anim_id + ".tp", "hold_fp": anim_id + ".fp"},
        "scripts": {"animate": [{"hold_fp": "c.is_first_person"}, {"hold_tp": "!c.is_first_person"}]},
        "render_controllers": ["controller.render.item_default"]}}})


def gun_item(item_id, name, icon_key, stack=1, extra=None, category="equipment"):
    comps = {
        "minecraft:icon": icon_key,
        "minecraft:display_name": {"value": name},
        "minecraft:max_stack_size": stack,
        "minecraft:hand_equipped": True,
        "minecraft:can_destroy_in_creative": False,
        "minecraft:use_modifiers": {"use_duration": 3600, "movement_modifier": 0.85},
    }
    if extra:
        comps.update(extra)
    wj(os.path.join(BP, "items", item_id.split(":")[0], item_id.split(":")[1] + ".json"), {"format_version": "1.21.40", "minecraft:item": {
        "description": {"identifier": item_id, "menu_category": {"category": category}}, "components": comps}})


def simple_item(item_id, name, icon_key, stack=64, comps=None, category="items"):
    c = {"minecraft:icon": icon_key, "minecraft:display_name": {"value": name}, "minecraft:max_stack_size": stack}
    if comps:
        c.update(comps)
    wj(os.path.join(BP, "items", item_id.split(":")[0], item_id.split(":")[1] + ".json"), {"format_version": "1.21.40", "minecraft:item": {
        "description": {"identifier": item_id, "menu_category": {"category": category}}, "components": c}})


# =====================================================================================  KHAN (TACZ)
KA = os.path.join(KHAN, "assets", "murasamet")
KD = os.path.join(KHAN, "data", "murasamet")
klang = rj(os.path.join(KA, "lang", "en_us.json")) if os.path.exists(os.path.join(KA, "lang", "en_us.json")) else {}
if os.path.isdir(os.path.join(KA, "tacz_sounds")):
    shutil.copytree(os.path.join(KA, "tacz_sounds"), os.path.join(RP, "sounds", "khan"))


def ksound(ref):
    if not ref:
        return None
    p = ref.split(":")[-1]
    if not os.path.exists(os.path.join(KA, "tacz_sounds", p + ".ogg")):
        return None
    key = "khan." + safe(p).replace("_", ".", 0)
    key = "khan." + safe(p)
    SOUNDS[key] = {"category": "player", "max_distance": 64.0, "sounds": [{"name": f"sounds/khan/{p}", "volume": 1.0}]}
    return key


DROP_BONES = re.compile(r"^(camera|views?|positioning|lefthand(_pos)?|righthand(_pos)?|constraint|muzzle_flash|.*refit.*|.*extended.*|.*_view|scope_pos|muzzle_pos|shell|ground|fixed|thirdperson_hand|lod)$", re.I)


def tacz_geometry(path, ident):
    d = rj(path)
    g = d["minecraft:geometry"][0]
    bones = g["bones"]
    by = {b["name"]: b for b in bones}
    tp = by.get("thirdperson_hand", {}).get("pivot", [0, 0, 0])

    def dropped(b):
        n = b["name"]
        while True:
            if DROP_BONES.match(n):
                return True
            p = by.get(n, {}).get("parent")
            if not p:
                return False
            n = p
    keep = []
    for b in bones:
        if dropped(b):
            continue
        nb = {k: v for k, v in b.items() if k in ("name", "parent", "pivot", "rotation", "cubes", "mirror", "inflate")}
        cubes = []
        for c in nb.get("cubes", []):
            far = max(abs(c["origin"][i] - tp[i]) for i in range(3))
            if far > 64:
                continue
            c = dict(c)
            c["origin"] = [r4(c["origin"][i] - tp[i]) for i in range(3)]
            if "pivot" in c:
                c["pivot"] = [r4(c["pivot"][i] - tp[i]) for i in range(3)]
            cubes.append(c)
        if "cubes" in nb:
            nb["cubes"] = cubes
        nb["pivot"] = [r4(v - tp[i]) for i, v in enumerate(nb.get("pivot", [0, 0, 0]))]
        if not nb.get("parent") or nb["parent"] not in by or dropped(by[nb["parent"]]):
            nb["parent"] = "gun_fp_fix"
        keep.append(nb)
    out = [{"name": "gun", "binding": BIND, "pivot": [0, 0, 0]},
           {"name": "gun_fp_fix", "parent": "gun", "pivot": [0, 0, 0]}] + keep
    # size for scaling
    zs = [c["origin"][2] for b in keep for c in b.get("cubes", [])] + [c["origin"][2] + c["size"][2] for b in keep for c in b.get("cubes", [])]
    length = (max(zs) - min(zs)) if zs else 30
    for b in keep:
        for c in b.get("cubes", []):
            if isinstance(c.get("uv"), dict):
                for fv in c["uv"].values():
                    fv.pop("uv_rotation", None)
    return {"format_version": "1.16.0", "minecraft:geometry": [{"description": {
        "identifier": ident, "texture_width": g["description"].get("texture_width", 64),
        "texture_height": g["description"].get("texture_height", 64),
        "visible_bounds_width": 4, "visible_bounds_height": 4, "visible_bounds_offset": [0, 0.5, 0]}, "bones": out}]}, length


KHAN_AMMO = {}
AMMO_COLORS = [(230, 60, 60, 255), (60, 140, 230, 255), (80, 200, 90, 255), (230, 200, 60, 255), (180, 90, 220, 255), (240, 140, 40, 255)]


def khan_ammo(ref):
    if ref in KHAN_AMMO:
        return KHAN_AMMO[ref]
    ns, name = ref.split(":")
    iid = f"khan:ammo_{safe(name)}"
    key = f"khan_ammo_{safe(name)}"
    icon = None
    if ns == "murasamet":
        disp = os.path.join(KA, "display", "ammo", f"{name}_display.json")
        if os.path.exists(disp):
            slot = rj(disp).get("slot", "").split(":")[-1]
            src = os.path.join(KA, "textures", slot + ".png")
            if os.path.exists(src):
                square_icon(src, os.path.join(RP, "textures", "khan", "ammo", safe(name) + ".png"))
                icon = f"textures/khan/ammo/{safe(name)}"
    if not icon:
        bullet_icon(os.path.join(RP, "textures", "khan", "ammo", safe(name) + ".png"), AMMO_COLORS[len(KHAN_AMMO) % len(AMMO_COLORS)])
        icon = f"textures/khan/ammo/{safe(name)}"
    ITEM_TEX[key] = {"textures": icon}
    pretty = klang.get(f"murasamet.ammo.{name}.name") or name.replace("_", " ").replace("x", "×").upper()
    LANG[f"item.{iid}.name"] = f"Munição {pretty}"
    simple_item(iid, f"item.{iid}.name", key, 64)
    explosive = any(w in name for w in ("rpg", "rocket", "40mm", "og7", "pg7", "90mm"))
    # recipe: gunpowder + iron nugget -> rounds
    rec = {"format_version": "1.20.10", "minecraft:recipe_shapeless": {
        "description": {"identifier": f"khan:craft_ammo_{safe(name)}"}, "tags": ["crafting_table"],
        "ingredients": ([{"item": "minecraft:tnt"}, {"item": "minecraft:iron_ingot"}] if explosive else
                        [{"item": "minecraft:gunpowder"}, {"item": "minecraft:iron_nugget"}, {"item": "minecraft:copper_ingot"}]),
        "result": {"item": iid, "count": 2 if explosive else 16}}}
    wj(os.path.join(BP, "recipes", "khan", f"ammo_{safe(name)}.json"), rec)
    KHAN_AMMO[ref] = iid
    return iid


TAG_MAP = {"forge:ingots/iron": "minecraft:iron_ingot", "forge:ingots/gold": "minecraft:gold_ingot", "forge:ingots/copper": "minecraft:copper_ingot",
           "forge:gems/lapis": "minecraft:lapis_lazuli", "forge:gems/diamond": "minecraft:diamond", "forge:gems/emerald": "minecraft:emerald",
           "forge:dusts/redstone": "minecraft:redstone", "forge:gunpowder": "minecraft:gunpowder", "forge:nuggets/iron": "minecraft:iron_nugget",
           "forge:nuggets/gold": "minecraft:gold_nugget", "forge:leather": "minecraft:leather", "forge:string": "minecraft:string",
           "forge:rods/wooden": "minecraft:stick", "forge:ingots/netherite": "minecraft:netherite_ingot", "forge:gems/quartz": "minecraft:quartz",
           "forge:glass": "minecraft:glass", "forge:storage_blocks/iron": "minecraft:iron_block"}
TAG_TAG = {"minecraft:logs": "minecraft:logs", "minecraft:planks": "minecraft:planks", "minecraft:wool": "minecraft:wool"}


def recipe_ingredient(item):
    if "item" in item:
        return {"item": item["item"]}
    t = item.get("tag", "")
    if t in TAG_MAP:
        return {"item": TAG_MAP[t]}
    if t in TAG_TAG:
        return {"tag": TAG_TAG[t]}
    return {"item": "minecraft:iron_ingot"}


khan_count = 0
for idx in sorted(glob.glob(os.path.join(KD, "index", "guns", "*.json"))):
    gid = os.path.basename(idx)[:-5]
    try:
        index = rj(idx)
        data = rj(os.path.join(KD, "data", "guns", index["data"].split(":")[1] + ".json"))
        disp = rj(os.path.join(KA, "display", "guns", index["display"].split(":")[1] + ".json"))
    except Exception as e:
        report.setdefault("khan_skipped", []).append(f"{gid}: {e}")
        continue
    iid = f"khan:{safe(gid)}"
    geo_path = os.path.join(KA, "geo_models", disp["model"].split(":")[1] + ".json")
    tex_ref = disp["texture"].split(":")[1]
    if not os.path.exists(geo_path):
        report.setdefault("khan_no_model", []).append(gid)
        continue
    geo_id = f"geometry.khan.{safe(gid)}"
    geo, length = tacz_geometry(geo_path, geo_id)
    wj(os.path.join(RP, "models", "entity", "khan", safe(gid) + ".geo.json"), geo)
    os.makedirs(os.path.join(RP, "textures", "khan", "guns"), exist_ok=True)
    shutil.copy(os.path.join(KA, "textures", tex_ref + ".png"), os.path.join(RP, "textures", "khan", "guns", safe(gid) + ".png"))
    tps = (disp.get("transform", {}).get("scale", {}).get("thirdperson") or [0.6])[0]
    tps = min(tps, 26.0 / max(length, 1))
    aid = f"animation.khan.{safe(gid)}.hold"
    hold_animation(aid, r4(tps), r4(tps * 0.9))
    attachable(iid, geo_id, f"textures/khan/guns/{safe(gid)}", aid)
    slot = disp.get("slot", "").split(":")[-1]
    key = f"khan_{safe(gid)}"
    src = os.path.join(KA, "textures", slot + ".png")
    if os.path.exists(src):
        square_icon(src, os.path.join(RP, "textures", "khan", "icons", safe(gid) + ".png"))
        ITEM_TEX[key] = {"textures": f"textures/khan/icons/{safe(gid)}"}
    else:
        ITEM_TEX[key] = {"textures": "textures/items/crossbow_standby"}
    name = klang.get(index.get("name", ""), gid.replace("_", " ").title())
    LANG[f"item.{iid}.name"] = name
    gun_item(iid, f"item.{iid}.name", key)
    b = data.get("bullet", {})
    pellets = int(b.get("bullet_amount", 1) or 1)
    dmg = float(b.get("damage", 5) or 5)
    if pellets > 1:
        dmg = dmg / pellets
    modes = [m.lower() for m in data.get("fire_mode", ["semi"])]
    expl = b.get("explosion") or {}
    snd = disp.get("sounds", {})
    reload_s = 2.0
    an_path = os.path.join(KA, "animations", disp.get("animation", ":").split(":")[-1] + ".animation.json")
    if os.path.exists(an_path):
        try:
            an = rj(an_path)["animations"]
            for k in ("reload_empty", "reload_tactical"):
                if k in an and an[k].get("animation_length"):
                    reload_s = float(an[k]["animation_length"])
                    break
        except Exception:
            pass
    ammo_item = khan_ammo(data.get("ammo", "tacz:9mm"))
    GUNS[iid] = {
        "dmg": round(dmg, 2), "pellets": pellets, "rpm": int(data.get("rpm", 300) or 300),
        "auto": "auto" in modes, "burst": "burst" in modes, "mag": int(data.get("ammo_amount", 10) or 10),
        "ammo": [ammo_item], "rounds_per_item": 1, "reload": int(min(6.0, max(0.6, reload_s)) * 20),
        "range": int(min(160, max(16, float(b.get("speed", 300)) * float(b.get("life", 0.5)) * 0.5))),
        "spread": round(float((data.get("inaccuracy") or {}).get("stand", 2) or 2) * 0.4, 2),
        "head": float((b.get("extra_damage") or {}).get("head_shot_multiplier", 1.5) or 1.5),
        "knock": float(b.get("knockback", 0) or 0),
        "explode": round(min(5.0, float(expl.get("radius", 2)) * 1.5), 1) if expl.get("explode") else 0,
        "fire": bool(b.get("ignite")),
        "shoot": ksound(snd.get("shoot_3p") or snd.get("shoot")), "reload_sound": ksound(snd.get("reload_empty") or snd.get("reload_tactical")),
        "name": name,
    }
    # crafting recipe
    rp_ = os.path.join(KD, "recipes", "gun", f"{gid}.json")
    if os.path.exists(rp_):
        mats = rj(rp_).get("materials", [])
        total = sum(m.get("count", 1) for m in mats) or 1
        k = min(1.0, 8.0 / total)
        ing = []
        for m in mats:
            n = max(1, int(round(m.get("count", 1) * k)))
            ing.append(dict(recipe_ingredient(m.get("item", {})), count=n))
        while sum(i["count"] for i in ing) > 9:
            big = max(ing, key=lambda i: i["count"])
            big["count"] -= 1
        wj(os.path.join(BP, "recipes", "khan", f"gun_{safe(gid)}.json"), {"format_version": "1.20.10", "minecraft:recipe_shapeless": {
            "description": {"identifier": f"khan:craft_{safe(gid)}"}, "tags": ["crafting_table"],
            "ingredients": ing, "result": {"item": iid}}})
    khan_count += 1


# =====================================================================================  FLAN'S WW2
def parse_txt(path):
    d = {}
    multi = {}
    for line in open(path, encoding="utf-8", errors="ignore"):
        line = line.strip()
        if not line or line.startswith("//"):
            continue
        parts = line.split()
        k = parts[0].lower()
        v = parts[1:]
        multi.setdefault(k, []).append(v)
        d[k] = " ".join(v)
    return d, multi


def fnum(d, k, default=0.0):
    try:
        return float(d.get(k.lower(), default))
    except ValueError:
        return default


FA = os.path.join(FLAN, "assets", "flansmod")
J = jclass.parse(FLAN_DIS)
flan_lang = {}
for lf in glob.glob(os.path.join(FA, "lang", "*.lang")):
    if "en_US" in lf or "en_us" in lf:
        for line in open(lf, encoding="utf-8", errors="ignore"):
            if "=" in line:
                k, v = line.strip().split("=", 1)
                flan_lang[k] = v
if os.path.isdir(os.path.join(FA, "sounds")):
    shutil.copytree(os.path.join(FA, "sounds"), os.path.join(RP, "sounds", "flansww2"))


def fsound(name):
    if not name or name.lower() == "none":
        return None
    cands = glob.glob(os.path.join(FA, "sounds", name + ".ogg")) or [f for f in glob.glob(os.path.join(FA, "sounds", "*.ogg")) if os.path.basename(f)[:-4].lower() == name.lower()]
    if not cands:
        return None
    fn = os.path.basename(cands[0])[:-4]
    key = "flansww2." + safe(fn)
    SOUNDS[key] = {"category": "player", "max_distance": 64.0, "sounds": [{"name": f"sounds/flansww2/{fn}", "volume": 1.0}]}
    return key


def ficon(icon, key):
    if not icon:
        return False
    cands = [f for f in glob.glob(os.path.join(FA, "textures", "items", "*.png")) if os.path.basename(f)[:-4].lower() == icon.lower()]
    if not cands:
        return False
    square_icon(cands[0], os.path.join(RP, "textures", "flansww2", "items", safe(icon) + ".png"))
    ITEM_TEX[key] = {"textures": f"textures/flansww2/items/{safe(icon)}"}
    return True


def fskin(tex):
    if not tex:
        return None
    cands = [f for f in glob.glob(os.path.join(FA, "skins", "*.png")) if os.path.basename(f)[:-4].lower() == tex.lower()]
    if not cands:
        return None
    dst = os.path.join(RP, "textures", "flansww2", "skins", safe(tex) + ".png")
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copy(cands[0], dst)
    return f"textures/flansww2/skins/{safe(tex)}", Image.open(cands[0]).size


def flan_model(model_ref):
    """'ww2.BAR' -> (parts dict) or None"""
    if not model_ref or model_ref.lower() == "none":
        return None
    pkg, _, cls = model_ref.rpartition(".")
    for k in J:
        if k.lower() == f"com.flansmod.client.model.{pkg}.model{cls}".lower():
            parts, _ = tmt.extract(J[k])
            return parts
    return None


def poly_bone(name, parent, quads, tex_size, xf, pivot=(0, 0, 0)):
    """quads -> bedrock bone with poly_mesh. xf maps flan (x,y,z) -> bedrock (x,y,z)."""
    tw, th = tex_size
    positions, normals, uvs, polys = [], [], [], []
    pidx, uidx = {}, {}
    for pos, uv, qtw, qth in quads:
        pts = [xf(p) for p in pos]
        if len({tuple(round(c, 3) for c in p) for p in pts}) < 3:
            continue
        a = [pts[1][i] - pts[0][i] for i in range(3)]
        b = [pts[3][i] - pts[0][i] for i in range(3)]
        n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
        ln = math.sqrt(sum(c * c for c in n)) or 1
        n = [r4(c / ln) for c in n]
        normals.append(n)
        ni = len(normals) - 1
        poly = []
        sx, sy = tw / (qtw or tw), th / (qth or th)
        for p, (u, v) in zip(pts, uv):
            pk = tuple(r4(c) for c in p)
            if pk not in pidx:
                pidx[pk] = len(positions); positions.append(list(pk))
            uk = (r4(u * sx / tw), r4(1 - v * sy / th))
            if uk not in uidx:
                uidx[uk] = len(uvs); uvs.append(list(uk))
            poly.append([pidx[pk], ni, uidx[uk]])
        polys.append(poly)
    bone = {"name": name, "pivot": [r4(c) for c in pivot]}
    if parent:
        bone["parent"] = parent
    if polys:
        bone["poly_mesh"] = {"normalized_uvs": True, "positions": positions, "normals": normals, "uvs": uvs, "polys": polys}
    return bone


def bounds(quads, xf):
    pts = [xf(p) for q in quads for p in q[0]]
    if not pts:
        return [0, 0, 0], [0, 0, 0]
    return [min(p[i] for p in pts) for i in range(3)], [max(p[i] for p in pts) for i in range(3)]


def quads_of(parts, names):
    return [q for n in names for p in parts.get(n, []) for q in tmt.part_quads(p)]


FLAN_AMMO = {}
for f in sorted(glob.glob(os.path.join(FLAN, "bullets", "*.txt"))):
    d, _ = parse_txt(f)
    sn = d.get("shortname", os.path.basename(f)[:-4])
    iid = f"flansww2:{safe(sn)}"
    key = f"flansww2_{safe(sn)}"
    if not ficon(d.get("icon"), key):
        bullet_icon(os.path.join(RP, "textures", "flansww2", "items", safe(sn) + ".png"), (150, 150, 150, 255))
        ITEM_TEX[key] = {"textures": f"textures/flansww2/items/{safe(sn)}"}
    LANG[f"item.{iid}.name"] = d.get("name", sn)
    simple_item(iid, f"item.{iid}.name", key, int(fnum(d, "maxstacksize", 16)) or 16)
    FLAN_AMMO[sn.lower()] = {"id": iid, "rounds": int(fnum(d, "roundsperitem", 1)) or 1, "dmg": fnum(d, "damage", 1) or 1,
                             "explode": fnum(d, "explosion", 0), "fire": fnum(d, "fire", 0)}
    # simple recipe so survival players can make ammo
    wj(os.path.join(BP, "recipes", "flansww2", f"ammo_{safe(sn)}.json"), {"format_version": "1.20.10", "minecraft:recipe_shapeless": {
        "description": {"identifier": f"flansww2:craft_{safe(sn)}"}, "tags": ["crafting_table"],
        "ingredients": ([{"item": "minecraft:tnt"}, {"item": "minecraft:iron_ingot"}] if fnum(d, "explosion", 0) else
                        [{"item": "minecraft:gunpowder"}, {"item": "minecraft:iron_ingot"}]),
        "result": {"item": iid, "count": 1}}})

FLAN_GUN_SCALE = 0.55


def flan_xf(scale):
    # flan model space: +X forward, +Y up -> bedrock: forward -Z
    return lambda p: (p[2] * scale, p[1] * scale, -p[0] * scale)


flan_guns = 0
for f in sorted(glob.glob(os.path.join(FLAN, "guns", "*.txt"))):
    d, m = parse_txt(f)
    sn = d.get("shortname", os.path.basename(f)[:-4])
    iid = f"flansww2:{safe(sn)}"
    key = f"flansww2_{safe(sn)}"
    name = d.get("name") or flan_lang.get(f"item.{sn}.name") or sn
    if not ficon(d.get("icon"), key):
        ITEM_TEX[key] = {"textures": "textures/items/crossbow_standby"}
    LANG[f"item.{iid}.name"] = name
    parts = flan_model(d.get("model")) or flan_model(d.get("deployedmodel"))
    skin = fskin(d.get("texture")) or fskin(d.get("deployedtexture"))
    if parts and skin:
        q = quads_of(parts, [k for k in parts if k not in ("defaultScopeModel", "defaultStockModel", "attachmentModel")])
        ms = fnum(d, "modelscale", 1.0) or 1.0
        xf = lambda p, s=ms: (p[2] * s, p[1] * s, -p[0] * s)  # noqa: E731
        geo_id = f"geometry.flansww2.{safe(sn)}"
        bone = poly_bone("model", "gun_fp_fix", q, skin[1], xf)
        wj(os.path.join(RP, "models", "entity", "flansww2", safe(sn) + ".geo.json"), {"format_version": "1.16.0", "minecraft:geometry": [{
            "description": {"identifier": geo_id, "texture_width": skin[1][0], "texture_height": skin[1][1],
                            "visible_bounds_width": 4, "visible_bounds_height": 4, "visible_bounds_offset": [0, 0.5, 0]},
            "bones": [{"name": "gun", "binding": BIND, "pivot": [0, 0, 0]},
                      {"name": "gun_fp_fix", "parent": "gun", "pivot": [0, 0, 0]}, bone]}]})
        mn, mx = bounds(q, xf)
        length = max(mx[2] - mn[2], 1)
        sc = min(FLAN_GUN_SCALE, 24.0 / length)
        aid = f"animation.flansww2.{safe(sn)}.hold"
        hold_animation(aid, r4(sc), r4(sc))
        attachable(iid, geo_id, skin[0], aid)
    else:
        report.setdefault("flan_gun_no_model", []).append(sn)
    ammo = [a[0].lower() for a in m.get("ammo", []) if a]
    ammo_defs = [FLAN_AMMO[a] for a in ammo if a in FLAN_AMMO]
    if sn.lower() == "knife":
        gun_item(iid, f"item.{iid}.name", key, 1, {"minecraft:damage": {"value": int(fnum(d, "meleedamage", 6) or 6)}})
        continue
    if not ammo_defs:
        # binoculars and other tools
        simple_item(iid, f"item.{iid}.name", key, 1, {"minecraft:hand_equipped": True}, "equipment")
        continue
    gun_item(iid, f"item.{iid}.name", key)
    a0 = ammo_defs[0]
    mode = d.get("mode", "SemiAuto").lower()
    delay = max(1, int(fnum(d, "shootdelay", 5)))
    GUNS[iid] = {
        "dmg": round(fnum(d, "damage", 5) * a0["dmg"], 2), "pellets": int(fnum(d, "numbullets", 1) or 1),
        "rpm": int(1200 / delay), "auto": mode in ("fullauto", "minigun"), "burst": mode == "burstfire",
        "mag": a0["rounds"], "ammo": [a["id"] for a in ammo_defs], "rounds_per_item": a0["rounds"],
        "reload": int(fnum(d, "reloadtime", 40)), "range": 120 if a0["explode"] == 0 else 80,
        "spread": round(fnum(d, "accuracy", 3) * 0.35, 2), "head": 1.5, "knock": 0.3,
        "explode": round(min(5.0, a0["explode"] * 1.2), 1), "fire": a0["fire"] > 0,
        "flame": a0["fire"] > 0 and "flame" in sn.lower(),
        "shoot": fsound(d.get("shootsound")), "reload_sound": fsound(d.get("reloadsound")), "name": name,
    }
    flan_guns += 1

# ---------- grenades
for f in sorted(glob.glob(os.path.join(FLAN, "grenades", "*.txt"))):
    d, _ = parse_txt(f)
    sn = d.get("shortname", os.path.basename(f)[:-4])
    iid = f"flansww2:{safe(sn)}"
    pid = f"flansww2:{safe(sn)}_thrown"
    key = f"flansww2_{safe(sn)}"
    ficon(d.get("icon"), key) or ITEM_TEX.setdefault(key, {"textures": "textures/items/fireball"})
    LANG[f"item.{iid}.name"] = d.get("name", sn)
    LANG[f"entity.{pid}.name"] = d.get("name", sn)
    simple_item(iid, f"item.{iid}.name", key, int(fnum(d, "stacksize", 4)) or 4,
                {"minecraft:use_modifiers": {"use_duration": 3600, "movement_modifier": 1.0}}, "equipment")
    radius = fnum(d, "explosionradius", 3)
    fuse = fnum(d, "fuse", 60)
    impact = d.get("detonateonimpact", "false").lower() == "true"
    prox = fnum(d, "livingproximitytrigger", -1)
    smoke = fnum(d, "smoketime", 0)
    comps = {
        "minecraft:collision_box": {"width": 0.25, "height": 0.25},
        "minecraft:physics": {}, "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": True},
        "minecraft:projectile": {"on_hit": ({"definition_event": {"affect_projectile": True, "event_trigger": {"event": "flansww2:explode", "target": "self"}}}
                                            if impact else {"stick_in_ground": {"shake_time": 0}}),
                                 "power": round(max(0.5, fnum(d, "throwspeed", 1.0)), 2), "gravity": round(0.05 * (fnum(d, "fallspeed", 1) or 1), 3),
                                 "angle_offset": 0, "uncertainty_base": 1, "uncertainty_multiplier": 0},
    }
    if not impact and fuse > 0:
        comps["minecraft:timer"] = {"looping": False, "time": round(fuse / 20, 2), "time_down_event": {"event": "flansww2:explode"}}
    if prox > 0:
        comps["minecraft:entity_sensor"] = {"subsensors": [{"range": [max(1.0, prox), 2.0], "minimum_count": 1,
                                                            "event_filters": {"test": "is_family", "subject": "other", "value": "mob"},
                                                            "event": "flansww2:explode"}]}
        comps.pop("minecraft:timer", None)
    groups = {"explode": {"minecraft:explode": {"fuse_length": 0, "fuse_lit": True, "power": round(min(6, max(1, radius * 0.8)), 1),
                                                "causes_fire": fnum(d, "fireradius", 0) > 0,
                                                "destroy_affected_by_griefing": True,
                                                "breaks_blocks": d.get("explosionbreaksblocks", "true").lower() == "true"}}}
    if smoke > 0 and radius <= 0.5:
        groups["explode"] = {"minecraft:instant_despawn": {}}
    wj(os.path.join(BP, "entities", "flansww2", f"{safe(sn)}_thrown.json"), {"format_version": "1.21.0", "minecraft:entity": {
        "description": {"identifier": pid, "is_spawnable": False, "is_summonable": True, "runtime_identifier": "minecraft:snowball"},
        "component_groups": groups, "components": comps,
        "events": {"flansww2:explode": {"add": {"component_groups": ["explode"]}}}}})
    # model
    parts = flan_model(d.get("model"))
    skin = fskin(d.get("texture"))
    geo_id = "geometry.flansww2.grenade_box"
    if parts and skin:
        geo_id = f"geometry.flansww2.{safe(sn)}_thrown"
        q = quads_of(parts, list(parts))
        bone = poly_bone("model", None, q, skin[1], lambda p: (p[2], p[1], -p[0]))
        wj(os.path.join(RP, "models", "entity", "flansww2", f"{safe(sn)}_thrown.geo.json"), {"format_version": "1.16.0", "minecraft:geometry": [{
            "description": {"identifier": geo_id, "texture_width": skin[1][0], "texture_height": skin[1][1],
                            "visible_bounds_width": 1, "visible_bounds_height": 1, "visible_bounds_offset": [0, 0, 0]}, "bones": [bone]}]})
    wj(os.path.join(RP, "entity", "flansww2", f"{safe(sn)}_thrown.entity.json"), {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": pid, "materials": {"default": "entity_alphatest"},
        "textures": {"default": skin[0] if skin else "textures/blocks/iron_block"}, "geometry": {"default": geo_id},
        "render_controllers": ["controller.render.default"]}}})
    GRENADES[iid] = {"entity": pid, "power": round(max(0.5, fnum(d, "throwspeed", 1.0)), 2), "smoke": smoke > 0}

wj(os.path.join(RP, "models", "entity", "flansww2", "grenade_box.geo.json"), {"format_version": "1.12.0", "minecraft:geometry": [{
    "description": {"identifier": "geometry.flansww2.grenade_box", "texture_width": 16, "texture_height": 16},
    "bones": [{"name": "b", "pivot": [0, 0, 0], "cubes": [{"origin": [-1.5, 0, -1.5], "size": [3, 4, 3], "uv": [0, 0]}]}]}]})

# ---------- armour
ARMOR_SLOTS = {"helmet": ("slot.armor.head", "geometry.humanoid.armor.helmet", "helmet", 1, 2),
               "chestplate": ("slot.armor.chest", "geometry.humanoid.armor.chestplate", "chest", 1, 5),
               "leggings": ("slot.armor.legs", "geometry.humanoid.armor.leggings", "leg", 2, 4),
               "boots": ("slot.armor.feet", "geometry.humanoid.armor.boots", "boot", 1, 1)}
TYPE_MAP = {"body": "chestplate", "pants": "leggings", "hat": "helmet", "helmet": "helmet", "chest": "chestplate", "chestplate": "chestplate", "legs": "leggings",
            "leggings": "leggings", "shoes": "boots", "boots": "boots"}
armor_count = 0
for f in sorted(glob.glob(os.path.join(FLAN, "armorFiles", "*.txt"))):
    d, _ = parse_txt(f)
    sn = d.get("shortname", os.path.basename(f)[:-4])
    slot = TYPE_MAP.get(d.get("type", "").lower())
    if not slot:
        continue
    sname, geo, var, layer, prot = ARMOR_SLOTS[slot]
    iid = f"flansww2:{safe(sn)}"
    key = f"flansww2_{safe(sn)}"
    ficon(d.get("icon"), key) or ITEM_TEX.setdefault(key, {"textures": "textures/items/leather_chestplate"})
    LANG[f"item.{iid}.name"] = d.get("name", sn)
    simple_item(iid, f"item.{iid}.name", key, 1, {"minecraft:wearable": {"slot": sname, "protection": max(1, int(round(fnum(d, "defence", 0.1) * 20)))},
                                                  "minecraft:durability": {"max_durability": 250}}, "equipment")
    at = d.get("armourtexture", "")
    cands = [p for p in glob.glob(os.path.join(FA, "armor", "*.png")) if os.path.basename(p).lower() == f"{at}_{layer}.png".lower()]
    if cands:
        dst = os.path.join(RP, "textures", "flansww2", "armor", os.path.basename(cands[0]).lower())
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copy(cands[0], dst)
        wj(os.path.join(RP, "attachables", f"flansww2_{safe(sn)}.json"), {"format_version": "1.10.0", "minecraft:attachable": {"description": {
            "identifier": iid, "materials": {"default": "armor", "enchanted": "armor_enchanted"},
            "textures": {"default": dst.split(RP + "/")[1][:-4], "enchanted": "textures/misc/enchanted_item_glint"},
            "geometry": {"default": geo}, "scripts": {"parent_setup": f"variable.{var}_layer_visible = 0.0;"},
            "render_controllers": ["controller.render.armor"]}}})
    armor_count += 1

# ---------- vehicles & planes
os.makedirs(os.path.join(RP, "animations"), exist_ok=True)
VEH_BODY = ["bodyModel", "leftTrackModel", "rightTrackModel", "bodyWheelModel", "seatModel", "steeringWheelModel", "leftFrontWheelModel",
            "rightFrontWheelModel", "leftBackWheelModel", "rightBackWheelModel", "trailerModel", "baseModel"]
PLANE_BODY = ["bodyModel", "noseModel", "tailModel", "leftWingModel", "rightWingModel", "topWingModel", "bayModel", "yawFlapModel",
              "pitchFlapLeftModel", "pitchFlapRightModel", "pitchFlapLeftWingModel", "pitchFlapRightWingModel", "bodyWheelModel",
              "tailWheelModel", "leftWingWheelModel", "rightWingWheelModel", "propellerModels", "heliMainRotorModels"]
veh_count = 0
for kind, folder in (("vehicle", "vehicles"), ("plane", "planes")):
    for f in sorted(glob.glob(os.path.join(FLAN, folder, "*.txt"))):
        d, m = parse_txt(f)
        sn = d.get("shortname", os.path.basename(f)[:-4])
        eid = f"flansww2:{safe(sn)}"
        parts = flan_model(d.get("model"))
        skin = fskin(d.get("texture"))
        if not parts or not skin:
            report.setdefault("vehicle_no_model", []).append(sn)
            continue
        ms = fnum(d, "modelscale", 1.0) or 1.0
        xf = lambda p, s=ms: (p[2] * s, p[1] * s, -p[0] * s)  # noqa: E731
        body_names = [k for k in parts if k not in ("turretModel", "barrelModel")] if kind == "vehicle" else list(parts)
        bq = quads_of(parts, body_names)
        bones = [{"name": "root", "pivot": [0, 0, 0]}, poly_bone("body", "root", bq, skin[1], xf)]
        has_turret = kind == "vehicle" and "turretModel" in parts
        if has_turret:
            bones.append(poly_bone("turret", "root", quads_of(parts, ["turretModel"]), skin[1], xf))
            bp = [float(x) for x in (m.get("barrelposition", [["0", "0", "0"]])[0] + ["0", "0", "0"])[:3]]
            bones.append(poly_bone("barrel", "turret", quads_of(parts, ["barrelModel"]), skin[1], xf, xf(bp)))
        allq = bq + (quads_of(parts, ["turretModel", "barrelModel"]) if has_turret else [])
        mn, mx = bounds(allq, xf)
        geo_id = f"geometry.flansww2.{safe(sn)}"
        vw = max(mx[0] - mn[0], mx[2] - mn[2]) / 16 + 1
        vh = (mx[1] - mn[1]) / 16 + 1
        wj(os.path.join(RP, "models", "entity", "flansww2", f"{safe(sn)}.geo.json"), {"format_version": "1.16.0", "minecraft:geometry": [{
            "description": {"identifier": geo_id, "texture_width": skin[1][0], "texture_height": skin[1][1],
                            "visible_bounds_width": round(vw, 1), "visible_bounds_height": round(vh, 1),
                            "visible_bounds_offset": [0, round(vh / 2, 1), 0]}, "bones": bones}]})
        # ground offset: lowest point at y=0
        # ground = bottom of tracks / wheels (ignores small parts hanging below)
        gq = quads_of(parts, [k for k in parts if "Track" in k or "Wheel" in k]) or allq
        ys = sorted(xf(p)[1] for q in gq for p in q[0])
        ground = -(ys[max(0, len(ys) // 50)] if ys else mn[1]) / 16
        an_id = f"animation.flansww2.{safe(sn)}.pose"
        anims[an_id] = {"loop": True, "bones": {"root": {"position": [0, r4(ground * 16), 0],
                                                         "rotation": ["-q.property('flansww2:pitch')", 0, "q.property('flansww2:roll')"]},
                                                "barrel": {"rotation": ["-q.property('flansww2:gun_pitch')", 0, 0]}}}
        wj(os.path.join(RP, "entity", "flansww2", f"{safe(sn)}.entity.json"), {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
            "identifier": eid, "materials": {"default": "entity_alphatest"}, "textures": {"default": skin[0]},
            "geometry": {"default": geo_id}, "render_controllers": ["controller.render.default"],
            "animations": {"pose": an_id}, "scripts": {"animate": ["pose"]},
            "spawn_egg": {"base_color": "#4b5320" if kind == "vehicle" else "#5b7a99", "overlay_color": "#202020"}}}})
        # seats
        seats = []

        def seat_pos(x, y, z):
            px, py, pz = xf((float(x), float(y), float(z)))
            return [round(px / 16, 2), round(max(0.2, py / 16 + ground - 0.6), 2), round(pz / 16, 2)]
        drv = (m.get("driver") or m.get("pilot") or [["0", "16", "0"]])[0]
        seats.append({"position": seat_pos(*drv[:3]), "lock_rider_rotation": 0})
        for p in m.get("passenger", [])[:6]:
            if len(p) >= 4:
                seats.append({"position": seat_pos(*p[1:4])})
        core = next((sp for sp in m.get("setuppart", []) if sp and sp[0].lower() == "core"), None)
        hp = 100
        if core:
            hp = int(float(core[1]))
        width = max(1.0, min(4.0, (mx[0] - mn[0]) / 16 * 0.8))
        height = max(1.0, min(3.0, (mx[1] - mn[1]) / 16 * 0.7))
        throttle = fnum(d, "maxthrottle", 1.0)
        speed = 0.0 if throttle <= 0 else round(min(0.6, 0.12 + 0.18 * throttle), 3)
        fam = ["flans_vehicle", "flans_" + kind, "inanimate"]
        comps = {
            "minecraft:type_family": {"family": fam},
            "minecraft:health": {"value": min(hp, 600), "max": min(hp, 600)},
            "minecraft:collision_box": {"width": round(width, 2), "height": round(height, 2)},
            "minecraft:physics": {"has_gravity": True},
            "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
            "minecraft:persistent": {},
            "minecraft:knockback_resistance": {"value": 1.0},
            "minecraft:rideable": {"seat_count": len(seats), "controlling_seat": 0, "crouching_skip_interact": True,
                                   "family_types": ["player", "customnpcs_npc"], "interact_text": "action.interact.ride.boat",
                                   "pull_in_entities": False, "seats": seats},
            "minecraft:movement": {"value": speed},
            "minecraft:movement.basic": {},
            "minecraft:navigation.walk": {"can_path_over_water": False},
            "minecraft:jump.static": {},
            "minecraft:damage_sensor": {"triggers": [{"cause": "fall", "deals_damage": False}, {"cause": "drowning", "deals_damage": False},
                                                      {"cause": "suffocation", "deals_damage": False}]},
            "minecraft:conditional_bandwidth_optimization": {},
            "minecraft:is_stackable": {},
        }
        if speed > 0 and kind == "vehicle":
            comps["minecraft:input_ground_controlled"] = {}
        props = {"flansww2:pitch": {"type": "float", "range": [-90, 90], "default": 0, "client_sync": True},
                 "flansww2:roll": {"type": "float", "range": [-90, 90], "default": 0, "client_sync": True},
                 "flansww2:gun_pitch": {"type": "float", "range": [-90, 90], "default": 0, "client_sync": True}}
        groups = {"flying": {"minecraft:physics": {"has_gravity": False}}, "parked": {"minecraft:physics": {"has_gravity": True}}}
        wj(os.path.join(BP, "entities", "flansww2", f"{safe(sn)}.json"), {"format_version": "1.21.0", "minecraft:entity": {
            "description": {"identifier": eid, "is_spawnable": True, "is_summonable": True, "properties": props},
            "component_groups": groups, "components": comps,
            "events": {"flansww2:fly": {"add": {"component_groups": ["flying"]}, "remove": {"component_groups": ["parked"]}},
                       "flansww2:park": {"add": {"component_groups": ["parked"]}, "remove": {"component_groups": ["flying"]}}}}})
        name = d.get("name", sn)
        LANG[f"entity.{eid}.name"] = name
        LANG[f"item.spawn_egg.entity.{eid}.name"] = name
        primary = (d.get("primary") or ("Shell" if m.get("shelldelay") or m.get("shootdelay") else "None")).lower()
        guns = [g[-1] for g in m.get("addgun", [])] + [p[-1] for p in m.get("shootpointprimary", []) if len(p) >= 5]
        VEHICLES[eid] = {
            "kind": kind, "static": speed == 0 and kind == "vehicle",
            "shell": primary in ("shell", "missile") or bool(m.get("shelldelay")),
            "shell_delay": int(fnum(d, "shelldelay", fnum(d, "shootdelayprimary", 40)) or 40),
            "gun": primary == "gun" or bool(guns), "gun_delay": int(fnum(d, "shootdelay", fnum(d, "shootdelayprimary", 3)) or 3),
            "bombs": kind == "plane" and (d.get("secondary", "").lower() == "bomb"),
            "speed": round(max(0.4, fnum(d, "maxthrottle", 1.5)), 2), "explode_on_death": 3,
            "shoot_sound": fsound(d.get("shootsoundprimary") or d.get("shellsound") or d.get("shootsound")),
            "gun_sound": fsound(d.get("shootsoundsecondary")) or fsound("Browning") or None,
            "height": round(height, 2),
        }
        veh_count += 1

# generic shell / bomb / bullet entities for vehicles and rockets
for pid, dmg, power, grav, expl in (("flansww2:shell", 20, 4.0, 0.01, 3.0), ("flansww2:bomb", 10, 0.2, 0.08, 4.0), ("flansww2:rocket", 15, 2.5, 0.005, 3.0)):
    comps = {"minecraft:collision_box": {"width": 0.3, "height": 0.3}, "minecraft:physics": {},
             "minecraft:pushable": {"is_pushable": False, "is_pushable_by_piston": False},
             "minecraft:projectile": {"on_hit": {"impact_damage": {"damage": dmg, "knockback": True},
                                                 "definition_event": {"affect_projectile": True, "event_trigger": {"event": "flansww2:explode", "target": "self"}}},
                                      "power": power, "gravity": grav, "uncertainty_base": 0, "uncertainty_multiplier": 0, "anchor": 1, "offset": [0, 0, 0]},
             "minecraft:timer": {"looping": False, "time": 10, "time_down_event": {"event": "flansww2:explode"}}}
    wj(os.path.join(BP, "entities", "flansww2", pid.split(":")[1] + ".json"), {"format_version": "1.21.0", "minecraft:entity": {
        "description": {"identifier": pid, "is_spawnable": False, "is_summonable": True, "runtime_identifier": "minecraft:snowball"},
        "component_groups": {"explode": {"minecraft:explode": {"fuse_length": 0, "fuse_lit": True, "power": expl, "causes_fire": False,
                                                               "destroy_affected_by_griefing": True}}},
        "components": comps, "events": {"flansww2:explode": {"add": {"component_groups": ["explode"]}}}}})
    wj(os.path.join(RP, "entity", "flansww2", pid.split(":")[1] + ".entity.json"), {"format_version": "1.10.0", "minecraft:client_entity": {"description": {
        "identifier": pid, "materials": {"default": "entity_alphatest"}, "textures": {"default": "textures/blocks/coal_block"},
        "geometry": {"default": "geometry.flansww2.grenade_box"}, "render_controllers": ["controller.render.default"]}}})

wj(os.path.join(RP, "animations", "armas.animation.json"), {"format_version": "1.8.0", "animations": anims})

# ---------- common files
wj(os.path.join(RP, "textures", "item_texture.json"), {"resource_pack_name": "armas_ww2", "texture_name": "atlas.items", "texture_data": ITEM_TEX})
wj(os.path.join(RP, "sounds", "sound_definitions.json"), {"format_version": "1.14.0", "sound_definitions": SOUNDS})
os.makedirs(os.path.join(RP, "texts"), exist_ok=True)
for lc in ("en_US", "pt_BR"):
    with open(os.path.join(RP, "texts", f"{lc}.lang"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(f"{k}={v}" for k, v in sorted(LANG.items())) + "\n")
wj(os.path.join(RP, "texts", "languages.json"), ["en_US", "pt_BR"])

os.makedirs(os.path.join(BP, "scripts"), exist_ok=True)
with open(os.path.join(BP, "scripts", "data.js"), "w", encoding="utf-8") as fh:
    for k, v in (("GUNS", GUNS), ("GRENADES", GRENADES), ("VEHICLES", VEHICLES)):
        fh.write(f"export const {k} = {json.dumps(v, ensure_ascii=False, separators=(',', ':'))};\n")
shutil.copy(os.path.join(HERE, "main.js"), os.path.join(BP, "scripts", "main.js"))

logo = os.path.join(KA, "textures", "pack.png")
icon = Image.new("RGBA", (128, 128), (60, 66, 40, 255))
if os.path.exists(logo):
    lg = Image.open(logo).convert("RGBA")
    lg.thumbnail((120, 120))
    icon.alpha_composite(lg, ((128 - lg.width) // 2, (128 - lg.height) // 2))
icon.save(os.path.join(RP, "pack_icon.png"))
icon.save(os.path.join(BP, "pack_icon.png"))

bp_uuid, rp_uuid = uid("bp"), uid("rp")
credits = "Khan's WWII Armory by Murasame_chaan (CC BY-NC-ND 4.0) | Flan's Mod WW2 Pack by Flan's Mod team | uso pessoal, não comercial"
wj(os.path.join(BP, "manifest.json"), {"format_version": 2,
    "header": {"name": "Armas & Veículos WW2 - Behavior", "description": credits, "uuid": bp_uuid, "version": VERSION, "min_engine_version": MIN_ENGINE},
    "modules": [{"type": "data", "uuid": uid("bp-data"), "version": VERSION},
                {"type": "script", "language": "javascript", "uuid": uid("bp-script"), "version": VERSION, "entry": "scripts/main.js"}],
    "dependencies": [{"uuid": rp_uuid, "version": VERSION}, {"module_name": "@minecraft/server", "version": "2.0.0"}]})
wj(os.path.join(RP, "manifest.json"), {"format_version": 2,
    "header": {"name": "Armas & Veículos WW2 - Resources", "description": credits, "uuid": rp_uuid, "version": VERSION, "min_engine_version": MIN_ENGINE},
    "modules": [{"type": "resources", "uuid": uid("rp-res"), "version": VERSION}],
    "dependencies": [{"uuid": bp_uuid, "version": VERSION}]})

summary = {"khan_guns": khan_count, "khan_ammo": len(KHAN_AMMO), "flan_guns": flan_guns, "flan_ammo": len(FLAN_AMMO),
           "grenades": len(GRENADES), "armor": armor_count, "vehicles_planes": veh_count, "sounds": len(SOUNDS)}
wj(os.path.join(OUT, "report.json"), {"summary": summary, "notes": report})
print(json.dumps(summary, indent=1))
for k, v in report.items():
    print(k, len(v), v[:10])
