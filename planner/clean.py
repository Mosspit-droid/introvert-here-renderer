import sys
from PIL import Image, ImageFilter
import numpy as np
from scipy import ndimage as nd
U="/root/.claude/uploads/20e9d7d1-a197-59e9-a99e-cdad943e4ff1/"
M=[("stand","422d7992"),("walk","d6b87893"),("tea","d49a1af1"),("dnd","f5c57e3e"),("write","3b704899"),("duvet","8e054a85"),("shrug","95aa7d80"),("headphones-walk","c78fe5de"),("beanbag","70d83cad"),("wave","27f673eb"),("headphones","f0b68cd8")]
for n,f in M:
    im=Image.open(U+f+"-image.png").convert("RGBA"); a=np.array(im)
    rgb=a[:,:,:3].astype(int); al=a[:,:,3]
    m=al>140
    lab,k=nd.label(m); sizes=nd.sum(m,lab,range(1,k+1)); keep=lab==(1+int(np.argmax(sizes)))
    keep=nd.binary_fill_holes(keep); keep=nd.binary_opening(keep,iterations=2)
    lab,k=nd.label(keep); sizes=nd.sum(keep,lab,range(1,k+1)); keep=lab==(1+int(np.argmax(sizes)))
    na=Image.fromarray((keep*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
    out=np.array(im); out[:,:,3]=np.array(na)
    # anything inside the shape that was semi-transparent white edge: force opaque white-ish stays
    o=Image.fromarray(out); bb=o.getbbox(); o=o.crop(bb)
    pad=20; c=Image.new("RGBA",(o.width+2*pad,o.height+2*pad),(0,0,0,0)); c.paste(o,(pad,pad))
    c.save(f"hoodini-hi/hoodini-{n}.png",optimize=True); print(n,c.size)
