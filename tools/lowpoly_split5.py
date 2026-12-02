import numpy as np, json, colorsys
from scipy import ndimage
exec(open('split.py').read().split("# candidatos")[0])
C=P[I].mean(1); TY=P[I][:,:,1]
# triângulos "de casa": acima da base do lote, e componente não é chão/cerca
keepc=set()
for l in labs:
    mn,mx,t=info[l]; sz=mx-mn
    if mx[1]<0.07: continue
    if min(sz[0],sz[2])<0.015 and mx[1]<0.17: continue   # cercas
    if max(sz[0],sz[2])>2.6: continue
    keepc.add(l)
from PIL import Image
ATL=np.asarray(Image.open('textures/city_atlas.png_0.png').convert('RGB')).astype(float)
TU=UV[I].mean(1); uu=TU[:,0]; vv=-TU[:,1]
tile=np.clip((uu*4).astype(int),0,3)+4*np.clip((vv*2).astype(int),0,1)
px=ATL[np.clip((vv*ATL.shape[0]).astype(int),0,ATL.shape[0]-1), np.clip((uu*ATL.shape[1]).astype(int),0,ATL.shape[1]-1)]
green=(px[:,1]>px[:,0]*1.08)&(px[:,1]>px[:,2]*1.15)
ground_tile=np.isin(tile,[2,3,4]) | green
print('chão/grama', ground_tile.sum(), 'verde', green.sum())
hm=np.array([c in keepc for c in comp]) & (TY.max(1)>0.06) & ~ground_tile
RES=0.02; x0,z0=-8.2,-8.2; W=int(17.2/RES)
grid=np.zeros((W,W),bool)
for t in np.nonzero(hm)[0]:
    q=P[I[t]]; xs=((q[:,0]-x0)/RES).astype(int); zs=((q[:,2]-z0)/RES).astype(int)
    grid[zs.min():zs.max()+1, xs.min():xs.max()+1]=True
grid=ndimage.binary_opening(grid, iterations=2)
lab,n=ndimage.label(grid)
print('regiões', n)
sizes=ndimage.sum(grid,lab,range(1,n+1))*RES*RES
print('áreas', np.percentile(sizes,[0,25,50,75,100]).round(3))
# atribui triângulos a regiões pelo centróide
tx=((C[:,0]-x0)/RES).astype(int).clip(0,W-1); tz=((C[:,2]-z0)/RES).astype(int).clip(0,W-1)
treg=lab[tz,tx]*hm
H=[]
for r in range(1,n+1):
    ts=np.nonzero(treg==r)[0]
    if len(ts)<10: continue
    Q=P[I[ts]].reshape(-1,3); mn,mx=Q.min(0),Q.max(0)
    if mx[1]<0.18: continue
    q=P[I[ts]]; nrm=np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0]); ar=np.linalg.norm(nrm,axis=1); ny=np.abs(nrm[:,1])/(ar+1e-12)
    wall=(ar[ny<0.3]).sum()/2
    if wall<0.08: continue
    H.append({'tris':ts.tolist(),'min':mn.tolist(),'max':mx.tolist()})
sz=np.array([np.array(h['max'])-np.array(h['min']) for h in H])
print('casas',len(H),'x',np.percentile(sz[:,0],[0,50,90,100]).round(2),'z',np.percentile(sz[:,2],[0,50,90,100]).round(2),'h',np.percentile(sz[:,1],[0,50,100]).round(2))
json.dump(H,open('houses.json','w'))
from PIL import Image, ImageDraw
im=Image.new('RGB',(1400,1400),(235,235,235)); d=ImageDraw.Draw(im); Sx=80; o=700
for t in I: q=P[t]; d.polygon([(o+v[0]*Sx,o+v[2]*Sx) for v in q], outline=(205,205,205))
for k,h in enumerate(H):
    r,g,b=colorsys.hsv_to_rgb((k*0.618)%1,0.75,0.9); col=(int(r*255),int(g*255),int(b*255))
    for t in h['tris']: q=P[I[t]]; d.polygon([(o+v[0]*Sx,o+v[2]*Sx) for v in q], fill=col)
    d.text((o+(h['min'][0]+h['max'][0])/2*Sx-6,o+(h['min'][2]+h['max'][2])/2*Sx-6), str(k), fill=(0,0,0))
im.save('../houses_top.png')
