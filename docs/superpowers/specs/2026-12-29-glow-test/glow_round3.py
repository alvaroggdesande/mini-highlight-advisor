"""Throwaway round 3: the glow lights the painted surface instead of fogging it, with real controls."""
import sys, cv2, numpy as np
OUT0=sys.argv[1]
exec(open(OUT0+"/glow_round2.py").read().split("CASES=[(\"angle_01\",738,1800,(60,255,70),None)")[0].replace('src=open','src=open'))
def load(name,cb=None):
    rgb,a=load_image(f"{R}/fixtures/rat-ogre/{name}.png"); res=analyze(rgb,a,DEFAULT_PALETTE); m=res.mask
    base=(cv2.imread(OUT0+"/coloured.png")[...,::-1] if cb else res.preview_rgb).astype(np.float32); base[~m]=0
    gray=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY).astype(np.float32)
    return base,m,gray,normals2(gray,m)
def glow(d,sx,sy,col,strength=1.,reach=.16,height=.35,dark=.5):
    base,m,gray,n=d; H,W=m.shape; x,y=sx*W/1542,sy*H/2048; r=reach*H
    yy,xx=np.mgrid[0:H,0:W].astype(np.float32); dist=np.hypot(xx-x,yy-y)
    L=np.dstack([x-xx,yy-y,np.full(dist.shape,max(height*r,1),np.float32)]); L/=np.linalg.norm(L,axis=-1,keepdims=True)
    face=np.clip(((n*L).sum(-1)+.15)/1.15,0,1)
    fall=1/(1+(dist/r)**2)*np.clip(1-dist/(4*r),0,1)
    t=np.clip(1.9*strength*face*fall,0,1.6)*m
    # what the surface can reflect: photo relief x how light the paint is
    lo,hi=np.percentile(gray[m],[2,98]); rel=np.clip((gray-lo)/(hi-lo),0,1)
    refl=(.30+.45*rel+.35*base.max(-1)/255)
    c=np.array(col,np.float32); a=(t*refl)[...,None]
    lit=c*a+(255-c)*np.clip(a-.75,0,1)*.8
    out=255-(255-base*(1-dark))*(255-np.clip(lit,0,255))/255
    core=np.exp(-(dist/(.016*H))**2)[...,None]*m[...,None]; return out*(1-core)+core*(c*.3+255*.7)
def crop(im,m):
    ys,xs=np.where(m); return np.clip(im[max(ys.min()-8,0):ys.max()+8,max(xs.min()-8,0):xs.max()+8],0,255).astype(np.uint8)
def tile(im,label,h=430):
    im=cv2.resize(im,(round(im.shape[1]*h/im.shape[0]),h),interpolation=cv2.INTER_AREA)
    im=cv2.copyMakeBorder(im,30,4,4,4,cv2.BORDER_CONSTANT,value=(30,30,30)); cv2.putText(im,label,(8,21),cv2.FONT_HERSHEY_SIMPLEX,.5,(255,255,255),1,cv2.LINE_AA); return im
def save(name,rows):
    rows=[np.hstack(r) for r in rows]; w=max(r.shape[1] for r in rows)
    cv2.imwrite(f"{OUT0}/{name}.png",np.vstack([cv2.copyMakeBorder(r,0,0,0,w-r.shape[1],cv2.BORDER_CONSTANT,value=(30,30,30)) for r in rows])[...,::-1])
A,B,C,D=load("angle_01"),load("angle_05"),load("angle_08"),load("angle_05",True)
G,O,K=(60,255,70),(255,90,20),(60,200,255)
T=lambda d,l,*a,**k: tile(crop(glow(d,*a,**k),d[1]),l)
save("r3_cases",[[T(A,"skull on base",738,1800,G),T(C,"lamp on back",738,742,K,height=.6)],
                 [T(B,"eye",1008,985,O,reach=.09,height=.6),T(D,"eye, painted",1008,985,G,reach=.09,height=.6),T(D,"skull, painted",430,1660,G)]])
e=(1008,985,G)
save("r3_controls",[[T(D,"reach small",*e,reach=.06,height=.6),T(D,"reach large",*e,reach=.22,height=.6),T(D,"strength low",*e,reach=.12,height=.6,strength=.5)],
                    [T(D,"height: on the surface",*e,reach=.12,height=.1),T(D,"height: far in front",*e,reach=.12,height=1.6),T(D,"rest not darkened",*e,reach=.12,height=.6,dark=0)]])
