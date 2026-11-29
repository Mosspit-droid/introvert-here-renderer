from PIL import Image, ImageFilter
import numpy as np, os, glob
from scipy import ndimage
W=1024
plate=np.array(Image.open('plate_nocal.png').convert('RGB').resize((W,W))).astype(float)
scor=np.array(Image.open('scorched3d.png').convert('RGB').resize((W,W))).astype(float)
after=np.array(Image.open('after3d.png').convert('RGB').resize((W,W))).astype(float)
calA=(np.abs(after-plate).sum(2)>35).astype(float); calA=ndimage.gaussian_filter(calA,0.8)   # remaining calendar (left of the cut)
axeA=np.array(Image.open('axe3dL.png'))[...,3]/255.
rng=np.random.default_rng(3); noise=ndimage.gaussian_filter(rng.random((W,W)),6); noise=(noise-noise.min())/(noise.max()-noise.min())
fs=sorted(glob.glob('f3/*.png')); S0=9; S1=126                       # use clip frames 0.3s..4.2s
os.makedirs('burn_f',exist_ok=True)
ys,xs=np.where(calA>0.5); cx0,cx1,cy0,cy1=xs.min(),xs.max(),ys.min(),ys.max()
ash=[(rng.uniform(cx0,cx1),rng.uniform(cy0,cy1),rng.uniform(0.6,2.2),rng.uniform(2,5),rng.uniform(-0.6,0.6),rng.uniform(0,6.28)) for _ in range(260)]
sm=lambda x:np.clip(x,0,1)**2*(3-2*np.clip(x,0,1))
for k,i in enumerate(range(S0,S1)):
    t=k/30.
    clip=np.array(Image.open(fs[i]).convert('RGB')).astype(float)
    r,g,b=clip[...,0],clip[...,1],clip[...,2]
    core=(r>200)&(g>115)&(b<130)&(r-b>110)
    core=ndimage.binary_opening(core,iterations=1)
    flame=ndimage.gaussian_filter(core.astype(float),1.0)
    flame[:, :int(cx0*0.0)]*=1
    sc=sm((t-0.45)/1.3)
    base=plate*(1-sc)+scor*sc
    # calendar burns away almost at once once the flame reaches it (0.35s..0.75s), glowing edge
    th=sm((t-0.35)/0.4)
    keep=np.clip((noise-th)*14,0,1)*calA
    edge=np.clip(1-np.abs(noise-th)*14,0,1)*calA*(th>0)*(th<1)
    cal=after*keep[...,None]
    out=base*(1-keep[...,None])+cal
    out=out*(1-edge[...,None]*0.85)+np.array([255,140,40])*edge[...,None]*0.85
    # flame from the clip, in front (it streams past/over the axe side as in the clip)
    fc=np.where(core[...,None],clip,np.array([255,165,45.]))
    rows=np.where(core.any(1))[0]
    if len(rows):
        CY=int(np.average(np.arange(W),weights=core.sum(1)+1e-6)); SCY=2.7
        fl_img=Image.fromarray(np.dstack([fc,flame*255]).astype(np.uint8),'RGBA')
        big=fl_img.resize((W,int(W*SCY)),Image.BICUBIC); top=int(CY*SCY-CY)
        big=big.crop((0,top,W,top+W)); BA=np.array(big).astype(float)
        fA=np.clip(BA[...,3]/255*1.15,0,1); fC=BA[...,:3]
        out=out*(1-fA[...,None])+fC*fA[...,None]
        glow=ndimage.gaussian_filter(fA,25)*0.35; out=out+np.array([255,140,40.])*glow[...,None]*0.6
    img=Image.fromarray(np.clip(out,0,255).astype(np.uint8)).convert('RGBA')
    # ash: grey flakes drifting down after the burn
    if t>0.45:
        from PIL import ImageDraw
        d=ImageDraw.Draw(img); u=t-0.45
        for (x,y,vy,sz,vx,ph) in ash:
            yy=y+vy*u*60+0.5*25*u*u; xx=x+vx*u*40+np.sin(ph+u*3)*8
            if yy<1010:
                a=int(220*min(1,u*4)*max(0,1-max(0,u-2.6)/0.8)); c=int(120+60*np.sin(ph))
                d.ellipse([xx-sz,yy-sz*0.6,xx+sz,yy+sz*0.6],fill=(c,c,c,a))
    img.convert('RGB').save('burn_f/%04d.png'%k)
print(S1-S0)
