# Gera as árvores e o arbusto do jogo no Blender (bpy) e exporta assets/trees.glb.
# Uso: python3.11 -c "import bpy" disponível (pip install bpy) →  python tools/blender_trees.py
#  - galhos: tubos afunilados com ramificação recursiva (bmesh), casca com modificador Displace (textura de ruído do Blender)
#  - folhas: cartões com textura de cacho de folhas (alpha), agrupados nas pontas dos galhos
#  - texturas (casca e folhas) desenhadas com Pillow e embutidas no glTF
import bpy, bmesh, math, random, os, sys, io
from mathutils import Vector, Matrix, Quaternion, noise
from PIL import Image, ImageDraw, ImageFilter

OUT = sys.argv[-1] if sys.argv[-1].endswith('.glb') else os.path.join(os.path.dirname(__file__), '..', 'assets', 'trees.glb')
TMP = os.environ.get('TMPDIR_TREES', '/tmp')

# ---------------- texturas ----------------
def leaf_texture(path, seed, base, n=260):
    R = random.Random(seed); S = 512
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
    # galhinhos
    for _ in range(6):
        a = R.uniform(0, math.tau); x0, y0 = S / 2, S / 2
        d.line([(x0, y0), (x0 + math.cos(a) * S * 0.36, y0 + math.sin(a) * S * 0.36)], fill=(70, 52, 34, 255), width=2)
    for i in range(n):
        r = R.random() ** 0.7 * S * 0.43; a = R.uniform(0, math.tau)
        cx, cy = S / 2 + math.cos(a) * r, S / 2 + math.sin(a) * r
        L = R.uniform(26, 44); W = L * R.uniform(0.38, 0.52); ang = a + R.uniform(-0.9, 0.9)
        k = R.uniform(0.72, 1.18); edge = 1 - r / (S * 0.5)
        col = tuple(int(min(255, c * k * (0.85 + 0.25 * edge))) for c in base)
        pts = []
        for t in range(13):
            u = t / 12; x = (u - 0.5) * L; y = math.sin(u * math.pi) ** 0.8 * W / 2
            pts.append((x, y))
        pts += [(x, -y) for (x, y) in reversed(pts[1:-1])]
        ca, sa = math.cos(ang), math.sin(ang)
        poly = [(cx + x * ca - y * sa, cy + x * sa + y * ca) for x, y in pts]
        d.polygon(poly, fill=col + (255,))
        hl = tuple(min(255, int(c * 1.25)) for c in col)
        d.line([(cx - L / 2 * ca, cy - L / 2 * sa), (cx + L / 2 * ca, cy + L / 2 * sa)], fill=hl + (255,), width=1)   # nervura
    img = img.filter(ImageFilter.SMOOTH)
    img.save(path)

def bark_texture(path, seed):
    R = random.Random(seed); W, H = 256, 512
    img = Image.new('RGB', (W, H), (96, 78, 60)); d = ImageDraw.Draw(img)
    for _ in range(900):
        x = R.uniform(0, W); y = R.uniform(0, H); l = R.uniform(10, 60); w = R.choice([1, 1, 2, 3])
        c = R.randint(45, 125); d.line([(x, y), (x + R.uniform(-3, 3), y + l)], fill=(c, int(c * 0.82), int(c * 0.64)), width=w)
    img = img.filter(ImageFilter.GaussianBlur(0.6)); img.save(path)

# ---------------- cena ----------------
bpy.ops.wm.read_factory_settings(use_empty=True)

def make_mat(name, img_path, alpha=False):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; bsdf = nt.nodes.get('Principled BSDF')
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = bpy.data.images.load(img_path); tex.image.pack()
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.85 if not alpha else 0.7
    if alpha:
        nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
        try: m.blend_method = 'CLIP'
        except Exception: pass
        m.use_backface_culling = False
    return m

def tube(bm, uv, pts, radii, sides=7, v0=0.0):
    """Tubo afunilado ao longo de uma polilinha (anéis orientados pelo eixo local)."""
    rings = []; vacc = v0; prev_n = None
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        n = prev_n if prev_n is not None else (Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 1, 0)))
        n = (n - t * n.dot(t)).normalized(); b = t.cross(n); prev_n = n
        if i: vacc += (p - pts[i - 1]).length / 1.4
        ring = []
        for s in range(sides + 1):
            a = s / sides * math.tau
            v = bm.verts.new(p + (n * math.cos(a) + b * math.sin(a)) * radii[i])
            ring.append((v, s / sides, vacc))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for s in range(sides):
            a, b_, c, d = rings[i][s], rings[i][s + 1], rings[i + 1][s + 1], rings[i + 1][s]
            f = bm.faces.new((a[0], b_[0], c[0], d[0]))
            for loop, src in zip(f.loops, (a, b_, c, d)): loop[uv].uv = (src[1] * 2, src[2])
    return vacc

def grow(R, spec):
    """Gera a lista de galhos [(pontos, raios, nível)] e as pontas (para os cachos de folhas)."""
    branches, tips = [], []
    def branch(p0, d, length, r0, level):
        segs = max(2, int(length / 0.55)); pts = [p0.copy()]; radii = [r0]
        dir_ = d.normalized(); p = p0.copy()
        for i in range(1, segs + 1):
            # leve curvatura e tendência para cima (fototropismo) / para fora
            dir_ = (dir_ + Vector((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-0.3, 1))) * spec['wiggle'] + Vector((0, 0, spec['up']))).normalized()
            p = p + dir_ * (length / segs); pts.append(p.copy())
            radii.append(r0 * (1 - 0.72 * i / segs))
        branches.append((pts, radii, level))
        if level >= spec['levels']:
            tips.append((p, dir_)); return
        kids = R.randint(*spec['kids'][level])
        for k in range(kids):
            at = R.uniform(0.55, 1.0) if level else 1.0
            idx = min(len(pts) - 1, max(1, int(at * (len(pts) - 1))))
            base = pts[idx]; rr = radii[idx] * 0.78
            spread = math.radians(R.uniform(*spec['angle'][level]))
            az = (k / kids) * math.tau + R.uniform(-0.5, 0.5)
            q = Quaternion(Vector((math.cos(az), math.sin(az), 0)), spread)
            nd = (q @ dir_) if level else (q @ Vector((0, 0, 1)))
            branch(base, nd, length * spec['decay'][level] * R.uniform(0.8, 1.15), rr, level + 1)
        if level >= 1: tips.append((p, dir_))
    branch(Vector((0, 0, 0)), Vector((R.uniform(-0.08, 0.08), R.uniform(-0.08, 0.08), 1)), spec['trunk'], spec['r0'], 0)
    return branches, tips

def build_tree(name, seed, spec, leaf_mat, bark_mat):
    R = random.Random(seed)
    branches, tips = grow(R, spec)
    # ---- madeira ----
    me = bpy.data.meshes.new(name + '_trunk'); bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap')
    for pts, radii, level in branches:
        if radii[0] < 0.018: continue
        tube(bm, uv, pts, radii, sides=8 if level == 0 else 6 if level == 1 else 4)
    # raízes / base alargada
    bm.to_mesh(me); bm.free()
    wood = bpy.data.objects.new(name + '_trunk', me); bpy.context.collection.objects.link(wood)
    wood.data.materials.append(bark_mat)
    # casca irregular: Displace com textura de ruído do Blender
    tx = bpy.data.textures.new(name + '_bump', 'CLOUDS'); tx.noise_scale = 0.35
    md = wood.modifiers.new('casca', 'DISPLACE'); md.texture = tx; md.strength = 0.035; md.mid_level = 0.5
    # ---- folhas: cartões nas pontas, normal virada para fora da copa ----
    centre = Vector((0, 0, 0)); n = 0
    for p, _ in tips: centre += p; n += 1
    centre /= max(1, n); centre.z -= spec['trunk'] * 0.15
    lm = bpy.data.meshes.new(name + '_leaves'); bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap')
    for p, d in tips:
        for c in range(spec['cards']):
            sz = R.uniform(*spec['card'])
            pos = p + Vector((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-0.6, 0.8))) * sz * 0.45
            out = (pos - centre).normalized()
            nrm = (out + Vector((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-0.5, 1))) * 0.7).normalized()
            t1 = nrm.cross(Vector((0, 0, 1)) if abs(nrm.z) < 0.95 else Vector((1, 0, 0))).normalized(); t2 = nrm.cross(t1)
            rot = R.uniform(0, math.tau); a1 = t1 * math.cos(rot) + t2 * math.sin(rot); a2 = nrm.cross(a1)
            vs = [bm.verts.new(pos + (a1 * x + a2 * y) * sz / 2) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            f = bm.faces.new(vs)
            for loop, (u, v) in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): loop[uv].uv = (u, v)
    bm.to_mesh(lm); bm.free()
    leaves = bpy.data.objects.new(name + '_leaves', lm); bpy.context.collection.objects.link(leaves)
    leaves.data.materials.append(leaf_mat)
    return wood, leaves

def build_bush(name, seed, leaf_mat):
    R = random.Random(seed)
    lm = bpy.data.meshes.new(name + '_leaves'); bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap')
    for i in range(34):
        a = R.uniform(0, math.tau); e = R.uniform(0.05, 1.2)
        out = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
        pos = Vector((out.x * 0.75, out.y * 0.75, 0.45 + out.z * 0.5)); sz = R.uniform(0.7, 1.0)
        nrm = (out + Vector((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-1, 1))) * 0.6).normalized()
        t1 = nrm.cross(Vector((0, 0, 1)) if abs(nrm.z) < 0.95 else Vector((1, 0, 0))).normalized(); t2 = nrm.cross(t1)
        vs = [bm.verts.new(pos + (t1 * x + t2 * y) * sz / 2) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        f = bm.faces.new(vs)
        for loop, (u, v) in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): loop[uv].uv = (u, v)
    bm.to_mesh(lm); bm.free()
    o = bpy.data.objects.new(name + '_leaves', lm); bpy.context.collection.objects.link(o); o.data.materials.append(leaf_mat)
    return o

leafA, leafB, barkP = os.path.join(TMP, 'leafA.png'), os.path.join(TMP, 'leafB.png'), os.path.join(TMP, 'bark.png')
leaf_texture(leafA, 1, (58, 112, 46)); leaf_texture(leafB, 2, (84, 128, 52), n=280); bark_texture(barkP, 3)
LA, LB, BK = make_mat('folhas', leafA, True), make_mat('folhas_claras', leafB, True), make_mat('casca', barkP)

SPECS = [
    # carvalho de copa larga (live oak): tronco curto, galhos abertos
    dict(trunk=2.4, r0=0.26, levels=3, kids=[(4, 5), (2, 3), (2, 3)], angle=[(40, 58), (25, 45), (25, 50)], decay=[1.25, 0.62, 0.55], wiggle=0.22, up=0.12, cards=3, card=(1.2, 1.7)),
    # mogno: tronco alto, copa arredondada
    dict(trunk=3.4, r0=0.22, levels=3, kids=[(3, 4), (2, 3), (2, 3)], angle=[(22, 36), (25, 42), (25, 50)], decay=[0.95, 0.6, 0.55], wiggle=0.18, up=0.2, cards=3, card=(1.1, 1.55)),
    # árvore ornamental pequena
    dict(trunk=1.7, r0=0.14, levels=2, kids=[(3, 4), (3, 4)], angle=[(30, 50), (30, 55)], decay=[1.0, 0.6], wiggle=0.25, up=0.15, cards=4, card=(0.85, 1.2)),
]
for i, sp in enumerate(SPECS):
    w, l = build_tree('tree%d' % i, 100 + i * 7, sp, LA if i != 2 else LB, BK)
    w.location.x = l.location.x = i * 12
b = build_bush('bush0', 77, LA); b.location.x = 40

# aplica os modificadores na exportação; um objeto por peça (o jogo instancia cada um)
for o in bpy.context.scene.objects:
    t = sum(len(p.vertices) - 2 for p in o.data.polygons); print(o.name, 'tris', t)
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_apply=True, export_yup=True, export_normals=True,
                          export_materials='EXPORT', export_image_format='AUTO')
print('ok', OUT, os.path.getsize(OUT))
