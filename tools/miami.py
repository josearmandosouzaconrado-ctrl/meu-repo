import sys, io, numpy as np
sys.path.insert(0, sys.argv[3])
from glbw import write_glb
from pxr import Usd, UsdGeom, UsdShade
from PIL import Image
st = Usd.Stage.Open(sys.argv[1]); texdir = sys.argv[2]
meshes, mats, matidx = [], [], {}
for p in st.Traverse():
    if not p.IsA(UsdGeom.Mesh): continue
    m = UsdGeom.Mesh(p)
    xf = np.array(UsdGeom.Xformable(p).ComputeLocalToWorldTransform(Usd.TimeCode.Default()), dtype=np.float64)
    pts = np.array(m.GetPointsAttr().Get(), dtype=np.float64)
    pts = np.c_[pts, np.ones(len(pts))] @ xf
    fvi = np.array(m.GetFaceVertexIndicesAttr().Get(), dtype=np.int64)
    pv = UsdGeom.PrimvarsAPI(p).GetPrimvar('st0')
    uv = np.array(pv.Get(), dtype=np.float32); interp = pv.GetInterpolation(); uvi = pv.GetIndices()
    if interp == 'faceVarying':
        if uvi: uv = uv[np.array(uvi)]
        pos = pts[fvi, :3]; uvs = uv; idx = np.arange(len(fvi))
    else:
        pos = pts[:, :3]; uvs = uv; idx = fvi
    uvs = uvs.copy(); uvs[:, 1] = 1 - uvs[:, 1]
    tri = idx.reshape(-1, 3); P = pos[tri]
    e = np.stack([np.linalg.norm(P[:, 0] - P[:, 1], axis=1), np.linalg.norm(P[:, 1] - P[:, 2], axis=1), np.linalg.norm(P[:, 2] - P[:, 0], axis=1)], 1).max(1)
    keep = e < float(sys.argv[5])
    area2 = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1)
    width = area2 / (e + 1e-9)
    sliver = (e > float(sys.argv[6] if len(sys.argv) > 6 else 12)) & (width < 1.2)
    print('  slivers', int(sliver.sum()))
    keep &= ~sliver
    C = P.mean(1)
    LIM = float(sys.argv[7]) if len(sys.argv) > 7 else 1e9
    keep &= (np.abs(C[:, 0]) < LIM) & (np.abs(C[:, 2]) < LIM)                       # bordas do scan (emendas dos tiles)
    keep &= ~((C[:, 0] > -20) & (C[:, 0] < 40) & (C[:, 2] > 70) & (C[:, 2] < 125) & (C[:, 1] > 140))  # placa solta no topo da torre
    keep &= ~((C[:, 0] > -25) & (C[:, 0] < 45) & (C[:, 2] > 68) & (C[:, 2] < 126) & (C[:, 1] > 3))   # torre deformada (substituída por torre procedural)
    keep &= ~((C[:, 0] > 84) & (C[:, 0] < 123) & (C[:, 2] > -35) & (C[:, 2] < 1) & (C[:, 1] > 8))   # torre escaneada sem as laterais (parecia um esqueleto)
    print(p.GetName(), 'tris', len(tri), 'removed', int((~keep).sum()), 'edge p99', np.percentile(e, 99).round(2))
    tri = tri[keep]
    if len(tri) == 0: continue
    # componentes conectadas (vértices soldados por posição): remove pedaços soltos flutuando
    key = np.round(pos / 0.05).astype(np.int64)
    _, vid = np.unique(key, axis=0, return_inverse=True); vid = vid.reshape(-1)
    parent = np.arange(vid.max() + 1)
    def find(a):
        while parent[a] != a: parent[a] = parent[parent[a]]; a = parent[a]
        return a
    for t in tri:
        a, b, c = find(vid[t[0]]), find(vid[t[1]]), find(vid[t[2]])
        parent[b] = a; parent[find(c)] = a
    comp = np.array([find(vid[t[0]]) for t in tri])
    labels, counts = np.unique(comp, return_counts=True)
    bad = set()
    for l, nn in zip(labels, counts):
        if nn > 1200: continue
        Q = pos[tri[comp == l].reshape(-1)]; mn, mx = Q.min(0), Q.max(0); d = mx - mn
        thin_pole = min(d[0], d[2]) < 4.5 and d[1] > 8 and mn[1] > 3
        floating = mn[1] > 45 and d[1] < 6
        if thin_pole or floating: bad.add(l)
    keep2 = np.array([c not in bad for c in comp], dtype=bool)
    print('  floating comps removed', len(bad), 'tris', int((~keep2).sum()))
    idx = tri[keep2].reshape(-1)
    name = p.GetPath().pathString.split('/')[-3]
    mname = name if name.startswith('miami') else 'm'
    if mname not in matidx:
        img = Image.open(f"{texdir}/{mname}_baseColor.jpg").convert('RGB').resize((1536, 1536), Image.LANCZOS)
        b = io.BytesIO(); img.save(b, 'JPEG', quality=82); matidx[mname] = len(mats)
        mats.append({"name": mname, "img": b.getvalue(), "rough": 0.95})
    meshes.append({"name": p.GetName(), "pos": pos, "uv": uvs, "idx": idx, "mat": matidx[mname]})
allp = np.concatenate([m["pos"] for m in meshes]); print('bounds', allp.min(0), allp.max(0), 'tris', sum(len(m['idx']) for m in meshes)//3)
write_glb(sys.argv[4], meshes, mats)
