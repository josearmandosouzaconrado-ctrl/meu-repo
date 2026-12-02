import numpy as np, json, io, sys
sys.path.insert(0,'../tools')
from glbw import write_glb
from PIL import Image
exec(open('split.py').read().split("# candidatos")[0])
H=json.load(open('houses.json'))
SC=13.0
meshes=[]; out=[]
atl=Image.open('textures/city_atlas.png_0.png').convert('RGB')
b=io.BytesIO(); atl.save(b,'JPEG',quality=88); mats=[{'name':'atlas','img':b.getvalue(),'rough':0.85,'double':False}]
for k,h in enumerate(H):
    t=np.array(h['tris']); tri=I[t]
    pos=P[tri.reshape(-1)].copy(); nrm=NR[tri.reshape(-1)].copy(); uv=UV[tri.reshape(-1)].copy()
    mn=pos.min(0); mx=pos.max(0); c=(mn+mx)/2
    pos=(pos-np.array([c[0],mn[1],c[2]]))*SC
    rot = (mx[2]-mn[2]) > (mx[0]-mn[0]) + 1e-6
    if rot:   # deixa o lado comprido no eixo x (fachada larga virada para a rua)
        pos=np.c_[pos[:,2],pos[:,1],-pos[:,0]]; nrm=np.c_[nrm[:,2],nrm[:,1],-nrm[:,0]]
    meshes.append({'name':f'house_{k}','pos':pos,'nrm':nrm,'uv':uv,'idx':np.arange(len(pos)),'mat':0})
    W=(mx[0]-mn[0])*SC; D=(mx[2]-mn[2])*SC
    out.append({'k':k,'w':float(max(W,D)),'d':float(min(W,D)),'h':float((mx[1]-mn[1])*SC),'tris':len(t),'rot':bool(rot)})
write_glb('/home/user/meu-repo/assets/houses.glb', meshes, mats)
json.dump(out,open('houses_meta.json','w'))
print(len(meshes), 'tris', sum(o['tris'] for o in out)); hs=[o['h'] for o in out]; print('h', np.percentile(hs,[0,50,100]).round(1), 'w', np.percentile([o['w'] for o in out],[0,50,100]).round(1))
# máscara de janelas: escuro e neutro/azulado
a=np.asarray(atl).astype(float)/255; L=a@[0.299,0.587,0.114]
mask=(L<0.30)&(a[:,:,2]>=a[:,:,0]-0.03)
Image.fromarray((mask*255).astype(np.uint8)).resize((1024,512),Image.BILINEAR).save('/home/user/meu-repo/assets/house_mask.png')
print('mask frac', mask.mean().round(3))
