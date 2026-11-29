"""Umbrella end card v3 (29 Nov): beam drawn here so its edges pass exactly through the levelled canopy tips; shadow is radial from the light source (edges splay from the canopy tips). Based on v2: shadow follows the underside of the canopy every frame, sweeping in from the right as the
umbrella swings over; umbrella levelled once overhead; beam narrower than the canopy so only the canopy is lit."""
from PIL import Image, ImageFilter
import numpy as np, glob, os, math
os.makedirs('comp_u3', exist_ok=True)
fs=sorted(glob.glob('ug/*.png')); N=len(fs)
H,W=1920,1080; K=0.72; FEET=(540,1560); SRCFEET=(540,1589)
ox=int(FEET[0]-SRCFEET[0]*K); oy=int(FEET[1]-SRCFEET[1]*K); SW,SH=int(W*K),int(H*K)
def key(f):
    im=Image.open(f).convert('RGB').resize((SW,SH),Image.LANCZOS)
    a=np.array(im).astype(np.float32); r,g,b=a[...,0],a[...,1],a[...,2]
    al=np.clip(1-((g-np.maximum(r,b))-40)/80,0,1); a[...,1]=np.minimum(g,np.maximum(r,b)+10)
    A=np.zeros((H,W,3),np.float32); L=np.zeros((H,W),np.float32)
    y0,x0=max(0,oy),max(0,ox); y1,x1=min(H,oy+SH),min(W,ox+SW)
    A[y0:y1,x0:x1]=a[y0-oy:y1-oy,x0-ox:x1-ox]; L[y0:y1,x0:x1]=al[y0-oy:y1-oy,x0-ox:x1-ox]
    return A,L
# tilt of the open umbrella (final frame): the line between its two outer tips
_,Lf=key(fs[-1]); m=Lf>0.5; ys,xs=np.where(m); ctop,feet=ys.min(),ys.max()
cm=m.copy(); cm[int(ctop+0.5*(feet-ctop)):]=False; cy,cx=np.where(cm)
LT=(cx.min(),np.where(cm[:,cx.min()])[0].max()); RT=(cx.max(),np.where(cm[:,cx.max()])[0].max())
ANG=math.degrees(math.atan2(RT[1]-LT[1],RT[0]-LT[0]))      # negative = right side high
PIV=((LT[0]+RT[0])/2,(LT[1]+RT[1])/2)
print('tilt',round(ANG,1),'pivot',PIV)
def rot(A,L,deg):
    if abs(deg)<0.05: return A,L
    ia=Image.fromarray(np.clip(A,0,255).astype(np.uint8)).rotate(deg,resample=Image.BICUBIC,center=PIV)
    il=Image.fromarray((L*255).astype(np.uint8)).rotate(deg,resample=Image.BICUBIC,center=PIV)
    return np.array(ia).astype(np.float32),np.array(il).astype(np.float32)/255
# levelled tip positions -> beam geometry
_A,_L=key(fs[-1]); _A,_L=rot(_A,_L,ANG); _m=_L>0.5; _ys,_xs=np.where(_m); _ct,_ft=_ys.min(),_ys.max()
_cm=_m.copy(); _cm[int(_ct+0.5*(_ft-_ct)):]=False; _cy,_cx=np.where(_cm)
LX=_cx.min(); RX=_cx.max(); LY=np.where(_cm[:,LX])[0].max(); RY=np.where(_cm[:,RX])[0].max()
print('levelled tips',(LX,LY),(RX,RY))
HALF=(RX-LX)/2; AX=(LX+RX)/2; TY=(LY+RY)/2
HW0=240.0; KB=(HALF-HW0)/TY; AY=-HW0/KB                     # half-width grows KB px per px down; apex at (AX,AY)
print('beam apex',AX,AY,'tip half',HALF,'tip y',TY)
YY,XX=np.mgrid[0:H,0:W].astype(np.float32)
SL=(LX-AX)/(LY-AY); SR=(RX-AX)/(RY-AY)                     # edge lines from the apex through each tip
dist=np.minimum(XX-(AX+SL*(YY-AY)),(AX+SR*(YY-AY))-XX)        # >0 inside the cone
cone=np.clip(dist/1.5+0.5,0,1)
fy=YY/H; alpha=np.where(fy<0.8,0.24-0.12*fy/0.8,0.12-0.06*(fy-0.8)/0.2)
GND=1560; PW=KB*(GND-AY)
PL=AX+SL*(GND-AY); PR=AX+SR*(GND-AY); PC=(PL+PR)/2; PW=(PR-PL)/2
EH=70.0
ell=np.sqrt(((XX-PC)/PW)**2+((YY-GND)/EH)**2)              # the pool: where the cone meets the floor
e_in=np.clip((1-ell)*40+0.5,0,1)
floor=np.where(YY<GND,1.0,e_in)                             # the cone ends at the pool; nothing in front of it
pool=np.clip((1-ell)*1.9,0,1)**1.3*0.75
lightc=np.array([255,246,220],np.float32)
on=np.clip(np.maximum(cone*alpha*floor,pool*np.clip(dist/1.5+0.5,0,1))[...,None]*lightc,0,255)
VIS=(np.clip((dist+3)/2,0,1)*np.where(YY<GND,1.0,np.clip((1-ell)*40+2,0,1)))[...,None]

T=300                                                      # max canopy thickness (px) when tracing its underside
from scipy.ndimage import median_filter
def shadow(L,A):
    m=L>0.5; tops=np.argmax(m,axis=0); has=m.any(axis=0)
    if not has.any(): return None
    ys_,_=np.where(m); ct_,ft_=ys_.min(),ys_.max(); cm_=m.copy(); cm_[int(ct_+0.5*(ft_-ct_)):]=False
    canopy=cm_.any(axis=0); xsC=np.where(canopy)[0]; x0,x1=xsC.min(),xsC.max()
    if x1-x0<380: return None                              # umbrella not open yet
    topc=np.argmax(cm_,axis=0)
    raw=np.full(x1-x0+1,np.nan); viacol=np.zeros(x1-x0+1,bool)
    blue=m&(A[...,2]>=98)&(A[...,1]<120)&((A[...,2]-A[...,0])>45)   # canopy fabric colour (hood navy is darker)
    for k,x in enumerate(range(x0,x1+1)):
        if not canopy[x]: continue
        col=m[:,x]; y=topc[x]
        while y+1<H and col[y+1] and y-topc[x]<T: y+=1
        if y-topc[x]<T: raw[k]=y; continue                  # run ends in open air: that's the canopy's lower edge
        seg=blue[topc[x]:topc[x]+T,x]                      # run carries on into Hoodini: use the fabric colour
        if seg.any(): raw[k]=topc[x]+np.where(seg)[0].max(); viacol[k]=True
    kk=np.arange(len(raw)); ok=~np.isnan(raw)
    if ok.sum()<50: return None
    filled=np.interp(kk,kk[ok],raw[ok]); med=median_filter(filled,size=31,mode='nearest')
    bad=(~ok)|(np.abs(filled-med)>15)                      # handle/body runs and stray short runs
    r=np.interp(kk,kk[~bad],filled[~bad]) if (~bad).sum()>20 else med
    from scipy.ndimage import uniform_filter1d
    sm_r=uniform_filter1d(median_filter(r,size=9,mode='nearest'),21,mode='nearest')
    wcol=uniform_filter1d(viacol.astype(np.float32),21,mode='nearest')   # blend into the smoothed edge where colour was used
    r=r*(1-wcol)+sm_r*wcol
    xs_=np.arange(x0,x1+1).astype(np.float32); ur=(xs_-AX)/(r-AY); dr=r-AY
    o=np.argsort(ur); ur,dr=ur[o],dr[o]
    U=(XX-AX)/(YY-AY); D=YY-AY
    inside=np.clip((np.minimum(U-ur[0],ur[-1]-U)*(YY-AY)+10)/1.5+0.5,0,1)
    beyond=np.clip((D-np.interp(U,ur,dr)+1.0)/1.5,0,1)
    S=inside*beyond
    rows=np.arange(H)[:,None]
    rimfull=np.full(W,-1.0); rimfull[x0:x1+1]=r
    protect=m&(rows<=rimfull[None,:]-1)                    # the canopy itself is never darkened
    S[protect]=0
    tips=m&(A.min(axis=2)>170)&(rows>=rimfull[None,:]-2)&(rows<=rimfull[None,:]+35)
    S[tips]=0                                              # the white rib tips hang just below the edge: keep them
    under=np.zeros((H,W),bool); cols=np.where(canopy)[0]
    under[:,cols]=rows>topc[cols][None,:]
    S=np.maximum(S,(under&(L<0.9)).astype(np.float32))     # air tucked under the canopy is in shadow too
    return S[...,None]
def tilt(L):
    m=L>0.5; ys,xs=np.where(m)
    if len(ys)==0: return 0.0
    ct,ft=ys.min(),ys.max(); cm=m.copy(); cm[int(ct+0.5*(ft-ct)):]=False; cy,cx=np.where(cm)
    if len(cx)==0: return 0.0
    l=(cx.min(),np.where(cm[:,cx.min()])[0].max()); r=(cx.max(),np.where(cm[:,cx.max()])[0].max())
    return math.degrees(math.atan2(r[1]-l[1],r[0]-l[0]))
LV0,LV1=112,128
TILT={}
for j in range(LV0,N):
    _,Lj=key(fs[j]); TILT[j]=tilt(Lj)
ks=sorted(TILT); vals=np.array([TILT[k] for k in ks])
vals=np.convolve(np.pad(vals,7,mode='edge'),np.ones(15)/15,mode='valid')
TILT={k:v for k,v in zip(ks,vals)}
sm=lambda x:0 if x<=0 else 1 if x>=1 else x*x*(3-2*x)
FPS=30; T0=1.2; T1=1.7; CLIP0=12; HOLD=1.6
END=T1+(N-1-CLIP0)/FPS; first_full=None
ONLY=[int(x) for x in os.environ.get('ONLY','').split(',') if x]
for i in range(int((END+HOLD)*FPS)):
    if ONLY and i not in ONLY: continue
    t=i/FPS
    if t<T0:
        A,L=key(fs[0]); out=A*0.45*L[...,None]
    else:
        j=0 if t<T1 else min(N-1,CLIP0+int((t-T1)*FPS))
        A,L=key(fs[j]); A,L=rot(A,L,TILT.get(j,0.0)*sm((j-LV0)/(LV1-LV0)))
        S=shadow(L,A) if j>=106 else None
        L3=(L[...,None])*VIS
        out=on*(1-L3)+A*L3
        if S is not None:
            out=out*(1-S)
            if first_full is None and j>=LV1: first_full=t
    Image.fromarray(np.clip(out,0,255).astype(np.uint8)).save('comp_u3/%04d.png'%i)
open('umb3_times.txt','w').write('%f %f'%(first_full or END, END+HOLD))
print('levelled/full at',first_full,'total',END+HOLD)
