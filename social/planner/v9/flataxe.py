from PIL import Image, ImageFilter
import numpy as np, sys
from scipy import ndimage
PAL={'steel':[(52,56,70),(86,92,108),(150,158,176)],'wood':[(84,52,34),(122,80,50),(150,100,64)],'leather':[(38,26,22),(56,38,30),(74,52,40)]}
def make(prefix,out):
    tone=np.array(Image.open(prefix+'_tone.png').convert('RGBA')).astype(float)
    cls=np.array(Image.open(prefix+'_cls.png').convert('RGBA')).astype(float)
    tex=np.array(Image.open(prefix+'_tex.png').convert('RGBA')).astype(float)
    A=tone[...,3]; m=A>20
    L=ndimage.gaussian_filter(tone[...,:3].mean(2),4)
    steel=(cls[...,0]>cls[...,1])&m; wood=m&~steel
    tl=ndimage.gaussian_filter(tex[...,:3].mean(2),1.5); loc=ndimage.median_filter(tl,31)
    leather=np.zeros_like(wood)
    bevel=steel&(tl>np.percentile(tl[steel],86)) if steel.any() else steel
    bevel=ndimage.binary_opening(bevel,iterations=1)
    wood=wood&~leather
    res=np.zeros(tone.shape[:2]+(3,))
    for mask,name in [(steel,'steel'),(wood,'wood'),(leather,'leather')]:
        if not mask.any(): continue
        l=L[mask]; lo=np.percentile(l,35)
        t=np.where(L<lo,0,1)
        for k in range(2): res[mask&(t==k)]=PAL[name][k]
    res[bevel]=PAL['steel'][2]
    for ch in range(3): res[...,ch]=ndimage.median_filter(res[...,ch],5)
    img=Image.fromarray(res.astype(np.uint8)).convert('RGBA'); img.putalpha(Image.fromarray(A.astype(np.uint8)))
    img.save(out)
for p,o in [('axe_final','axe_final.png')]+[('axe_fly%d'%i,'axe_fly%d.png'%i) for i in range(3)]:
    make(sys.argv[1]+'/'+p,o)
