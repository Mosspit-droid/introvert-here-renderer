import cv2, numpy as np
from PIL import Image, ImageDraw, ImageFont
S=2000; k=S/1254
im=cv2.resize(cv2.imread("/root/.claude/uploads/20e9d7d1-a197-59e9-a99e-cdad943e4ff1/0f6ac916-image.png"),(S,S),interpolation=cv2.INTER_LANCZOS4)
lay=np.full((S,S,3),255,np.uint8)
def put(f,x0,y0,x1,y1):
    x0,y0,x1,y1=[int(round(v*k)) for v in (x0,y0,x1,y1)]
    p=cv2.resize(cv2.imread(f),(x1-x0,y1-y0),interpolation=cv2.INTER_AREA); lay[y0:y1,x0:x1]=p
put("pshot-a4-4.png",30,164,468,780); put("pshot-a4-7.png",72,231,510,851); put("pshot-a4-6.png",113,297,552,915)
put("pshot-a5-7.png",607,214,889,627); put("pshot-a5-8.png",919,214,1198,626)
# door hanger words
pl=Image.fromarray(cv2.cvtColor(lay,cv2.COLOR_BGR2RGB)); d=ImageDraw.Draw(pl); f=ImageFont.truetype("m8.ttf",int(23*k)); f2=ImageFont.truetype("m5.ttf",int(11*k))
cx=1036*k
for t,y in [("DO NOT",905),("DISTURB.",937)]: d.text((cx,y*k),t,font=f,fill=(26,26,26),anchor="mm")
d.text((cx,1090*k),"Introvert Here",font=f2,fill=(110,110,110),anchor="mm")
lay=cv2.cvtColor(np.array(pl),cv2.COLOR_RGB2BGR)
paper=((im.min(2)>170)&((im.max(2).astype(int)-im.min(2))<30)).astype(np.float32)
paper=cv2.GaussianBlur(paper,(3,3),0)[...,None]
out=im.astype(np.float32)*(lay.astype(np.float32)/255*paper+(1-paper))
cv2.imwrite("listing/06-printables.jpg",np.clip(out,0,255).astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,92])
