ZW=1.45
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np, math, os
from scipy import ndimage
plate=Image.open('ampplate.png').convert('RGB'); P=np.array(plate).astype(float); W,H=plate.size
KC=(595,657)
PANEL=(549,790)
# --- renumber the dial 0..11 and remove the baked-in pointer ---
yy,xx=np.mgrid[0:H,0:W]; r=np.hypot(xx-KC[0],yy-KC[1])
lum=P.mean(2)
ring=(r>80)&(r<125)&(lum<110)&(P[...,2]-P[...,0]<25)
ring=ndimage.binary_dilation(ring,iterations=2)&(r>79)&(r<128)
med=ndimage.median_filter(P,size=(1,31,1))
clean=P.copy(); panel=np.array([182,183,182.])
PB0,PB1=PANEL
ann=(r>80)&(r<135)&(yy>PB0+2)&(yy<PB1-2)
tex=np.zeros_like(P)
for y in range(H):
    rowsrc=P[y,300:440]; tex[y]=np.resize(rowsrc,(W,3))
clean[ann]=tex[ann]
ptr=(r<58)&(lum>150)
knobcol=np.median(P[(r<45)&(r>8)&(lum<90)],axis=0)
clean[ndimage.binary_dilation(ptr,iterations=3)&(r<60)]=knobcol
base=Image.fromarray(clean.astype(np.uint8))
f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',17)
d=ImageDraw.Draw(base)
ANG=lambda v: -150+300*v/11
for v in range(12):
    a=math.radians(ANG(v)); x=KC[0]+100*math.sin(a); y=KC[1]-100*math.cos(a)
    t=str(v); w,h=d.textbbox((0,0),t,font=f)[2:]
    d.text((x-w/2,y-h/2-2),t,font=f,fill=(255,40,40) if v==11 else (25,25,25))

FING=Image.open('finger.png'); FS=0.42
FING=FING.resize((int(FING.width*FS),int(FING.height*FS)),Image.LANCZOS)
from PIL import ImageOps
FINGM=ImageOps.mirror(FING)
def knob_frame(deg,hand=None):
    im=base.copy(); dr=ImageDraw.Draw(im); a=math.radians(deg)
    x1,y1=KC[0]+16*math.sin(a),KC[1]-16*math.cos(a); x2,y2=KC[0]+46*math.sin(a),KC[1]-46*math.cos(a)
    dr.line([(x1,y1),(x2,y2)],fill=(245,245,245),width=7)
    if hand is not None:
        hd,off=hand                       # hand angle (deg, clockwise from up) and how far out it has withdrawn (px)
        b=math.radians(hd); R=58+off
        px,py=KC[0]+R*math.sin(b),KC[1]-R*math.cos(b)
        dx,dy=-math.sin(b),math.cos(b); phi=math.degrees(math.atan2(dy,dx))
        f=FING.rotate(-phi,resample=Image.BICUBIC) if math.sin(b)<=0 else FINGM.rotate(-(phi-180),resample=Image.BICUBIC)
        im=im.convert('RGBA'); im.alpha_composite(f,(int(px-f.width/2),int(py-f.height/2)))
    return im
def zoom(im,cx,cy,cw):
    cw=int(cw*ZW); ch=int(cw*9/16); cx=min(max(cx,cw/2),W-cw/2); cy=min(max(cy,ch/2),H-ch/2)
    box=(int(cx-cw/2),int(cy-ch/2),int(cx+cw/2),int(cy+ch/2))
    return im.crop(box).resize((1920,1080),Image.LANCZOS).filter(ImageFilter.UnsharpMask(2,80,2))
os.makedirs('wide/ins_f',exist_ok=True); n=0
def save(im):
    global n; im.convert('RGB').save('wide/ins_f/%04d.png'%n); n+=1
# --- shot A: plug in ---
src=np.array(Image.open('amp1-0.png').convert('RGB').resize((W,H))).astype(float)
m=np.abs(src-P).sum(2)>45; m=ndimage.binary_opening(m,iterations=2)
lab,k=ndimage.label(m); s=ndimage.sum(m,lab,range(1,k+1)); m=lab==(1+int(np.argmax(s))); m=ndimage.binary_fill_holes(m)
hand=Image.fromarray(np.dstack([src,ndimage.gaussian_filter(m.astype(float),1)*255]).astype(np.uint8),'RGBA')
SOCK=(100,648); TIP=(234,592)
e=lambda x:x*x*(3-2*x)
for i in range(24):                      # 0.8 s: hand brings plug to the socket
    t=e(i/23); dx=(SOCK[0]-TIP[0]+18)*t; dy=(SOCK[1]-TIP[1]-40)*t
    im=knob_frame(ANG(0)).convert('RGBA'); im.alpha_composite(hand,(int(dx),int(dy)))
    save(zoom(im,360,700,500))
ins=knob_frame(ANG(0)).convert('RGB'); dr=ImageDraw.Draw(ins)       # plugged-in: silver collar in the socket, cable hanging
dr.ellipse([SOCK[0]-24,SOCK[1]-24,SOCK[0]+24,SOCK[1]+24],fill=(200,202,206),outline=(20,20,20),width=4)
dr.ellipse([SOCK[0]-13,SOCK[1]-13,SOCK[0]+13,SOCK[1]+13],fill=(150,152,158),outline=(20,20,20),width=3)
dr.line([(SOCK[0],SOCK[1]+20),(SOCK[0]+6,SOCK[1]+140),(SOCK[0]+30,H)],fill=(20,20,22),width=16)
for i in range(16):                      # click + small jolt, hold
    j=int(6*math.exp(-i/3)*math.sin(i*2.5))
    save(zoom(ins,360+j,700,500))
# --- shot B: knob to 11, turned by his hand in three twists ---
GH=Image.open('griphand.png')
def kf(knob,twist,off=0,lift=0):
    im=knob_frame(knob).convert('RGBA')
    h=GH.rotate(-twist,center=KC,resample=Image.BICUBIC)
    if off or lift: t=Image.new('RGBA',h.size,(0,0,0,0)); t.paste(h,(int(off*0.6),int(-off-lift)),h); h=t
    im.alpha_composite(h); return im
Z=lambda im: save(zoom(im,KC[0],KC[1]+20,360))
A0,A10,A11=ANG(0),ANG(10),ANG(11)
for i in range(8): Z(kf(A0,-50,220*(1-e((i+1)/8))))
k=A0
for seg in range(2):
    for i in range(12): t=e((i+1)/12); Z(kf(k+100*t,-50+100*t))
    k+=100
    for i in range(6): t=e((i+1)/6); Z(kf(k,50-100*t,0,10*math.sin(math.pi*t)))
for i in range(9): t=e((i+1)/9); Z(kf(k+(A10-k)*t,-50+(A10-k)*t))
tw=-50+(A10-k)
for i in range(6): Z(kf(A10,tw))
for i in range(3): t=(i+1)/3; Z(kf(A10+(A11-A10)*t,tw+(A11-A10)*t))
tw+=A11-A10
for i in range(8): Z(kf(A11,tw))
for i in range(8): Z(kf(A11,tw,240*e((i+1)/8)))
print(n)
