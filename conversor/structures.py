"""Java structure (.nbt) -> Bedrock .mcstructure, and world-gen structure analysis."""
import json
import re
from collections import defaultdict

import analyze as A
import nbt
from nbt import C, I, B, S, L, Tag

BLOCK_VERSION = (1 << 24) | (21 << 16) | (80 << 8)  # 1.21.80

RENAMES = {"minecraft:grass_path": "minecraft:dirt_path", "minecraft:grass": "minecraft:short_grass"}


def parse_state(s):
    m = re.match(r"([^\[]+)(?:\[(.*)\])?$", s)
    name, props = m.group(1), m.group(2) or ""
    d = {}
    for kv in props.split(","):
        if "=" in kv:
            k, v = kv.split("=", 1)
            d[k] = v
    return name, d


def load_j2b(path):
    raw = json.load(open(path))
    exact = {}
    by_name = defaultdict(list)
    for k, v in raw.items():
        exact[k] = v
        n, p = parse_state(k)
        by_name[n].append((p, v))
    return exact, by_name


def typed_states(d):
    out = {}
    for k, v in d.items():
        if v in ("true", "false"):
            out[k] = B(1 if v == "true" else 0)
        elif re.fullmatch(r"-?\d+", v):
            out[k] = I(int(v))
        else:
            out[k] = S(v)
    return out


def map_vanilla(name, props, j2b):
    exact, by_name = j2b
    name = RENAMES.get(name, name)
    key = name + "[" + ",".join(f"{k}={props[k]}" for k in sorted(props)) + "]" if props else name + "[]"
    v = exact.get(key)
    if v is None:
        cands = by_name.get(name)
        if not cands:
            return None
        best, score = None, -1
        for p, val in cands:
            sc = sum(1 for k in props if p.get(k) == props[k]) - 0.01 * len(set(p) ^ set(props))
            if sc > score:
                best, score = val, sc
        v = best
    return parse_state(v)


def convert(data, j2b, custom_blocks, marker_for, ENTS_IDS):
    sx, sy, sz = data["size"]
    n = sx * sy * sz
    palette = []
    pindex = {}
    missing = []

    def pal(name, states):
        key = name + json.dumps({k: (t.t, t.v) for k, t in states.items()}, sort_keys=True)
        if key not in pindex:
            pindex[key] = len(palette)
            palette.append(C({"name": S(name), "states": C(states), "version": I(BLOCK_VERSION)}))
        return pindex[key]

    jpal = []
    for p in data["palette"]:
        name = p["Name"]
        props = {k: str(v) for k, v in (p.get("Properties") or {}).items()}
        water = props.get("waterlogged") == "true"
        if name.startswith(A.NS + ":"):
            if name in custom_blocks:
                st = {}
                if custom_blocks[name]["facing"] and props.get("facing") in ("north", "south", "east", "west"):
                    st["minecraft:cardinal_direction"] = S(props["facing"])
                elif custom_blocks[name]["facing"]:
                    st["minecraft:cardinal_direction"] = S("north")
                jpal.append((pal(name, st), water))
            else:
                missing.append(name)
                jpal.append((pal("minecraft:air", {}), False))
            continue
        if name == "minecraft:structure_void":
            jpal.append((-1, False))
            continue
        res = map_vanilla(name, props, j2b)
        if res is None:
            missing.append(name)
            jpal.append((pal("minecraft:air", {}), False))
            continue
        bn, bs = res
        jpal.append((pal(bn, typed_states(bs)), water))
    water_idx = None
    layer0 = [-1] * n
    layer1 = [-1] * n

    def idx(x, y, z):
        return (x * sy + y) * sz + z

    for blk in data["blocks"]:
        x, y, z = blk["pos"]
        pi, water = jpal[blk["state"]]
        i = idx(x, y, z)
        layer0[i] = pi
        if water:
            if water_idx is None:
                water_idx = pal("minecraft:water", {"liquid_depth": I(0)})
            layer1[i] = water_idx
    # entities -> spawn markers
    for ent in data.get("entities", []):
        eid = ent.get("nbt", {}).get("id")
        if not eid:
            continue
        if eid.startswith(A.NS + ":") and eid not in ENTS_IDS:
            continue
        if eid.startswith("minecraft:") and eid.split(":")[1] in ("item_frame", "painting", "armor_stand", "item", "experience_orb", "falling_block", "arrow"):
            continue
        x, y, z = ent["blockPos"]
        if 0 <= x < sx and 0 <= y < sy and 0 <= z < sz:
            mid = marker_for(eid)
            layer0[idx(x, y, z)] = pal(mid, {})
    root = C({
        "format_version": I(1),
        "size": L([I(sx), I(sy), I(sz)], nbt.INT),
        "structure_world_origin": L([I(0), I(0), I(0)], nbt.INT),
        "structure": C({
            "block_indices": L([L([I(v) for v in layer0], nbt.INT), L([I(v) for v in layer1], nbt.INT)], nbt.LIST),
            "entities": L([], nbt.COMPOUND),
            "palette": C({"default": C({"block_palette": L(palette, nbt.COMPOUND), "block_position_data": C({})})}),
        }),
    })
    return nbt.write_le(root), sorted(set(missing))


def world_features(J):
    """Find MCreator world structures: name, biomes, chance (num, den)."""
    out = []
    for name, jc in J.items():
        m = re.fullmatch(re.escape(A.PKG) + r"\.world\.structure\.(\w+)Structure", name)
        if not m:
            continue
        biomes = []
        for mm in jc.methods:
            if mm.name == "addFeatureToBiomes":
                biomes = [str(s) for s in A.strings(mm.code) if ":" in s]
        gen = None
        for k, v in J.items():
            if k.startswith(name + "$") and v.sup.endswith("Feature"):
                gen = v
        if gen is None:
            continue
        code = list(gen.all_code())
        structs = []
        chance = (3, 1000)
        dim_ok = True
        for i, ins in enumerate(code):
            if "TemplateManager.func_200220_a" in ins.cmt:
                s = A.find_ldc_string_before(code, i, 6)
                if s:
                    structs.append(s.split(":")[-1])
            c = ins.const()
            if c == 1000000:
                # next integer constant compared = threshold
                for k in range(i + 1, min(len(code), i + 8)):
                    t = code[k].const()
                    if isinstance(t, int) and t > 1:
                        g = t
                        chance = (max(1, int(round(g / 100))), 10000)
                        break
            if "World.field_234919_h_" in ins.cmt or "World.field_234920_i_" in ins.cmt:
                dim_ok = False
        if not structs or not dim_ok:
            continue
        out.append(dict(cls=m.group(1), structure=structs[0], biomes=biomes, chance=chance))
    return out
