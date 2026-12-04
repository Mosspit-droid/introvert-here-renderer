from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np
from scipy import ndimage as nd
OW,OH=1080,1920; FPS=24; LAST=int(3.6*FPS)
base=Image.open('v4/h/%04d.png'%LAST).convert('RGBA')
F='/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf'; txt="Wipe your feet."
bx,by,bw,bh=135,1000,380,112; tip=(318,1180)
SS=3   # supersample for smooth edges
def bubble(scale):
    cx,cy=bx+bw/2,by+bh/2; w,h=bw*scale,bh*scale
    t0=(cx-30*scale,cy+h*0.3); t1=(cx+16*scale,cy+h*0.3); t2=(cx+(tip[0]-cx)*scale,cy+h/2+(tip[1]-cy-h/2)*scale)
    m=Image.new('L',(OW*SS,OH*SS),0); d=ImageDraw.Draw(m)
    d.ellipse([(cx-w/2)*SS,(cy-h/2)*SS,(cx+w/2)*SS,(cy+h/2)*SS],fill=255)
    d.polygon([(x*SS,y*SS) for x,y in (t0,t1,t2)],fill=255)
    shape=np.asarray(m)>0
    outer=nd.binary_dilation(shape,iterations=5*SS)
    rgba=np.zeros((OH*SS,OW*SS,4),np.uint8)
    rgba[outer]=(20,20,26,255); rgba[shape]=(255,255,255,255)
    ov=Image.fromarray(rgba).resize((OW,OH),Image.LANCZOS)
    if scale>0.9:
        dd=ImageDraw.Draw(ov); f=ImageFont.truetype(F,int(44*scale)); bb=dd.textbbox((0,0),txt,font=f)
        dd.text((cx-(bb[2]-bb[0])/2-bb[0],cy-(bb[3]-bb[1])/2-bb[1]),txt,font=f,fill=(20,20,26,255))
    return ov
pop=[0.6,0.95,1.08,1.0]; cache={s:bubble(s) for s in set(pop)}
n=LAST+1+int(0.7*FPS)
for k in range(int(3.0*FPS)):
    fr=base.copy(); fr.alpha_composite(cache[pop[k] if k<4 else 1.0]); fr.convert('RGB').save('v4/h/%04d.png'%n); n+=1
fr.convert('RGB').crop((0,800,1080,1500)).save('/tmp/claude-0/-home-user-introvert-here-renderer/4ab629f5-a09c-57e5-b099-991498568ce9/scratchpad/bub.png')
