import sys, re, json, numpy as np
obj = sys.argv[1]
V, VT, VN = [], [], []
groups = {}; cur = None
for line in open(obj):
    if line.startswith('v '): V.append(line.split()[1:4])
    elif line.startswith('vt '): VT.append(line.split()[1:3])
    elif line.startswith('vn '): VN.append(line.split()[1:4])
    elif line.startswith('usemtl '): cur = line.split()[1]; groups.setdefault(cur, [])
    elif line.startswith('f '):
        idx = [p.split('/') for p in line.split()[1:]]
        for k in range(1, len(idx) - 1): groups[cur].append((idx[0], idx[k], idx[k+1]))
V = np.array(V, float); VT = np.array(VT, float) if VT else None; VN = np.array(VN, float) if VN else None
print('v', len(V), 'vt', 0 if VT is None else len(VT), 'vn', 0 if VN is None else len(VN))
tri = {}
for g, fs in groups.items():
    a = np.array([[int(c[0]) - 1 for c in f] for f in fs]); tri[g] = a
veh = {}
for g in groups:
    if g == 'st_gls': continue
    base = re.sub(r'_\d$', '', g) if re.match(r'st_\d+_\d$', g) else g
    veh.setdefault(base, []).append(g)
out = []
for b, gs in sorted(veh.items(), key=lambda kv: int(re.findall(r'\d+', kv[0])[0]) if re.findall(r'\d+', kv[0]) else 999):
    pts = np.concatenate([V[tri[g].reshape(-1)] for g in gs]); mn, mx = pts.min(0), pts.max(0)
    out.append({'name': b, 'groups': gs, 'min': mn.round(4).tolist(), 'max': mx.round(4).tolist(), 'size': (mx - mn).round(4).tolist(), 'tris': int(sum(len(tri[g]) for g in gs))})
gl = tri['st_gls']; c = V[gl].mean(1)
for o in out:
    mn, mx = np.array(o['min']) - 0.002, np.array(o['max']) + 0.002
    o['glass'] = int(((c >= mn) & (c <= mx)).all(1).sum())
for o in out: print(o['name'], o['groups'], 'size', o['size'], 'tris', o['tris'], 'glass', o['glass'])
json.dump(out, open(sys.argv[2], 'w'))
