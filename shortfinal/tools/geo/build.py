from fr import *
import json,sys,time
from scipy import ndimage as ndi
t0=time.time()
def log(*a): print(round(time.time()-t0,1),*a,flush=True)
ZC=2048.
enc=lambda l:np.where(l<=.0031308,l*12.92,1.055*np.maximum(l,1e-6)**(1/2.4)-.055)
def wr(n,a,q=86): cv2.imwrite('out/'+n,(enc(a.clip(0,1))[...,::-1]*255+.5).astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,q,cv2.IMWRITE_JPEG_OPTIMIZE,1])
SE,SA=np.radians(38.95),np.radians(165.04-199.31+180)   # sun az in runway frame measured from +z?? handled below
# sun vector in world frame x=right of landing, z=-landing, y up
sE,sN=np.sin(np.radians(165.04))*np.cos(SE),np.cos(np.radians(165.04))*np.cos(SE)
SUN=np.array([sE*r[0]+sN*r[1],np.sin(SE),-(sE*d[0]+sN*d[1])])
def shade(h,res):
    gz,gx=np.gradient(h,res);n=1/np.sqrt(1+gx*gx+gz*gz);ndl=(-gx*SUN[0]+SUN[1]-gz*SUN[2])*n
    sh=np.ones_like(h);L=np.hypot(SUN[0],SUN[2]);st=res*1.5;H_,W_=h.shape
    yy,xx=np.mgrid[0:H_,0:W_].astype(np.float32);k=1
    while k*st*SUN[1]/L<2300 and k<160:
        q=cv2.remap(h,(xx+SUN[0]/L*k*st/res).astype(np.float32),(yy+SUN[2]/L*k*st/res).astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
        sh=np.minimum(sh,((h+k*st*SUN[1]/L-q)/(4+.03*k*st)+.5).clip(0,1));k+=1 if k<40 else 2
    return ndl.clip(0,1)*sh,n
def svf(h,res):
    a=np.zeros_like(h);H_,W_=h.shape;yy,xx=np.mgrid[0:H_,0:W_].astype(np.float32)
    for i in range(12):
        t=i/12*2*np.pi;m=np.zeros_like(h)
        for s in (1,2,4,7,12,20,34,60):
            q=cv2.remap(h,(xx+np.cos(t)*s).astype(np.float32),(yy+np.sin(t)*s).astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE);m=np.maximum(m,(q-h)/(s*res))
        a+=1/(1+m*m)
    return a/12
def deshade(rgb,h,res):
    nd,n=shade(h,res);ao=svf(h,res)
    DIR=np.array([.90,.87,.80]);AMB=np.array([.10,.13,.20])
    up=lambda a:cv2.resize(a.astype(np.float32),rgb.shape[1::-1],interpolation=cv2.INTER_LINEAR)
    nd,ao_=up(nd),up(ao)
    e=DIR*(nd/SUN[1])[...,None]+AMB*(ao_*(.5+.5*up(n)))[...,None]+.04
    return rgb/np.maximum(e,.22),ao_
far=np.load('s2_far.npy').astype(np.float32)*1e-4;mid=np.load('s2_mid.npy').astype(np.float32)*1e-4
Df=np.load('dem_far.npy');Dm=np.load('dem_mid.npy')
log('pct low',[np.percentile(mid[i],[.5,5,50,95]).round(3).tolist() for i in range(4)])
CX,CN=521000,4831000
# far
X,Z,E,N=grid(-61440,ZC-61440,2048,2048,60);F=np.stack([samp(far[i],E,N,CX-66000,CN+66000,60,cv2.INTER_LINEAR) for i in range(4)],-1)
g=lambda half,n,res:grid(-half-res/2,ZC-half-res/2,n,n,res)
_,_,E,N=g(61440,1025,120);hf=samp(Df,E,N,CX-66000-60,CN+66000+60,120);hf=np.where(hf<1000,np.median(hf),hf)
hole=F[...,0]<=0;
rgb,ao=deshade(F[...,:3],cv2.resize(hf,(1024,1024),interpolation=cv2.INTER_AREA),120)
fill=np.median(rgb[~hole],axis=0);rgb[hole]=fill
wr('c_far.jpg',rgb,84);ndw=(F[...,1]-F[...,3])/(F[...,1]+F[...,3]+1e-4);wf=((ndw-.05)/.2).clip(0,1)*((.12-F[...,3])/.05).clip(0,1)*(rgb[...,0]<.2)
cv2.imwrite('out/m_far.jpg',(np.stack([0*ao,ao,wf],-1)*255).astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,80]);log('far')
# mid
X,Z,E,N=grid(-20480,ZC-20480,4096,4096,10);M=np.stack([samp(mid[i],E,N,CX-27000,CN+27000,10,cv2.INTER_CUBIC,0) for i in range(4)],-1)
_,_,E,N=g(20480,2049,20);hm=samp(Dm,E,N,CX-27000-10,CN+27000+10,20);hm=np.where(hm<1000,cv2.resize(hf,(2049,2049))*0+np.median(hm),hm)
rgbm,aom=deshade(M[...,:3],cv2.resize(hm,(2048,2048),interpolation=cv2.INTER_AREA),20);rgbm=rgbm.clip(0,1)
ndw=(M[...,1]-M[...,3])/(M[...,1]+M[...,3]+1e-4);wm=((ndw-.0)/.25).clip(0,1)*((.10-M[...,3])/.05).clip(0,1)*(rgbm[...,0]<.2)
ndvi=(M[...,3]-M[...,0])/(M[...,3]+M[...,0]+1e-4);fo=((ndvi-.45)/.25).clip(0,1)*((.06-M[...,0])/.03).clip(0,1)
wr('c_mid.jpg',rgbm,84);cv2.imwrite('out/m_mid.jpg',cv2.resize((np.stack([fo,aom,wm],-1)*255),(2048,2048),interpolation=cv2.INTER_AREA).astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,82]);log('mid')
np.savez('mid_tmp.npz',rgb=rgbm.astype(np.float32),nir=M[...,3],hm=hm,fo=fo,wm=wm);np.save('hf.npy',hf)
