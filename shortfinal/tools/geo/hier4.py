import json,urllib.request,concurrent.futures as cf
from pyproj import Transformer
B='https://usgs-lidar-public.s3.us-west-2.amazonaws.com/USGS_LPC_WY_GrandTetonElkRefuge_2014_LAS_2016/'
b=json.load(open('ept4.json'))['bounds'];W=b[3]-b[0]
T=Transformer.from_crs(32612,3857,always_xy=True)
# corridor in UTM: airport and 11km north of it
x0,y0=T.transform(516800,4826000);x1,y1=T.transform(525400,4834600)
def hit(k):
    d,x,y,z=map(int,k.split('-'));s=W/2**d;return b[0]+x*s<x1 and b[0]+(x+1)*s>x0 and b[1]+y*s<y1 and b[1]+(y+1)*s>y0
H={}
todo=['0-0-0-0']
def get(k): return json.load(urllib.request.urlopen(B+f'ept-hierarchy/{k}.json',timeout=40))
with cf.ThreadPoolExecutor(32) as ex:
    while todo:
        nx=[]
        for r in ex.map(get,todo):
            for k,n in r.items():
                if not hit(k) or int(k.split('-')[0])>8: continue
                if n==-1: nx.append(k)
                else: H[k]=n
        todo=nx
import collections
c=collections.Counter();m=collections.Counter()
for k,n in H.items(): d=int(k.split('-')[0]);c[d]+=n;m[d]+=1
print({d:(m[d],c[d]) for d in sorted(c)});json.dump(H,open('hier4.json','w'))
