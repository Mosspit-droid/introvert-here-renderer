from PIL import Image, ImageDraw, ImageFont
import glob
OW,OH=1080,1920; FPS=24
fs=sorted(glob.glob('v4/h/*.png')); LAST=int(3.6*FPS)
base=Image.open('v4/h/%04d.png'%LAST).convert('RGBA')
F='/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf'; txt="Wipe your feet."
bx,by,bw,bh=90,900,580,175; tip=(318,1180)
def bubble(scale):
    ov=Image.new('RGBA',(OW,OH),(0,0,0,0)); d=ImageDraw.Draw(ov)
    cx,cy=bx+bw/2,by+bh/2; w,h=bw*scale,bh*scale; lw=7; K=(20,20,26,255)
    t0=(cx-45*scale,cy+h/2-12); t1=(cx+20*scale,cy+h/2-12); t2=(cx+(tip[0]-cx)*scale,cy+h/2+(tip[1]-cy-h/2)*scale)
    d.polygon([t0,t1,t2],fill=(255,255,255,255)); d.line([t0,t2,t1],fill=K,width=lw)
    d.ellipse([cx-w/2,cy-h/2,cx+w/2,cy+h/2],fill=(255,255,255,255),outline=K,width=lw)
    d.polygon([(t0[0]+7,t0[1]-6),(t1[0]-7,t1[1]-6),((t0[0]+t1[0])/2,t0[1]+16)],fill=(255,255,255,255))
    if scale>0.9:
        f=ImageFont.truetype(F,int(64*scale)); bb=d.textbbox((0,0),txt,font=f)
        d.text((cx-(bb[2]-bb[0])/2-bb[0],cy-(bb[3]-bb[1])/2-bb[1]),txt,font=f,fill=K)
    return ov
n=LAST+1+int(0.7*FPS); pop=[0.6,0.95,1.08,1.0]
for k in range(int(3.0*FPS)):
    fr=base.copy(); fr.alpha_composite(bubble(pop[k] if k<4 else 1.0)); fr.convert('RGB').save('v4/h/%04d.png'%n); n+=1
fr.convert('RGB').crop((0,700,1080,1500)).save('/tmp/claude-0/-home-user-introvert-here-renderer/4ab629f5-a09c-57e5-b099-991498568ce9/scratchpad/bub.png')
