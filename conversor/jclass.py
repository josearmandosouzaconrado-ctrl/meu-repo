"""Parse `javap -p -c -constants` output into classes / methods / instructions."""
import re

CLASS_RE = re.compile(r'^(?:(?:public|private|protected|final|abstract|static|synchronized)\s+)*(?:class|interface|enum)\s+(\S+)(.*)\{$')
METHOD_RE = re.compile(r'^  (?!\s)(.*\)|static \{\})(?:\s+throws\s+.*)?;$')
FIELD_RE = re.compile(r'^  (?!\s)(?:[\w.$<>\[\], ]+\s)?([\w$]+);$')
INS_RE = re.compile(r'^\s+(\d+): (\w+)\s*(.*?)\s*(?://\s*(.*))?$')


class Ins:
    __slots__ = ("off", "op", "arg", "cmt")

    def __init__(self, off, op, arg, cmt):
        self.off, self.op, self.arg, self.cmt = off, op, arg, cmt or ""

    def __repr__(self):
        return f"{self.off}:{self.op} {self.arg} //{self.cmt}"

    # helpers -------------------------------------------------------------
    def const(self):
        """Return numeric/string constant pushed by this instruction or None."""
        op = self.op
        if op.startswith("iconst_"):
            return -1 if op == "iconst_m1" else int(op[7:])
        if op.startswith("fconst_"):
            return float(op[7:])
        if op.startswith("dconst_"):
            return float(op[7:])
        if op.startswith("lconst_"):
            return int(op[7:])
        if op in ("bipush", "sipush"):
            return int(self.arg)
        if op in ("ldc", "ldc_w", "ldc2_w"):
            c = self.cmt
            m = re.match(r'(int|long) (-?\d+)', c)
            if m:
                return int(m.group(2))
            m = re.match(r'(float|double) (\S+)', c)
            if m:
                v = m.group(2).rstrip("fdFD")
                try:
                    return float(v)
                except ValueError:
                    return float("nan")
            m = re.match(r'String ?(.*)$', c)
            if m:
                return Str(m.group(1))
            m = re.match(r'class (\S+)', c)
            if m:
                return ClassRef(m.group(1))
        return None

    def member(self):
        """For invoke*/get/put: (kind, owner, name, desc)."""
        m = re.match(r'(Method|Field|InterfaceMethod)\s+(?:(\S+?)\.)?("?[\w$<>]+"?):(\S+)', self.cmt)
        if not m:
            return None
        return m.group(1), m.group(2), m.group(3).strip('"'), m.group(4)


class Str(str):
    pass


class ClassRef(str):
    pass


class Method:
    def __init__(self, sig):
        self.sig = sig
        m = re.search(r'([\w$<>]+)\((.*)\)', sig)
        self.name = m.group(1) if m else ("<clinit>" if sig.startswith("static {") else sig)
        self.params = m.group(2) if m else ""
        self.code = []


class JClass:
    def __init__(self, name, sup, impl):
        self.name = name
        self.sup = sup or ""
        self.impl = impl or ""
        self.methods = []
        self.fields = []

    def method(self, name):
        for m in self.methods:
            if m.name == name:
                return m
        return None

    def methods_named(self, name):
        return [m for m in self.methods if m.name == name]

    def all_code(self):
        for m in self.methods:
            yield from m.code


def parse(path):
    classes = {}
    cur = None
    meth = None
    for line in open(path, encoding="utf-8", errors="replace"):
        line = line.rstrip("\n")
        m = CLASS_RE.match(line)
        if m:
            rest = m.group(2)
            ext = re.search(r'extends\s+([\w.$]+)', rest)
            imp = re.search(r'implements\s+(.*)', rest)
            cur = JClass(m.group(1), ext.group(1) if ext else "", imp.group(1) if imp else "")
            classes[cur.name] = cur
            meth = None
            continue
        if cur is None:
            continue
        if line == "}":
            cur = None
            continue
        mm = METHOD_RE.match(line)
        if mm:
            meth = Method(mm.group(1))
            cur.methods.append(meth)
            continue
        if line.startswith("  ") and not line.startswith("   ") and line.endswith(";"):
            fm = FIELD_RE.match(line)
            if fm:
                cur.fields.append(fm.group(1))
            meth = None
            continue
        im = INS_RE.match(line)
        if im and meth is not None:
            meth.code.append(Ins(int(im.group(1)), im.group(2), im.group(3), im.group(4)))
    return classes


def desc_arg_count(desc):
    """Number of arguments in a JVM method descriptor."""
    inner = desc[desc.index("(") + 1:desc.index(")")]
    n = 0
    i = 0
    while i < len(inner):
        c = inner[i]
        if c == "[":
            i += 1
            continue
        if c == "L":
            i = inner.index(";", i)
        n += 1
        i += 1
    return n


def desc_returns_value(desc):
    return not desc.endswith(")V")
