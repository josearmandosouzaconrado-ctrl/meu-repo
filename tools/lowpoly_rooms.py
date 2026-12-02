import numpy as np, json
exec(open('split.py').read().split("# candidatos")[0])
H=json.load(open('houses.json')); meta=json.load(open('houses_meta.json')); SC=13.0
def largest_rect(g):
    h,w=g.shape; best=(0,0,0,0,0); hist=np.zeros(w,int)
    for r in range(h):
        hist=np.where(g[r],hist+1,0); st=[]
        for c in range(w+1):
            cur=hist[c] if c<w else 0; start=c
            while st and st[-1][1]>=cur:
                s,hh=st.pop(); area=hh*(c-s)
                if area>best[0]: best=(area,r-hh+1,s,r,c-1)
                start=s
            st.append((start,cur))
    return best
for h,m in zip(H,meta):
    t=np.array(h['tris']); tri=I[t]; Q=P[tri]; mn=np.array(h['min']); mx=np.array(h['max']); c=(mn+mx)/2
    RES=0.02; nx=int((mx[0]-mn[0])/RES)+2; nz=int((mx[2]-mn[2])/RES)+2; g=np.zeros((nz,nx),bool)
    # paredes/telhado: só triângulos acima de 0.09 (corpo da casa), pegada pela projeção
    for q in Q:
        if q[:,1].max()<0.09: continue
        xs=((q[:,0]-mn[0])/RES).astype(int); zs=((q[:,2]-mn[2])/RES).astype(int)
        g[zs.min():zs.max()+1, xs.min():xs.max()+1]=True
    a,r0,c0,r1,c1=largest_rect(g)
    x0=mn[0]+c0*RES; x1=mn[0]+(c1+1)*RES; z0=mn[2]+r0*RES; z1=mn[2]+(r1+1)*RES
    rr=[(x0-c[0])*SC,(z0-c[2])*SC,(x1-c[0])*SC,(z1-c[2])*SC]
    if m.get('rot'): rr=[rr[1],-rr[2],rr[3],-rr[0]]   # (x,z) -> (z,-x)
    m['room']=rr
    # altura do beiral (onde começa o telhado): menor y de triângulos inclinados
    m['wallH']=float(min(3.0, m['h']*0.62))
json.dump(meta,open('/home/user/meu-repo/assets/houses_meta.json','w'),indent=0)
rs=[(r[2]-r[0])*(r[3]-r[1]) for r in [m['room'] for m in meta]]; print('room area m2', np.percentile(rs,[0,50,100]).round(1))
