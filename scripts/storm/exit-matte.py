# Cuts the clear sky out of the generated back-of-storm image (source: project files storm/storm-exit-source.png)
# and writes public/island/storm-exit.webp and storm-exit-s.webp. Needs numpy, pillow, scipy.
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
im=Image.open('exit1.png').convert('RGB').crop((0,0,3168,1010)).resize((2752,877),Image.LANCZOS)
a=np.asarray(im).astype(np.float32)/255
lum=a@np.array([.3,.5,.2],np.float32)
def ss(lo,hi,x):
    k=np.clip((x-lo)/(hi-lo),0,1); return k*k*(3-2*k)
lab,n=ndi.label(lum>.66)
keep=np.unique(lab[-3:,:]); keep=keep[keep>0]
sky=np.isin(lab,keep)
near=ndi.gaussian_filter(sky.astype(np.float32),5)
alpha=1-ss(.60,.78,lum)*ss(.02,.35,near)
srow=np.zeros((a.shape[0],3),np.float32); last=None
for y in range(a.shape[0]-1,-1,-1):
    m=sky[y]&(lum[y]>.8)
    if m.sum()>200: last=np.median(a[y][m],axis=0)
    srow[y]=last
al=alpha[...,None]
C=np.clip(np.where(al>.05,(a-(1-al)*srow[:,None,:])/np.maximum(al,.05),a),0,1)
w=(alpha**6)
num=np.dstack([ndi.gaussian_filter(C[...,i]*w,9) for i in range(3)]); den=ndi.gaussian_filter(w,9)[...,None]
solid=num/np.maximum(den,1e-4)
C=np.where(den>1e-3, C*al+(solid*1.12)*(1-al), C)
lc=(C@np.array([.3,.5,.2],np.float32))[...,None]
cap=.47+.25*(1-np.exp(-np.maximum(lc-.47,0)/.25))*.6          # soft knee: nothing inside the cloud shines
C=C*np.where(lc>.47,cap/np.maximum(lc,1e-3),1.)
# no crumbs: small detached specks in the open sky go
lab2,n2=ndi.label(alpha>.25)
sizes=ndi.sum(np.ones_like(alpha),lab2,index=np.arange(1,n2+1))
small=np.isin(lab2,np.arange(1,n2+1)[sizes<2500])
alpha=np.where(ndi.binary_dilation(small,iterations=3),0,alpha)
out=np.dstack([np.clip(C,0,1),alpha])
img=Image.fromarray((out*255+.5).astype(np.uint8),'RGBA')
img.save('storm-exit.webp',quality=82,method=4); img.resize((1376,438),Image.LANCZOS).save('storm-exit-s.webp',quality=80,method=4)
for name,bg in (('night',(8,12,28)),('dusk',(230,150,110)),('day',(110,150,200))):
    b=Image.new('RGBA',img.size,bg+(255,)); b.alpha_composite(img); b.convert('RGB').resize((1376,438)).save(f'prev-{name}.jpg',quality=85)
s=Image.new('RGB',(1376,438*3))
for i,nm in enumerate(['night','dusk','day']): s.paste(Image.open(f'prev-{nm}.jpg'),(0,438*i))
s.save('prev.jpg',quality=85)
