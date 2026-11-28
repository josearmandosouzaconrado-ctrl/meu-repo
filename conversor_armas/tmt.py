"""Extract Flan's Mod (Turbo Model Thingy) models from bytecode into baked quads.

Each ModelRendererTurbo becomes a list of quads (4 vertices, positions already transformed into
model space using rotation point + rotation angles, java model units, y down) and box UVs.
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "conversor"))
from jclass import desc_arg_count, desc_returns_value  # noqa: E402

MRT = "com/flansmod/client/tmt/ModelRendererTurbo"


class Part:
    def __init__(self, u, v, tw, th):
        self.u, self.v, self.tw, self.th = u, v, tw, th
        self.rp = [0.0, 0.0, 0.0]
        self.rot = [0.0, 0.0, 0.0]
        self.shapes = []  # list of (corners[8], w, h, d, u, v, mirror_flags)
        self.mirror = [False, False, False]

    # TMT corner layout: 0-3 at y (top, java), 4-7 at y+h; order (x,z),(x+w,z),(x+w,z+d),(x,z+d)
    def add_shape(self, x, y, z, w, h, d, scale, offs):
        x0, y0, z0 = x - scale, y - scale, z - scale
        x1, y1, z1 = x + w + scale, y + h + scale, z + d + scale
        base = [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1),
                (x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)]
        sign = [(-1, -1, -1), (1, -1, -1), (1, -1, 1), (-1, -1, 1),
                (-1, 1, -1), (1, 1, -1), (1, 1, 1), (-1, 1, 1)]
        corners = []
        for i in range(8):
            ox, oy, oz = offs[i * 3:i * 3 + 3] if offs else (0, 0, 0)
            bx, by, bz = base[i]
            sx, sy, sz = sign[i]
            corners.append((bx + sx * ox, by + sy * oy, bz + sz * oz))
        self.shapes.append([corners, int(w), int(h), int(d), self.u, self.v, [False, False, False]])

    def add_trapezoid(self, x, y, z, w, h, d, scale, b, direction):
        offs = [0.0] * 24
        # TMT: MR_FRONT=0 (-z), MR_BACK=1 (+z), MR_LEFT=2 (-x), MR_RIGHT=3 (+x), MR_TOP=4 (-y), MR_BOTTOM=5 (+y)
        face = {0: [0, 1, 4, 5], 1: [2, 3, 6, 7], 2: [0, 3, 4, 7], 3: [1, 2, 5, 6], 4: [0, 1, 2, 3], 5: [4, 5, 6, 7]}.get(direction, [])
        axes = {0: (0, 1), 1: (0, 1), 2: (2, 1), 3: (2, 1), 4: (0, 2), 5: (0, 2)}.get(direction, (0, 1))
        for c in face:
            for a in axes:
                offs[c * 3 + a] = b
        self.add_shape(x, y, z, w, h, d, scale, offs)


def _rot(v, ang):
    """GL order: v' = Rz * Ry * Rx * v."""
    x, y, z = v
    ax, ay, az = ang
    if ax:
        c, s = math.cos(ax), math.sin(ax)
        y, z = y * c - z * s, y * s + z * c
    if ay:
        c, s = math.cos(ay), math.sin(ay)
        x, z = x * c + z * s, -x * s + z * c
    if az:
        c, s = math.cos(az), math.sin(az)
        x, y = x * c - y * s, x * s + y * c
    return (x, y, z)


# face definitions: (corner indices in drawing order, uv rule)
# uv rule -> function(u,v,w,h,d) giving (u0,v0,u1,v1) rect and mapping from base-corner to (s,t) in 0..1
FACES = [
    # -X : corners 0(z0,y0) 3(z1,y0) 7(z1,y1) 4(z0,y1); u decreases with z
    ([0, 3, 7, 4], lambda u, v, w, h, d: (u, v + d, u + d, v + d + h), [(1, 0), (0, 0), (0, 1), (1, 1)]),
    # +X : corners 1(z0) 2(z1) 6 5 ; u increases with z
    ([1, 2, 6, 5], lambda u, v, w, h, d: (u + d + w, v + d, u + d + w + d, v + d + h), [(0, 0), (1, 0), (1, 1), (0, 1)]),
    # -Y (top): corners 0(x0,z0) 1(x1,z0) 2(x1,z1) 3(x0,z1); u with x, v decreases with z
    ([0, 1, 2, 3], lambda u, v, w, h, d: (u + d, v, u + d + w, v + d), [(0, 1), (1, 1), (1, 0), (0, 0)]),
    # +Y (bottom): corners 4 5 6 7 ; u with x, v decreases with z (v+d at z0)
    ([4, 5, 6, 7], lambda u, v, w, h, d: (u + d + w, v, u + d + w + w, v + d), [(0, 1), (1, 1), (1, 0), (0, 0)]),
    # -Z (front): corners 0(x0,y0) 1(x1,y0) 5(x1,y1) 4(x0,y1); u with x
    ([0, 1, 5, 4], lambda u, v, w, h, d: (u + d, v + d, u + d + w, v + d + h), [(0, 0), (1, 0), (1, 1), (0, 1)]),
    # +Z (back): corners 3(x0) 2(x1) 6 7 ; u decreases with x
    ([3, 2, 6, 7], lambda u, v, w, h, d: (u + d + w + d, v + d, u + d + w + d + w, v + d + h), [(1, 0), (0, 0), (0, 1), (1, 1)]),
]


def part_quads(p):
    """-> list of (positions[4] model space java, uvs[4] in pixels, tw, th)"""
    out = []
    for corners, w, h, d, u, v, mir in p.shapes:
        cs = [list(c) for c in corners]
        for a in range(3):
            if p.mirror[a]:
                for c in cs:
                    c[a] = -c[a]
        world = [tuple(p.rp[i] + r for i, r in enumerate(_rot(c, p.rot))) for c in cs]
        for idxs, rect, st in FACES:
            u0, v0, u1, v1 = rect(u, v, w, h, d)
            if (u1 - u0) == 0 and (v1 - v0) == 0:
                continue
            pos = [world[i] for i in idxs]
            uvs = [(u0 + (u1 - u0) * s, v0 + (v1 - v0) * t) for s, t in st]
            # skip degenerate quads
            out.append((pos, uvs, p.tw, p.th))
    return out


class Arr(list):
    pass


THIS = object()
FLIP_ANGLES = False  # Flan/TMT doMirror does not touch rotation angles


def extract(jc, J=None):
    """Symbolically execute the constructor. Returns {fieldname: [Part,...]}, (texW, texH)."""
    fields = {}
    ints = {}
    ctor = [m for m in jc.methods if m.name == jc.name.split(".")[-1] or m.name == jc.name]
    if not ctor:
        return {}, (64, 64)
    stack = []
    local = {}
    for ins in ctor[0].code:
        op = ins.op
        c = ins.const()
        if c is not None and op not in ("getstatic",):
            stack.append(c)
            continue
        try:
            if op == "aload_0":
                stack.append(THIS)
            elif op[1:5] == "load" and op[0] in "aifdl":
                n = int(op.split("_")[1]) if "_" in op else int(ins.arg.split()[0])
                stack.append(local.get(n))
            elif op == "anewarray":
                n = stack.pop()
                stack.append(Arr([None] * (n if isinstance(n, int) else 0)))
            elif op == "multianewarray":
                stack.pop(); stack.pop(); stack.append(Arr())
            elif op == "new":
                stack.append(["NEW", ins.cmt.replace("class ", "")])
            elif op == "dup":
                stack.append(stack[-1])
            elif op == "dup_x1":
                a = stack.pop(); b = stack.pop(); stack += [a, b, a]
            elif op == "pop":
                stack.pop()
            elif op == "aastore":
                v = stack.pop(); i = stack.pop(); a = stack.pop()
                if isinstance(a, Arr) and isinstance(i, int):
                    while len(a) <= i:
                        a.append(None)
                    a[i] = v
            elif op == "aaload":
                i = stack.pop(); a = stack.pop()
                stack.append(a[i] if isinstance(a, Arr) and isinstance(i, int) and i < len(a) else None)
            elif op == "putfield":
                v = stack.pop(); o = stack.pop()
                mem = ins.member()
                if not mem:
                    continue
                name = mem[2]
                if o is THIS:
                    if isinstance(v, Arr):
                        fields[name] = v
                    else:
                        ints[name] = v
                elif isinstance(o, Part):
                    ax = {"field_78795_f": 0, "rotateAngleX": 0, "field_78796_g": 1, "rotateAngleY": 1, "field_78808_h": 2, "rotateAngleZ": 2}.get(name)
                    if ax is not None and isinstance(v, (int, float)):
                        o.rot[ax] = float(v)
                    rpa = {"field_78800_c": 0, "rotationPointX": 0, "field_78797_d": 1, "rotationPointY": 1, "field_78798_e": 2, "rotationPointZ": 2}.get(name)
                    if rpa is not None and isinstance(v, (int, float)):
                        o.rp[rpa] = float(v)
            elif op == "getfield":
                o = stack.pop()
                mem = ins.member()
                name = mem[2] if mem else None
                if o is THIS:
                    stack.append(fields.get(name, ints.get(name)))
                elif isinstance(o, Part):
                    ax = {"field_78795_f": 0, "rotateAngleX": 0, "field_78796_g": 1, "rotateAngleY": 1, "field_78808_h": 2, "rotateAngleZ": 2}.get(name)
                    rpa = {"field_78800_c": 0, "rotationPointX": 0, "field_78797_d": 1, "rotationPointY": 1, "field_78798_e": 2, "rotationPointZ": 2}.get(name)
                    stack.append(o.rot[ax] if ax is not None else o.rp[rpa] if rpa is not None else None)
                else:
                    stack.append(None)
            elif op in ("fmul", "fdiv", "fadd", "fsub", "imul", "iadd", "isub", "idiv"):
                b = stack.pop(); a = stack.pop()
                if isinstance(a, (int, float)) and isinstance(b, (int, float)):
                    r = {"mul": a * b, "div": (a / b) if b else 0, "add": a + b, "sub": a - b}[op[1:]]
                    stack.append(int(r) if op[0] == "i" else float(r))
                else:
                    stack.append(None)
            elif op in ("fneg", "ineg"):
                a = stack.pop()
                stack.append(-a if isinstance(a, (int, float)) else None)
            elif op in ("i2f", "f2i", "i2d", "d2f", "f2d", "d2i", "checkcast"):
                if op in ("f2i", "d2i") and isinstance(stack[-1], float):
                    stack[-1] = int(stack[-1])
                elif op in ("i2f", "i2d") and isinstance(stack[-1], int):
                    stack[-1] = float(stack[-1])
            elif op in ("invokespecial", "invokevirtual", "invokestatic"):
                mem = ins.member()
                if not mem:
                    stack.clear(); continue
                _, owner, name, desc = mem
                n = desc_arg_count(desc)
                args = [stack.pop() for _ in range(n)][::-1] if n else []
                recv = stack.pop() if op != "invokestatic" and stack else None
                ret = None
                if op == "invokespecial" and name == "<init>" and isinstance(recv, list) and recv and recv[0] == "NEW":
                    if recv[1] == MRT:
                        u = args[1] if len(args) > 1 and isinstance(args[1], int) else 0
                        v = args[2] if len(args) > 2 and isinstance(args[2], int) else 0
                        tw = args[3] if len(args) > 3 and isinstance(args[3], int) else ints.get("textureX", 64) or 64
                        th = args[4] if len(args) > 4 and isinstance(args[4], int) else ints.get("textureY", 64) or 64
                        part = Part(u, v, tw, th)
                        recv[:] = ["OBJ", part]
                        # replace references on stack
                        for k in range(len(stack)):
                            if stack[k] is recv:
                                stack[k] = part
                elif isinstance(recv, Part):
                    f = [float(a) if isinstance(a, (int, float)) else 0.0 for a in args]
                    if name == "addShapeBox" and n == 31:
                        recv.add_shape(f[0], f[1], f[2], f[3], f[4], f[5], f[6], f[7:31])
                    elif name in ("addBox", "func_78789_a", "func_78790_a") and n >= 6:
                        recv.add_shape(f[0], f[1], f[2], f[3], f[4], f[5], f[6] if n >= 7 else 0.0, None)
                    elif name == "addTrapezoid" and n == 9:
                        recv.add_trapezoid(f[0], f[1], f[2], f[3], f[4], f[5], f[6], f[7], int(f[8]))
                    elif name in ("setPosition", "setRotationPoint", "func_78793_a") and n == 3:
                        recv.rp = f[:3]
                    elif name == "doMirror" and n == 3:
                        for a in range(3):
                            if args[a]:
                                recv.mirror[a] = not recv.mirror[a]
                    elif name == "setRotationAngle" and n == 3:
                        recv.rot = f[:3]
                    if desc_returns_value(desc):
                        ret = recv
                elif recv is THIS:
                    if name == "translateAll" and n == 3:
                        t = [float(a or 0) for a in args]
                        for arr in fields.values():
                            for p in arr:
                                if isinstance(p, Part):
                                    p.rp = [p.rp[i] + t[i] for i in range(3)]
                    elif name == "flipAll":
                        for arr in fields.values():
                            for p in arr:
                                if isinstance(p, Part):
                                    p.mirror[1] = not p.mirror[1]
                                    p.mirror[2] = not p.mirror[2]
                                    p.rp = [p.rp[0], -p.rp[1], -p.rp[2]]
                                    if FLIP_ANGLES:
                                        p.rot = [p.rot[0], -p.rot[1], -p.rot[2]]
                if desc_returns_value(desc):
                    stack.append(ret)
            elif op[1:6] == "store" and op[0] in "aifdl":
                n = int(op.split("_")[1]) if "_" in op else int(ins.arg.split()[0])
                local[n] = stack.pop() if stack else None
            elif op.startswith("if") or op == "goto":
                # unexpected control flow; ignore
                pass
        except IndexError:
            stack.clear()
    parts = {k: [p for p in v if isinstance(p, Part)] for k, v in fields.items()}
    parts = {k: v for k, v in parts.items() if v}
    return parts, (ints.get("textureX", 64) or 64, ints.get("textureY", 64) or 64)
