from PIL import Image, ImageFilter
import os, math
W=1024
A=Image.open('ots-start.png').convert('RGBA').resize((W,W)); B=Image.open('ots-release.png').convert('RGBA').resize((W,W))
spr0=Image.open('dart-sprite.png')
os.makedirs('d_f',exist_ok=True)
FPS=30; HOLD=22; N=HOLD+2+8
e=lambda x:x*x*(3-2*x)
for i in range(N):
    t=i/(N-1)
    if i<HOLD: fr=A.copy()
    elif i==HOLD: fr=B.copy().filter(ImageFilter.BoxBlur(4))
    else:
        fr=B.copy(); k=(i-HOLD-1)/8.0                     # dart flight progress 0..~0.9 then cut
        p=min(1,k*1.15); x=540+(150-540)*e(p); y=415+(395-415)*p-40*math.sin(p*math.pi)
        s=1.5+(0.86-1.5)*p; spr=spr0.resize((max(1,int(spr0.width*s)),max(1,int(spr0.height*s))),Image.LANCZOS)
        if k<0.25: spr=spr.filter(ImageFilter.BoxBlur(1))
        fr.alpha_composite(spr,(int(x),int(y)))
    z=1+0.06*e(t)                                         # small zoom in
    fw=int(W/z); off=((W-fw)//2+40,(W-fw)//2)
    fr=fr.crop((off[0],off[1],off[0]+fw,off[1]+fw)).resize((1080,1080),Image.LANCZOS)
    fr.convert('RGB').save('d_f/%04d.png'%i)
print(N)
