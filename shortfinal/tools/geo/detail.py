import numpy as np,cv2
from numpy.fft import fft2,ifft2
rng=np.random.default_rng(4)
def noise(n,b,lo=1,hi=None,seed=0):
    r=np.random.default_rng(seed);f=np.hypot(*np.meshgrid(np.fft.fftfreq(n)*n,np.fft.fftfreq(n)*n));a=np.where((f>=lo)&(f<=(hi or n)),1/np.maximum(f,1)**b,0)
    v=np.real(ifft2(fft2(r.normal(size=(n,n)))*a));return (v-v.mean())/v.std()
n=1024
# sagebrush from above: tile 26 m, value around 0.5 = multiply by 1
base=.5+.07*noise(n,1.,2,seed=1)+.05*noise(n,.3,60,seed=2);sh=np.zeros((n,n),np.float32);hi=np.zeros((n,n),np.float32);tint=np.zeros((n,n),np.float32)
def wrapdot(a,x,y,r,v,mode):
    k=int(r*1.6)+2;yy,xx=np.mgrid[-k:k+1,-k:k+1];an=np.arctan2(yy,xx);rr=np.hypot(xx,yy)/(r*(1+.22*np.sin(an*3+x)+.13*np.sin(an*7+y)));w=np.clip((1-rr)*2.2,0,1)*v
    iy=(yy+int(y))%n;ix=(xx+int(x))%n;a[iy,ix]=np.maximum(a[iy,ix],w) if mode else a[iy,ix]+w
dens=noise(n,1.3,2,seed=8)
for i in range(5200):
    x,y=rng.random(2)*n
    if dens[int(y),int(x)]+rng.normal()*.8<-.1: continue
    r=rng.gamma(3.2,4.2);wrapdot(hi,x,y,r,.55+.45*rng.random(),1);wrapdot(sh,x+r*.45,y+r*.5,r*1.05,1,1)
tex=noise(n,.15,90,seed=5)
v=base*(1-.42*sh*(hi<.15))+(hi>.12)*(.02*tex+.03-.14*(1-hi));g=v+.035*hi
sage=np.stack([g-.008*hi,g,v+.012],-1)
cv2.imwrite('out/d_sage.jpg',(sage[...,::-1].clip(0,1)*255).astype(np.uint8),[1,88])
# asphalt: tile 10 m. R albedo mod, G cracks/seal, B grain height
g=noise(n,.0,100,seed=11)*.35+noise(n,.6,20,seed=12)*.5+noise(n,1.4,1,40,seed=13)*.8
cr=np.zeros((n,n),np.float32)
for k in range(7):
    x,y=rng.random(2)*n;a=rng.random()*6.28
    for s in range(900):
        a+=rng.normal()*.16;x+=np.cos(a);y+=np.sin(a);cr[int(y)%n,int(x)%n]=1
cr=cv2.GaussianBlur(cv2.dilate(cr,np.ones((2,2))),(0,0),.8)*1.6
cv2.imwrite('out/d_asph.jpg',(np.stack([(.5+.3*noise(n,.05,120,seed=14)*.3),cr.clip(0,1),(.5+.16*g)],-1).clip(0,1)*255).astype(np.uint8),[1,86])
# 2d noise rgba-ish (rgb): R fbm, G fbm offset, B ridged/wispy
a=noise(512,1.25,1,seed=21);b=noise(512,1.25,1,seed=22);c=noise(512,.9,6,seed=23)
cv2.imwrite('out/noise.png',(np.stack([.5+.17*c,.5+.17*b,.5+.17*a],-1).clip(0,1)*255).astype(np.uint8))
# 3d perlin-worley 64^3 tiled, 8x8 slices: R base shape, G worley detail
N=64
def worley(c,seed):
    r=np.random.default_rng(seed);p=(r.random((c,c,c,3))+np.stack(np.meshgrid(*[np.arange(c)]*3,indexing='ij'),-1))/c;q=(np.stack(np.meshgrid(*[np.arange(N)]*3,indexing='ij'),-1)+.5)/N
    P=p.reshape(-1,3);from scipy.spatial import cKDTree
    Q=np.concatenate([P+np.array([i,j,k]) for i in(-1,0,1) for j in(-1,0,1) for k in(-1,0,1)]);d,_=cKDTree(Q).query(q.reshape(-1,3));return 1-np.clip(d.reshape(N,N,N)*c,0,1)
def n3(b,lo,hi,seed):
    f=np.fft.fftfreq(N)*N;F=np.sqrt(f[:,None,None]**2+f[None,:,None]**2+f[None,None]**2);v=np.real(np.fft.ifftn(np.fft.fftn(np.random.default_rng(seed).normal(size=(N,)*3))*np.where((F>=lo)&(F<=hi),1/np.maximum(F,1)**b,0)));return (v-v.mean())/v.std()
W=.625*worley(4,1)+.25*worley(8,2)+.125*worley(16,3);Pn=.5+.2*n3(1.7,1,20,4);R=np.clip((Pn-(W-1)*.9)/(1+.9*(1-W)),0,1);R=(R-R.min())/(R.max()-R.min());Dd=.6*worley(8,5)+.4*worley(16,6);Dd=(Dd-Dd.min())/(Dd.max()-Dd.min())
at=np.zeros((512,512,3),np.uint8)
for z in range(64): y,x=divmod(z,8);at[y*64:y*64+64,x*64:x*64+64,2]=R[z]*255;at[y*64:y*64+64,x*64:x*64+64,1]=Dd[z]*255
cv2.imwrite('out/vol.png',at)
# tree sprites 4 x 256x512 ; premult-safe colour bleed
W_,H_=256,512;AT=np.zeros((H_,W_*4,4),np.float32)
def conifer(seed,wd,gap):
    r=np.random.default_rng(seed);c=np.zeros((H_,W_,3),np.float32);a=np.zeros((H_,W_),np.float32);L=[]
    for i in range(2600):
        t=r.random()**.72;R_=wd*W_*.5*(1-t)**.86*(.72+.38*r.random())+2;th=r.random()*6.283;L.append((np.sin(th),t,R_,th))
    L.sort()
    for d,t,R_,th in L:
        if gap and np.sin(t*41+np.cos(th)*2)>.82: continue
        x0=W_/2;y0=H_*(.975-.95*t);x1=x0+np.cos(th)*R_;y1=y0+R_*(.34-.12*t)+d*R_*.16;k=int(4+R_*.55)
        lum=(.30+.24*(d*.5+.5)+.22*t)*(.8+.4*r.random())
        for j in range(k):
            u=(j+.5)/k;x=x0+(x1-x0)*u+r.normal()*1.6;y=y0+(y1-y0)*u**1.3;l=lum*(.5+.65*u);ln=3+5*(1-t);cv2.line(c,(int(x),int(y)),(int(x+r.normal()*ln*.6),int(y+ln*(.5+r.random()*.6))),(l,l,l),1);cv2.line(a,(int(x),int(y)),(int(x),int(y+ln*.7)),1,1)
            a[int(min(y,H_-1))%H_,int(x)%W_]=1
    m=(c.sum(-1)>0);return c,m
def broad(seed,leaf):
    r=np.random.default_rng(seed);c=np.zeros((H_,W_,3),np.float32);a=np.zeros((H_,W_),np.uint8);K=[]
    for i in range(84):
        t=r.random();h=.30+.62*t;w=.40*np.sin(np.clip((h-.18)/.80,0,1)*np.pi)**.6;K.append((W_*(.5+w*(r.random()*2-1)),H_*(1-h),r.normal(),17+17*r.random()))
    for x,y,d,R_ in K:
        cv2.line(c,(W_//2,int(min(H_*.96,y+H_*.28))),(int(x),int(y)),(.27,.25,.23),2);cv2.line(a,(W_//2,int(min(H_*.96,y+H_*.28))),(int(x),int(y)),1,2)
    cv2.line(c,(W_//2,H_-6),(W_//2,int(H_*.45)),(.25,.23,.21),8);cv2.line(a,(W_//2,H_-6),(W_//2,int(H_*.45)),1,8)
    K.sort(key=lambda k:k[2])
    for x,y,d,R_ in K:
        for j in range(int(330*leaf)):
            v=r.normal(size=3);v/=np.linalg.norm(v);q=R_*(.55+.6*r.random());px,py=x+v[0]*q*1.15,y-v[1]*q*.95
            if not(1<px<W_-2 and 1<py<H_-2): continue
            l=(.40+.22*v[1]+.10*v[2]+.16*(1-py/H_)+.05*d)*(.72+.5*r.random());cv2.ellipse(c,(int(px),int(py)),(2,1),r.random()*180,0,360,(l,l,l),-1);cv2.ellipse(a,(int(px),int(py)),(2,1),0,0,360,1,-1)
    return c,a>0
for i,(c,m) in enumerate([conifer(1,.50,0),conifer(2,.40,1),broad(3,1.),broad(4,.35)]):
    mm=m.astype(np.float32);cb,w=c.copy(),mm.copy();out=c*mm[...,None]
    for s in (2,5,12,40):
        g_=cv2.GaussianBlur(c*mm[...,None],(0,0),s);w_=cv2.GaussianBlur(mm,(0,0),s);f=g_/np.maximum(w_,1e-4)[...,None];out=np.where((w[...,None]>0)|(w_[...,None]<.02),out,f);w=np.maximum(w,(w_>=.02))
    AT[:,i*W_:(i+1)*W_,:3]=out;AT[:,i*W_:(i+1)*W_,3]=cv2.GaussianBlur(mm,(0,0),.6)
cv2.imwrite('out/trees_atlas.png',(AT.clip(0,1)*255).astype(np.uint8),[cv2.IMWRITE_PNG_COMPRESSION,9])
bg=np.full((H_,W_*4,3),.75);v=bg*(1-AT[...,3:])+AT[...,:3]*AT[...,3:];cv2.imwrite('v.png',np.hstack([v*255,sage[:512,:512]*255]))
