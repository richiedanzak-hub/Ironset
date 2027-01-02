from fr import *
import json,time
from scipy import ndimage as ndi
t0=time.time()
def log(*a): print(round(time.time()-t0,1),*a,flush=True)
ZC=2048.
enc=lambda l:np.where(l<=.0031308,l*12.92,1.055*np.maximum(l,1e-6)**(1/2.4)-.055)
def wr(n,a,q=86): cv2.imwrite('out/'+n,(enc(a.clip(0,1))[...,::-1]*255+.5).astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,q,cv2.IMWRITE_JPEG_OPTIMIZE,1])
m=np.load('mid_tmp.npz');rgbm,nir,hm,fo,wm=[m[k] for k in('rgb','nir','hm','fo','wm')];hf=np.load('hf.npy')
bl=lambda c:np.concatenate([c[...,:2],np.minimum(c[...,2],1.06*np.maximum(c[...,0],c[...,1])+.008)[...,None]],-1)
rgbm=bl(rgbm);wr('c_mid.jpg',rgbm,87)
fromMid=lambda a,X,Z,i=cv2.INTER_CUBIC:cv2.remap(a,((X+20480)/10-.5).astype(np.float32),((Z-ZC+20480)/10-.5).astype(np.float32),i,borderMode=cv2.BORDER_REPLICATE)
A=np.load('lid_n.npz');B=np.load('lid4_n.npz')
def ratio(d,s0):
    I=d['i']/np.maximum(d['c'],1);M=d['c']>0;v,w=nconv(I,M,s0);L,lw=nconv(I,M,7)
    ok=(w>.03)&(lw>.03);return np.where(ok,(v/np.maximum(w,1e-6))/np.maximum(L/np.maximum(lw,1e-6),1),1.).astype(np.float32),ok
RA,oa=ratio(A,1.0);RB,ob=ratio(B,1.3);R=np.where(oa,RA,RB)
# ground + canopy
g=np.where(A['g']<9e3,A['g'],np.where(B['g']<9e3,B['g'],np.nan));G0,w=nconv(np.nan_to_num(g),~np.isnan(g),1.5);G1,w1=nconv(np.nan_to_num(g),~np.isnan(g),8)
gr=np.where(w>.05,G0/np.maximum(w,1e-6),np.where(w1>1e-3,G1/np.maximum(w1,1e-6),np.nan)).astype(np.float32)
useA=A['top']>0;top=np.where(useA,A['top'],np.where(B['top']>0,B['top'],np.nan));chm=np.nan_to_num(top-gr).clip(0,45).astype(np.float32);bl6=((A['b']>0)|(B['b']>1))
log('chm',(chm>3).mean(),bl6.mean())
# heights
X,Z,E,N=grid(-4096-4,ZC-1024-4096-4,1025,1025,8)   # near h box: x -4096..4096, z -3072..5120
gs=cv2.GaussianBlur(np.nan_to_num(gr),(0,0),2)/np.maximum(cv2.GaussianBlur((~np.isnan(gr)).astype(np.float32),(0,0),2),1e-6)
hn=samp(gs,E,N,517000,4826200+8192,2,cv2.INTER_LINEAR,0);wn=samp((~np.isnan(gr)).astype(np.float32),E,N,517000,4826200+8192,2)
Hm=lambda X,Z:cv2.remap(hm,((X+20480)/20).astype(np.float32),((Z-ZC+20480)/20).astype(np.float32),cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
b=Hm(X,Z);off=np.median((hn-b)[wn>.99]);print('offset lidar-dem',off,np.percentile((hn-b)[wn>.99],[1,99]))
hn=np.where(wn>.97,hn,b+off);edge=np.minimum.reduce([X+4096,4096-X,Z+3072,5120-Z]).clip(0,300)/300;hn=b+(hn-b)*edge
# runway profile
s=np.arange(-300,2300,10.);prof=[]
Xa,Za,Ea,Na=grid(-15,-2300-5,30,2611,1);ra=np.load('lid_a.npz');ga=np.where(ra['g']<9e3,ra['g'],0).astype(np.float32)
def sam(x,z):
    e=O[0]+x*r[0]-z*d[0];n=O[1]+x*r[1]-z*d[1];u=((e-519900)/.5).astype(int);v=((4830000-n)/.5).astype(int);q=ga[v,u];return q
ss=np.linspace(-95,2210,4000);xs=np.random.RandomState(1).uniform(-20,20,4000);q=sam(xs,-ss);k=q>1900
P=np.polyfit(ss[k]/1000,q[k],5)
for _ in range(3): k&=np.abs(q-np.polyval(P,ss/1000))<.5;P=np.polyfit(ss[k]/1000,q[k],5)
print('profile',[round(float(np.polyval(P,x/1000)),2) for x in (-90,0,300,960,1920,2200)],'rms',np.std(q[k]-np.polyval(P,ss[k]/1000)))
sg=-Z;pv=np.polyval(P,sg.clip(-120,2240)/1000);wx=1-((np.abs(X)-38)/50).clip(0,1);wz=1-(np.maximum(-120-sg,sg-2240)/80).clip(0,1);w=(wx*wz)[...];w=w*w*(3-2*w)
hn=hn*(1-w)+(pv-.06)*w
def h16(n,h,base,q): v=np.round((h-base)/q).clip(0,65535).astype(np.uint16);cv2.imwrite('out/'+n,v,[cv2.IMWRITE_PNG_COMPRESSION,9]);return dict(file=n,base=base,q=q,n=h.shape[0])
meta=dict(far={**h16('h_far.png',hf,1000,1.),'res':120,'x0':-61440,'z0':ZC-61440},mid={**h16('h_mid.png',hm,1000,.25),'res':20,'x0':-20480,'z0':ZC-20480},near={**h16('h_near.png',hn,1800,.05),'res':8,'x0':-4096,'z0':ZC-1024-4096})
log('heights')
# airport intensity (0.674m), colour
K=np.load('apt_i.npy')  # -620,-2300 1600x4600 .6
conc=np.zeros(K.shape,np.uint8)
px=lambda vx,vz:((vx+620)/.6,(vz+2300)/.6)   # from view px: x=340-1.2*vy ; z=-2300+1.2*vx
V=lambda vx,vy:px(340-1.2*vy,-2300+1.2*vx)
for poly in ([(262,419),(523,419),(523,411),(972,410),(972,500),(890,500),(890,480),(700,480),(700,490),(262,492)],[(1699,417),(1816,417),(1816,466),(1699,466)]):
    cv2.fillPoly(conc,[np.array([V(*p) for p in poly],np.int32)],1)
blk=(K<=1);Xq=-620+(np.arange(1600)+.5)*.6;void=blk&(Xq[None]>40)
conn=np.zeros(K.shape,np.uint8)
for o_ in (0,521): cv2.fillPoly(conn,[np.array([V(a+o_,b) for a,b in [(752,306),(832,306),(806,328),(810,350),(850,378),(732,378),(768,350),(774,328)]],np.int32)],1)
k5=cv2.medianBlur((K/16).clip(0,255).astype(np.uint8),9).astype(np.float32)*16
k15=cv2.medianBlur((K/16).clip(0,255).astype(np.uint8),15).astype(np.float32)*16
asp=((1330-k15)/220).clip(0,1);asp[blk]=1;asp[void]=0;asp=np.maximum(asp,cv2.GaussianBlur(conn.astype(np.float32),(0,0),1.2));pav=np.maximum(asp,conc)
line=((K-k5-260)/250).clip(0,1)*(pav>.6)
Xa,Za=np.meshgrid(-620+(np.arange(1600)+.5)*.6,-2300+(np.arange(4600)+.5)*.6)
# unmixed grass colour : mask out paved S2 pixels
Xm,Zm=np.meshgrid(-20480+(np.arange(4096)+.5)*10,ZC-20480+(np.arange(4096)+.5)*10)
pv10=cv2.remap(cv2.GaussianBlur(pav.astype(np.float32),(0,0),14),((Xm+620)/.6).astype(np.float32),((Zm+2300)/.6).astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=0)
gm=(pv10<.12)
x0,x1,y0,y1=1900,2200,1550,2150;sub=rgbm[y0:y1,x0:x1].astype(np.float32);ms=gm[y0:y1,x0:x1].astype(np.float32)
num=cv2.GaussianBlur(sub*ms[...,None],(0,0),2.2);den=cv2.GaussianBlur(ms,(0,0),2.2);fillc=num/np.maximum(den,1e-4)[...,None]
num=cv2.GaussianBlur(sub*ms[...,None],(0,0),8);den2=cv2.GaussianBlur(ms,(0,0),8);f2=num/np.maximum(den2,1e-4)[...,None];fillc=np.where(den[...,None]>.05,fillc,f2)
gs2=np.where(ms[...,None]>0,sub,fillc);rg=rgbm.copy();rg[y0:y1,x0:x1]=gs2
grass=fromMid(rg,Xa,Za);raw=fromMid(rgbm,Xa,Za)
n1,w=nconv(K,~blk,.9);Ks=np.where(w>.02,n1/np.maximum(w,1e-3),1800);n2,w=nconv(np.where(pav>.3,0,K),(~blk)&(pav<.3),12);Kb=np.where(w>.02,n2/np.maximum(w,1e-3),1800);Ks=np.where(void,Kb,Ks)
gt=grass*((Ks/Kb).clip(.45,1.7)**1.1)[...,None]
ag=(.052+.050*((np.where(conn>0,Ks*.62,Ks)-700)/600).clip(-.5,1.2))[...,None]*np.array([1,1.0,1.02])
cg=(.25*((Ks/1750).clip(.5,1.3)))[...,None]*np.array([1,.975,.93])
col=gt*(1-pav[...,None])+(ag*(1-conc[...,None])+cg*conc[...,None])*pav[...,None]
park=(Xa<-225)&(Za>-2060)&(Za<-1190);yel=np.array([.52,.34,.035]);wht=np.array([.55,.55,.53])
lc=np.where(park[...,None],wht,yel);inr=(np.abs(Xa)<31)&(Za<95)&(Za>-2230);line=np.where(inr,0,line)
col=col*(1-line[...,None])+lc*line[...,None]
col[inr]=(.055+.02*((k15-700)/600).clip(-.5,1))[inr][:,None]
AW,AH=1424,4096;Xo,Zo=np.meshgrid(-620+(np.arange(AW)+.5)*960/AW,-2300+(np.arange(AH)+.5)*2760/AH)
apt=cv2.remap(cv2.GaussianBlur(col.astype(np.float32),(0,0),.35),((Xo+620)/.6-.5).astype(np.float32),((Zo+2300)/.6-.5).astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
wr('c_apt.jpg',apt,91);log('apt')
# near colour 4096 @1.75  x -3584..3584 z -2400..4768
X,Z,E,N=grid(-3584,-2400,4096,4096,1.75);rr=samp(R,E,N,517000,4834392,2,cv2.INTER_LINEAR,1.)
base=fromMid(rg,X,Z);near=base*(rr.clip(.35,1.9)**.9)[...,None]
aa=cv2.remap(col.astype(np.float32),((X+620)/.6-.5).astype(np.float32),((Z+2300)/.6-.5).astype(np.float32),cv2.INTER_AREA,borderMode=cv2.BORDER_REPLICATE)
col2=cv2.GaussianBlur(col.astype(np.float32),(0,0),1.1);aa=cv2.remap(col2,((X+620)/.6-.5).astype(np.float32),((Z+2300)/.6-.5).astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
e=(np.minimum.reduce([X+620,340-X,Z+2300,460-Z])/25).clip(0,1)[...,None];near=near*(1-e)+aa*e
wr('c_near.jpg',near,89)
wn_=fromMid(wm,X,Z,cv2.INTER_CUBIC).clip(0,1);wn_=((wn_-.3)/.35).clip(0,1);fon=fromMid(fo,X,Z,cv2.INTER_LINEAR)
pn=cv2.remap(cv2.GaussianBlur(pav.astype(np.float32),(0,0),1.2),((X+620)/.6).astype(np.float32),((Z+2300)/.6).astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=0)
rough=cv2.resize((np.stack([fon*0+pn,np.ones_like(pn),wn_],-1)*255),(2048,2048),interpolation=cv2.INTER_AREA).astype(np.uint8);cv2.imwrite('out/m_near.jpg',rough,[cv2.IMWRITE_JPEG_QUALITY,82]);log('near')
# trees
bd=cv2.dilate(bl6.astype(np.uint8),np.ones((5,5)));cs=cv2.GaussianBlur(chm,(0,0),.9);mx=ndi.maximum_filter(cs,size=5);pk=(cs==mx)&(cs>2.6)&(bd==0)&(chm>3)&(chm<42)
v,u=np.nonzero(pk);E=517000+(u+.5)*2;N=4834392-(v+.5)*2;x,z=toW(E,N);h=ndi.maximum_filter(chm,size=3)[v,u];
keep=~((np.abs(x)<120)&(z<400)&(z>-2350))&~((x>-235)&(x<330)&(z<200)&(z>-2250));x,z,h=x[keep],z[keep],h[keep];print('trees',len(x),np.percentile(h,[5,50,95]))
fm=lambda a:a[((z-ZC+20480)/10).astype(int).clip(0,4095),((x+20480)/10).astype(int).clip(0,4095)]
con=(fm(fo.astype(np.float32))>.35).astype(int);c=fm(rgbm);np.savez('trees.npz',x=x,z=z,h=h,con=con,c=c);print('conifer',con.mean())
# buildings
def blds(top,gr,b,x0,y1,res,zf):
    lab,n=ndi.label(cv2.morphologyEx(b.astype(np.uint8),cv2.MORPH_CLOSE,np.ones((3,3))));out=[]
    for i,sl in enumerate(ndi.find_objects(lab),1):
        mk=(lab[sl]==i);ar=mk.sum()*res*res
        if ar<45: continue
        hh=(top-gr)[sl][mk];hh=hh[np.isfinite(hh)]
        if len(hh)<8: continue
        p10,p50,p95=np.percentile(hh,[12,50,96])
        if p50<2.2 or p50>30: continue
        cs,_=cv2.findContours(np.pad(mk.astype(np.uint8),1),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE);ct=max(cs,key=cv2.contourArea)
        (cx,cy),(w,h_),an=cv2.minAreaRect(ct);rect=cv2.contourArea(ct)/max(w*h_,1)
        ap=cv2.boxPoints(((cx,cy),(w+1,h_+1),an)) if (rect>.78 or ar<220) else cv2.approxPolyDP(ct,2.6/res,True)[:,0].astype(float)
        EE=x0+(ap[:,0]-1+sl[1].start+.5)*res;NN=y1-(ap[:,1]-1+sl[0].start+.5)*res;X_,Z_=toW(EE,NN);gg=np.nanmedian(gr[sl][mk])
        out.append(dict(p=[[round(float(a),1),round(float(b_),1)] for a,b_ in zip(X_,Z_)],g=round(float(gg),2),e=round(float(p10),1),h=round(float(p50),1),r=round(float(p95),1),q=int(len(ap)==4)))
    return out
ta=ra['top'];gaf=np.where(ra['g']<9e3,ra['g'],np.nan);g0,w=nconv(np.nan_to_num(gaf),~np.isnan(gaf),12);gaf=np.where(w>1e-3,g0/np.maximum(w,1e-6),np.nan);g0,w=nconv(np.nan_to_num(gaf),~np.isnan(gaf),60);gaf=np.where(np.isnan(gaf),g0/np.maximum(w,1e-6),gaf)
b1=blds(np.where(ta>0,ta,np.nan),gaf,ra['b']>0,519900,4830000,.5,0);b1=[b for b in b1 if -700<b['p'][0][0]<700 and -2500<b['p'][0][1]<700]
b2=blds(np.where(np.isfinite(top),top,np.nan),gr,bl6,517000,4834392,2,0);b2=[b for b in b2 if not(-700<b['p'][0][0]<700 and -2500<b['p'][0][1]<700)]
print('buildings',len(b1),len(b2));meta.update(apt=b1,bld=b2,profile=[float(p) for p in P],near_box=[-3584,-2400,7168,7168],apt_box=[-620,-2300,960,2760])
json.dump(meta,open('meta.json','w'));log('done')

o=np.lexsort((z//4+x/1e6,x//512,z//512));x,z,h,con,c=x[o],z[o],h[o],con[o],enc(c[o].clip(0,1));n=len(x);W=2048;rows=-(-n//W)
pad=lambda a:np.pad(a.astype(np.uint16),(0,rows*W-n)).reshape(rows,W)
c5=(c*31+.5).astype(int);img=np.concatenate([pad(np.round((x+5000)/.16)),pad(np.round((z+5000)/.16)),pad(np.round(h*8).clip(0,511)+con*512),pad(c5[:,0]*1024+c5[:,1]*32+c5[:,2])]);cv2.imwrite('out/trees.png',img,[cv2.IMWRITE_PNG_COMPRESSION,9]);meta['trees']=n;json.dump(meta,open('meta.json','w'));print(img.shape)
