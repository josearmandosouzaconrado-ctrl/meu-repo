"""Extract Java entity models (MCreator / Blockbench 'modded entity' 1.16) from bytecode
by symbolic execution and convert them to Bedrock geometry + animations."""
import math
import re
from jclass import desc_arg_count, desc_returns_value

MR = "net/minecraft/client/renderer/model/ModelRenderer"
ROT_FIELDS = {"field_78795_f": 0, "field_78796_g": 1, "field_78808_h": 2}
R2D = 180.0 / math.pi


class Bone:
    def __init__(self):
        self.name = None
        self.rp = [0.0, 0.0, 0.0]
        self.rot = [0.0, 0.0, 0.0]
        self.cubes = []
        self.children = []
        self.parent = None
        self.uv = [0, 0]
        self.mirror = False


class New:
    def __init__(self, cls):
        self.cls = cls
        self.obj = None


THIS = object()


def _resolve(v):
    if isinstance(v, New):
        return v.obj if v.obj is not None else v
    return v


def extract_model(jc):
    """Return dict(bones=[Bone...], tw, th, roots=[names]) or None."""
    ctor = [m for m in jc.methods if m.name == jc.name.split(".")[-1] or m.name == jc.name]
    if not ctor:
        ctor = [m for m in jc.methods if "<init>" in m.name]
    if not ctor:
        return None
    code = ctor[0].code
    fields = {}
    tw, th = 64, 32
    stack = []
    bones = []
    for ins in code:
        op = ins.op
        c = ins.const()
        if c is not None and op not in ("getstatic",):
            stack.append(c)
            continue
        if op == "aload_0":
            stack.append(THIS)
        elif op.startswith("aload") or op.startswith("fload") or op.startswith("iload"):
            stack.append(None)
        elif op == "new":
            stack.append(New(ins.cmt.replace("class ", "")))
        elif op == "dup":
            stack.append(stack[-1] if stack else None)
        elif op == "fneg":
            v = stack.pop()
            stack.append(-v if isinstance(v, (int, float)) else None)
        elif op in ("fmul", "fdiv", "fadd", "fsub"):
            b = stack.pop(); a = stack.pop()
            try:
                stack.append({"fmul": a * b, "fdiv": a / b, "fadd": a + b, "fsub": a - b}[op])
            except Exception:
                stack.append(None)
        elif op in ("i2f", "f2i", "i2d", "d2f", "checkcast"):
            pass
        elif op == "pop":
            if stack: stack.pop()
        elif op == "putfield":
            mem = ins.member()
            v = stack.pop(); o = stack.pop()
            if mem is None:
                continue
            _, owner, name, _ = mem
            v = _resolve(v)
            if o is THIS:
                if name == "field_78090_t":
                    tw = v
                elif name == "field_78089_u":
                    th = v
                elif isinstance(v, Bone):
                    fields[name] = v
                    if v.name is None:
                        v.name = name
            elif isinstance(_resolve(o), Bone):
                b = _resolve(o)
                if name in ROT_FIELDS and isinstance(v, (int, float)):
                    b.rot[ROT_FIELDS[name]] = float(v)
                elif name == "field_78809_i":
                    b.mirror = bool(v)
        elif op == "getfield":
            mem = ins.member()
            o = stack.pop()
            if mem and o is THIS:
                stack.append(fields.get(mem[2]))
            else:
                stack.append(None)
        elif op in ("invokespecial", "invokevirtual", "invokestatic", "invokeinterface"):
            mem = ins.member()
            if mem is None:
                stack.clear(); continue
            _, owner, name, desc = mem
            n = desc_arg_count(desc)
            args = [stack.pop() for _ in range(n)][::-1] if n else []
            recv = stack.pop() if op != "invokestatic" and stack else None
            recv = _resolve(recv)
            ret = None
            if op == "invokespecial" and name == "<init>" and isinstance(recv, New) and recv.cls.endswith("ModelRenderer"):
                b = Bone()
                if len(args) >= 3 and isinstance(args[1], int):
                    b.uv = [args[1], args[2]]
                recv.obj = b
                bones.append(b)
            elif isinstance(recv, Bone):
                if name == "func_78793_a":  # setRotationPoint
                    recv.rp = [float(a or 0) for a in args]
                elif name == "func_78784_a":  # setTextureOffset
                    recv.uv = [args[0], args[1]]
                    ret = recv
                elif name.startswith("func_2283") and name.endswith("_a_") and n >= 6:  # addBox variants
                    x, y, z, w, h, d = [float(a or 0) for a in args[:6]]
                    infl = 0.0
                    mir = recv.mirror
                    if n == 7:
                        infl = float(args[6] or 0)
                    elif n == 8:
                        infl = float(args[6] or 0); mir = bool(args[7])
                    recv.cubes.append(dict(o=[x, y, z], s=[w, h, d], uv=list(recv.uv), inflate=infl, mirror=mir))
                elif name == "func_78792_a":  # addChild
                    ch = _resolve(args[0])
                    if isinstance(ch, Bone):
                        recv.children.append(ch); ch.parent = recv
                elif name == "func_78787_b":  # setTextureSize
                    tw, th = args[0], args[1]
                    ret = recv
            elif recv is THIS and name == "setRotationAngle":
                b = _resolve(args[0])
                if isinstance(b, Bone):
                    b.rot = [float(a or 0) for a in args[1:4]]
            if desc_returns_value(desc):
                stack.append(ret)
        else:
            # unknown op: ignore (stores/returns etc.)
            if op.startswith("astore") or op.startswith("istore") or op.startswith("fstore"):
                if stack: stack.pop()
    # field names for bones
    for k, b in fields.items():
        b.name = k
    # roots: bones whose render is invoked in render method
    roots = []
    for m in jc.methods:
        if m.name == "func_225598_a_":
            last = None
            for ins in m.code:
                if ins.op == "getfield":
                    mem = ins.member()
                    if mem and mem[2] in fields:
                        last = mem[2]
                if ins.op == "invokevirtual" and ("func_228308_a_" in ins.cmt or "func_228309_a_" in ins.cmt):
                    if last and last not in roots:
                        roots.append(last)
                    last = None
    if not roots:
        roots = [k for k, b in fields.items() if b.parent is None]
    named = [b for b in bones if b.name]
    return dict(bones=named, fields=fields, tw=tw, th=th, roots=roots)


def to_bedrock_geometry(model, ident):
    fields = model["fields"]
    out_bones = []
    used = set()
    minv = [1e9] * 3
    maxv = [-1e9] * 3

    def walk(b, parent_abs, parent_name):
        if id(b) in used:
            return
        used.add(id(b))
        ab = [parent_abs[i] + b.rp[i] for i in range(3)]
        bone = {"name": b.name, "pivot": [r(ab[0]), r(24 - ab[1]), r(ab[2])]}
        if parent_name:
            bone["parent"] = parent_name
        if any(abs(v) > 1e-6 for v in b.rot):
            bone["rotation"] = [r(v * R2D) for v in b.rot]
        cubes = []
        for c in b.cubes:
            x, y, z = [ab[i] + c["o"][i] for i in range(3)]
            w, h, d = c["s"]
            cube = {"origin": [r(x), r(24 - y - h), r(z)], "size": [r(w), r(h), r(d)], "uv": c["uv"]}
            if c["inflate"]:
                cube["inflate"] = r(c["inflate"])
            if c["mirror"]:
                cube["mirror"] = True
            cubes.append(cube)
            for i, (lo, hi) in enumerate([(x, x + w), (24 - y - h, 24 - y), (z, z + d)]):
                minv[i] = min(minv[i], lo); maxv[i] = max(maxv[i], hi)
        if cubes:
            bone["cubes"] = cubes
        out_bones.append(bone)
        for ch in b.children:
            walk(ch, ab, b.name)

    for rn in model["roots"]:
        if rn in fields:
            walk(fields[rn], [0, 0, 0], None)
    if not out_bones:
        return None, 1, 2
    width = max(abs(minv[0]), abs(maxv[0]), abs(minv[2]), abs(maxv[2])) * 2 / 16 + 1
    height = (maxv[1] - min(0, minv[1])) / 16 + 1
    geo = {
        "format_version": "1.12.0",
        "minecraft:geometry": [{
            "description": {
                "identifier": ident,
                "texture_width": int(model["tw"]),
                "texture_height": int(model["th"]),
                "visible_bounds_width": round(max(width, 1), 1),
                "visible_bounds_height": round(max(height, 1), 1),
                "visible_bounds_offset": [0, round(max(height, 1) / 2, 1), 0],
            },
            "bones": out_bones,
        }],
    }
    return geo, width, height


def r(v):
    v = round(float(v), 4)
    return int(v) if v == int(v) else v


# ---------------------------------------------------------------- animations
VARS = {2: "LS", 3: "LSA", 4: "AGE", 5: "YAW", 6: "PITCH"}
MOLANG = {
    "LS": "query.modified_distance_moved",
    "LSA": "query.modified_move_speed",
    "AGE": "(query.life_time*20)",
    "YAW": "query.target_y_rotation",
    "PITCH": "query.target_x_rotation",
}


def _num(v):
    v = round(v, 4)
    return str(int(v)) if v == int(v) else str(v)


def extract_animation(jc, model):
    """Translate setRotationAngles (func_225597_a_) into molang per bone/axis."""
    m = jc.method("func_225597_a_")
    if not m:
        return {}
    fields = model["fields"]
    stack = []
    result = {}
    for ins in m.code:
        op = ins.op
        c = ins.const()
        if c is not None:
            stack.append(("n", float(c)) if isinstance(c, (int, float)) else None)
            continue
        if op == "aload_0":
            stack.append(("this",))
        elif op.startswith("fload"):
            idx = int(op[6:]) if "_" in op else int(ins.arg)
            stack.append(("v", VARS.get(idx, "LS")))
        elif op.startswith("aload") or op.startswith("iload"):
            stack.append(None)
        elif op == "getfield":
            o = stack.pop() if stack else None
            mem = ins.member()
            if mem and o and o[0] == "this" and mem[2] in fields:
                stack.append(("bone", mem[2]))
            elif mem and o and o[0] == "bone" and mem[2] in ROT_FIELDS:
                stack.append(("rot", o[1], ROT_FIELDS[mem[2]]))
            else:
                stack.append(None)
        elif op in ("fmul", "fdiv", "fadd", "fsub"):
            b = stack.pop() if stack else None
            a = stack.pop() if stack else None
            stack.append(("op", op[1:], a, b) if a and b else None)
        elif op == "fneg":
            a = stack.pop() if stack else None
            stack.append(("neg", a) if a else None)
        elif op == "invokestatic":
            mem = ins.member()
            n = desc_arg_count(mem[3]) if mem else 0
            args = [stack.pop() if stack else None for _ in range(n)][::-1]
            fn = None
            if mem:
                if mem[2] in ("func_76134_b", "cos"):
                    fn = "cos"
                elif mem[2] in ("func_76126_a", "sin"):
                    fn = "sin"
                elif mem[2] == "abs":
                    fn = "abs"
            if mem and desc_returns_value(mem[3]):
                stack.append(("fn", fn, args[0]) if fn and args and args[0] else None)
        elif op == "putfield":
            v = stack.pop() if stack else None
            o = stack.pop() if stack else None
            mem = ins.member()
            if mem and o and o[0] == "bone" and mem[2] in ROT_FIELDS and v:
                result[(o[1], ROT_FIELDS[mem[2]])] = v
        elif op in ("f2d", "d2f", "i2f", "checkcast"):
            pass
        elif op in ("invokevirtual", "invokeinterface", "invokespecial"):
            mem = ins.member()
            n = desc_arg_count(mem[3]) if mem else 0
            for _ in range(n):
                if stack: stack.pop()
            if stack: stack.pop()
            if mem and desc_returns_value(mem[3]):
                stack.append(None)
        else:
            pass

    def ml(e, rest):
        """expression in radians -> molang string (radians)."""
        t = e[0]
        if t == "n":
            return _num(e[1])
        if t == "v":
            return MOLANG[e[1]]
        if t == "rot":
            return _num(rest.get((e[1], e[2]), 0.0))
        if t == "neg":
            return f"-({ml(e[1], rest)})"
        if t == "op":
            sym = {"mul": "*", "div": "/", "add": "+", "sub": "-"}[e[1]]
            return f"({ml(e[2], rest)}{sym}{ml(e[3], rest)})"
        if t == "fn":
            inner = ml(e[2], rest)
            if e[1] == "abs":
                return f"math.abs({inner})"
            return f"math.{e[1]}(({inner})*57.2958)"
        raise ValueError(e)

    rest = {(n, i): fields[n].rot[i] for n in fields for i in range(3)}
    bones = {}
    for (bn, axis), expr in result.items():
        try:
            s = ml(expr, rest)
        except Exception:
            continue
        # YAW/PITCH are degrees in Java divided by 57.29 -> already handled by *57.2958 below
        s = f"({s})*57.2958"
        base = rest[(bn, axis)] * R2D
        if abs(base) > 1e-4:
            s = f"{s}-{_num(base)}"
        s = simplify(s)
        bones.setdefault(bn, ["0", "0", "0"])[axis] = s
    return bones


def simplify(s):
    s = s.replace("(query.target_y_rotation/57.2958)*57.2958", "query.target_y_rotation")
    s = s.replace("(query.target_x_rotation/57.2958)*57.2958", "query.target_x_rotation")
    s = re.sub(r"\(\((query\.target_[xy]_rotation)/57\.2958\)\)\*57\.2958", r"\1", s)
    s = re.sub(r"\(\((query\.target_[xy]_rotation)/57\.2958\)\)", r"(\1/57.2958)", s)
    return s
