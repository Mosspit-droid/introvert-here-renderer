import sys, os, math, numpy as np
from PIL import Image, ImageFilter, ImageDraw
from scipy import ndimage as nd
os.chdir(os.path.dirname(os.path.abspath(__file__))+'/..')
V=sys.argv[1]=='vertical'
if V: Bf,BBf,Df,OUT,EAVE,S,ROOF='B-0.png','Bb.png','drift/Dv2-1.png','drift/avc_v',722,1.0,(40,520,760,770)
else: Bf,BBf,Df,OUT,EAVE,S,ROOF='wide/Bw.png','wide/Bbw.png','drift/Dw2-0.png','drift/avc_w',408,0.58,(430,280,880,420)
B=Image.open(Bf).convert('RGBA'); BB=Image.open(BBf).convert('RGBA'); D=Image.open(Df).convert('RGBA').resize(B.size); W,H=B.size
b=np.asarray(BB.convert('RGB')).astype(float); d=np.asarray(D.convert('RGB')).astype(float)
# drift sprite = what D adds in front of the house (pale snow below the eaves)
diff=np.abs(d-b).sum(2)>45; pale=d.mean(2)>150
yy=np.arange(H)[:,None]; reg=(yy>EAVE+20*S)
m=nd.binary_closing(diff&reg,iterations=3)&(pale|nd.binary_dilation(pale,iterations=4))
m=nd.binary_opening(m,iterations=2); lab,k=nd.label(m); sz=nd.sum(m,lab,range(1,k+1)); m=lab==(1+np.argmax(sz))
m=nd.binary_fill_holes(nd.binary_closing(m,iterations=6)); m=nd.binary_dilation(m,iterations=2)
ys,xs=np.where(m); hb=(xs.min(),ys.min(),xs.max()+1,ys.max()+1)
spr=Image.fromarray(np.dstack([d,nd.gaussian_filter(m.astype(float),0.8)*255]).astype('uint8'),'RGBA').crop(hb)
spr.save(OUT+'_drift.png')
D=BB.copy(); D.alpha_composite(spr,(int(hb[0]),int(hb[1]))); D.convert('RGB').save(OUT+'_D.png')
# roof snow sheet from B
a=np.asarray(B.convert('RGB')).astype(float); x0,y0,x1,y1=ROOF
rm=np.zeros((H,W),bool); rm[y0:y1,x0:x1]=np.abs(a-b).sum(2)[y0:y1,x0:x1]>60
rm=nd.binary_fill_holes(nd.binary_closing(rm,iterations=3)); lab,k=nd.label(rm); sz=nd.sum(rm,lab,range(1,k+1)); rm=np.isin(lab,1+np.where(sz>300*S*S)[0])
sheet=Image.fromarray(np.dstack([a,rm*255]).astype('uint8'),'RGBA')
CT='v' if V else 'w'
B.alpha_composite(Image.open(f'chim/{CT}-chim.png')); BB.alpha_composite(Image.open(f'chim/{CT}-chim-bare.png'))
D=BB.copy(); D.alpha_composite(spr,(int(hb[0]),int(hb[1])))
os.makedirs(OUT,exist_ok=True)
FPS=30; N=96; T_SH=0.35; T_FALL=0.45; T_LAND=T_SH+T_FALL
rng=np.random.default_rng(2)
top_y=[ys[xs==x].min() if (xs==x).any() else hb[3] for x in range(W)]
puff=[(x:=rng.uniform(hb[0],hb[2]), top_y[int(x)]+rng.uniform(-5,40)*S, rng.normal(0,6), rng.uniform(-9,-2), rng.uniform(4,12)*S) for _ in range(int(220*(hb[2]-hb[0])/700))]
def shake(img,amp,t):
    if amp<0.5: return img
    o=Image.new('RGBA',(W,H)); o.paste(img.resize((W+40,H+40)),(-20+int(amp*math.sin(t*90)),-20+int(amp*math.cos(t*71)))); return o
for i in range(N):
    t=i/FPS
    if t<T_SH: fr=shake(B.copy(),6*S*t/T_SH,t)
    elif t<T_LAND:
        p=(t-T_SH)/T_FALL; e=p*p
        fr=BB.copy()
        # roof snow slides off the eaves and thins out as it turns into the falling slab
        if p<0.5:
            q=p/0.5; A=np.asarray(sheet).copy(); A[...,3]=(A[...,3]*(1-q)).astype('uint8')
            fr.alpha_composite(Image.fromarray(A),(0,int((EAVE-ROOF[1])*0.6*q*q)))
        sy=0.35+0.65*e; h=int(spr.height*sy); sp=spr.resize((spr.width,h))
        y=int((EAVE-h*0.3)+(hb[1]+(spr.height-h)-(EAVE-h*0.3))*e)
        sp=sp.filter(ImageFilter.GaussianBlur((2*(1-e)+0.3)*S))
        fr.alpha_composite(sp,(hb[0],y))
    else:
        u=t-T_LAND; fr=D.copy(); dd=ImageDraw.Draw(fr)
        if u<1.2:
            for (x,y,vx,vy,r) in puff:
                xx=x+vx*u*30*S; yy2=y+vy*u*30*S+40*u*u*30*S
                al=int(230*max(0,1-u/1.2)); dd.ellipse([xx-r,yy2-r,xx+r,yy2+r],fill=(240,245,250,al))
        fr=shake(fr,14*S*math.exp(-u*9),u)
    fr.convert('RGB').save(OUT+'/%04d.png'%i)
print(N,hb)
