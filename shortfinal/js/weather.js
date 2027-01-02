// Clouds ray-marched into small pictures that are refreshed as you fly past them, falling snow, and smoke puffs.
import * as THREE from 'three';
import { air, AIR_GLSL } from './atmos.js';
import { clamp } from './physics.js';
import { rng } from './scenery.js';

const SZ = 192, COLS = 8;
export class Clouds {
  constructor(vol, touch) {
    this.touch = touch; this.group = new THREE.Group(); const n = this.max = touch ? 24 : 40, rows = this.rows = Math.ceil(n / COLS); vol.minFilter = vol.magFilter = THREE.LinearFilter; vol.generateMipmaps = false;
    this.rt = new THREE.WebGLRenderTarget(COLS * SZ, rows * SZ, { type: THREE.HalfFloatType, depthBuffer: false }); this.list = [];
    this.bake = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, fog: false, uniforms: { uVol: { value: vol }, uSun: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uR: { value: new THREE.Vector3() }, uU: { value: new THREE.Vector3() }, uF: { value: new THREE.Vector3() }, uSeed: { value: new THREE.Vector4() }, uGnd: { value: new THREE.Color() } },
      vertexShader: 'varying vec2 vU; void main(){ vU=position.xy; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: /* glsl */`varying vec2 vU; uniform sampler2D uVol; uniform vec3 uSun,uSunCol,uAmb,uR,uU,uF,uGnd; uniform vec4 uSeed;
      vec2 sl(vec2 p,float z){ z=mod(z,64.); vec2 o=vec2(mod(z,8.),floor(z/8.))*64.; return texture2D(uVol,(o+clamp(p,.5,63.5))/512.).rg; }
      vec2 vol(vec3 p){ p=fract(p)*64.; float z=floor(p.z-.5); return mix(sl(p.xy,z),sl(p.xy,z+1.),p.z-.5-z); }
      float dens(vec3 p){ float y=p.y*.5+.5; if(y<0.||y>1.) return 0.; vec3 q=p*vec3(1.,1.,uSeed.w); float r=length(vec3(q.x,max(p.y+.62,0.)*.92,q.z)); float shape=1.-smoothstep(.38,.96,r); vec3 s=p*.40+uSeed.xyz; vec2 a=vol(s); vec2 b=vol(s*2.9+.37); float d=a.r*.72+a.g*.20+b.g*.16-.06; d=d*1.30-(1.-shape)*.95-.20; d*=smoothstep(.0,.10,y-.10); vec2 c=vol(s*7.3); d-=(1.-c.g)*.17*(1.-clamp(d*1.8,0.,1.)); return clamp(d*3.4,0.,1.)*smoothstep(1.,.85,r); }
      void main(){ vec3 ro=uR*vU.x*1.02+uU*vU.y*1.02-uF*1.6; float T=1.; vec3 L=vec3(0.); float ca=dot(uF,uSun); float ph=mix(.30+.55*(1.-ca*.5)*.0+.32,.0,.0)+1.9*pow(max(ca,0.),7.)+.28*pow(max(-ca,0.),2.);
        float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.23)))*43758.5); for(int i=0;i<46;i++){ vec3 p=ro+uF*(float(i)+j)*.07; float d=dens(p); if(d>.003){ float s=0.; for(int k=1;k<6;k++) s+=dens(p+uSun*float(k)*float(k)*.026); float e=s*1.35; float lit=exp(-e)*.72+exp(-e*.28)*.30; float pw=1.-exp(-d*4.)*.55; float h=p.y*.5+.5; vec3 c=uSunCol*lit*pw*ph*.23+uAmb*(.13+.20*h)+uGnd*.10*(1.-h); float a=1.-exp(-d*2.6); L+=T*a*c; T*=1.-a; if(T<.01) break; } }
        gl_FragColor=vec4(L,1.-T); }` });
    this.qs = new THREE.Scene(); this.qs.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bake)); this.qs.children[0].frustumCulled = false; this.qc = new THREE.Camera();
    const g = new THREE.InstancedBufferGeometry(); const q = new THREE.PlaneGeometry(2, 2); g.index = q.index; g.attributes.position = q.attributes.position; g.setAttribute('aP', this.aP = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); g.setAttribute('aR', this.aR = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aU', this.aU = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aS', this.aS = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); g.instanceCount = 0; this.g = g;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...air, uAt: { value: this.rt.texture } },
      vertexShader: 'attribute vec4 aP,aS; attribute vec3 aR,aU; varying vec2 vU,vT; varying vec3 vP; varying float vF; void main(){ vec3 p=aP.xyz+aR*position.x*aS.z+aU*position.y*aS.w; vP=p; vU=(aS.xy+position.xy*.5+.5)/vec2(8.,' + rows.toFixed(1) + '); float L=length(cameraPosition-aP.xyz)/aS.z; vF=smoothstep(.55,1.7,L); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }',
      fragmentShader: AIR_GLSL + 'varying vec2 vU; varying vec3 vP; varying float vF; uniform sampler2D uAt; void main(){ vec4 c=texture2D(uAt,vU); if(c.a<.003) discard; vec3 d=vP-cameraPosition; float L=length(d); d/=L; vec3 e,i; airBetween(cameraPosition,d,L,e,i); gl_FragColor=vec4(c.rgb*e+i*c.a,c.a)*vF; }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 10; this.group.add(this.mesh);
  }
  set(f, sky) {
    const c = f.clouds || { n: 0 }, R = rng(21), n = Math.min(this.max, this.touch ? Math.ceil(c.n * 0.62) : c.n); this.list = []; const peaks = [[11500, 8200], [12500, 11000], [11200, 5200], [12800, 2500], [10900, -1500], [13500, 14000], [-15500, -9000], [-16500, 2000]];
    for (let i = 0; i < n; i++) { let x, z, s, b = c.base; if (c.over === 'peaks' || i % 3 === 0) { const p = peaks[i % peaks.length]; x = p[0] + (R() - 0.5) * 5000; z = p[1] + (R() - 0.5) * 6000; s = 900 + R() * 1500; b += R() * 420; } else { const a = R() * 6.283, r = 3500 + Math.sqrt(R()) * 22000; x = Math.cos(a) * r; z = Math.sin(a) * r * 1.2 + 1000; s = 650 + R() * 1200; if (Math.abs(x) < 2600 && z > -1000) x = Math.sign(x || 1) * (2600 + R() * 3000); b += R() * 260; }
      this.list.push({ p: new THREE.Vector3(x, b + s * 0.42, z), s, h: s * (0.62 + R() * 0.2), seed: [R(), R(), R(), 0.7 + R() * 0.6], dir: null }); }
    const u = this.bake.uniforms; u.uSun.value.copy(sky.dir); u.uSunCol.value.setRGB(...sky.sun); u.uAmb.value.setRGB(...sky.sky); u.uGnd.value.setRGB(...sky.sky.map((v, k) => (v + sky.sun[k] * sky.dir.y) * 0.15)); this.g.instanceCount = this.list.length; this.mesh.visible = this.list.length > 0; this.next = 0; this.all = true;
  }
  draw(r, i, cam) {
    const c = this.list[i], F = c.p.clone().sub(cam.position).normalize(), R = new THREE.Vector3(-F.z, 0, F.x).normalize(), U = new THREE.Vector3().crossVectors(R, F).normalize(), u = this.bake.uniforms; c.dir = F; c.at = cam.position.distanceTo(c.p); u.uR.value.copy(R); u.uU.value.copy(U); u.uF.value.copy(F); u.uSeed.value.set(...c.seed);
    const x = i % COLS, y = Math.floor(i / COLS); this.rt.viewport.set(x * SZ, y * SZ, SZ, SZ); this.rt.scissor.set(x * SZ, y * SZ, SZ, SZ); this.rt.scissorTest = true; const pr = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; r.setRenderTarget(this.rt); r.render(this.qs, this.qc); r.setRenderTarget(pr); r.autoClear = ac;
    this.aP.setXYZ(i, c.p.x, c.p.y, c.p.z); this.aR.setXYZ(i, R.x, R.y, R.z); this.aU.setXYZ(i, U.x, U.y, U.z); this.aS.setXYZW(i, x, y, c.s, c.h); this.aP.needsUpdate = this.aR.needsUpdate = this.aU.needsUpdate = this.aS.needsUpdate = true;
  }
  update(r, cam) {
    if (!this.list.length) return; if (this.all) { this.list.sort((a, b) => b.p.distanceTo(cam.position) - a.p.distanceTo(cam.position)); for (let i = 0; i < this.list.length; i++) this.draw(r, i, cam); this.all = false; return; }
    let worst = -1, w = 0.9985; const v = new THREE.Vector3(); for (let k = 0; k < this.list.length; k++) { const c = this.list[k], d = v.copy(c.p).sub(cam.position).normalize().dot(c.dir); if (d < w) { w = d; worst = k; } } if (worst >= 0) { if (w < 0.5) this.all = true; else this.draw(r, worst, cam); }
  }
}

export class Snow { // streaks that wrap around the camera; length follows the speed through the air
  constructor(n) {
    const g = new THREE.BufferGeometry(), P = new Float32Array(n * 6), E = new Float32Array(n * 2), R = rng(4); for (let i = 0; i < n; i++) { const a = [R(), R(), R()]; P.set([...a, ...a], i * 6); E[i * 2 + 1] = 1; } g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aE', new THREE.BufferAttribute(E, 1));
    this.u = { uO: { value: new THREE.Vector3() }, uV: { value: new THREE.Vector3() }, uC: { value: new THREE.Color() }, uBox: { value: 42 } }; this.off = new THREE.Vector3();
    this.points = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.u, vertexShader: 'attribute float aE; uniform vec3 uO,uV; uniform float uBox; varying float vA; void main(){ vec3 p=(fract(position+uO)-.5)*uBox; float r=length(p); p+=cameraPosition+uV*aE*.016; vA=smoothstep(uBox*.5,uBox*.2,r)*smoothstep(1.2,4.,r)*(1.-aE*.6); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }', fragmentShader: 'uniform vec3 uC; varying float vA; void main(){ gl_FragColor=vec4(uC,vA*.62); }' })); this.points.frustumCulled = false; this.points.renderOrder = 30;
  }
  tint(c) { this.u.uC.value.setRGB(c[0] * 0.30, c[1] * 0.30, c[2] * 0.31); }
  update(dt, cam, w, cv) { if (!this.points.visible) return; const v = this.u.uV.value.set(w[0] - cv[0], -1.3 - cv[1], w[2] - cv[2]), b = this.u.uBox.value; this.off.addScaledVector(new THREE.Vector3(w[0], -1.3, w[2]), dt / b); const c = cam.position; this.u.uO.value.set(this.off.x - c.x / b, this.off.y - c.y / b, this.off.z - c.z / b); for (const k of ['x', 'y', 'z']) this.u.uO.value[k] -= Math.floor(this.u.uO.value[k]); }
}

export class Puffs { // tyre smoke, blown snow, dust, sparks, fire
  constructor(noise, n = 320) {
    this.n = n; this.p = Array.from({ length: n }, () => ({ life: 0 })); this.i = 0; const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('aP', this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); g.setAttribute('aC', this.c = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); g.setAttribute('aX', this.x = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...air }, vertexShader: 'attribute vec4 aP,aC; attribute vec3 aX; varying vec2 vU; varying vec3 vX; varying float vS; varying vec4 vC; varying vec3 vP; void main(){ vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); float c=cos(aX.x),s=sin(aX.x); vec2 q=mat2(c,s,-s,c)*position.xy; vec3 p=aP.xyz+(r*q.x+u*q.y)*aP.w; vP=p; vS=aP.w; vU=position.xy; vC=aC; vX=aX; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }',
      fragmentShader: AIR_GLSL + 'varying vec2 vU; varying vec3 vX; varying float vS; varying vec4 vC; varying vec3 vP; void main(){ if(vC.a<.002) discard; float r=length(vU)*2.; float n=texture2D(uNoise,vU*.33+vX.x*.37).r*.6+texture2D(uNoise,vU*.8+vX.x).b*.4; float a=smoothstep(1.,.15,r+(n-.5)*1.1)*vC.a; if(vX.y>.5) a=smoothstep(1.,.2,r)*vC.a; a*=smoothstep(0.,.25+vS*.22,vP.y-vX.z); gl_FragColor=vec4(throughAir(vC.rgb*(vX.y>.5?1.:.72+.56*n),cameraPosition,vP),a); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 15; this.lit = [1, 1, 1];
  }
  tint(sun, sky) { this.lit = [0, 1, 2].map((k) => (sun[k] * 0.45 + sky.sky[k]) * 0.3183); }
  add(x, y, z, vx, vy, vz, o) { const p = this.p[this.i = (this.i + 1) % this.n]; Object.assign(p, { x, y, z, vx, vy, vz, life: o.life || 1.6, t: 0, s0: o.s0 || 0.5, s1: o.s1 || 4, a: o.a ?? 0.5, col: o.col || [0.75, 0.75, 0.77], glow: o.glow || 0, rot: Math.random() * 6.28, drag: o.drag ?? 2.2, gy: o.gy ?? -1e4, g: o.g || 0 }); }
  update(dt, cam, w) {
    let on = false; for (let i = 0; i < this.n; i++) { const p = this.p[i]; if (p.life <= 0) { this.c.setW(i, 0); continue; } on = true; p.t += dt; const k = p.t / p.life; if (k >= 1) { p.life = 0; this.c.setW(i, 0); continue; } const d = Math.exp(-p.drag * dt); p.vx = w[0] + (p.vx - w[0]) * d; p.vz = w[2] + (p.vz - w[2]) * d; p.vy = p.vy * d - p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const s = p.s0 + (p.s1 - p.s0) * Math.sqrt(k), a = p.a * (1 - k) * Math.min(1, k * 12); this.a.setXYZW(i, p.x, p.y, p.z, s); this.x.setXYZ(i, p.rot + k * 0.6, p.glow ? 1 : 0, p.gy); const L = p.glow ? [p.glow, p.glow, p.glow] : this.lit; this.c.setXYZW(i, p.col[0] * L[0], p.col[1] * L[1], p.col[2] * L[2], a); }
    this.mesh.visible = on; if (on) this.a.needsUpdate = this.c.needsUpdate = this.x.needsUpdate = true;
  }
}

export class Skids { // rubber left on the runway
  constructor(n = 90) { this.n = n; this.i = 0; const g = new THREE.BufferGeometry(); this.p = new Float32Array(n * 12); g.setAttribute('position', this.a = new THREE.BufferAttribute(this.p, 3)); const ix = []; for (let i = 0; i < n; i++) { const k = i * 4; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } g.setIndex(ix); this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.last = {}; }
  clear() { this.p.fill(0); this.a.needsUpdate = true; this.last = {}; this.i = 0; }
  put(k, x, y, z) { const l = this.last[k]; this.last[k] = [x, y, z]; if (!l || Math.hypot(l[0] - x, l[2] - z) > 9) return; const o = this.i * 12, w = 0.19; this.i = (this.i + 1) % this.n; this.p.set([l[0] - w, l[1] + 0.02, l[2], l[0] + w, l[1] + 0.02, l[2], x - w, y + 0.02, z, x + w, y + 0.02, z], o); this.a.needsUpdate = true; }
  cut(k) { delete this.last[k]; }
}
