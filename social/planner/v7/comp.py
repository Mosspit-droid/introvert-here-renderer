from PIL import Image, ImageFilter, ImageDraw
import numpy as np, math, sys
ANG=float(sys.argv[1]) if len(sys.argv)>1 else -40
SC=float(sys.argv[2]) if len(sys.argv)>2 else 4.6
CUTX=int(sys.argv[3]) if len(sys.argv)>3 else 610
axe=Image.open('axe-cut.png')
big=axe.resize((int(axe.width*SC/2),int(axe.height*SC/2)),Image.LANCZOS)   # SC relative to the half-scale preview
rot=big.rotate(ANG,expand=True,resample=Image.BICUBIC)
A=np.array(rot).astype(float); al=A[...,3]/255
# find the left blade edge: leftmost opaque column region in the upper part
ys,xs=np.where(al>0.5)
top=ys.min(); bot=ys.max()
# head region = top 25% of the rotated axe height
hm=al.copy(); hm[int(top+0.28*(bot-top)):]=0
hy,hx=np.where(hm>0.5)
lx=hx.min()
col=np.where(hm[:,lx:lx+6].max(1)>0.5)[0]
print('rot size',rot.size,'left edge x',lx,'edge y',col.min(),col.max())
np.save('axe_meta.npy',np.array([lx,col.min(),col.max()]))
rot.save('axe-rot.png')
