from PIL import Image, ImageFilter
import os, math
W=1024
A=Image.open('s1-start.png').convert('RGBA').resize((W,W)); B=Image.open('s1-release.png').convert('RGBA').resize((W,W))
spr0=Image.open('../v8/dart-sprite.png')
sc=168/457.0                                  # calendar scale in this shot
tx=66+(142-100)*sc; ty=268+(592-313)*sc       # where the 15-square dart lands (sprite top-left)
os.makedirs('d9_f',exist_ok=True)
HOLD=24; N=HOLD+1+9+8
e=lambda x:x*x*(3-2*x)
hx,hy=320,505
for i in range(N):
    t=i/(N-1)
    if i<HOLD: fr=A.copy()
    elif i==HOLD: fr=B.copy().filter(ImageFilter.BoxBlur(4))
    else:
        fr=B.copy(); k=min(1,(i-HOLD-1)/8.0)
        x=hx+(tx-hx)*e(k); y=hy+(ty-hy)*k-30*math.sin(k*math.pi)
        s=sc*(2.6+(1-2.6)*k); spr=spr0.resize((max(1,int(spr0.width*s)),max(1,int(spr0.height*s))),Image.LANCZOS)
        if k<0.3: spr=spr.filter(ImageFilter.BoxBlur(1))
        fr.alpha_composite(spr,(int(x),int(y)))
    z=1+0.07*e(t); fw=int(W/z); ox=int((W-fw)*0.35); oy=int((W-fw)*0.4)
    fr.crop((ox,oy,ox+fw,oy+fw)).resize((1080,1080),Image.LANCZOS).convert('RGB').save('d9_f/%04d.png'%i)
print(N)
