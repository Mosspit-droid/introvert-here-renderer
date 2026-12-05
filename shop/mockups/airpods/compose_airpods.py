import sys, numpy as np
sys.path.insert(0,'/home/user/introvert-here-renderer/shop/mockups')
from compose import texture, SIZE
from PIL import Image
from scipy.ndimage import label, gaussian_filter, binary_fill_holes, binary_opening, binary_erosion
TEX='/home/user/introvert-here-renderer/shop/mockups/textures'
def comp(src, thr=0.97):
    a=np.asarray(Image.open(src).convert('RGB').resize((SIZE,SIZE))).astype(np.float32)/255
    nw=a.min(2)>thr
    lab,_=label(nw); e=np.unique(np.concatenate([lab[0],lab[-1],lab[:,0],lab[:,-1]])); bg=np.isin(lab,e[e>0])
    obj=binary_fill_holes(~bg)
    hl,n=label(obj&nw)
    for i in range(1,n+1):
        m=hl==i
        if m.sum()>200 and a[m].mean()>0.998 and a[m].std()<0.0045: obj[m]=False
    obj=binary_opening(obj,iterations=2); obj=binary_erosion(obj,iterations=3)
    obj=gaussian_filter(obj.astype(np.float32),4)>0.5
    soft=gaussian_filter(obj.astype(np.float32),1.6)
    T=texture('IH',TEX); sh=gaussian_filter(obj.astype(np.float32),18); sh=np.roll(np.roll(sh,14,0),6,1)
    T=T*(1-0.45*sh[...,None]); out=T*a*(1-soft[...,None])+a*soft[...,None]
    return Image.fromarray((np.clip(out,0,1)*255).astype(np.uint8))
C=['110420','110493','110494','110503','110492']
ims=[comp(f'raw-{c}.jpg') for c in C]
for c,im in zip(C,ims): im.save(f'ih-{c}.jpg',quality=90)
sheet=Image.new('RGB',(1500,300)); [sheet.paste(im.resize((300,300)),(i*300,0)) for i,im in enumerate(ims)]; sheet.save('sheet.jpg')
a=Image.open('ih-110493.jpg').crop((800,450,1150,900)); b=Image.open('ih-110503.jpg').crop((0,350,350,800)); c=Image.open('ih-110420.jpg').crop((850,350,1200,800))
s=Image.new('RGB',(1050,450)); s.paste(a,(0,0)); s.paste(b,(350,0)); s.paste(c,(700,0)); s.save('zoom.jpg')
