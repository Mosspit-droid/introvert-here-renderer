# Put real planner pages onto Barry's green-screen tablet photos.
import cv2, numpy as np
U="/root/.claude/uploads/20e9d7d1-a197-59e9-a99e-cdad943e4ff1/"
S=2000
def order(p):
    p=np.array(p,dtype=np.float32); s=p.sum(1); d=np.diff(p,axis=1).ravel()
    return np.array([p[np.argmin(s)],p[np.argmin(d)],p[np.argmax(s)],p[np.argmax(d)]],dtype=np.float32)
def screen(base_file,page_file,out,bg,rect=False):
    im=cv2.resize(cv2.imread(U+base_file),(S,S),interpolation=cv2.INTER_LANCZOS4).astype(np.float32)
    b,g,r=cv2.split(im)
    m=((g>120)&(g>r+50)&(g>b+50)).astype(np.uint8)
    n,lab,st,_=cv2.connectedComponentsWithStats(m); k=1+np.argmax(st[1:,4]); m=(lab==k).astype(np.uint8)
    cs,_=cv2.findContours(m,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE); hull=cv2.convexHull(max(cs,key=cv2.contourArea))
    peri=cv2.arcLength(hull,True); ap=None
    for e in np.linspace(0.01,0.08,30):
        a=cv2.approxPolyDP(hull,e*peri,True)
        if len(a)==4: ap=a.reshape(4,2); break
    q=order(ap)
    if rect:
        x,y,w0,h0=cv2.boundingRect(m); q=np.array([[x,y],[x+w0,y],[x+w0,y+h0],[x,y+h0]],np.float32)
    w=(np.linalg.norm(q[1]-q[0])+np.linalg.norm(q[2]-q[3]))/2; h=(np.linalg.norm(q[3]-q[0])+np.linalg.norm(q[2]-q[1]))/2
    asp=w/h; H=1600; W=int(H*asp)
    pg=cv2.imread(page_file); ph,pw=pg.shape[:2]; sc=min(W/pw,H/ph)
    pg=cv2.resize(pg,(int(pw*sc),int(ph*sc)),interpolation=cv2.INTER_AREA)
    can=np.full((H,W,3),bg,np.uint8); y0=(H-pg.shape[0])//2; x0=(W-pg.shape[1])//2; can[y0:y0+pg.shape[0],x0:x0+pg.shape[1]]=pg
    src=np.array([[0,0],[W,0],[W,H],[0,H]],np.float32)
    # expand quad 3px so no green rim remains
    c=q.mean(0); q2=c+(q-c)*1.006
    M=cv2.getPerspectiveTransform(src,q2); warp=cv2.warpPerspective(can,M,(S,S),flags=cv2.INTER_AREA).astype(np.float32)
    quad=np.zeros((S,S),np.uint8); cv2.fillConvexPoly(quad,q2.astype(np.int32),1)
    # where the original is green (inside the quad) show the page; keep hands/stylus
    gm=((g>110)&(g>r+35)&(g>b+35)).astype(np.float32)
    gm=cv2.dilate(gm,np.ones((3,3),np.uint8)); gm=np.maximum(gm, (quad*(1-cv2.dilate(((g<=r+35)|(g<=b+35)).astype(np.uint8)*quad,np.ones((1,1),np.uint8)))).astype(np.float32))
    a=cv2.GaussianBlur(gm*quad,(5,5),0)[...,None]
    # despill green on what stays (hand edges)
    sp=np.minimum(im[...,1],np.maximum(im[...,0],im[...,2])*1.05); im2=im.copy(); edge=(cv2.dilate(quad,np.ones((25,25),np.uint8))>0)[...,None]
    im2[...,1]=np.where(edge[...,0],sp,im[...,1])
    outi=warp*0.96*a+im2*(1-a)
    cv2.imwrite("listing/"+out,np.clip(outi,0,255).astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,92]); print(out,q.astype(int).tolist(),round(asp,3))
screen("e3679304-image.png","shot-dark-cover.png","01-desk-cover.jpg",(28,28,30))
screen("6caf44b7-image.png","shot-dark-day-3-2.png","03-sofa-day.jpg",(28,28,30),rect=True)
screen("a22c8041-image.png","shot-light-week-2.png","04-writing-week-light.jpg",(225,231,236),rect=True)
