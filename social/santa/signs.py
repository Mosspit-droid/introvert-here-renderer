from PIL import Image, ImageDraw, ImageFont
OL=(28,30,38); BOARD=(236,224,196); BOARD2=(214,196,160); INK=(150,32,30); INK2=(40,40,48)
F1='/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf'; F2='/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'
def plaque(w,h,text,font,ink,board,rot,lw):
    pad=int(lw*1.5); im=Image.new('RGBA',(w+pad*2,h+pad*2),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle([pad,pad,pad+w,pad+h],radius=int(h*0.18),fill=board+(255,),outline=OL+(255,),width=lw)
    size=int(h*(0.62 if '\n' not in text else 0.4))
    while True:
        f=ImageFont.truetype(font,size); bb=d.multiline_textbbox((0,0),text,font=f,align='center',spacing=int(size*0.1))
        if (bb[2]-bb[0]<w*0.86 and bb[3]-bb[1]<h*0.84) or size<6: break
        size-=1
    tw,th=bb[2]-bb[0],bb[3]-bb[1]
    d.multiline_text((pad+(w-tw)/2-bb[0],pad+(h-th)/2-bb[1]),text,font=f,fill=ink+(255,),align='center',spacing=int(size*0.1))
    return im.rotate(rot,resample=Image.BICUBIC,expand=True)
def draw(src,out,cx,wb,dw,s):
    im=Image.open(src).convert('RGBA'); d=ImageDraw.Draw(im); lw=max(2,int(3*s)); sl=max(2,lw//2+1)
    w1=int(dw*0.92); h1=int(w1*0.30); p1=plaque(w1,h1,'NO CALLERS',F1,INK,BOARD,1.5,lw)
    y1=int(wb+dw*0.07)
    for k in (-1,1): d.line([(cx+k*w1*0.08,wb-lw*2),(cx+k*w1*0.3,y1+lw*8)],fill=OL+(255,),width=sl)
    im.alpha_composite(p1,(int(cx-p1.width/2),y1))
    w2=int(dw*0.90); h2=int(w2*0.32); p2=plaque(w2,h2,'UNLESS BY\nCHIMNEY',F1,INK2,BOARD2,-3.5,lw)
    y2=int(y1+p1.height+dw*0.05)
    for k in (-1,1): d.line([(cx+k*w1*0.3,y1+p1.height-lw*2),(cx+k*w2*0.3,y2+lw*8)],fill=OL+(255,),width=sl)
    im.alpha_composite(p2,(int(cx-p2.width/2),y2))
    im.convert('RGB').save(out); return y1,y2+p2.height
if __name__=='__main__':
    print(draw('Ev4.png','Ev4s.png',425*4,893*4,125*4,4))
    print(draw('Ew4.png','Ew4s.png',667*4,496*4,75*4,2.4))
