// The ground: real elevation (USGS) and real imagery (Sentinel-2 sharpened with the lidar scan), relit for the chosen sun.
import * as THREE from 'three';
import { air, AIR_GLSL } from './atmos.js';
import { ELEV, RWY, clamp } from './physics.js';

// ---- 16-bit greyscale PNG reader, so heights arrive exactly as stored
export async function png16(url) {
  const b = new Uint8Array(await (await fetch(url)).arrayBuffer()), dv = new DataView(b.buffer); let p = 8, w = 0, h = 0; const parts = [];
  while (p < b.length) { const n = dv.getUint32(p), t = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]); if (t === 'IHDR') { w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); } else if (t === 'IDAT') parts.push(b.subarray(p + 8, p + 8 + n)); p += 12 + n; }
  const raw = new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const L = w * 2, out = new Uint16Array(w * h); let prev = new Uint8Array(L), cur = new Uint8Array(L), q = 0;
  for (let y = 0; y < h; y++) {
    const f = raw[q++];
    for (let i = 0; i < L; i++) {
      const a = i > 1 ? cur[i - 2] : 0, u = prev[i], c = i > 1 ? prev[i - 2] : 0; let v = raw[q++];
      if (f === 1) v += a; else if (f === 2) v += u; else if (f === 3) v += (a + u) >> 1; else if (f === 4) { const s = a + u - c, da = Math.abs(s - a), db = Math.abs(s - u), dc = Math.abs(s - c); v += da <= db && da <= dc ? a : db <= dc ? u : c; }
      cur[i] = v;
    }
    for (let x = 0; x < w; x++) out[y * w + x] = (cur[2 * x] << 8) | cur[2 * x + 1]; [prev, cur] = [cur, prev];
  }
  return { w, h, data: out };
}

export class Ground {
  async load(base, meta) {
    this.meta = meta; const L = this.levels = {};
    await Promise.all(['near', 'mid', 'far'].map(async (k) => {
      const m = meta[k], im = await png16(base + m.file), h = new Float32Array(im.data.length); for (let i = 0; i < h.length; i++) h[i] = im.data[i] * m.q + m.base - ELEV;
      L[k] = { n: m.n, res: m.res, x0: m.x0, z0: m.z0, h, size: (m.n - 1) * m.res };
    })); return this;
  }
  sample(l, x, z) {
    const u = clamp((x - l.x0) / l.res, 0, l.n - 1.001), v = clamp((z - l.z0) / l.res, 0, l.n - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * l.n + i, h = l.h;
    return (h[o] * (1 - a) + h[o + 1] * a) * (1 - b) + (h[o + l.n] * (1 - a) + h[o + l.n + 1] * a) * b;
  }
  profile(s) { const t = clamp(s, -120, 2240) / 1000; let y = 0; for (const c of this.meta.profile) y = y * t + c; return y - ELEV; }
  terrain(x, z) {
    const { near, mid, far } = this.levels;
    if (x > near.x0 && x < near.x0 + near.size && z > near.z0 && z < near.z0 + near.size) return this.sample(near, x, z);
    const e = Math.min(x - mid.x0, mid.x0 + mid.size - x, z - mid.z0, mid.z0 + mid.size - z);
    if (e > 1500) return this.sample(mid, x, z); if (e <= 0) return this.sample(far, x, z); const t = e / 1500; return this.sample(mid, x, z) * t + this.sample(far, x, z) * (1 - t);
  }
  height(x, z) { return Math.abs(x) < 36 && z < 110 && z > -2236 ? this.profile(-z) : this.terrain(x, z); }

  // Sun visibility and slope for each level, as textures. Shadows are swept across the grid in one pass.
  light(sun, splat) {
    const out = {}; let outer = null;
    for (const k of ['far', 'mid', 'near']) {
      const l = this.levels[k], { n, h, res } = l, S = new Float32Array(n * n), d = new Uint8Array(n * n * 4), hx = -sun.x, hz = -sun.z, major = Math.abs(hx) > Math.abs(hz);
      const step = res * Math.hypot(1, major ? hz / hx : hx / hz), drop = step * Math.max(sun.y, 0.01) / Math.hypot(hx, hz), sl = (major ? hz / hx : hx / hz) * (major ? Math.sign(hx) : Math.sign(hz)), dir = major ? Math.sign(hx) : Math.sign(hz);
      const edge = (x, z) => { if (!outer) return -1e9; const o = outer.l, u = clamp(Math.round((x - o.x0) / o.res), 0, o.n - 1), v = clamp(Math.round((z - o.z0) / o.res), 0, o.n - 1); return outer.S[v * o.n + u]; };
      for (let a = 0; a < n; a++) {
        const i = dir > 0 ? a : n - 1 - a;
        for (let b = 0; b < n; b++) {
          const o = major ? b * n + i : i * n + b; let s; const pb = b - sl;
          if (a === 0 || pb < 0 || pb > n - 1) s = edge(l.x0 + (major ? i : b) * res, l.z0 + (major ? b : i) * res);
          else { const j = pb | 0, f = pb - j, pi = i - dir, j2 = Math.min(n - 1, j + 1); s = (major ? S[j * n + pi] * (1 - f) + S[j2 * n + pi] * f : S[pi * n + j] * (1 - f) + S[pi * n + j2] * f) - drop; }
          S[o] = Math.max(h[o], s); d[o * 4 + 2] = 255 * clamp(1 - (s - h[o]) / (1.5 + res * 0.22), 0, 1);
        }
      }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const o = j * n + i, gx = (h[j * n + Math.min(n - 1, i + 1)] - h[j * n + Math.max(0, i - 1)]) / (2 * res), gz = (h[Math.min(n - 1, j + 1) * n + i] - h[Math.max(0, j - 1) * n + i]) / (2 * res), m = 1 / Math.sqrt(1 + gx * gx + gz * gz);
        d[o * 4] = 127.5 - gx * m * 127.5; d[o * 4 + 1] = 127.5 - gz * m * 127.5; d[o * 4 + 3] = 255;
      }
      outer = { l, S }; out[k] = this.tex(d, n, k);
    }
    // trees and buildings throw their shadows into a finer map that covers the valley floor by the airport
    const N = 2048, [bx, bz, bw] = this.meta.near_box, s = new Uint8Array(N * N).fill(255); if (splat) splat(s, N, bx, bz, bw / N, sun);
    const t = this.shTex || (this.shTex = new THREE.DataTexture(s, N, N, THREE.RedFormat)); t.image.data = s; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; out.obj = t; return out;
  }
  tex(d, n, k) { this.lt = this.lt || {}; const t = this.lt[k] || (this.lt[k] = new THREE.DataTexture(d, n, n)); t.image.data = d; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t; }
}

const VERT = /* glsl */`varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;

// Runway paint is computed exactly for each pixel's footprint, so it neither shimmers nor blurs.
const RUNWAY = /* glsl */`
float box(float x,float w,float a,float b){ return clamp((min(x+.5*w,b)-max(x-.5*w,a))/w,0.,1.); }
float bars(float x,float w,float p,float d){ float a=(x-.5*w)/p,b=(x+.5*w)/p; return clamp(((floor(b)-floor(a))*d+min(fract(b),d)-min(fract(a),d))*p/w,0.,1.); }
float endPaint(float s,float x,float ws,float wx,float numU){
  float ax=abs(x),p=0.;
  p+=box(s,ws,0.,3.)*box(ax,wx,0.,22.9);
  p+=box(s,ws,6.1,51.8)*box(ax,wx,1.75,21.)*bars(ax-1.75,wx,3.5,.5)*step(ax,21.2);
  vec2 q=vec2(x/15.,(s-64.)/18.3); if(q.y>-.1&&q.y<1.1&&abs(q.x)<.55){ p+=texture2D(uDigits,vec2((q.x+.5)*.5+numU,q.y)).r; }
  p+=box(s,ws,311.,356.7)*box(ax,wx,8.,17.15);
  float t3=box(ax,wx,10.9,12.7)+box(ax,wx,13.9,15.7)+box(ax,wx,16.9,18.7); float t2=box(ax,wx,10.9,12.7)+box(ax,wx,13.9,15.7); float t1=box(ax,wx,10.9,12.7);
  p+=box(s,ws,152.4,175.3)*t3+(box(s,ws,457.2,480.)+box(s,ws,609.6,632.5))*t2;
  return p;
}
vec4 runway(vec2 p,vec2 w){ // x across, s along from the 19 threshold -> rgb albedo, a wetness/roughness
  float s=p.y,x=p.x,ax=abs(x),L=1920.2; float ws=max(w.y,.03),wx=max(w.x,.03);
  float far=clamp((ws-.6)*.25,0.,1.);
  vec3 g=texture2D(uAsph,p/11.).rgb, g2=texture2D(uAsph,p.yx/47.+.37).rgb; float gr=mix(g.b,.5,clamp(ws*.5,0.,1.));
  float n=texture2D(uNoise,p*vec2(.011,.0031)).b, n2=texture2D(uNoise,p*vec2(.07,.012)).r;
  float al=.072+.030*(n-.5)+.045*(gr-.5)+.018*(g.r-.5)+.02*(g2.b-.5); vec3 c=vec3(al*1.02,al,al*.97);
  // grooves, paving lanes and sealed cracks
  float gv=.5+.5*cos(s*164.); c*=1.-.16*gv*clamp(1.-ws*20.,0.,1.); float lane=fract((x+22.875)/7.625); c*=1.-.20*(1.-smoothstep(0.,max(.03,wx)/7.6,min(lane,1.-lane)))*clamp(1.-wx*2.,0.,1.);
  c*=1.-.45*smoothstep(.25,.7,g2.g)*step(22.9,ax)*(1.-far); c*=1.-.22*smoothstep(.3,.8,g.g)*(1.-far);
  if(ax>22.9){ c*=.84+.1*n2; }
  float inside=step(0.,s)*step(s,L), e=L-s;
  // rubber from thousands of touchdowns
  float wheel=exp(-pow((ax-3.6)/2.1,2.))*.95+exp(-pow(ax/8.5,2.))*.55; float str=.62+.55*texture2D(uNoise,vec2(x*.19,s*.0017)).r+.3*(texture2D(uNoise,vec2(x*.83,s*.004)).r-.5);
  float zone=smoothstep(60.,250.,s)*(1.-smoothstep(520.,980.,s))+.75*smoothstep(60.,250.,e)*(1.-smoothstep(480.,900.,e))+.16; float rub=clamp(wheel*str*zone,0.,1.)*inside;
  // paint
  float P=0.,Y=0.;
  if(inside>.5){ P+=endPaint(s,x,ws,wx,0.)+endPaint(e,-x,ws,wx,.5); P+=box(ax,wx,21.95,22.86);
    P+=box(ax,wx,0.,.46)*step(85.,s)*step(85.,e)*bars(s-88.,ws,61.,.6);
    float wear=.80+.34*(texture2D(uNoise,p*.13).r-.5)+.5*(gr-.5); P=clamp(P,0.,1.)*clamp(wear,.45,1.); P*=1.-.62*rub; }
  else { float o=s<0.?-s:s-L; float ch=o+ax; Y=step(1.,o)*bars(ch-3.,max(ws,wx)*1.4,30.5,.03)*step(ax,22.)*.9; P=box(o,ws,0.,.9)*step(ax,22.9)*0.; }
  c=mix(c,vec3(.017,.017,.018),rub*.74);
  c=mix(c,vec3(.60,.60,.575),P); c=mix(c,vec3(.50,.33,.04),Y); return vec4(c,1.-P*.4);
}`;

const FRAG = AIR_GLSL + /* glsl */`
varying vec3 vP;
uniform sampler2D uC0,uM0,uL0,uC1,uM1,uL1,uC2,uM2,uL2,uC3,uObj,uSage,uAsph,uDigits,uShadow; uniform vec4 uB0,uB1,uB2,uB3,uN2; uniform vec3 uSkyAmb,uGroundAmb; uniform float uSnow,uWet,uNight,uShadowOn; uniform mat4 uShadowM; uniform vec4 uLamp[3]; uniform vec3 uLampDir; uniform float uTown;
#include <packing>
${RUNWAY}
vec2 uvIn(vec4 b,vec2 p){ return (p-b.xy)/b.zw; }
float inset(vec2 u,float m){ vec2 a=min(u,1.-u); return clamp(min(a.x,a.y)/m,0.,1.); }
void main(){
  vec2 p=vP.xz; vec3 V=cameraPosition-vP; float dist=length(V); V/=dist; vec2 w=vec2(length(vec2(dFdx(p.x),dFdy(p.x))),length(vec2(dFdx(p.y),dFdy(p.y))));
  vec2 u1=uvIn(uB1,p); vec3 col,msk,nrm; float sh; float pav=0.,obj=1.;
#if LEVEL==0
  vec2 u0=uvIn(uB0,p); col=texture2D(uC0,u0).rgb; msk=texture2D(uM0,u0).bgr; vec4 l=texture2D(uL0,u0); nrm=vec3(l.x*2.-1.,0.,l.y*2.-1.); sh=l.z; float k=inset(u1,.05);
  if(k>0.){ vec4 l1=texture2D(uL1,u1); col=mix(col,texture2D(uC1,u1).rgb,k); msk=mix(msk,texture2D(uM1,u1).bgr,k); nrm=mix(nrm,vec3(l1.x*2.-1.,0.,l1.y*2.-1.),k); sh=mix(sh,l1.z,k); }
#else
  col=texture2D(uC1,u1).rgb; msk=texture2D(uM1,u1).bgr; vec4 l1=texture2D(uL1,u1); nrm=vec3(l1.x*2.-1.,0.,l1.y*2.-1.); sh=l1.z;
#endif
#if LEVEL==2
  vec2 u2=uvIn(uB2,p); float k2=inset(u2,.04); vec2 ul=uvIn(uN2,p); float kl=inset(ul,.03);
  if(kl>0.){ vec4 l2=texture2D(uL2,ul); nrm=mix(nrm,vec3(l2.x*2.-1.,0.,l2.y*2.-1.),kl); sh=mix(sh,l2.z,kl); }
  if(k2>0.){ vec3 m2=texture2D(uM2,u2).bgr; col=mix(col,texture2D(uC2,u2).rgb,k2); msk.b=mix(msk.b,m2.b,k2); msk.r*=1.-k2; pav=m2.r*k2; obj=mix(1.,texture2D(uObj,u2).r,k2);
    vec2 u3=uvIn(uB3,p); float k3=inset(u3,.012); if(k3>0.) col=mix(col,texture2D(uC3,u3).rgb,k3); }
#endif
  nrm.y=sqrt(max(1.-dot(nrm.xz,nrm.xz),.02));
  float lum=dot(col,vec3(.3,.55,.15)); float snowA=smoothstep(.28,.5,lum)*step(nrm.y,2.);
  // ground detail the imagery is too coarse to hold
  float fd=clamp(1.-max(w.x,w.y)*1.1,0.,1.); vec3 d1=texture2D(uSage,p/26.).rgb; float d2=texture2D(uSage,p.yx/103.+.31).g; float d3=texture2D(uNoise,p/610.).b; float veg=1.-pav; float mid=clamp(1.-max(w.x,w.y)*.16,0.,1.);
  bool rw=false; float rough=.95;
#if LEVEL==2
  rw=abs(p.x)<30.5&&p.y<95.&&p.y>-2216.;
  if(rw){ vec4 r=runway(vec2(p.x,-p.y),w); col=r.rgb; rough=.62; veg=0.; }
  else if(pav>.3){ vec3 a=texture2D(uAsph,p/9.).rgb; col*=1.+(a.b-.5)*.9*clamp(1.-max(w.x,w.y)*3.,0.,1.)+(d3-.5)*.25; col*=1.-.35*smoothstep(.3,.8,a.g)*fd; }
#endif
  col*=mix(vec3(1.),1.+(d1-.5)*2.1,fd*veg*(1.-snowA)*.95)*(1.+((d2-.5)*1.1*mid+(d3-.5)*.5)*veg*(1.-snowA*.8));
  col*=mix(vec3(1.),vec3(1.16,1.27,1.13),veg*(1.-snowA));                // dry steppe reads a touch red and dark from orbit
  // winter cover
  float sn=0.; if(uSnow>0.){ float q=texture2D(uNoise,p*.0031).b*.55+texture2D(uNoise,p*.037).r*.3+(d1.g-.5)*.9*fd; sn=uSnow*smoothstep(.02,.34,nrm.y-.52+ (q-.42)*.45)*(1.-msk.b); sn*=1.-.55*msk.r;
    if(rw) { float drift=texture2D(uNoise,p*vec2(.021,.0042)+vec2(uTime*.05,0.)).r*.6+texture2D(uNoise,p*vec2(.11,.016)+vec2(uTime*.16,0.)).r*.4; sn=uSnow*(.05+.80*smoothstep(.50,.78,drift+.0075*abs(p.x)*.9-.03)); } else sn*=1.-.50*pav*(1.-q*.7); col=mix(col,vec3(.80,.83,.87),clamp(sn,0.,1.)); snowA=max(snowA,sn); }
  vec3 N=normalize(nrm); if(veg>0.){ vec2 b=(vec2(d1.g,d2)-.5)*.55*fd*veg*(1.-snowA*.7); N=normalize(N+vec3(b.x,0.,b.y)); }
  float ndl=max(dot(N,uSunDir),0.); float s=sh*obj;
  if(uShadowOn>0.){ vec4 q=uShadowM*vec4(vP,1.); vec3 c=q.xyz/q.w; if(c.z<.999&&c.x>0.&&c.x<1.&&c.y>0.&&c.y<1.){ float a=0.; float rn=6.283*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))); for(int i=0;i<10;i++){ float g=float(i)*2.4+rn; vec2 o=vec2(cos(g),sin(g))*sqrt((float(i)+.5)*.1)*.0036; a+=step(c.z-.0015,unpackRGBAToDepth(texture2D(uShadow,c.xy+o))); } s*=.1*a; } }
  float ao=mix(1.,msk.g,.9)*mix(1.,obj*.25+.75,.5);
  vec3 E=uSunCol*ndl*s+uSkyAmb*ao*(.55+.45*N.y)+uGroundAmb*(.5-.5*N.y+.06);
  // conifer forest swallows light between the trees
  col*=mix(1.,.80+.5*(d2-.5)*mid,msk.r*(1.-sn));
  vec3 o=col*E*.3183099;
  vec3 H=normalize(V+uSunDir);
  if(snowA>.3) o+=uSunCol*s*snowA*.012*pow(max(dot(N,H),0.),24.);
  if(rw||pav>.3){ float gl=uWet*.9+.10; float f=.03+.35*pow(1.-max(V.y,0.),6.); vec3 R=reflect(-V,vec3(0.,1.,0.)); R.y=abs(R.y)+.03; o=mix(o,skyAt(normalize(R)),clamp(f*gl*(1.-sn*.8),0.,.6)); o+=uSunCol*s*(.016+.10*uWet)*pow(max(dot(normalize(N+vec3(0.,.4,0.)),H),0.),mix(26.,160.,uWet))*(1.-sn); }
  if(msk.b>.25&&!rw){ float wt=smoothstep(.25,.6,msk.b); vec2 q=p*.045+uTime*vec2(.03,.045); vec2 wv=(texture2D(uNoise,q).rb-.5)+(texture2D(uNoise,q*3.1-uTime*.05).rb-.5)*.6; vec3 n=normalize(vec3(wv.x*.075,1.,wv.y*.075)); vec3 R=reflect(-V,n); R.y=abs(R.y)+.01; float f=.02+.98*pow(1.-max(dot(n,V),0.),5.);
    vec3 wc=col*E*.3183099*.75+skyAt(normalize(R))*f; wc+=uSunCol*s*f*40.*pow(max(dot(n,H),0.),900.)*step(0.,uSunDir.y); o=mix(o,wc,wt*(1.-sn)); }
  // aircraft lights and the glow of the town at night
  for(int i=0;i<3;i++){ if(uLamp[i].w<=0.) continue; vec3 t=uLamp[i].xyz-vP; float r=length(t); t/=r; float c=dot(-t,uLampDir); float be=i<2?smoothstep(.955,.997,c)*1.3+.12*smoothstep(.80,.97,c):.02; o+=col*.3183*uLamp[i].w*be*max(dot(N,t),.0)/(r*r+30.)*vec3(1.,.97,.9); if(rw||pav>.3) o+=uLamp[i].w*be*.012/(r*r+30.)*pow(max(dot(N,normalize(V+t)),0.),40.); }
#if LEVEL==2
  if(uNight>0.){ float ap=smoothstep(330.,0.,length((p-vec2(-215.,-1560.))*vec2(1.,.42)))+smoothstep(90.,0.,length((p-vec2(-200.,-330.))*vec2(1.,.6)))*.8; o+=col*ap*ap*vec3(1.,.74,.44)*.30*uNight; }
#endif
  gl_FragColor=vec4(min(throughAir(o,cameraPosition,vP),vec3(900.)),1.);
}`;

export function buildTerrain(ground, tex, { detail = 1 } = {}) {
  const grp = new THREE.Group(), q = 64, meta = ground.meta, mats = [], { near, mid, far } = ground.levels;
  const uni = { ...air, uSkyAmb: { value: new THREE.Color() }, uGroundAmb: { value: new THREE.Color() }, uShadow: { value: null }, uShadowM: { value: new THREE.Matrix4() }, uShadowOn: { value: 0 }, uLamp: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, uLampDir: { value: new THREE.Vector3(0, -0.05, -1) }, uTown: { value: 0 } };
  const bx = (l) => new THREE.Vector4(l.x0 - l.res / 2, l.z0 - l.res / 2, l.size + l.res, l.size + l.res), v4 = (b) => new THREE.Vector4(...b);
  Object.assign(uni, { uC0: { value: tex.c_far }, uM0: { value: tex.m_far }, uC1: { value: tex.c_mid }, uM1: { value: tex.m_mid }, uC2: { value: tex.c_near }, uM2: { value: tex.m_near }, uC3: { value: tex.c_apt }, uSage: { value: tex.d_sage }, uAsph: { value: tex.d_asph }, uDigits: { value: tex.digits },
    uL0: { value: null }, uL1: { value: null }, uL2: { value: null }, uObj: { value: null }, uB0: { value: bx(far) }, uB1: { value: bx(mid) }, uB2: { value: v4(meta.near_box) }, uB3: { value: v4(meta.apt_box) }, uN2: { value: bx(near) } });
  for (const LEVEL of [0, 1, 2]) mats.push(new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: uni, defines: { LEVEL } }));

  // quadtree: split where the ground is rough as seen from the approach path
  const idx = []; const N = q + 1, skirt = [];
  for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) { const a = j * N + i; if ((i + j) & 1) idx.push(a, a + N, a + 1, a + 1, a + N, a + N + 1); else idx.push(a, a + N, a + N + 1, a, a + N + 1, a + 1); }
  const ring = []; for (let i = 0; i < q; i++) ring.push(i); for (let j = 0; j < q; j++) ring.push(j * N + q); for (let i = q; i > 0; i--) ring.push(q * N + i); for (let j = q; j > 0; j--) ring.push(j * N);
  ring.forEach((v, i) => { const a = N * N + i, b = N * N + (i + 1) % ring.length, v2 = ring[(i + 1) % ring.length]; skirt.push(v, v2, a, a, v2, b); });
  const index = new THREE.BufferAttribute(new Uint16Array([...idx, ...skirt]), 1); let tris = 0, count = 0;
  const pathDist = (x, z, r) => Math.max(0, Math.hypot(x, z - clamp(z, -2200, 12500)) - r);
  const node = (x0, z0, size, lev) => {
    const cx = x0 + size / 2, cz = z0 + size / 2, d = pathDist(cx, cz, size * 0.707); if (Math.hypot(cx - 0, cz - 2048) - size * 0.707 > 60000) return;
    const cell = size / q; let split = false;
    if (lev < 3) split = true; else if (cell > 8) {
      let e = 0; for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) { const x = x0 + (i * 4 + 0.5) * cell, z = z0 + (j * 4 + 0.5) * cell; e = Math.max(e, Math.abs(ground.terrain(x, z) - (ground.terrain(x - cell / 2, z - cell / 2) + ground.terrain(x + cell / 2, z + cell / 2)) / 2)); }
      const see = Math.max(d, 250); split = e / see > 0.0021 / detail || (cell > 16 && Math.abs(cx) < 120 + size / 2 && cz < 300 + size / 2 && cz > -2500 - size / 2);
    }
    if (split) { const h = size / 2; node(x0, z0, h, lev + 1); node(x0 + h, z0, h, lev + 1); node(x0, z0 + h, h, lev + 1); node(x0 + h, z0 + h, h, lev + 1); return; }
    const pos = new Float32Array((N * N + ring.length) * 3); let o = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = x0 + i * cell, z = z0 + j * cell; pos[o++] = x; pos[o++] = ground.terrain(x, z); pos[o++] = z; }
    for (const v of ring) { pos[o++] = pos[v * 3]; pos[o++] = pos[v * 3 + 1] - cell * 1.2 - 2; pos[o++] = pos[v * 3 + 2]; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(index); g.computeBoundingSphere();
    const inB = (b, m) => x0 + size > b[0] - m && x0 < b[0] + b[2] + m && z0 + size > b[1] - m && z0 < b[1] + b[3] + m, midB = [mid.x0, mid.z0, mid.size, mid.size], within = x0 >= mid.x0 + 1100 && x0 + size <= mid.x0 + mid.size - 1100 && z0 >= mid.z0 + 1100 && z0 + size <= mid.z0 + mid.size - 1100;
    const m = new THREE.Mesh(g, mats[inB(meta.near_box, 0) ? 2 : within ? 1 : 0]); m.matrixAutoUpdate = false; grp.add(m); tris += idx.length / 3; count++;
  };
  node(far.x0, far.z0, far.size, 0); grp.userData = { uni, tris, count }; return grp;
}

export function digitsTexture() { // runway numbers, drawn to the FAA proportions
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512); g.strokeStyle = g.fillStyle = '#fff'; 
  const W = 86, one = (x) => { g.fillRect(x + W / 2 - 10, 0, 26, 512); g.beginPath(); g.moveTo(x + W / 2 - 2, 0); g.lineTo(x + W / 2 - 34, 78); g.lineTo(x + W / 2 - 20, 100); g.lineTo(x + W / 2 + 4, 64); g.fill(); },
    ring = (x, y, w, h) => { g.beginPath(); g.roundRect(x + 12, y + 14, w - 24, h - 28, [34, 34, 34, 34]); g.lineWidth = 24; g.stroke(); };
  one(34); ring(138, 0, W, 290); g.lineWidth = 24; g.beginPath(); g.moveTo(138 + W - 8, 130); g.lineTo(138 + W - 8, 380); g.quadraticCurveTo(138 + W - 8, 494, 181, 494); g.quadraticCurveTo(146, 494, 146, 420); g.stroke(); // 19
  ring(256 + 30, 0, W, 512); one(256 + 138); // 01
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.generateMipmaps = true; return t;
}
