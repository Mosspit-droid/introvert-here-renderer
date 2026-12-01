# Whole-roof avalanche: the roof snow slides off in one sheet, falls as a curtain across the full front,
# and piles into an even drift wall to wall.  usage: python3 aval2.py vertical|wide
import sys, os, math, numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
os.chdir(os.path.dirname(os.path.abspath(__file__))+'/..')
V=sys.argv[1]=='vertical'
if V: B,BB,OUT='B-0.png','Bb.png','drift/av_v'; X0,X1,YT,YB=10,768,818,1084; ROOF=(40,520,760,770); S=1.0; EAVE=722
else: B,BB,OUT='wide/Bw.png','wide/Bbw.png','drift/av_w'; X0,X1,YT,YB=420,885,452,603; ROOF=(430,280,880,420); S=0.58; EAVE=408
B=Image.open(B).convert('RGB'); BB=Image.open(BB).convert('RGB'); W,H=B.size
OL=(28,30,40); BODY=(206,222,236); HI=(242,245,246); SH=(170,192,214)
rng=np.random.default_rng(7)
# ---- drift shape
xs=np.arange(X0,X1+1); n=len(xs); u=(xs-X0)/(X1-X0)
g=np.random.default_rng(3); cs=g.uniform(0.08,0.92,7); ws=g.uniform(0.05,0.11,7); hs=g.uniform(8,16,7)
lump=-sum(h*np.exp(-((u-c)/w)**2) for c,h,w in zip(cs,hs,ws))*S + 3*np.sin(u*37)*S   # mounds rise above YT
lump-=lump.min()*0; lump=np.clip(lump,-22*S,10*S)
R=0.13; e=np.clip(np.minimum(u,1-u)/R,0,1); ramp=(1-np.cos(np.pi*e))/2                 # sloping ends
top=YB-(YB-(YT+lump))*ramp
base=YB+(3*np.sin(u*13)+2*np.sin(u*29+1))*S
def drift_mask(level=None):
    m=Image.new('L',(W,H),0); d=ImageDraw.Draw(m)
    pts=[(x,t) for x,t in zip(xs,top)]+[(x,b) for x,b in zip(xs[::-1],base[::-1])]
    d.polygon(pts,fill=255); a=np.asarray(m)>0
    if level is not None: a&=(np.arange(H)[:,None]>=level)
    return a
FULL=drift_mask()
def draw_drift(img,level=None):
    a=drift_mask(level); im=np.asarray(img).astype(float).copy()
    yy=np.arange(H)[:,None]+np.zeros((1,W)); xx=np.arange(W)[None,:]+np.zeros((H,1))
    col=np.zeros((H,W,3))+BODY
    tt=np.interp(xx,xs,top)
    col[(yy<tt+16*S+6*S*np.sin(xx/(31*S)))]=HI                                  # highlight band along the top
    blob=(np.sin(xx/(53*S)+1)+np.sin(xx/(23*S)))>1.25
    col[blob&(yy>tt+30*S)&(yy<tt+70*S)]=SH
    col[yy>np.interp(xx,xs,base)-16*S]=SH
    im[a]=col[a]
    edge=a&~nd.binary_erosion(a,iterations=max(2,int(4*S)))
    if level is not None: edge&=~(np.abs(yy-level)<2)&(yy>level)|(edge&(yy>level+3))
    im[edge]=OL
    out=Image.fromarray(im.astype('uint8')); d=ImageDraw.Draw(out)
    for k in range(int(14*(X1-X0)/700)):                  # little texture ticks like the heap
        x=X0+30*S+rng.uniform(0,1)*(X1-X0-60*S); y=np.interp(x,xs,top)+rng.uniform(35,(YB-YT)*0.8)*S
        if level is not None and y<level: continue
        r=7*S; d.arc([x-r,y-r*0.6,x+r,y+r*0.6],200,340,fill=OL,width=max(1,int(2*S)))
    return out
rng=np.random.default_rng(7); D=draw_drift(BB.copy()); D.save(OUT+'_D.png')
# ---- roof snow sheet sprite (what B has on the roof that BB lacks)
x0,y0,x1,y1=ROOF; a=np.asarray(B).astype(float); b=np.asarray(BB).astype(float)
m=np.zeros((H,W),bool); m[y0:y1,x0:x1]=np.abs(a-b).sum(2)[y0:y1,x0:x1]>60
m=nd.binary_closing(m,iterations=3); m=nd.binary_fill_holes(m); lab,k=nd.label(m); sz=nd.sum(m,lab,range(1,k+1))
m=np.isin(lab,1+np.where(sz>300*S*S)[0]); m=nd.binary_dilation(m,iterations=2)
ys_,xs_=np.where(m); sy0,sy1=ys_.min(),ys_.max(); sx0,sx1=xs_.min(),xs_.max()
sheet=Image.fromarray(np.dstack([a,m*255]).astype('uint8'),'RGBA').crop((sx0,sy0,sx1+1,sy1+1))
os.makedirs(OUT,exist_ok=True)
clumps=[(rng.uniform(X0+20*S,X1-20*S),rng.uniform(0.2,0.5),rng.uniform(7,16)*S,rng.uniform(0.9,1.2)) for _ in range(int(130*(X1-X0)/700))]
FPS=30; N=96; T_SH=0.35; T_FALL=0.5; T_LAND=T_SH+T_FALL
puff=[(rng.uniform(X0,X1),rng.uniform(-10,30)*S,rng.normal(0,5),rng.uniform(-8,-2),rng.uniform(4,11)*S) for _ in range(int(160*(X1-X0)/700))]
def shake(img,amp,t):
    if amp<0.5: return img
    o=Image.new('RGB',(W,H)); o.paste(img.resize((W+40,H+40)),(-20+int(amp*math.sin(t*90)),-20+int(amp*math.cos(t*71)))); return o
for i in range(N):
    t=i/FPS
    if t<T_SH: fr=shake(B.copy(),6*S*t/T_SH,t)
    elif t<T_LAND:
        p=(t-T_SH)/T_FALL
        level=None
        if p>0.62: level=YB-(YB-min(top))*min(1,((p-0.62)/0.38))**0.8
        fr=BB.copy()
        if level is not None: fr=draw_drift(fr,level)
        fr=fr.convert('RGBA')
        if p<0.45:                                          # sheet slides down the roof and over the eaves
            q=p/0.45; dy=int((EAVE-sy0)*0.55*q*q); A=np.asarray(sheet).copy(); A[...,3]=(A[...,3]*(1-0.6*q)).astype('uint8')
            fr.alpha_composite(Image.fromarray(A),(sx0,sy0+dy))
        ov=Image.new('RGBA',(W,H),(0,0,0,0)); dd=ImageDraw.Draw(ov)
        for (cx,c0,r,v) in clumps:                          # curtain of clumps across the whole front
            tt=p-c0
            if tt<=0: continue
            y=EAVE+v*(tt*T_FALL)**2*0.5*900*S
            floor=level if level is not None else YB
            if y>floor+r: continue
            dd.ellipse([cx-r,y-r*0.8,cx+r,y+r*0.8],fill=BODY+(255,),outline=OL+(255,),width=max(1,int(3*S)))
        for k in range(60):                                 # powder veil
            px=X0+(X1-X0)*((k*0.618)%1); py=EAVE+(YB-EAVE)*((k*0.37+p*1.7)%1)
            rr=(10+8*((k*0.29)%1))*S; dd.ellipse([px-rr,py-rr,px+rr,py+rr],fill=(240,245,250,int(120*min(1,p*3))))
        fr.alpha_composite(ov); fr=fr.convert('RGB')
    else:
        uu=t-T_LAND; fr=D.copy().convert('RGBA'); ov=Image.new('RGBA',(W,H),(0,0,0,0)); dd=ImageDraw.Draw(ov)
        if uu<1.3:
            for (x,yo,vx,vy,r) in puff:
                y=np.interp(x,xs,top)+yo; xx=x+vx*uu*30*S; yy=y+vy*uu*30*S+30*uu*uu*30*S
                al=int(220*max(0,1-uu/1.3)); rr=r*(1+uu*1.5); dd.ellipse([xx-rr,yy-rr,xx+rr,yy+rr],fill=(240,245,250,al))
        fr.alpha_composite(ov); fr=shake(fr.convert('RGB'),12*S*math.exp(-uu*9),uu)
    fr.save(OUT+'/%04d.png'%i)
print(N, (sx0,sy0,sx1,sy1))
