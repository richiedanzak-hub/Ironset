// Air, sunlight, haze and cloud layers. A small sky table is worked out once per scenario from the physics of
// scattering; the sky dome, the haze on distant mountains and the ambient light all read from it.
import * as THREE from 'three';

const RE = 6371e3, HA = 60e3, HR = 8000, HM = 1250;
const BR = [5.802e-6, 13.558e-6, 33.1e-6], BO = [0.650e-6, 1.881e-6, 0.085e-6];
const SUN = 21;                                         // sunlight above the air, arbitrary units
const LW = 160, LH = 96;

export const air = {                                    // shared by every material in the game
  uSky: { value: null }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
  uExtR: { value: new THREE.Vector3() }, uHaze: { value: new THREE.Vector4(1e-5, 900, 0, 1) },   // density, scale height, base
  uDeck: { value: new THREE.Vector4(1e5, 1e5 + 1, 0, 0) },                                       // stratus: base, top, density, roughness
  uDeckLow: { value: new THREE.Color() }, uDeckTop: { value: new THREE.Color() }, uHazeCol: { value: new THREE.Color() },
  uNoise: { value: null }, uTime: { value: 0 }, uWindOff: { value: new THREE.Vector2() }, uSnow: { value: 0 }, uWet: { value: 0 }, uNight: { value: 0 },
};

const PARS = /* glsl */`
uniform sampler2D uSky, uNoise; uniform vec3 uSunDir, uSunCol, uExtR, uDeckLow, uDeckTop, uHazeCol; uniform vec4 uHaze, uDeck; uniform float uTime; uniform vec2 uWindOff;
vec3 skyAt(vec3 d){ float az=atan(d.x,-d.z)/6.2831853+.5; float e=asin(clamp(d.y,-1.,1.))/1.5707963; float v=.5+.5*sign(e)*sqrt(abs(e)); return texture2D(uSky,vec2(az,v)).rgb; }
float layer(float h0,float h1,float H){ float a=exp(-h0/H),b=exp(-h1/H),d=h1-h0; return abs(d)<1.? .5*(a+b) : (a-b)*H/d; }
// light lost and gained between the eye and a point; L may be huge for the sky itself
void airBetween(vec3 eye,vec3 dir,float L,out vec3 ext,out vec3 ins){
  float h0=max(eye.y,-30.),h1=clamp(eye.y+dir.y*L,-60.,60000.);
  float m=uHaze.x*layer(max(h0-uHaze.z,-50.),max(h1-uHaze.z,-50.),uHaze.y)*L;
  vec3 tau=uExtR*layer(h0,h1,8000.)*L+m; ext=exp(-tau);
  vec3 fd=normalize(vec3(dir.x,max(dir.y,0.)*.6+.035,dir.z)); ins=(skyAt(fd)*uHaze.w+uHazeCol)*(1.-ext);
}
float deckDepth(vec3 eye,vec3 dir,float L,out float mid){
  if(uDeck.z<=0.){ mid=0.; return 0.; }
  float y0=eye.y,y1=eye.y+dir.y*L,base=uDeck.x; float iy=abs(dir.y)>1e-4?1./dir.y:1e4; float tb=clamp((base-y0)*iy,0.,min(L,9000.));
  vec2 q=eye.xz+dir.xz*tb+uWindOff; base+=((texture2D(uNoise,q*.00042).r-.5)*2.+(texture2D(uNoise,q*.0021).b-.5)*.8)*uDeck.w;
  float lo=max(min(y0,y1),base),hi=min(max(y0,y1),uDeck.y); float span=max(hi-lo,0.); mid=clamp(((lo+hi)*.5-base)/(uDeck.y-base),0.,1.);
  float path=abs(dir.y)>1e-3?span/abs(dir.y):(span>0.||(y0>base&&y0<uDeck.y)?L:0.); path=min(path,L);
  float edge=clamp((max(y0,lo)-base)/70.,0.,1.); return path*uDeck.z;
}
vec3 throughAir(vec3 col,vec3 eye,vec3 p){
  vec3 d=p-eye; float L=length(d); d/=max(L,1e-3); vec3 e,i; airBetween(eye,d,L,e,i); col=col*e+i;
  float m,t=deckDepth(eye,d,L,m); if(t>0.){ float a=1.-exp(-t); float up=clamp((eye.y-uDeck.x)/(uDeck.y-uDeck.x),0.,1.); col=mix(col,mix(uDeckLow,uDeckTop,pow(mix(up,m,.35),1.6)),a); }
  return col;
}
`;
// Every built-in material gets the same air through the normal fog hooks.
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vAirPos;\n#endif';
THREE.ShaderChunk.fog_vertex = /* glsl */`#ifdef USE_FOG
  vec4 airP=vec4(transformed,1.);
  #ifdef USE_BATCHING
  airP=batchingMatrix*airP;
  #endif
  #ifdef USE_INSTANCING
  airP=instanceMatrix*airP;
  #endif
  vAirPos=(modelMatrix*airP).xyz;
#endif`;
THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\n varying vec3 vAirPos;\n' + PARS + '#endif';
THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb=throughAir(gl_FragColor.rgb,cameraPosition,vAirPos);\n#endif';
THREE.Material.prototype.onBeforeCompile = function (s) { Object.assign(s.uniforms, air); };
export const AIR_GLSL = PARS;
export const withAir = (fn) => function (s) { Object.assign(s.uniforms, air); fn(s); };

// ------------------------------------------------------------------ scattering on the CPU
function depthTo(h, mu, haze) {                         // optical depth to the top of the air
  const r = RE + h, b = r * mu, c = r * r - (RE + HA) ** 2, disc = b * b - c, tMax = -b + Math.sqrt(disc);
  const g = b * b - (r * r - RE * RE); if (mu < 0 && g > 0) return null;
  let R = 0, M = 0, O = 0, n = 10, prev = 0;
  for (let i = 0; i < n; i++) { const t1 = tMax * ((i + 1) / n) ** 2, t = (prev + t1) / 2, dt = t1 - prev; prev = t1; const hh = Math.sqrt(r * r + t * t + 2 * r * t * mu) - RE; R += Math.exp(-hh / HR) * dt; M += Math.exp(-hh / HM) * dt; O += Math.max(0, 1 - Math.abs(hh - 25000) / 15000) * dt; }
  return [0, 1, 2].map((k) => BR[k] * R + haze * M * 1.1 + BO[k] * O);
}
const CAM_H = 2400;
function radiance(d, s, haze, E, twi) {
  const r = RE + CAM_H, mu = d[1], b = r * mu, disc = b * b - (r * r - (RE + HA) ** 2), g = b * b - (r * r - (RE + 1900) ** 2);
  let tMax = -b + Math.sqrt(disc); if (mu < 0 && g > 0) tMax = -b - Math.sqrt(g);
  const ca = d[0] * s[0] + d[1] * s[1] + d[2] * s[2], pr = 3 / (16 * Math.PI) * (1 + ca * ca), gm = 0.77, hg = (x) => (1 - x * x) / (4 * Math.PI * Math.pow(1 + x * x - 2 * x * ca, 1.5)), pm = 0.82 * hg(gm) + 0.18 * hg(-0.15);
  const n = 22, out = [0, 0, 0], tau = [0, 0, 0]; let prev = 0;
  for (let i = 0; i < n; i++) {
    const t1 = tMax * ((i + 1) / n) ** 2, t = (prev + t1) / 2, dt = t1 - prev; prev = t1;
    const px = d[0] * t, py = r + d[1] * t, pz = d[2] * t, rr = Math.hypot(px, py, pz), h = Math.max(0, rr - RE), smu = (px * s[0] + py * s[1] + pz * s[2]) / rr;
    const R = Math.exp(-h / HR), M = Math.exp(-h / HM), O = Math.max(0, 1 - Math.abs(h - 25000) / 15000), ds = depthTo(h, smu, haze);
    const ms = Math.max(0, Math.min(1, (smu + 0.12) / 0.3)) * 0.055 + twi;  // light that has bounced more than once
    for (let k = 0; k < 3; k++) {
      const e = (BR[k] * R + haze * M * 1.1 + BO[k] * O) * dt, T = Math.exp(-tau[k] - e * 0.5), sun = ds ? Math.exp(-ds[k]) : 0;
      out[k] += T * dt * E * (sun * (BR[k] * R * pr + haze * M * pm) + ms * (BR[k] * R + haze * M) * 0.8 * Math.exp(ds ? -ds[k] * 0.35 : -1.4)); tau[k] += e;
    }
  }
  return out;
}

export function buildSky({ sunAz, sunEl, haze = 6e-6, night = false, grey = 0, gain = 1 }) {
  const el = sunEl * Math.PI / 180, az = sunAz * Math.PI / 180, s = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
  const E = night ? 0.024 : SUN, buf = new Uint16Array(LW * LH * 4), H = THREE.DataUtils.toHalfFloat, px = [];
  const up = [0, 0, 0], dn = [0, 0, 0]; let wu = 0;
  for (let j = 0; j < LH; j++) {
    const v = (j + 0.5) / LH * 2 - 1, e = Math.sign(v) * v * v * Math.PI / 2, ce = Math.cos(e), se = Math.sin(e);
    for (let i = 0; i < LW; i++) {
      const a = ((i + 0.5) / LW - 0.5) * 2 * Math.PI, d = [Math.sin(a) * ce, se, -Math.cos(a) * ce];
      let c = (j % 1 === 0) ? radiance(d, s, haze, E, night ? 0.02 : 0) : null;
      if (grey) { const l = (c[0] * 0.3 + c[1] * 0.5 + c[2] * 0.2); c = c.map((x) => x + (l * (0.75 + 0.35 * Math.max(0, se)) - x) * grey); }
      if (night) c = c.map((x, k) => x + [0.0016, 0.0021, 0.0034][k] * (1 - 0.5 * Math.max(0, se)) + [0.006, 0.0036, 0.0016][k] * Math.exp(-Math.abs(se) * 14) * Math.exp(-((a) ** 2) * 1.5));
      c = c.map((x) => x * gain); const o = (j * LW + i) * 4; for (let k = 0; k < 3; k++) buf[o + k] = H(Math.min(c[k], 6e4)); buf[o + 3] = H(1);
      if (se > 0) { const w = ce * se * Math.abs(v); wu += w; for (let k = 0; k < 3; k++) up[k] += c[k] * w; }
    }
  }
  const sky = up.map((x) => x / wu * Math.PI);           // irradiance on level ground from the sky alone
  const t = depthTo(1966, s[1], haze) || [9, 9, 9], sun = t.map((x) => Math.exp(-x) * E * gain * (1 - grey * 0.985));
  const tex = air.uSky.value || new THREE.DataTexture(buf, LW, LH, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.image = { data: buf, width: LW, height: LH }; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.wrapS = THREE.RepeatWrapping; tex.needsUpdate = true; air.uSky.value = tex;
  air.uSunDir.value.set(...s); air.uSunCol.value.setRGB(...sun); air.uExtR.value.set(...BR.map((b) => b * Math.exp(-1966 / HR)));
  return { dir: air.uSunDir.value, sun, sky };
}

// ------------------------------------------------------------------ the dome: sky, sun, moon, stars and thin high cloud
export function makeDome() {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
    uniforms: { ...air, uCirrus: { value: 0.5 }, uDisc: { value: 1 }, uStars: { value: 0 }, uSkyAmb: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: PARS + /* glsl */`varying vec3 vD; uniform float uCirrus,uDisc,uStars; uniform vec3 uSkyAmb;
    float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
    void main(){ vec3 d=normalize(vD); vec3 c=skyAt(d); float ca=dot(d,uSunDir);
      if(uStars>0.&&d.y>0.){ vec3 q=d*260.; vec3 f=floor(q); float h=h31(f); if(h>.9965){ vec3 o=fract(q)-.5; float s=exp(-dot(o,o)*26.); float tw=.75+.25*sin(uTime*3.+h*900.); c+=s*tw*uStars*mix(vec3(.7,.8,1.),vec3(1.,.85,.7),fract(h*77.))*pow(fract(h*533.),3.)*smoothstep(0.,.25,d.y); } }
      if(uCirrus>0.&&d.y>.02){ vec2 p=d.xz/(d.y+.11)*.32; float n=texture2D(uNoise,p*vec2(.16,.055)+uTime*2e-5).r, n2=texture2D(uNoise,p*vec2(1.3,.24)+n*.35).b, n3=texture2D(uNoise,p*vec2(.07,.05)+.3).g; float a=smoothstep(.50,.80,n*.62+n2*.30+n3*.16-.02)*smoothstep(.02,.22,d.y)*uCirrus;
        float ph=.35+1.6*pow(max(ca,0.),6.)+6.*pow(max(ca,0.),60.); c=mix(c,c*.55+(uSunCol*.055*ph+uSkyAmb*.17),a*.75); }
      float r=acos(clamp(ca,-1.,1.)); float disc=smoothstep(.0052,.0044,r); c+=uSunCol*disc*uDisc*260.*max(.25,1.-pow(r/.0047,2.)*.6); c+=uSunCol*uDisc*(.035*exp(-r*38.)+.22*exp(-r*190.));
      float md,t=deckDepth(cameraPosition,d,60000.,md); if(t>0.){ float a=1.-exp(-t); float up=clamp((cameraPosition.y-uDeck.x)/(uDeck.y-uDeck.x),0.,1.);
        vec2 q=cameraPosition.xz+d.xz*min(abs((uDeck.x-cameraPosition.y)/max(abs(d.y),.02)),14000.)+uWindOff; float n=texture2D(uNoise,q*.00035).r*.6+texture2D(uNoise,q*.0013).b*.4; vec3 low=uDeckLow*(1.+(n-.5)*.85*(1.-up)*smoothstep(0.,.12,abs(d.y)));
        c=mix(c,mix(low,uDeckTop,pow(mix(up,md,.35),1.6)),a); }
      { vec3 e,i; float L=d.y>0.?min(uHaze.y*2.5/max(d.y,.02),60000.):40000.; if(uHazeCol.r>0.){ float m=uHaze.x*layer(max(cameraPosition.y-uHaze.z,-50.),max(cameraPosition.y+d.y*L-uHaze.z,-50.),uHaze.y)*L; c=mix(uHazeCol+c*.15,c,exp(-m)); } }
      gl_FragColor=vec4(min(c,vec3(3000.)),1.); }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m); mesh.frustumCulled = false; mesh.renderOrder = -100; return mesh;
}
