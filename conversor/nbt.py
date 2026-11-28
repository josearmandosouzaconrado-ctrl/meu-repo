"""Minimal NBT reader/writer (Java big-endian gzip and Bedrock little-endian)."""
import gzip, io, struct

END, BYTE, SHORT, INT, LONG, FLOAT, DOUBLE, BYTE_ARRAY, STRING, LIST, COMPOUND, INT_ARRAY, LONG_ARRAY = range(13)


class Tag:
    __slots__ = ("t", "v", "lt")

    def __init__(self, t, v, lt=None):
        self.t, self.v, self.lt = t, v, lt  # lt = element type for lists

    def __repr__(self):
        return f"Tag({self.t},{self.v!r})"


def _reader(data, le):
    e = "<" if le else ">"
    buf = io.BytesIO(data)

    def rd(fmt):
        s = struct.calcsize(e + fmt)
        return struct.unpack(e + fmt, buf.read(s))[0]

    def rstr():
        n = rd("H")
        return buf.read(n).decode("utf-8", "replace")

    def payload(t):
        if t == BYTE: return rd("b")
        if t == SHORT: return rd("h")
        if t == INT: return rd("i")
        if t == LONG: return rd("q")
        if t == FLOAT: return rd("f")
        if t == DOUBLE: return rd("d")
        if t == BYTE_ARRAY: return buf.read(rd("i"))
        if t == STRING: return rstr()
        if t == LIST:
            et = rd("b"); n = rd("i")
            return [payload(et) for _ in range(n)]
        if t == COMPOUND:
            out = {}
            while True:
                ct = rd("b")
                if ct == END: return out
                name = rstr()
                out[name] = payload(ct)
        if t == INT_ARRAY:
            return [rd("i") for _ in range(rd("i"))]
        if t == LONG_ARRAY:
            return [rd("q") for _ in range(rd("i"))]
        raise ValueError(t)

    t = rd("b"); rstr()
    return payload(t)


def read_java(path):
    raw = open(path, "rb").read()
    try:
        raw = gzip.decompress(raw)
    except OSError:
        pass
    return _reader(raw, le=False)


def write_le(root: Tag) -> bytes:
    out = io.BytesIO()

    def w(fmt, v):
        out.write(struct.pack("<" + fmt, v))

    def wstr(s):
        b = s.encode("utf-8"); w("H", len(b)); out.write(b)

    def payload(tag):
        t, v = tag.t, tag.v
        if t == BYTE: w("b", v)
        elif t == SHORT: w("h", v)
        elif t == INT: w("i", v)
        elif t == LONG: w("q", v)
        elif t == FLOAT: w("f", v)
        elif t == DOUBLE: w("d", v)
        elif t == STRING: wstr(v)
        elif t == LIST:
            w("b", tag.lt if v or tag.lt is not None else END)
            w("i", len(v))
            for it in v:
                payload(it)
        elif t == COMPOUND:
            for k, it in v.items():
                w("b", it.t); wstr(k); payload(it)
            w("b", END)
        else:
            raise ValueError(t)

    w("b", root.t); wstr(""); payload(root)
    return out.getvalue()


# helpers
def C(d): return Tag(COMPOUND, d)
def I(v): return Tag(INT, int(v))
def B(v): return Tag(BYTE, int(v))
def S(v): return Tag(STRING, str(v))
def F(v): return Tag(FLOAT, float(v))
def L(items, et): return Tag(LIST, items, et)
