"""Static analysis of the MCreator (Forge 1.16.5) bytecode: entities, items, blocks, procedures."""
import re
from jclass import Str, ClassRef, desc_arg_count

PKG = "net.mcreator.cbsww"
SL = PKG.replace(".", "/")
NS = "cbs_ww2"

ATTR = {
    "field_233818_a_": "max_health", "field_233819_b_": "follow_range", "field_233820_c_": "knockback_resistance",
    "field_233821_d_": "movement_speed", "field_233822_e_": "flying_speed", "field_233823_f_": "attack_damage",
    "field_233824_g_": "attack_knockback", "field_233825_h_": "attack_speed", "field_233826_i_": "armor",
    "field_233827_j_": "armor_toughness",
}

DAMAGE_SRC = {
    "field_76372_a": "fire", "field_180137_b": "lightning", "field_76370_b": "fire_tick", "field_76371_c": "lava",
    "field_190095_e": "magma", "field_76368_d": "suffocation", "field_188406_j": "fly_into_wall",
    "field_76369_e": "drowning", "field_76366_f": "starve", "field_76367_g": "contact", "field_76379_h": "fall",
    "field_76380_i": "void", "field_76376_m": "magic", "field_82727_n": "wither",
    "field_82728_o": "anvil", "field_82729_p": "falling_block", "field_191291_g": "magic",
    "field_220302_v": "contact", "field_191552_t": "fireworks",
}

EFFECTS = {
    "field_76424_c": "speed", "field_76421_d": "slowness", "field_76422_e": "haste", "field_76419_f": "mining_fatigue",
    "field_76420_g": "strength", "field_76432_h": "instant_health", "field_76433_i": "instant_damage",
    "field_76430_j": "jump_boost", "field_76431_k": "nausea", "field_76428_l": "regeneration",
    "field_76429_m": "resistance", "field_76426_n": "fire_resistance", "field_76427_o": "water_breathing",
    "field_76441_p": "invisibility", "field_76440_q": "blindness", "field_76439_r": "night_vision",
    "field_76438_s": "hunger", "field_76437_t": "weakness", "field_76436_u": "poison", "field_82731_v": "wither",
    "field_180152_w": "health_boost", "field_76444_x": "absorption", "field_76443_y": "saturation",
    "field_188424_y": "levitation", "field_206827_D": "slow_falling",
}

VANILLA_FAMILY = {
    "PlayerEntity": "player", "ServerPlayerEntity": "player", "MonsterEntity": "monster",
    "ZombieEntity": "zombie", "SkeletonEntity": "skeleton", "CreeperEntity": "creeper", "SpiderEntity": "spider",
    "VillagerEntity": "villager", "AbstractVillagerEntity": "villager", "IronGolemEntity": "irongolem",
    "PillagerEntity": "pillager", "VindicatorEntity": "vindicator", "WitchEntity": "witch",
    "AnimalEntity": "animal", "CowEntity": "cow", "PigEntity": "pig", "SheepEntity": "sheep",
    "ChickenEntity": "chicken", "WolfEntity": "wolf", "HorseEntity": "horse", "AbstractRaiderEntity": "illager",
    "EndermanEntity": "enderman", "SlimeEntity": "slime", "CreatureEntity": "mob", "MobEntity": "mob",
    "LivingEntity": "mob",
}

# Methods (1.16 SRG) used as triggers
TRIGGERS = {
    "func_70071_h_": "tick", "func_70030_z": "tick", "func_70636_d": "tick",
    "func_213386_a": "spawn", "func_70645_a": "death", "func_184645_a": "interact", "func_230254_b_": "interact",
    "func_70097_a": "hurt",
}


def short(cls):
    return cls.replace("/", ".").split(".")[-1]


def consts(code):
    return [i.const() for i in code if i.const() is not None]


def strings(code):
    return [c for c in consts(code) if isinstance(c, Str)]


def find_ldc_string_before(code, idx, back=6):
    for j in range(idx - 1, max(-1, idx - back - 1), -1):
        c = code[j].const()
        if isinstance(c, Str):
            return str(c)
    return None


def nums_before(code, idx, n):
    """Return the last n numeric constants immediately preceding instruction idx."""
    out = []
    j = idx - 1
    while j >= 0 and len(out) < n:
        c = code[j].const()
        if isinstance(c, (int, float)) and not isinstance(c, bool):
            out.append(c)
        elif code[j].op in ("invokevirtual", "invokespecial", "invokestatic", "putfield"):
            break
        j -= 1
    return out[::-1]


def entity_ref(cmt):
    """Field net/mcreator/cbsww/entity/XEntity.entity -> 'XEntity'"""
    m = re.search(SL + r"/entity/(\w+Entity)\.entity", cmt)
    return m.group(1) if m else None


def item_ref(cmt):
    m = re.search(SL + r"/(item|block)/(\w+?)(Item|Block)\.block", cmt)
    return (m.group(1), m.group(2) + m.group(3)) if m else None


# ------------------------------------------------------------------ procedures
class ProcInfo:
    def __init__(self):
        self.summons = []       # entity element class short names
        self.structures = []    # (name, [dx,dy,dz])
        self.removes_self = False
        self.sounds = []
        self.messages = []
        self.effects = []       # (effect, duration, amp)
        self.explosions = []    # power
        self.player_radius = None
        self.gives = []         # item element names
        self.heal = False
        self.calls = []
        self.commands = []


def analyze_procedure(jc):
    p = ProcInfo()
    for m in jc.methods:
        code = m.code
        for i, ins in enumerate(code):
            cmt = ins.cmt
            if ins.op == "getstatic":
                e = entity_ref(cmt)
                if e:
                    # summon if followed by addEntity soon
                    for k in range(i + 1, min(len(code), i + 60)):
                        if "func_217376_c" in code[k].cmt or "func_242417_l" in code[k].cmt:
                            p.summons.append(e)
                            break
                        if code[k].op == "getstatic" and entity_ref(code[k].cmt):
                            break
                it = item_ref(cmt)
                if it:
                    for k in range(i + 1, min(len(code), i + 25)):
                        if "giveItemToPlayer" in code[k].cmt or "func_191521_c" in code[k].cmt or "ItemEntity" in code[k].cmt:
                            p.gives.append(it[1])
                            break
                ef = re.search(r"potion/Effects\.(field_\w+)", cmt)
                if ef and ef.group(1) in EFFECTS:
                    nums = []
                    for k in range(i + 1, min(len(code), i + 8)):
                        c = code[k].const()
                        if isinstance(c, (int, float)):
                            nums.append(c)
                        if "EffectInstance.\"<init>\"" in code[k].cmt:
                            break
                    dur = int(nums[0]) if nums else 200
                    amp = int(nums[1]) if len(nums) > 1 else 0
                    p.effects.append((EFFECTS[ef.group(1)], dur, amp))
            elif ins.op in ("invokevirtual", "invokeinterface", "invokestatic"):
                if "TemplateManager.func_200220_a" in cmt or "TemplateManager.func_200219_b" in cmt:
                    name = find_ldc_string_before(code, i, 8)
                    if name:
                        name = name.split(":")[-1]
                        # offsets: parse the BlockPos(x+a, y+b, z+c) built before placement
                        offs = []
                        for k in range(i + 1, min(len(code), i + 80)):
                            if "func_237144_a_" in code[k].cmt or "func_237146_a_" in code[k].cmt:
                                break
                            if code[k].op == "new" and "BlockPos" in code[k].cmt:
                                seg = 0.0
                                for q in range(k + 1, min(len(code), k + 40)):
                                    x = code[q]
                                    if x.op == "invokespecial" and "BlockPos" in x.cmt:
                                        break
                                    c = x.const()
                                    if isinstance(c, (int, float)) and q + 1 < len(code) and code[q + 1].op in ("iadd", "isub", "dadd", "dsub"):
                                        seg += c if code[q + 1].op in ("iadd", "dadd") else -c
                                    if x.op in ("d2i", "f2i", "l2i"):
                                        offs.append(seg); seg = 0.0
                                break
                        if len(offs) != 3:
                            offs = [0, 0, 0]
                        offs = [int(v) for v in offs]
                        p.structures.append((name, offs))
                elif "func_70106_y" in cmt or "func_174812_G" in cmt:
                    p.removes_self = True
                elif "func_184148_a" in cmt or "func_184133_a" in cmt or "func_184185_a" in cmt:
                    # sound: search ResourceLocation string a little before
                    for k in range(i - 1, max(-1, i - 40), -1):
                        c = code[k].const()
                        if isinstance(c, Str) and ":" in c:
                            p.sounds.append(str(c))
                            break
                elif "func_217385_a" in cmt or "func_230546_a_" in cmt:
                    nb = [c for c in (code[k].const() for k in range(max(0, i - 6), i)) if isinstance(c, float)]
                    p.explosions.append(nb[-1] if nb else 3.0)
                elif "func_145747_a" in cmt or "func_146105_b" in cmt or "func_232641_a_" in cmt:
                    for k in range(i - 1, max(-1, i - 15), -1):
                        c = code[k].const()
                        if isinstance(c, Str) and c.strip() and c not in ("entity", "world", "x", "y", "z"):
                            p.messages.append(str(c))
                            break
                elif "func_70606_j" in cmt or "func_70691_i" in cmt:
                    p.heal = True
                elif "func_197059_a" in cmt:
                    s = find_ldc_string_before(code, i, 10)
                    if s:
                        p.commands.append(s)
                elif "func_175647_a" in cmt and p.player_radius is None:
                    for k in range(i - 1, max(-1, i - 50), -1):
                        if code[k].op == "ldc" and "class net/minecraft/entity/player" in code[k].cmt:
                            ds = [code[q].const() for q in range(k, i) if isinstance(code[q].const(), float)]
                            if ds:
                                p.player_radius = ds[0]
                            break
                mm = re.search(SL + r"/procedures/(\w+Procedure)\.executeProcedure", cmt)
                if mm and ins.op == "invokestatic":
                    p.calls.append(mm.group(1))
    return p


def merged_procedure(J, name, cache, depth=0, seen=None):
    seen = seen or set()
    if name in cache:
        return cache[name]
    jc = J.get(f"{PKG}.procedures.{name}")
    if jc is None or name in seen or depth > 6:
        return ProcInfo()
    seen.add(name)
    p = analyze_procedure(jc)
    # also scan inner classes (lambdas, $1...)
    for k, v in J.items():
        if k.startswith(f"{PKG}.procedures.{name}$"):
            q = analyze_procedure(v)
            for attr in ("summons", "structures", "sounds", "messages", "effects", "explosions", "gives", "calls", "commands"):
                getattr(p, attr).extend(getattr(q, attr))
            p.removes_self |= q.removes_self
            p.heal |= q.heal
    for c in list(p.calls):
        q = merged_procedure(J, c, cache, depth + 1, seen)
        for attr in ("summons", "structures", "sounds", "messages", "effects", "explosions", "gives", "commands"):
            getattr(p, attr).extend(getattr(q, attr))
        p.removes_self |= q.removes_self
        p.heal |= q.heal
        if p.player_radius is None:
            p.player_radius = q.player_radius
    cache[name] = p
    return p


def procedures_by_trigger(J, classes, trigger_map, cache):
    """classes: list of JClass; returns {trigger: ProcInfo(merged)}"""
    out = {}
    for jc in classes:
        for m in jc.methods:
            trig = trigger_map.get(m.name)
            if not trig:
                continue
            for ins in m.code:
                mm = re.search(SL + r"/procedures/(\w+Procedure)\.executeProcedure", ins.cmt)
                if mm:
                    p = merged_procedure(J, mm.group(1), cache)
                    agg = out.setdefault(trig, ProcInfo())
                    for attr in ("summons", "structures", "sounds", "messages", "effects", "explosions", "gives", "commands"):
                        getattr(agg, attr).extend(getattr(p, attr))
                    agg.removes_self |= p.removes_self
                    agg.heal |= p.heal
                    if agg.player_radius is None:
                        agg.player_radius = p.player_radius
    return out


# ------------------------------------------------------------------ entities
def analyze_entities(J):
    ents = {}
    for name, jc in J.items():
        m = re.fullmatch(re.escape(PKG) + r"\.entity\.(\w+Entity)", name)
        if not m or f"{name}$CustomEntity" not in J:
            continue
        base = m.group(1)
        ce = J[f"{name}$CustomEntity"]
        e = dict(cls=base, base=base[:-6], sup=short(ce.sup))
        cl = jc.method("<clinit>")
        code = cl.code if cl else []
        for i, ins in enumerate(code):
            if "func_206830_a" in ins.cmt:
                e["id"] = find_ldc_string_before(code, i, 3)
            if "EntityClassification." in ins.cmt:
                e["classification"] = ins.cmt.split("EntityClassification.")[1].split(":")[0]
            if "func_220321_a" in ins.cmt:
                e["size"] = nums_before(code, i, 2)
            if "func_220320_c" in ins.cmt:
                e["fire_immune"] = True
        if "id" not in e:
            continue
        # spawn egg colors
        for mm in jc.methods:
            for i, ins in enumerate(mm.code):
                if "SpawnEggItem.\"<init>\"" in ins.cmt:
                    nums = [c for c in (x.const() for x in mm.code[:i]) if isinstance(c, int) and not isinstance(c, bool)]
                    if len(nums) >= 2:
                        e["egg"] = nums[-2:]
                if "MobSpawnInfo$Spawners.\"<init>\"" in ins.cmt:
                    e["spawn"] = nums_before(mm.code, i, 3)
            if mm.name == "addSpawn" or "BiomeLoadingEvent" in mm.sig:
                bs = [str(s) for s in strings(mm.code) if ":" in s]
                if bs:
                    e.setdefault("spawn_biomes", []).extend(bs)
        # attributes
        ah = J.get(f"{name}$EntityAttributesRegisterHandler")
        attrs = {}
        if ah:
            for mm in ah.methods:
                cur = None
                for ins in mm.code:
                    if ins.op == "getstatic" and "attributes/Attributes." in ins.cmt:
                        f = ins.cmt.split("Attributes.")[1].split(":")[0]
                        cur = ATTR.get(f)
                    elif cur and ins.const() is not None and isinstance(ins.const(), (int, float)):
                        attrs[cur] = float(ins.const()); cur = None
        e["attrs"] = attrs
        # goals
        e["goals"] = parse_goals(J, ce)
        # sounds
        snd = {}
        for key, meth in (("ambient", "func_184639_G"), ("hurt", "func_184601_bQ"), ("death", "func_184615_bR"), ("step", "func_180429_a")):
            mm = ce.method(meth)
            if mm:
                ss = [s for s in strings(mm.code) if s]
                if ss:
                    snd[key] = str(ss[0])
        e["sounds"] = snd
        # boss / misc
        mm = ce.method("func_184222_aU")
        e["boss"] = bool(mm and any(i.op == "iconst_0" for i in mm.code))
        e["bossbar"] = any("ServerBossInfo" in f or "bossInfo" in f for f in ce.fields)
        # ranged attack projectile
        mm = ce.method("func_82196_d")
        if mm:
            for ins in mm.code:
                r = re.search(SL + r"/item/(\w+Item)\.shoot", ins.cmt)
                if r:
                    e["ranged_item"] = r.group(1)
        # rideable
        e["rideable"] = any("func_184220_m" in i.cmt for i in ce.all_code())
        e["controllable"] = ce.method("func_213352_e") is not None
        e["tameable"] = e["sup"] == "TameableEntity"
        # held items
        held = []
        for mm in ce.methods:
            if mm.name.endswith("CustomEntity"):
                for ins in mm.code:
                    it = item_ref(ins.cmt)
                    if it:
                        held.append(it[1])
        e["held"] = held
        # interact items (taming etc.)
        inter = []
        for mm in ce.methods:
            if TRIGGERS.get(mm.name) == "interact":
                for ins in mm.code:
                    it = item_ref(ins.cmt)
                    if it:
                        inter.append(it[1])
        e["interact_items"] = inter
        # immunities
        imm = set()
        mm = ce.method("func_70097_a")
        if mm:
            for ins in mm.code:
                d = re.search(r"DamageSource\.(field_\w+)", ins.cmt)
                if d and d.group(1) in DAMAGE_SRC:
                    imm.add(DAMAGE_SRC[d.group(1)])
                if ins.op == "instanceof":
                    if "ArrowEntity" in ins.cmt or "AbstractArrowEntity" in ins.cmt:
                        imm.add("projectile")
                    if "PotionEntity" in ins.cmt:
                        imm.add("magic")
                c = ins.const()
                if isinstance(c, Str):
                    if c in ("explosion", "explosion.player"):
                        imm.update(["entity_explosion", "block_explosion"])
                    elif c == "trident":
                        imm.add("projectile")
                    elif c in ("witherSkull",):
                        imm.add("wither")
            # all damage blocked?
            if mm and all(i.op != "invokespecial" or "func_70097_a" not in i.cmt for i in mm.code):
                e["invulnerable"] = True
        e["immune"] = sorted(imm)
        e["inner"] = [J[k] for k in J if k.startswith(f"{name}$")] + [jc]
        ents[e["base"]] = e
    return ents


def parse_goals(J, ce):
    goals = []
    mm = ce.method("func_184651_r")
    if not mm:
        return goals
    code = mm.code
    selector = "goal"
    prio = 0
    i = 0
    while i < len(code):
        ins = code[i]
        if ins.op == "getfield":
            if "field_70715_bh" in ins.cmt:
                selector = "target"
            elif "field_70714_bg" in ins.cmt:
                selector = "goal"
        c = ins.const()
        if c is not None and isinstance(c, int) and i + 1 < len(code) and code[i + 1].op == "new":
            prio = c
        if ins.op == "new":
            cls = ins.cmt.replace("class ", "")
            # find matching init
            depth = 0
            args = []
            j = i + 1
            while j < len(code):
                x = code[j]
                if x.op == "new":
                    depth += 1
                if x.op == "invokespecial" and "<init>" in x.cmt:
                    if depth == 0 and cls in x.cmt:
                        break
                    depth = max(0, depth - 1)
                cc = x.const()
                if cc is not None:
                    args.append(cc)
                j += 1
            kind = short(cls)
            sup = ""
            inner = J.get(cls.replace("/", "."))
            if inner is not None:
                sup = short(inner.sup)
                kind = sup or kind
            goals.append(dict(sel=selector, prio=prio, kind=kind, args=args, cls=cls))
            i = j
        i += 1
    return goals


# ------------------------------------------------------------------ renderers
def analyze_renderer(J, base):
    rname = f"{PKG}.entity.renderer.{base}Renderer"
    h = J.get(f"{rname}$ModelRegisterHandler")
    if h is None:
        return None
    r = dict(model=None, texture=None, shadow=0.5, kind="custom")
    for mm in h.methods:
        for i, ins in enumerate(mm.code):
            if ins.op == "new":
                cls = ins.cmt.replace("class ", "")
                if "$Model" in cls and "ModelRegisterHandler" not in cls:
                    r["model"] = cls.replace("/", ".")
                elif cls.endswith("BipedModel") and r["model"] is None:
                    r["model"] = "BIPED"
                elif cls.endswith("VillagerModel") and r["model"] is None:
                    r["model"] = "VILLAGER"
                elif "SpriteRenderer" in cls:
                    r["model"] = "SPRITE"
            if ins.op == "invokespecial" and "ModelRegisterHandler$1.\"<init>\"" in ins.cmt:
                n = nums_before(mm.code, i, 1)
                if n:
                    r["shadow"] = float(n[0])
    for k, v in J.items():
        if k.startswith(f"{rname}$ModelRegisterHandler$"):
            for mm in v.methods:
                for s in strings(mm.code):
                    if s.endswith(".png"):
                        r["texture"] = str(s)
    return r


# ------------------------------------------------------------------ items
def analyze_items(J):
    items = {}
    for name, jc in J.items():
        m = re.fullmatch(re.escape(PKG) + r"\.item\.(\w+Item)", name)
        if not m:
            continue
        base = m.group(1)
        inner = {k: v for k, v in J.items() if k.startswith(name + "$")}
        it = dict(cls=base, ids=[], kind="item", stack=64, dur=0, food=None, ranged=None, armor=None)
        for k, v in inner.items():
            for mm in v.methods:
                for i, ins in enumerate(mm.code):
                    if "setRegistryName" in ins.cmt:
                        s = find_ldc_string_before(mm.code, i, 3)
                        if s and s not in it["ids"]:
                            it["ids"].append(s)
                    if "Item$Properties.func_200917_a" in ins.cmt:
                        n = nums_before(mm.code, i, 1)
                        if n: it["stack"] = int(n[0])
                    if "Item$Properties.func_200918_c" in ins.cmt:
                        n = nums_before(mm.code, i, 1)
                        if n: it["dur"] = int(n[0]); it["stack"] = 1
                    if "Food$Builder.func_221456_a" in ins.cmt:
                        n = nums_before(mm.code, i, 1)
                        it["food"] = it["food"] or {}
                        it["food"]["nutrition"] = int(n[0]) if n else 4
                    if "Food$Builder.func_221454_a" in ins.cmt:
                        n = nums_before(mm.code, i, 1)
                        it["food"] = it["food"] or {}
                        it["food"]["saturation"] = float(n[0]) if n else 0.3
                    if "Food$Builder.func_221455_b" in ins.cmt:
                        it["food"] = it["food"] or {}
                        it["food"]["always"] = True
            if k.endswith("$ItemRanged"):
                it["kind"] = "ranged"
            if "ArrowCustomEntity" in k and k.endswith("$ArrowCustomEntity"):
                it["projectile_cls"] = k
        if f"{name}$ItemRanged" in J:
            it["ranged"] = analyze_ranged(J, name)
        # armor (ArmorItem subclasses inside)
        for k, v in inner.items():
            if "ArmorItem" in v.sup:
                it["kind"] = "armor"
        for mm in jc.methods:
            for i, ins in enumerate(mm.code):
                if "ArmorItem.\"<init>\"" in ins.cmt or ("EquipmentSlotType." in ins.cmt and it["kind"] == "armor"):
                    pass
                if "setRegistryName" in ins.cmt:
                    s = find_ldc_string_before(mm.code, i, 3)
                    if s and s not in it["ids"]:
                        it["ids"].append(s)
            for s in strings(mm.code):
                if "textures/models/armor" in s:
                    it.setdefault("armor_tex", []).append(str(s))
        for k, v in inner.items():
            for mm in v.methods:
                for s in strings(mm.code):
                    if "textures/models/armor" in s:
                        it.setdefault("armor_tex", []).append(str(s))
        # armor values: ints in getDamageReductionAmount arrays inside material class
        it["inner"] = list(inner.values()) + [jc]
        items[base] = it
    return items


def analyze_ranged(J, name):
    r = dict(power=1.0, damage=2.0, knockback=0, sound=None, ammo=None, mob_damage=None)
    rc = J[f"{name}$ItemRanged"]
    for mm in rc.methods:
        for i, ins in enumerate(mm.code):
            if ".shoot:" in ins.cmt and "FDI" in ins.cmt:
                nb = []
                j = i - 1
                while j >= 0 and len(nb) < 3:
                    c = mm.code[j].const()
                    if isinstance(c, (int, float)):
                        nb.append(c)
                    elif mm.code[j].op == "getstatic" or mm.code[j].op.startswith("invoke"):
                        break
                    j -= 1
                nb = nb[::-1]
                if len(nb) == 3:
                    r["power"], r["damage"], r["knockback"] = float(nb[0]), float(nb[1]), int(nb[2])
            it = item_ref(ins.cmt)
            if it and it[1] != short(name):
                r["ammo"] = it[1]
    top = J[name]
    for mm in top.methods:
        if mm.name == "shoot":
            for i, ins in enumerate(mm.code):
                if "func_70239_b" in ins.cmt and "LivingEntity;Lnet/minecraft/entity/LivingEntity" in mm.sig.replace(".", "/") or ("func_70239_b" in ins.cmt and mm.params.count(",") == 1):
                    n = nums_before(mm.code, i, 1)
                    if n:
                        r["mob_damage"] = float(n[0])
            for s in strings(mm.code):
                if ":" in s:
                    r["sound"] = str(s)
    # projectile hit procedures (explosions, effects)
    pc = J.get(f"{name}$ArrowCustomEntity")
    r["proc_classes"] = [pc] if pc else []
    return r


# ------------------------------------------------------------------ blocks
def analyze_blocks(J):
    blocks = {}
    for name, jc in J.items():
        m = re.fullmatch(re.escape(PKG) + r"\.block\.(\w+Block)", name)
        if not m or f"{name}$CustomBlock" not in J:
            continue
        cb = J[f"{name}$CustomBlock"]
        b = dict(cls=m.group(1), hardness=1.0, resistance=1.0, light=0, nocollide=False, notsolid=False,
                 material=None, sound=None, shape=None, facing=False)
        for mm in cb.methods:
            for i, ins in enumerate(mm.code):
                if "setRegistryName" in ins.cmt:
                    b["id"] = find_ldc_string_before(mm.code, i, 3)
                if "Properties.func_200948_a" in ins.cmt:
                    n = nums_before(mm.code, i, 2)
                    if len(n) == 2:
                        b["hardness"], b["resistance"] = float(n[0]), float(n[1])
                if "Properties.func_200942_a" in ins.cmt:
                    b["nocollide"] = True
                if "Properties.func_226896_b_" in ins.cmt:
                    b["notsolid"] = True
                if "material/Material." in ins.cmt and ins.op == "getstatic":
                    b["material"] = ins.cmt.split("Material.")[1].split(":")[0]
                if "SoundType." in ins.cmt and ins.op == "getstatic":
                    b["sound"] = ins.cmt.split("SoundType.")[1].split(":")[0]
                if "FACING" in ins.cmt or "field_185512_D" in ins.cmt or "HorizontalBlock" in ins.cmt:
                    b["facing"] = True
            if mm.name.startswith("lambda$new$"):
                n = [c for c in consts(mm.code) if isinstance(c, int)]
                if n and n[0] > 0 and len(mm.code) <= 3:
                    b["light"] = n[0]
            if mm.name == "func_220053_a":  # getShape
                boxes = []
                for i, ins in enumerate(mm.code):
                    if "func_208617_a" in ins.cmt:
                        n = nums_before(mm.code, i, 6)
                        if len(n) == 6:
                            boxes.append([float(v) for v in n])
                if boxes:
                    b["shapes"] = boxes
        if "id" not in b:
            continue
        b["inner"] = [cb, jc]
        blocks[b["id"]] = b
    return blocks


BLOCK_TRIGGERS = {
    "func_225533_a_": "use", "func_220082_b": "placed", "func_196262_a": "step", "func_176199_a": "step",
    "func_180634_a": "step", "func_225534_a_": "tick", "func_220069_a": "redstone", "func_176206_d": "destroyed",
    "func_180657_a": "destroyed",
}
ITEM_TRIGGERS = {"func_77659_a": "use", "func_195939_a": "use_on", "func_77615_a": "use", "func_77654_b": "eat",
                 "func_77644_a": "hit", "func_77663_a": "inventory_tick"}
PROJ_TRIGGERS = {"func_184549_a": "hit", "func_70071_h_": "tick", "func_213868_a": "hit_entity", "func_230299_a_": "hit_block",
                 "func_230298_a_": "hit", "func_184548_a": "hit_entity"}
