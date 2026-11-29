from PIL import Image, ImageFilter, ImageDraw, ImageEnhance
import numpy as np, math, os
W=H=1024
def prep(path):
    im=Image.open(path).convert('RGBA'); a=im.split()[3]
    rgb=ImageEnhance.Brightness(im.convert('RGB')).enhance(1.45)
    rgb=ImageEnhance.Contrast(rgb).enhance(1.08)
    out=rgb.convert('RGBA'); out.putalpha(a)
    ol=Image.new('RGBA',im.size,(18,14,12,255)); ol.putalpha(a.filter(ImageFilter.MaxFilter(5)))
    base=Image.new('RGBA',im.size,(0,0,0,0)); base.alpha_composite(ol); base.alpha_composite(out); return base
axe=prep('axe_final.png'); fly=[prep('axe_fly%d.png'%i) for i in range(3)]
before=Image.open('closeMid.png').convert('RGBA').resize((W,H)); wall=Image.open('wallb-0.png').convert('RGBA').resize((W,H))
sl=np.array(Image.open('axe_slab.png'))[...,3]>40; ys,xs=np.where(sl); CUT=int(xs.min()); SY0,SY1=int(ys.min())-18,int(ys.max())+18; print('cut x',CUT,SY0,SY1)
def slit(img):
    d=ImageDraw.Draw(img)
    d.polygon([(CUT-4,SY0),(CUT+4,SY0+6),(CUT+6,SY1-6),(CUT-3,SY1)],fill=(22,15,12,255))       # the gash the blade cut
    d.line([(CUT-5,SY0+4),(CUT-5,SY1-4)],fill=(235,225,205,170),width=2)                          # crushed plaster lip
    rng2=np.random.default_rng(11)
    for _ in range(26):
        y=rng2.uniform(SY0,SY1); x=CUT-6+rng2.normal(0,3); r=rng2.uniform(1.5,4); d.ellipse([x-r,y-r,x+r,y+r],fill=(225,214,196,200))
    return img
# shadow of the axe on the wall (light from upper left)
sa=axe.split()[3].filter(ImageFilter.GaussianBlur(9)).point(lambda v:int(v*0.5))
sh=Image.new('RGBA',(W,H),(10,8,20,0)); sh.putalpha(sa); shp=Image.new('RGBA',(W,H),(0,0,0,0)); shp.paste(sh,(22,10),sh)
left=Image.new('L',(W,H),0); ImageDraw.Draw(left).rectangle([0,0,CUT,H],fill=255)
calmask=Image.fromarray((np.abs(np.array(before.convert('RGB')).astype(int)-np.array(wall.convert('RGB')).astype(int)).sum(2)>35).astype(np.uint8)*255).filter(ImageFilter.MaxFilter(5))
strip=before.copy(); strip.putalpha(Image.fromarray(np.minimum(np.array(calmask),255-np.array(left)).astype(np.uint8)))
stage=slit(Image.composite(before,wall,left))
def put(dst,src,dx=0,dy=0):
    t=Image.new('RGBA',(W,H),(0,0,0,0)); t.paste(src,(int(dx),int(dy)),src); dst.alpha_composite(t)
after=stage.copy(); put(after,shp); put(after,axe); after.convert('RGB').save('after3d.png'); axe.save('axe3dL.png'); shp.save('axe3dShadow.png')
pn=slit(wall.copy()); put(pn,shp); put(pn,axe); pn.convert('RGB').save('plate_nocal.png')
sc=slit(Image.open('scorchwall.png').convert('RGBA').resize((W,H))); put(sc,shp); put(sc,axe); sc.convert('RGB').save('scorched3d.png')
os.makedirs('hit3d_f',exist_ok=True)
FPS=30; N=int(2.2*FPS); K=12
rng=np.random.default_rng(7); parts=[(CUT+rng.normal(0,18),rng.uniform(150,780),rng.normal(1,5),rng.normal(-5,5),rng.uniform(3,8)) for _ in range(46)]
for i in range(N):
    if i<K-3: fr=before.copy()
    elif i<K:
        fr=before.copy(); f=fly[i-(K-3)].filter(ImageFilter.BoxBlur(5 if i<K-1 else 2)); put(fr,f)
    else:
        t=(i-K)/FPS; fr=stage.copy()
        if t<0.55:
            st=strip.rotate(-12*t/0.55,center=(CUT,H//2),resample=Image.BICUBIC); put(fr,st,6*t*30,0.5*5600*t*t)
        put(fr,shp)
        q=math.exp(-t*9)*math.sin(t*90)*1.6 if t<0.5 else 0
        put(fr,axe.rotate(q,center=(CUT,450),resample=Image.BICUBIC))
        if t<0.7:
            d=ImageDraw.Draw(fr)
            for (x,y,vx,vy,r) in parts:
                xx=x+vx*t*30; yy=y+vy*t*30+50*t*t*30; aa=int(190*(1-t/0.7)); d.ellipse([xx-r,yy-r,xx+r,yy+r],fill=(222,212,196,aa))
        s=math.exp(-t*10)*16
        if s>0.5:
            base=fr.copy(); fr=Image.new('RGBA',(W,H)); fr.paste(base.resize((W+48,H+48)),(-24+int(s*math.sin(t*120)),-24+int(s*math.cos(t*97))))
    fr.convert('RGB').save('hit3d_f/%04d.png'%i)
print(N)
