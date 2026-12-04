from PIL import Image, ImageDraw, ImageFont
import glob, json
S='/tmp/claude-0/-home-user-introvert-here-renderer/4ab629f5-a09c-57e5-b099-991498568ce9/scratchpad/srv/'
FB='/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf'; FS='/usr/share/fonts/opentype/inter/Inter-SemiBold.otf'
W,H=1080,1920; FPS=30; BG=(253,232,179); INK=(28,24,30)
tv=Image.open('title-card.png').convert('RGB'); art=tv.crop((0,570,1080,1040))
def text(im,s,y,size,font=FB,col=INK,alpha=255):
    ov=Image.new('RGBA',im.size,(0,0,0,0)); dd=ImageDraw.Draw(ov); f=ImageFont.truetype(font,size)
    for i,line in enumerate(s.split('\n')):
        bb=dd.textbbox((0,0),line,font=f); dd.text(((W-(bb[2]-bb[0]))/2-bb[0],y+i*int(size*1.2)),line,font=f,fill=col+(alpha,))
    im.alpha_composite(ov)
def clipframes(lv,a,b):
    fs=sorted(glob.glob(S+f'auto_{lv}_b/*.jpg')); ts=json.load(open(S+f'auto_{lv}_b/ts.json')); t0=ts[0]; out=[]; j=0
    for k in range(int((b-a)*FPS)):
        t=t0+a+k/FPS
        while j+1<len(ts) and ts[j+1]<=t: j+=1
        out.append(fs[j])
    return out
e=lambda x:max(0,min(1,x))**2*(3-2*max(0,min(1,x)))
n=0
def save(im):
    global n; im.convert('RGB').save('f/%05d.png'%n); n+=1
for k in range(int(2.4*FPS)):
    t=k/FPS; im=Image.new('RGBA',(W,H),BG+(255,))
    z=1+0.04*t/2.4; a2=tv.resize((int(W*z),int(H*z)),Image.LANCZOS); im.paste(a2,(int((W-W*z)/2),int((H-H*z)/2)))
    text(im,'Hoodini has\na game now.',1240,92,alpha=int(255*e((t-0.5)/0.4))); save(im)
CL=[(0,1.0,4.0,170,'Collect the keys.'),(0,9.6,12.0,170,'Keep your hood up.'),(1,2.6,4.6,90,'Dodge the small talk.'),(1,7.6,9.6,90,'Avoid eye contact.'),(1,13.2,15.2,90,'Get home. Alone.')]
smallart=art.resize((540,235),Image.LANCZOS)
for lv,a,b,x0,cap in CL:
    for fp in clipframes(lv,a,b):
        im=Image.new('RGBA',(W,H),BG+(255,))
        g=Image.open(fp).convert('RGB').crop((x0,0,x0+720,720)).resize((1080,1080),Image.LANCZOS)
        im.paste(g,(0,420)); ImageDraw.Draw(im).rectangle([0,420,1079,1499],outline=INK,width=8)
        text(im,cap,215,86); im.paste(smallart,(270,1590)); save(im)
for k in range(int(2.8*FPS)):
    t=k/FPS; im=Image.new('RGBA',(W,H),BG+(255,)); im.paste(tv,(0,0))
    text(im,'Free to play.',1150,92,alpha=int(255*e(t/0.4)))
    text(im,'introverthere.com',1290,62,font=FS,alpha=int(255*e((t-0.5)/0.4))); save(im)
print(n,n/FPS)
