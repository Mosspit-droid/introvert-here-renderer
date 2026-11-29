from PIL import Image, ImageFilter
import numpy as np, sys
from scipy import ndimage
import calcomp
D=sys.argv[1]
RED=[(118,30,30),(178,44,40),(220,80,62)]; STEEL=[(70,74,86),(130,136,150),(185,190,204)]
def flatdart(i):
    tone=np.array(Image.open(D+f'/dart{i}_tone.png').convert('RGBA')).astype(float)
    cls=np.array(Image.open(D+f'/dart{i}_cls.png').convert('RGBA')).astype(float)
    A=tone[...,3]; m=A>20; L=ndimage.gaussian_filter(tone[...,:3].mean(2),3)
    steel=m&(cls[...,0]>cls[...,1]); red=m&~steel
    res=np.zeros(tone.shape[:2]+(3,))
    for mask,P in [(steel,STEEL),(red,RED)]:
        if not mask.any(): continue
        l=L[mask]; lo=np.percentile(l,40)
        t=np.where(L<lo,0,1)
        for k in range(2): res[mask&(t==k)]=P[k+1] if P is STEEL else P[k]
    img=Image.fromarray(res.astype(np.uint8)).convert('RGBA'); a=Image.fromarray(A.astype(np.uint8)); img.putalpha(a)
    ol=Image.new('RGBA',img.size,(18,14,12,255)); ol.putalpha(a.filter(ImageFilter.MaxFilter(5)))
    sh=Image.new('RGBA',img.size,(15,10,25,0)); sh.putalpha(a.filter(ImageFilter.GaussianBlur(4)).point(lambda v:int(v*0.38)))
    return img,ol,sh
calcomp.comp('../v8/calw-1.png','wallb-0.png','closeClean.png',X=40,Y=190,WID=560)
base=Image.open('closeClean.png').convert('RGBA')
S=560/457.0
tips=[(40+(150-100)*S,190+(560-313)*S,0),(40+(150-100)*S,190+(622-313)*S,1)]
for (x,y,i) in tips:
    img,ol,sh=flatdart(i); ox,oy=int(x-512),int(y-510)
    t=Image.new('RGBA',base.size,(0,0,0,0)); t.paste(sh,(ox+26,oy+30),sh); base.alpha_composite(t)
    t=Image.new('RGBA',base.size,(0,0,0,0)); t.paste(ol,(ox,oy),ol); base.alpha_composite(t)
    t=Image.new('RGBA',base.size,(0,0,0,0)); t.paste(img,(ox,oy),img); base.alpha_composite(t)
base.convert('RGB').save('closeMid.png')
base.crop((0,250,512,762)).convert('RGB').save('/tmp/claude-0/-home-user-introvert-here-renderer/4ab629f5-a09c-57e5-b099-991498568ce9/scratchpad/darts3d.png')
