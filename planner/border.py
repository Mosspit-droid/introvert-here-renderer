# Give drawn stickers a white sticker border like Barry's Hoodini art.
import sys
from PIL import Image, ImageFilter
import numpy as np
from scipy import ndimage as nd
for p in sys.argv[1:]:
    im=Image.open(p).convert("RGBA"); a=np.array(im)
    pad=30; big=np.zeros((a.shape[0]+2*pad,a.shape[1]+2*pad,4),np.uint8); big[pad:-pad,pad:-pad]=a
    m=nd.binary_fill_holes(big[:,:,3]>40)
    yy,xx=np.ogrid[-16:17,-16:17]; disk=xx*xx+yy*yy<=16*16
    m=nd.binary_closing(nd.binary_dilation(m,structure=disk),iterations=6)
    m=nd.binary_fill_holes(m)
    wa=np.array(Image.fromarray((m*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2)))
    white=Image.new("RGBA",(big.shape[1],big.shape[0]),(255,255,255,0)); w=np.array(white); w[:,:,3]=wa
    out=Image.alpha_composite(Image.fromarray(w),Image.fromarray(big))
    out=out.crop(out.getbbox()); out.save(p)
