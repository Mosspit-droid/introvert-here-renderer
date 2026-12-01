import sys, numpy as np, os
from PIL import Image, ImageDraw
V=sys.argv[1]=='v'
src=Image.open('Ev4s.png' if V else 'Ew4s.png').convert('RGB'); W,H=src.size
OW,OH=(1080,1920) if V else (1920,1080); ar=OW/OH
out='zv' if V else 'zw'; os.makedirs(out,exist_ok=True)
# crops as (cx, cy, height)
if V:
    A=(1700,3290,1000)   # wreath + NO CALLERS, second sign just below frame
    B=(1700,3400,1500)   # both signs readable
    C=(1700,3150,3300)
else:
    A=(2668,1880,520); B=(2668,1950,760); C=(2640,1520,1600)
FPS=30
seg=[('hold',A,A,1.4),('move',A,B,1.6),('hold',B,B,1.6),('move',B,C,2.2),('hold',C,C,1.2)]
e=lambda t:t*t*(3-2*t)
rng=np.random.default_rng(4); flakes=[[rng.uniform(0,OW),rng.uniform(0,OH),rng.uniform(2,5)*(OW/1080 if V else 1.2),rng.uniform(60,130),rng.uniform(0,6.28)] for _ in range(140)]
n=0
for kind,a,b,dur in seg:
    N=int(dur*FPS)
    for i in range(N):
        t=e(i/max(1,N-1)) if kind=='move' else 0
        # interpolate zoom in log space so it feels even
        h=np.exp(np.log(a[2])+(np.log(b[2])-np.log(a[2]))*t); cx=a[0]+(b[0]-a[0])*t; cy=a[1]+(b[1]-a[1])*t
        w=h*ar; cx=min(max(cx,w/2),W-w/2); cy=min(max(cy,h/2),H-h/2)
        fr=src.crop((int(cx-w/2),int(cy-h/2),int(cx+w/2),int(cy+h/2))).resize((OW,OH),Image.LANCZOS)
        ov=Image.new('RGBA',(OW,OH),(0,0,0,0)); d=ImageDraw.Draw(ov); tt=n/FPS
        for (x,y0,r,v,ph) in flakes:
            y=(y0+v*tt)%(OH+20)-10; xx=x+12*np.sin(ph+tt*1.2)
            d.ellipse([xx-r,y-r,xx+r,y+r],fill=(240,245,252,200))
        fr=fr.convert('RGBA'); fr.alpha_composite(ov); fr.convert('RGB').save(f'{out}/%04d.png'%n); n+=1
print(out,n)
