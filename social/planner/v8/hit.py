from PIL import Image, ImageFilter, ImageDraw, ImageChops
import numpy as np, math, os, sys
def shift(im,dx,dy,fill=(0,0,0,0)):
    out=Image.new(im.mode,im.size,fill if im.mode=='RGBA' else fill[:3]); out.paste(im,(int(dx),int(dy)),im if im.mode=='RGBA' else None); return out
ANG=-28; SC=4.6; SLOTX=420; TOPY=262; BURY=0.40
before=Image.open('cal-2darts.png').convert('RGBA')
wall=Image.open('widewall-0.png').convert('RGBA')
W,H=before.size
axe=Image.open('axe-cut.png')
big=axe.resize((int(axe.width*SC/2),int(axe.height*SC/2)),Image.LANCZOS)
rot=big.rotate(ANG,expand=True,resample=Image.BICUBIC)
al=np.array(rot)[...,3]/255.
ys,xs=np.where(al>0.5); top=ys.min(); bot=ys.max()
# left blade: opaque pixels in the head band, left of the haft centre
band=al.copy(); band[int(top+0.24*(bot-top)):]=0
by,bx=np.where(band>0.5)
hx=np.median(bx)                      # haft centre in the head band
lb=(band>0.5)&(np.arange(al.shape[1])[None,:]<hx-0.06*(bx.max()-bx.min()))
ly,lx=np.where(lb)
edge_x=lx.min(); bw=hx-edge_x
print('blade height',ly.max()-ly.min(),'blade width',bw)
# slot line: vertical-ish line at BURY of the blade width from the edge, slanted with the axe
sx=edge_x+BURY*bw
tilt=math.tan(math.radians(-ANG-45+45))   # keep the slot vertical in screen space
ox=int(SLOTX-sx); oy=int(TOPY-ly.min())
lay=Image.new('RGBA',(W,H),(0,0,0,0)); lay.paste(rot,(ox,oy),rot)
L=np.array(lay).astype(float)
# hide the buried part (left of the slot) inside the wall
X=np.arange(W)[None,:]; L[...,3]*= (X>=SLOTX).astype(float)
# light the axe with the lamp pool: use the wall plate's brightness
wl=np.array(wall.convert('L')).astype(float); f=np.clip(0.55+0.75*(wl-wl.min())/(np.percentile(wl,99)-wl.min()),0.55,1.25)
L[...,:3]=np.clip(L[...,:3]*f[...,None]*np.array([1.06,1.0,0.9]),0,255)
axeL=Image.fromarray(L.astype(np.uint8),'RGBA')
# cast shadow below/left of the axe on the wall
sh=Image.new('RGBA',(W,H),(0,0,0,0)); a=axeL.split()[3].filter(ImageFilter.GaussianBlur(10)).point(lambda v:int(v*0.55))
sh.putalpha(a); sh=shift(sh,-18,34)
# plates: left part of the calendar stays; the right part becomes a falling strip
mask_left=Image.new('L',(W,H),0); ImageDraw.Draw(mask_left).rectangle([0,0,SLOTX,H],fill=255)
calmask=Image.fromarray((np.abs(np.array(before.convert('RGB')).astype(int)-np.array(wall.convert('RGB')).astype(int)).sum(2)>45).astype(np.uint8)*255).filter(ImageFilter.MaxFilter(5))
strip=before.copy(); m=ImageChops.multiply(calmask,Image.eval(mask_left,lambda v:255-v)); strip.putalpha(m)
stage=Image.composite(before,wall,mask_left)          # calendar left of the slot, bare wall right of it
d=ImageDraw.Draw(stage); d.line([(SLOTX,TOPY+30),(SLOTX,TOPY+520)],fill=(18,12,8,255),width=5)  # the slit (mostly hidden by the steel)
after=stage.copy(); after.alpha_composite(sh); after.alpha_composite(axeL); after.convert('RGB').save('after.png'); axeL.save('axeL.png'); sh.save('axeShadow.png')
os.makedirs('hit_f',exist_ok=True)
FPS=30; N=int(2.3*FPS); K=12            # impact on frame K
rng=np.random.default_rng(4); parts=[(SLOTX+rng.normal(0,25),rng.uniform(320,760),rng.normal(2,6),rng.normal(-6,5),rng.uniform(3,9)) for _ in range(40)]
for i in range(N):
    if i<K-2: fr=before.copy()
    elif i<K:
        p=(i-(K-2)+1)/3.0; fr=before.copy()
        dx,dy=int(650*(1-p)),int(-220*(1-p))
        moving=shift(axeL,dx,dy).filter(ImageFilter.BoxBlur(6))
        fr.alpha_composite(moving)
    else:
        t=(i-K)/FPS
        fr=stage.copy()
        # falling strip
        if t<0.6:
            fall=0.5*5200*t*t; ang=-10*t/0.6
            st=strip.rotate(ang,center=(SLOTX,H//2),resample=Image.BICUBIC)
            fr.alpha_composite(shift(st,int(8*t*30),int(fall)))
        fr.alpha_composite(sh); 
        q=math.exp(-t*9)*math.sin(t*95)*3.5 if t<0.5 else 0
        fr.alpha_composite(axeL.rotate(q,center=(SLOTX,TOPY+300),resample=Image.BICUBIC))
        # plaster dust puff at the slit
        if t<0.7:
            dd=ImageDraw.Draw(fr)
            for (x,y,vx,vy,r) in parts:
                xx=x+vx*t*30; yy=y+vy*t*30+60*t*t*30; aa=int(200*(1-t/0.7))
                dd.ellipse([xx-r,yy-r,xx+r,yy+r],fill=(225,215,200,aa))
        # camera shake
        s=math.exp(-t*10)*14
        if s>0.5:
            base=fr.copy(); fr=Image.new('RGBA',(W,H)); fr.paste(base.resize((W+40,H+40)),(-20+int(s*math.sin(t*120)),-20+int(s*math.cos(t*97))))
    fr.convert('RGB').save('hit_f/%04d.png'%i)
print('frames',N)
