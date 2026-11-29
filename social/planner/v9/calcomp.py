from PIL import Image, ImageFilter
import numpy as np, sys
from scipy import ndimage
def calendar_layer(src_path, out_size=1024, X=170, Y=220, WID=360):
    src=np.array(Image.open(src_path).convert('RGB').resize((1024,1024))).astype(float)
    wall=np.array(Image.open('../v8/widewall-0.png').convert('RGB').resize((1024,1024))).astype(float)
    m=np.abs(src-wall).sum(2)>40
    m[:150]=False                                     # drop the lamp
    m=ndimage.binary_opening(m,iterations=1); m=ndimage.binary_fill_holes(ndimage.binary_closing(m,iterations=3))
    lab,n=ndimage.label(m); s=ndimage.sum(m,lab,range(1,n+1)); m=lab==(1+int(np.argmax(s)))
    ys,xs=np.where(m); box=(xs.min(),ys.min(),xs.max()+1,ys.max()+1)
    ref=np.median(wall[box[1]:box[3],box[0]:box[2]].reshape(-1,3),axis=0)   # source light colour on the wall
    wl=ndimage.gaussian_filter(wall,(25,25,0))[box[1]:box[3],box[0]:box[2]]
    norm=wl/wl.mean((0,1))                                                     # spatial light pattern of the old lamp
    crop=src[box[1]:box[3],box[0]:box[2]]/(ref*np.clip(norm,0.25,3))          # remove source lighting, pixel by pixel
    al=(m[box[1]:box[3],box[0]:box[2]]*255).astype(np.uint8)
    h=int(WID*(box[3]-box[1])/(box[2]-box[0]))
    C=np.array(Image.fromarray(np.clip(crop*128,0,255).astype(np.uint8)).resize((WID,h),Image.LANCZOS)).astype(float)/128
    A=np.array(Image.fromarray(al).resize((WID,h),Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.7))).astype(float)/255
    return C,A,(X,Y,WID,h),ref
def comp(src_path, wall_path, out, X=170, Y=220, WID=360, shadow=True):
    T=np.array(Image.open(wall_path).convert('RGB').resize((1024,1024))).astype(float)
    C,A,(x,y,w,h),ref=calendar_layer(src_path,X=X,Y=Y,WID=WID)
    light=T[y:y+h,x:x+w]
    lum=light.mean(2,keepdims=True)/light.mean()
    sat=(C.max(2)-C.min(2))[...,None]; ks=np.clip((sat-0.25)/0.3,0,1)
    paper_lit=np.clip((C*light*0.9)*(1-ks)+(C*ref*lum*0.95)*ks,0,255)   # paper takes the wall's tint; darts keep their colour
    out_img=T.copy()
    if shadow:
        sh=ndimage.shift(A,(14,10),order=1); sh=ndimage.gaussian_filter(sh,6)*0.45
        out_img[y:y+h,x:x+w]*= (1-sh[...,None])
    out_img[y:y+h,x:x+w]=out_img[y:y+h,x:x+w]*(1-A[...,None])+paper_lit*A[...,None]
    Image.fromarray(np.clip(out_img,0,255).astype(np.uint8)).save(out)
if __name__=='__main__':
    comp('../v8/cal-2darts.png','wall-1.png','close2.png',X=150,Y=260,WID=400)
