"""Throwaway: glow on a single photo, no real normals."""
import sys, cv2, numpy as np
R="."  # run from the repo root; sys.path.insert(0,R+"/src")
from mini_highlight_advisor.masking import load_image
from mini_highlight_advisor.pipeline import analyze
from mini_highlight_advisor.palette import DEFAULT_PALETTE
from mini_highlight_advisor.osl import osl_field
OUT=sys.argv[1]
def normals(gray,mask):
    # broad form: inflate the silhouette; detail: treat fine brightness as height
    d=cv2.distanceTransform(mask.astype(np.uint8),cv2.DIST_L2,5)
    r=max(d.max(),1); h=np.sqrt(np.clip(r*r-(r-d)**2,0,None))
    h=cv2.GaussianBlur(h,(0,0),6)
    g=cv2.GaussianBlur(gray,(0,0),1.2); det=g-cv2.GaussianBlur(gray,(0,0),14)
    H=h*0.9+det*0.10
    gy,gx=np.gradient(H.astype(np.float32))
    n=np.dstack([-gx,gy,np.full_like(gx,.8)]); return (n/np.linalg.norm(n,axis=-1,keepdims=True)).astype(np.float32)
# x,y as a fraction of the original 1542x2048 frame
CASES=[("angle_01",738,1800,(60,255,70),"skull on base"),("angle_05",1008,985,(255,70,20),"eye lens"),("angle_08",738,742,(60,200,255),"lamp on back")]
for name,sx,sy,col,_ in CASES:
    rgb,a=load_image(f"{R}/fixtures/rat-ogre/{name}.png"); H,W=rgb.shape[:2]
    res=analyze(rgb,a,DEFAULT_PALETTE); m=res.mask; base=res.preview_rgb.astype(np.float32)
    base[~m]=0
    x,y=sx*W/1542,sy*H/2048; reach=.17*H
    gray=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY).astype(np.float32)
    yy,xx=np.mgrid[0:H,0:W]; dist=np.hypot(xx-x,yy-y)
    fall=1/(1+(dist/reach)**2)*np.clip(1-dist/(3.2*reach),0,1)
    lum=np.clip((gray-np.percentile(gray[m],3))/(np.ptp(np.percentile(gray[m],[3,97]))),0,1)
    fields={"distance only":fall, "distance + brightness":fall*(.15+1.0*lum),
            "distance + guessed shape":osl_field(normals(gray,m),m,x,y,.22*reach,reach,1.6)*np.clip(1-dist/(3.2*reach),0,1)*(.45+.75*lum)}
    c=np.array(col,np.float32)
    tiles=[base]
    for f in fields.values():
        f=np.clip(f,0,1)*m; t=f[...,None]
        hot=c+(255-c)*np.clip((t-.6)/.4,0,1)*.6
        light=hot*t
        out=255-(255-base*.45)*(255-light)/255
        halo=np.exp(-(dist/(.02*H))**2)[...,None]; out=out*(1-halo)+halo*(c*.35+255*.65)
        tiles.append(out)
    ys,xs=np.where(m); s=slice(max(ys.min()-10,0),ys.max()+10),slice(max(xs.min()-10,0),xs.max()+10)
    row=np.hstack([cv2.copyMakeBorder(np.clip(t[s],0,255).astype(np.uint8),34,4,4,4,cv2.BORDER_CONSTANT,value=(30,30,30)) for t in tiles])
    w=row.shape[1]//4
    for i,l in enumerate(["no glow",*fields]): cv2.putText(row,l,(i*w+8,23),cv2.FONT_HERSHEY_SIMPLEX,.55,(255,255,255),1,cv2.LINE_AA)
    cv2.imwrite(f"{OUT}/{name}.png",row[...,::-1]); print(name,row.shape)
