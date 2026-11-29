from PIL import Image, ImageFilter
import os, math
W=1024
A=Image.open('s1-start.png').convert('RGBA').resize((W,W)); B=Image.open('s1-release.png').convert('RGBA').resize((W,W))
spr0=Image.open('../v8/dart-sprite.png')
sc=168/457.0                                  # calendar scale in this shot
tx=66+(142-100)*sc; ty=268+(592-313)*sc       # where the 15-square dart lands (sprite top-left)
os.makedirs('d9_f',exist_ok=True)
HOLD=24; FL=13; N=HOLD+1+FL+10
e=lambda x:x*x*(3-2*x)
hx,hy=320,505
for i in range(N):
    t=i/(N-1)
    if i<HOLD: fr=A.copy()
    elif i==HOLD: fr=B.copy().filter(ImageFilter.BoxBlur(4))
    else:
        fr=B.copy(); k=min(1,(i-HOLD-1)/float(FL))
        P=lambda q:(hx+(tx-hx)*q, hy+(ty-hy)*q-110*4*q*(1-q))          # parabola: up, then down into the board
        x,y=P(k); x2,y2=P(min(1,k+0.02)) if k<1 else P(1)
        if k<1: ang=math.degrees(math.atan2(-(y2-y),x2-x))               # screen angle of travel
        else: ang=math.degrees(math.atan2(-(ty-P(0.98)[1]),tx-P(0.98)[0]))
        s=sc*(2.6+(1-2.6)*k); spr=spr0.resize((max(1,int(spr0.width*s)),max(1,int(spr0.height*s))),Image.LANCZOS)
        spr=spr.rotate(ang-135,expand=True,resample=Image.BICUBIC)        # sprite's own tip points up-left (135 deg)
        if k<1: fr.alpha_composite(spr,(int(x-spr.width/2),int(y-spr.height/2)))
        else:
            land=spr0.resize((max(1,int(spr0.width*sc)),max(1,int(spr0.height*sc))),Image.LANCZOS); fr.alpha_composite(land,(int(tx),int(ty)))
    z=1+0.07*e(t); fw=int(W/z); ox=int((W-fw)*0.35); oy=int((W-fw)*0.4)
    fr.crop((ox,oy,ox+fw,oy+fw)).resize((1080,1080),Image.LANCZOS).convert('RGB').save('d9_f/%04d.png'%i)
print(N)
