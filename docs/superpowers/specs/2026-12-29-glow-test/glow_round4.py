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
lin=lambda v:(np.asarray(v,np.float32)/255)**2.2
srgb=lambda v:255*np.clip(v,0,1)**(1/2.2)
def amount(d,sx,sy,strength,reach,height):
    base,m,gray,n=d; H,W=m.shape; x,y=sx*W/1542,sy*H/2048; r=reach*H
    yy,xx=np.mgrid[0:H,0:W].astype(np.float32); dist=np.hypot(xx-x,yy-y)
    L=np.dstack([x-xx,yy-y,np.full(dist.shape,height*r,np.float32)]); L/=np.linalg.norm(L,axis=-1,keepdims=True)
    face=np.clip(((n*L).sum(-1)+.15)/1.15,0,1); fall=1/(1+(dist/r)**2)*np.clip(1-dist/(4*r),0,1)
    return strength*face*fall*m,np.exp(-(dist/(.016*H))**2)*m
def mix(d,sx,sy,col,how,strength=1.,reach=.12,height=.6,dark=.5):
    base,m,gray,n=d; t,core=amount(d,sx,sy,strength,reach,height); t=t[...,None]; core=core[...,None]
    c=lin(col); c=c/c.max(); b=lin(base); amb=b*(1-dark)**2.2
    if how=="light": out=amb+b*c*t*5                       # real coloured light: paint colour x light colour
    if how=="glaze":                                        # what a painter does: thin colour, base shows through
        lum=(b@np.float32([.2126,.7152,.0722]))[...,None]
        surf=.55*b+.45*(lum*.8+.06)                         # partly the paint beneath, partly the glaze pigment
        out=amb+surf*c*t*5
    o=srgb(out+.35*np.clip(out.max(-1,keepdims=True)-.8,0,1)); cc=np.array(col,np.float32)
    return o*(1-core)+core*(cc*.3+255*.7)
D=load("angle_05",True); G,O=(60,255,70),(255,120,20)
rows=[]
for l,c,p in (("green eye",G,(1008,985)),("orange eye",O,(1008,985))):
    rows.append([tile(crop(glow(D,*p,c,reach=.12,height=.6),D[1]),l+": last test"),tile(crop(mix(D,*p,c,"light"),D[1]),"real coloured light"),tile(crop(mix(D,*p,c,"glaze"),D[1]),"painter's glaze")])
save("r4_colour",rows)
# numbers: a pixel fully lit at t=.5
for nm,h in (("skin",(196,141,130)),("dark red skin",(91,29,36)),("black fur",(40,38,36)),("bronze",(205,133,63))):
    b=lin(h); c=lin(G); c=c/c.max(); lum=float(b@np.float32([.2126,.7152,.0722])); amb=b*.5**2.2
    f=lambda v:tuple(int(x) for x in srgb(v))
    print(nm,h,"light",f(amb+b*c*2.5),"glaze",f(amb+(.55*b+.45*(lum*.8+.06))*c*2.5))
