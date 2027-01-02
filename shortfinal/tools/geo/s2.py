# mosaic Sentinel-2 B04,B03,B02,B08 over the whole 128km box at 62.5m, and the 40km box at 10m
import rasterio,numpy as np,sys
from rasterio.windows import from_bounds
from rasterio.enums import Resampling
from rasterio.warp import reproject
from concurrent.futures import ThreadPoolExecutor as P
import urllib.request
B='https://sentinel-cogs.s3.us-west-2.amazonaws.com/'
def scene(t):
    x=urllib.request.urlopen(f"{B}?list-type=2&delimiter=/&prefix=sentinel-s2-l2a-cogs/12/T/{t}/2025/10/").read().decode()
    L=[p.split('<')[0] for p in x.split('<Prefix>')[1:] if '20251008' in p]; print(t,L,flush=True); return L
tiles={t:scene(t) for t in ('WP','WN','VP','VN')}
def rd(a):
    url,b,res,n=a; W,S_,E,N=b; out=np.zeros((n[1],n[0]),np.float32)
    with rasterio.open('/vsicurl/'+url) as d:
        l,bb,r,t=d.bounds; w=max(W,l),max(S_,bb),min(E,r),min(N,t)
        if w[0]>=w[2] or w[1]>=w[3]: return out
        x0,x1=round((w[0]-W)/res),round((w[2]-W)/res); y0,y1=round((N-w[3])/res),round((N-w[1])/res)
        out[y0:y1,x0:x1]=d.read(1,window=from_bounds(*w,d.transform),out_shape=(y1-y0,x1-x0),resampling=Resampling.average if res>10 else Resampling.nearest)
    return out
def box(name,b,res):
    n=(round((b[2]-b[0])/res),round((b[3]-b[1])/res)); jobs=[(B+p+f'{k}.tif',b,res,n) for k in ('B04','B03','B02','B08') for t in tiles for p in tiles[t]]
    with P(8) as ex: r=list(ex.map(rd,jobs))
    m=len(r)//4; o=np.stack([np.max(r[i*m:(i+1)*m],axis=0) for i in range(4)]); np.save(name,o.astype(np.uint16)); print(name,o.shape,(o[0]==0).mean(),flush=True)
C=(521000,4831000)
box('s2_far.npy',(C[0]-66000,C[1]-66000,C[0]+66000,C[1]+66000),60)
box('s2_mid.npy',(C[0]-27000,C[1]-27000,C[0]+27000,C[1]+27000),10)
