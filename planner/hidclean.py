# Barry's hi-res hiding-place art: split, clean speckles, strip the white sticker border so he sits flush on page edges.
from PIL import Image, ImageFilter
import numpy as np
from scipy import ndimage as nd
U="/root/.claude/uploads/20e9d7d1-a197-59e9-a99e-cdad943e4ff1/"
def comps(a):
    m=a[:,:,3]>140; lab,k=nd.label(m); s=nd.sum(m,lab,range(1,k+1)); return lab,np.argsort(s)[::-1]+1
def finish(a,keep,strip,H,name):
    keep=nd.binary_fill_holes(keep)
    if strip:
        rgb=a[:,:,:3].astype(int); white=(rgb.min(2)>165)&keep
        lab,k=nd.label(white|~keep); bg=lab[0,0]
        keep=keep&~(lab==bg); keep=nd.binary_opening(keep,iterations=2)
        l2,k2=nd.label(keep); s=nd.sum(keep,l2,range(1,k2+1)); keep=l2==1+int(np.argmax(s))
        keep=nd.binary_erosion(keep,iterations=1)
    al=np.array(Image.fromarray((keep*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.0)))
    o=a.copy(); o[:,:,3]=al; im=Image.fromarray(o); im=im.crop(im.getbbox())
    im=im.resize((round(im.width*H/im.height),H),Image.LANCZOS); im.save(name,optimize=True); print(name,im.size)
a=np.array(Image.open(U+"d8a9d95f-image.png").convert("RGBA")); lab,o=comps(a)
for i in o[:2]:
    xs=np.where(lab==i)[1]; finish(a,lab==i,True,500 if xs.min()<300 else 480,"hid-side.png" if xs.min()<300 else "hid-ledge.png")
a=np.array(Image.open(U+"54469c73-image.png").convert("RGBA")); lab,o=comps(a)
for i in o[:2]:
    xs=np.where(lab==i)[1]; finish(a,lab==i,False,500,"hid-shadow.png" if xs.min()<300 else "hid-glow.png")
