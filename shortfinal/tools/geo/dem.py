import rasterio,numpy as np
from rasterio.warp import reproject,Resampling
from rasterio.transform import from_origin
from concurrent.futures import ThreadPoolExecutor as P
C=(521000,4831000)
U='/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/%s/USGS_13_%s.tif'
T=['n%dw%d'%(a,b) for a in (43,44,45) for b in (110,111,112)]
def one(a):
    t,half,res=a; n=round(2*half/res); o=np.full((n+1,n+1),np.nan,np.float32)
    try:
        with rasterio.open(U%(t,t)) as d:
            ov={10:None}.get(res, 2 if res>40 else 0)
            with rasterio.open(U%(t,t),overview_level=3 if res>100 else 0) if res>15 else d as e:
                reproject(rasterio.band(e,1),o,dst_transform=from_origin(C[0]-half-res/2,C[1]+half+res/2,res,res),dst_crs='EPSG:32612',resampling=Resampling.bilinear,dst_nodata=np.nan)
    except Exception as x: print(t,x,flush=True)
    return o
for name,half,res in (('dem_far',66000,120),('dem_mid',27000,20)):
    with P(9) as ex: r=list(ex.map(one,[(t,half,res) for t in T]))
    o=np.nanmax(np.stack(r),axis=0); np.save(name,o); print(name,o.shape,np.nanmin(o),np.nanmax(o),np.isnan(o).mean(),flush=True)
