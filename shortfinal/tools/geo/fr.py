import numpy as np,cv2
H=np.radians(19.31);O=(521481.7,4829202.8)
d=(-np.sin(H),-np.cos(H)); r=(-np.cos(H),np.sin(H))
def grid(x0,z0,w,h,res):
    x=x0+(np.arange(w)+.5)*res; z=z0+(np.arange(h)+.5)*res; X,Z=np.meshgrid(x,z)
    return X,Z,O[0]+X*r[0]-Z*d[0],O[1]+X*r[1]-Z*d[1]
def samp(a,E,N,x0,y1,res,interp=cv2.INTER_LINEAR,bv=0):   # a: north-up, pixel-is-area, top-left (x0,y1)
    return cv2.remap(a,((E-x0)/res-.5).astype(np.float32),((y1-N)/res-.5).astype(np.float32),interp,borderMode=cv2.BORDER_CONSTANT,borderValue=bv)
def toW(E,N):
    de,dn=np.asarray(E)-O[0],np.asarray(N)-O[1]; return de*r[0]+dn*r[1], -(de*d[0]+dn*d[1])
def nconv(v,m,s):
    m=m.astype(np.float32); return cv2.GaussianBlur(np.where(m>0,v,0).astype(np.float32),(0,0),s),cv2.GaussianBlur(m,(0,0),s)
