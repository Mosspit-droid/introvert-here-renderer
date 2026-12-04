from PIL import Image, ImageFilter, ImageDraw
YS=320
import numpy as np, os, math
B=Image.open('wide/Bw.png').convert('RGBA'); D=Image.open('wide/Dw.png').convert('RGBA'); BB=Image.open('wide/Bbw.png').convert('RGBA'); heap=Image.open('wide/heapw380.png')
W,H=B.size; hb=heap.getbbox(); hs=heap.crop(hb)          # heap sprite
os.makedirs('wide/av_f',exist_ok=True)
FPS=30; N=int(3.2*FPS)
rng=np.random.default_rng(2); puff=[(rng.uniform(hb[0],hb[2]),rng.uniform(hb[1]+80,hb[3]),rng.normal(0,6),rng.uniform(-9,-2),rng.uniform(4,12)) for _ in range(90)]
T_SHAKE=0.35; T_FALL=0.45; T_LAND=T_SHAKE+T_FALL
def shake(img,amp,t):
    if amp<0.5: return img
    o=Image.new('RGBA',(W,H)); o.paste(img.resize((W+40,H+40)),(-20+int(amp*math.sin(t*90)),-20+int(amp*math.cos(t*71)))); return o
for i in range(N):
    t=i/FPS
    if t<T_SHAKE:
        fr=shake(B.copy(),6*t/T_SHAKE,t)
    elif t<T_LAND:
        p=(t-T_SHAKE)/T_FALL; e=p*p
        fr=BB.copy()
        # the slab: heap shape stretched tall, dropping from the eaves to the doorstep
        sx=0.85+0.15*e; sy=0.55+0.45*e
        w=int(hs.width*sx); h=int(hs.height*sy); sp=hs.resize((w,h))
        y_end=hb[1]; y_start=YS-h*0.4
        y=int(y_start+(y_end-y_start)*e)+int(hs.height-h)
        x=int(hb[0]+(hs.width-w)/2)
        sp=sp.filter(ImageFilter.GaussianBlur(2*(1-e)+0.3))
        fr.alpha_composite(sp,(x,y))
    else:
        u=t-T_LAND
        fr=D.copy() if u>0.12 else Image.blend(B,D,u/0.12) if False else D.copy()
        dd=ImageDraw.Draw(fr)
        if u<1.2:
            for (x,y,vx,vy,r) in puff:
                xx=x+vx*u*30; yy=y+vy*u*30+40*u*u*30
                a=int(230*max(0,1-u/1.2)); dd.ellipse([xx-r,yy-r,xx+r,yy+r],fill=(240,245,250,a))
        fr=shake(fr,14*math.exp(-u*9),u)
    fr.convert('RGB').save('wide/av_f/%04d.png'%i)
print(N)
