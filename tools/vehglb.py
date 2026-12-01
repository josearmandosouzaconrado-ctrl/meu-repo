import sys, json, numpy as np
sys.path.insert(0, sys.argv[4])
from glbw import write_glb
objp, idxp, texdir, _, outp, sel = sys.argv[1:7]
SCALE = 25.5
sel = None if sel == 'all' else set(sel.split(','))
V, VT = [], []; groups = {}; cur = None
for line in open(objp):
    if line.startswith('v '): V.append(line.split()[1:4])
    elif line.startswith('vt '): VT.append(line.split()[1:3])
    elif line.startswith('usemtl '): cur = line.split()[1]; groups.setdefault(cur, [])
    elif line.startswith('f '):
        idx = [p.split('/') for p in line.split()[1:]]
        for k in range(1, len(idx) - 1): groups[cur].append((idx[0], idx[k], idx[k + 1]))
V = np.array(V, float); VT = np.array(VT, float)
tv = {g: np.array([[int(c[0]) - 1 for c in f] for f in fs]) for g, fs in groups.items()}
tt = {g: np.array([[int(c[1]) - 1 for c in f] for f in fs]) for g, fs in groups.items()}
index = json.load(open(idxp))
meshes, mats, matid, nodes = [], [], {}, {}
gl_c = V[tv['st_gls']].mean(1)
def mat(name, glass=False):
    if name in matid: return matid[name]
    matid[name] = len(mats)
    if glass: mats.append({'name': 'glass', 'img': None, 'color': [0.05, 0.07, 0.09, 0.35], 'metal': 0.1, 'rough': 0.05, 'blend': True, 'double': True})
    else:
        import os
        f = f'{texdir}/{name}.jpg'
        mats.append({'name': name, 'img': open(f, 'rb').read() if os.path.exists(f) else None, 'color': [1,1,1,1] if os.path.exists(f) else [0.55,0.56,0.58,1], 'rough': 0.6, 'double': True})
    return matid[name]
for o in index:
    if sel and o['name'] not in sel: continue
    mn, mx = np.array(o['min']), np.array(o['max'])
    ctr = np.array([(mn[0] + mx[0]) / 2, mn[1], (mn[2] + mx[2]) / 2])
    parts = [(g, tv[g], tt[g], False) for g in o['groups']]
    m = ((gl_c >= mn - 0.002) & (gl_c <= mx + 0.002)).all(1)
    if m.any(): parts.append(('st_gls', tv['st_gls'][m], tt['st_gls'][m], True))
    ids = []
    for g, fv, ft, isg in parts:
        pos = (V[fv.reshape(-1)] - ctr) * SCALE
        pos = np.c_[pos[:, 2], pos[:, 1], -pos[:, 0]]  # frente (-x) -> +z
        uv = VT[ft.reshape(-1)].copy(); uv[:, 1] = 1 - uv[:, 1]
        # normais planas
        p3 = pos.reshape(-1, 3, 3); n = np.cross(p3[:, 1] - p3[:, 0], p3[:, 2] - p3[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
        nrm = np.repeat(n, 3, axis=0)
        ids.append(len(meshes))
        meshes.append({'name': o['name'] + ('_glass' if isg else '_' + g), 'pos': pos, 'uv': uv, 'nrm': nrm, 'idx': np.arange(len(pos)), 'mat': mat(g, isg)})
    nodes[o['name']] = ids
write_glb(outp, meshes, mats, nodes)
print('vehicles', len(nodes), 'meshes', len(meshes))
