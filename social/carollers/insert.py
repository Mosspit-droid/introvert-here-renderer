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
base.save('ampplate11.png')
def knob_frame(deg):
    im=base.copy(); dr=ImageDraw.Draw(im); a=math.radians(deg)
    x1,y1=KC[0]+16*math.sin(a),KC[1]-16*math.cos(a); x2,y2=KC[0]+46*math.sin(a),KC[1]-46*math.cos(a)
    dr.line([(x1,y1),(x2,y2)],fill=(245,245,245),width=7); return im
def zoom(im,cx,cy,cw):
    ch=int(cw*16/9); box=(int(cx-cw/2),int(cy-ch/2),int(cx+cw/2),int(cy+ch/2))
    return im.crop(box).resize((1080,1920),Image.LANCZOS).filter(ImageFilter.UnsharpMask(2,80,2))
os.makedirs('ins_f',exist_ok=True); n=0
def save(im):
    global n; im.convert('RGB').save('ins_f/%04d.png'%n); n+=1
# --- shot A: plug in ---
src=np.array(Image.open('amp1-0.png').convert('RGB').resize((W,H))).astype(float)
m=np.abs(src-P).sum(2)>45; m=ndimage.binary_opening(m,iterations=2)
lab,k=ndimage.label(m); s=ndimage.sum(m,lab,range(1,k+1)); m=lab==(1+int(np.argmax(s))); m=ndimage.binary_fill_holes(m)
hand=Image.fromarray(np.dstack([src,ndimage.gaussian_filter(m.astype(float),1)*255]).astype(np.uint8),'RGBA')
SOCK=(100,648); TIP=(234,592)
e=lambda x:x*x*(3-2*x)
for i in range(24):                      # 0.8 s: hand brings plug to the socket
    t=e(i/23); dx=(SOCK[0]-TIP[0]+18)*t; dy=(SOCK[1]-TIP[1]-40)*t
    im=base.copy().convert('RGBA'); im.alpha_composite(hand,(int(dx),int(dy)))
    save(zoom(im,230,690,420))
ins=base.copy(); dr=ImageDraw.Draw(ins)       # plugged-in: silver collar in the socket, cable hanging
dr.ellipse([SOCK[0]-24,SOCK[1]-24,SOCK[0]+24,SOCK[1]+24],fill=(200,202,206),outline=(20,20,20),width=4)
dr.ellipse([SOCK[0]-13,SOCK[1]-13,SOCK[0]+13,SOCK[1]+13],fill=(150,152,158),outline=(20,20,20),width=3)
dr.line([(SOCK[0],SOCK[1]+20),(SOCK[0]+6,SOCK[1]+140),(SOCK[0]+30,H)],fill=(20,20,22),width=16)
for i in range(16):                      # click + small jolt, hold
    j=int(6*math.exp(-i/3)*math.sin(i*2.5))
    save(zoom(ins,230+j,690,420))
# --- shot B: knob to 11 ---
for i in range(10): save(zoom(knob_frame(ANG(0)),KC[0],KC[1]+20,360))
for i in range(30):
    t=e(i/29); save(zoom(knob_frame(ANG(0)+(ANG(10)-ANG(0))*t),KC[0],KC[1]+20,360))
for i in range(8): save(zoom(knob_frame(ANG(10)),KC[0],KC[1]+20,360))
for i in range(4): save(zoom(knob_frame(ANG(10)+(ANG(11)-ANG(10))*(i+1)/4),KC[0],KC[1]+20,360))
for i in range(18): save(zoom(knob_frame(ANG(11)),KC[0],KC[1]+20,360))
print(n)
