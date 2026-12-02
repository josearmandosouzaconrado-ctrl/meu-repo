import json,base64,numpy as np,sys
j=json.load(open('source/city_merged.gltf'))
bufs=[base64.b64decode(b['uri'].split(',',1)[1]) for b in j['buffers']]
def acc(i):
    a=j['accessors'][i]; bv=j['bufferViews'][a['bufferView']]
    dt={5126:np.float32,5125:np.uint32,5123:np.uint16}[a['componentType']]; n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
    arr=np.frombuffer(bufs[bv['buffer']],dt,a['count']*n,bv.get('byteOffset',0)+a.get('byteOffset',0))
    return arr.reshape(-1,n) if n>1 else arr
p=j['meshes'][0]['primitives'][0]
P=acc(p['attributes']['POSITION']).astype(float); NR=acc(p['attributes']['NORMAL']).astype(float); UV=acc(p['attributes']['TEXCOORD_0']).astype(float); I=acc(p['indices']).reshape(-1,3)
comp=np.load('comp.npy'); labs=np.unique(comp)
info={}
for l in labs:
    t=I[comp==l]; Q=P[t.reshape(-1)]; info[l]=(Q.min(0),Q.max(0),t)
# candidatos: acima do chão
cand=[l for l in labs if info[l][1][1]>0.03 and info[l][0][1]>-0.02 and (info[l][1][0]-info[l][0][0])<3 and (info[l][1][2]-info[l][0][2])<3]
# agrupa por sobreposição em XZ (com folga)
par={l:l for l in cand}
def f(a):
    while par[a]!=a: par[a]=par[par[a]]; a=par[a]
    return a
g=0.01
for a_i,a in enumerate(cand):
    amn,amx,_=info[a]
    for b in cand[a_i+1:]:
        bmn,bmx,_=info[b]
        if amn[0]<bmx[0]+g and bmn[0]<amx[0]+g and amn[2]<bmx[2]+g and bmn[2]<amx[2]+g: par[f(b)]=f(a)
groups={}
for l in cand: groups.setdefault(f(l),[]).append(l)
houses=[]
for k,ls in groups.items():
    mn=np.min([info[l][0] for l in ls],0); mx=np.max([info[l][1] for l in ls],0)
    sz=mx-mn
    if sz[1]>0.15 and max(sz[0],sz[2])<2.6 and min(sz[0],sz[2])>0.25: houses.append((ls,mn,mx))
print('groups',len(groups),'houses',len(houses))
szs=np.array([h[2]-h[1] for h in houses]); print('footprint x',np.percentile(szs[:,0],[5,50,95]).round(2),'z',np.percentile(szs[:,2],[5,50,95]).round(2),'h',np.percentile(szs[:,1],[5,50,95]).round(2))
json.dump([{'comps':[int(x) for x in h[0]],'min':h[1].tolist(),'max':h[2].tolist()} for h in houses],open('houses.json','w'))
