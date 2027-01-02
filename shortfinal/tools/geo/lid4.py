# rasterise lidar: near box 8192 m @2 m (d<=8), airport box @0.5 m (d<=10)
import json,numpy as np,laspy,io,sys,urllib.request,time
from multiprocessing import Pool
from concurrent.futures import ThreadPoolExecutor
from pyproj import Transformer
B='https://usgs-lidar-public.s3.us-west-2.amazonaws.com/USGS_LPC_WY_GrandTetonElkRefuge_2014_LAS_2016/ept-data/'
b=json.load(open('ept4.json'))['bounds'];W=b[3]-b[0]
H={k:n for k,n in json.load(open('hier4.json')).items()}
NE=(517000,4826200,2.0,4096)           # x0,y0,res,n
AP=(519900,4826800,0.5,(5200,6400))    # w,h px  -> 2600 x 3200 m
T=Transformer.from_crs(3857,32612,always_xy=True)
def box(k):
    d,x,y,z=map(int,k.split('-'));s=W/2**d;c=T.transform([b[0]+x*s,b[0]+(x+1)*s]*2,[b[1]+y*s]*2+[b[1]+(y+1)*s]*2);return min(c[0]),min(c[1]),max(c[0]),max(c[1])
def ov(a,x0,y0,x1,y1): return a[0]<x1 and a[2]>x0 and a[1]<y1 and a[3]>y0
keys=[]
for k in H:
    d=int(k.split('-')[0]);a=box(k)
    if d<=7 and ov(a,NE[0],NE[1],NE[0]+8192,NE[1]+8192): keys.append(k)
    elif d==8 and ov(a,520300,4827000,521900,4829900): keys.append(k)
def fetch(k):
    for i in range(4):
        try: return urllib.request.urlopen(B+k+'.laz',timeout=60).read()
        except Exception: time.sleep(1)
def work(ks):
    n=NE[3];w,h=AP[3]
    o={p:dict(i=np.zeros(s,np.float32),c=np.zeros(s,np.uint16),top=np.full(s,-1e4,np.float32),g=np.full(s,1e4,np.float32),b=np.zeros(s,np.uint16)) for p,s in (('n',(n,n)),('a',(h,w)))}
    hist=np.zeros(256,int);by=0
    with ThreadPoolExecutor(6) as ex:
        for k,raw in zip(ks,ex.map(fetch,ks)):
            if raw is None: print('miss',k);continue
            by+=len(raw)
            l=laspy.read(io.BytesIO(raw));X=np.asarray(l.x);Y=np.asarray(l.y);Z=np.asarray(l.z,np.float32);I=np.asarray(l.intensity,np.float32);C=np.asarray(l.classification)
            hist+=np.bincount(C,minlength=256)
            # local affine reprojection
            cx,cy=X.mean(),Y.mean();r=200.;p=T.transform([cx,cx+r,cx],[cy,cy,cy+r])
            dx,dy=X-cx,Y-cy
            E=p[0][0]+dx*(p[0][1]-p[0][0])/r+dy*(p[0][2]-p[0][0])/r;N=p[1][0]+dx*(p[1][1]-p[1][0])/r+dy*(p[1][2]-p[1][0])/r
            ok=(C!=7)&(C!=18)
            for q,(x0,y0,res,s) in (('n',(NE[0],NE[1],NE[2],(n,n))),('a',(AP[0],AP[1],AP[2],(w,h)))):
                if q=='n' and int(k.split('-')[0])>8: continue
                u=((E-x0)/res).astype(int);v=s[1]-1-((N-y0)/res).astype(int)
                m=ok&(u>=0)&(u<s[0])&(v>=0)&(v<s[1])
                if not m.any(): continue
                u,v,z,i,c=u[m],v[m],Z[m],I[m],C[m];f=v*s[0]+u;G=o[q]
                g=(c==2)|(c==9)|(c==20)
                np.add.at(G['i'].ravel(),f[g],i[g]);np.add.at(G['c'].ravel(),f[g],1);np.maximum.at(G['top'].ravel(),f,z);np.minimum.at(G['g'].ravel(),f[g],z[g]);np.add.at(G['b'].ravel(),f[c==6],1)
    return o,hist,by
if __name__=='__main__':
    print(len(keys),sum(H[k] for k in keys)/1e6,'M',flush=True);keys.sort(key=lambda k:-H[k])
    R=None;t=time.time();HI=0;BY=0
    with Pool(4) as P:
        for o,h,by in P.imap_unordered(work,[keys[i::16] for i in range(16)]):
            HI=HI+h;BY+=by
            if R is None:R=o
            else:
                for q in o:
                    for a in ('i','c','b'):R[q][a]+=o[q][a]
                    np.maximum(R[q]['top'],o[q]['top'],out=R[q]['top']);np.minimum(R[q]['g'],o[q]['g'],out=R[q]['g'])
            print(round(time.time()-t),BY/1e6,flush=True)
    print({i:int(x) for i,x in enumerate(HI) if x})
    for q in R: np.savez(f'lid4_{q}.npz',**R[q])
    print('ok')
