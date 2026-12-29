"""Throwaway round 2: calmer shape guess, softer wrap, before/after."""
import sys, cv2, numpy as np
sys.argv=[sys.argv[0],sys.argv[1]]
src=open(sys.argv[1]+"/glow_round1.py").read().split("# x,y as")[0]; exec(src)
def normals2(gray,mask):
    d=cv2.distanceTransform(mask.astype(np.uint8),cv2.DIST_L2,5); r=max(d.max(),1)
    h=cv2.GaussianBlur(np.sqrt(np.clip(r*r-(r-d)**2,0,None)),(0,0),5)
    g=cv2.bilateralFilter(gray.astype(np.float32),9,28,5); g=cv2.GaussianBlur(g,(0,0),1.6)
    det=g-cv2.GaussianBlur(gray,(0,0),16)
    # grainy areas (sand, sculpted texture) have no readable form: fade the detail there
    grain=cv2.GaussianBlur(np.abs(gray-cv2.GaussianBlur(gray,(0,0),1.5)),(0,0),8)
    det*=np.clip(1.5-grain/6,.15,1)
    gy,gx=np.gradient((h*.8+det*.09).astype(np.float32))
    n=np.dstack([-gx,gy,np.full_like(gx,.9)]); return (n/np.linalg.norm(n,axis=-1,keepdims=True)).astype(np.float32)
CASES=[("angle_01",738,1800,(60,255,70),None),("angle_05",1008,985,(255,70,20),None),("angle_08",738,742,(60,200,255),None),("angle_05",1008,985,(70,255,60),"coloured.png")]
for k,(name,sx,sy,col,cb) in enumerate(CASES):
    rgb,a=load_image(f"{R}/fixtures/rat-ogre/{name}.png"); H,W=rgb.shape[:2]
    res=analyze(rgb,a,DEFAULT_PALETTE); m=res.mask; base=res.preview_rgb.astype(np.float32)
    if cb:
        c0=cv2.imread(f"{OUT}/{cb}")[...,::-1]; print("coloured",c0.shape,rgb.shape)
        if c0.shape!=rgb.shape: print("size differs, skipped"); continue
        base=c0.astype(np.float32)
    base[~m]=0
    x,y=sx*W/1542,sy*H/2048; reach=.14*H
    gray=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY).astype(np.float32)
    yy,xx=np.mgrid[0:H,0:W]; dist=np.hypot(xx-x,yy-y)
    n=normals2(gray,m); L=np.dstack([x-xx,yy-y,np.full(dist.shape,.18*reach)]); L/=np.linalg.norm(L,axis=-1,keepdims=True)
    face=np.clip(((n*L).sum(-1)+.12)/1.12,0,1)
    fall=1/(1+(dist/reach)**2)*np.clip(1-dist/(3.5*reach),0,1)
    near=np.exp(-(dist/(.03*H))**2)
    t=(np.clip(1.7*np.maximum(face,near)*fall,0,1)*m)[...,None]
    c=np.array(col,np.float32); hot=c+(255-c)*np.clip((t-.7)/.3,0,1)*.5
    out=255-(255-base*.5)*(255-hot*t)/255
    core=np.exp(-(dist/(.014*H))**2)[...,None]*m[...,None]; out=out*(1-core)+core*(c*.3+255*.7)
    ys,xs=np.where(m); s=slice(max(ys.min()-10,0),ys.max()+10),slice(max(xs.min()-10,0),xs.max()+10)
    pair=np.hstack([base[s],out[s]]); cv2.imwrite(f"{OUT}/r2_{k+1}_{name}.png",np.clip(pair,0,255).astype(np.uint8)[...,::-1])
