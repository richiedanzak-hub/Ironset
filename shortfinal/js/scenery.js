// Trees and buildings from the lidar scan, airport lighting, signs, cars and parked aircraft.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { air, AIR_GLSL, withAir } from './atmos.js';
import { DEG, RWY, clamp } from './physics.js';
import { png16 } from './terrain.js';

export function rng(s) { return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const lin = (c) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

// ------------------------------------------------------------------ forest
export async function loadTrees(base, meta) {
  const im = await png16(base + 'trees.png'), n = meta.trees, B = im.data.length / 4, d = im.data, t = new Float32Array(n * 4), c = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { t[i * 4] = d[i] * 0.16 - 5000; t[i * 4 + 2] = d[B + i] * 0.16 - 5000; const k = d[2 * B + i], q = d[3 * B + i]; t[i * 4 + 1] = (k & 511) / 8; c[i * 4 + 3] = k >> 9; c[i * 4] = (q >> 10) * 8.2; c[i * 4 + 1] = ((q >> 5) & 31) * 8.2; c[i * 4 + 2] = (q & 31) * 8.2; }
  return { n, t, c };
}
export function buildTrees(trees, ground, tex, skyAmb, { reach = 9000 } = {}) {
  const grp = new THREE.Group(), cells = new Map(), R = rng(3), C = 1024;
  for (let i = 0; i < trees.n; i++) { const k = Math.floor(trees.t[i * 4] / C) * 1000 + Math.floor(trees.t[i * 4 + 2] / C); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i); }
  const quad = new THREE.PlaneGeometry(1, 1); quad.translate(0, 0.5, 0);
  const mat = new THREE.ShaderMaterial({ uniforms: { ...air, uAt: { value: tex.trees_atlas }, uSkyAmb: skyAmb }, alphaToCoverage: true, side: THREE.DoubleSide,
    vertexShader: /* glsl */`attribute vec4 aT; attribute vec4 aC; varying vec2 vU; varying vec3 vC,vP; varying vec3 vN; varying float vH;
      void main(){ vec3 b=aT.xyz; vec2 d=cameraPosition.xz-b.xz; d/=max(length(d),1e-3); vec3 r=vec3(d.y,0.,-d.x); float con=aC.a; float rnd=fract(aT.x*7.13+aT.z*3.71); float w=aT.w*(con>.5?mix(.50,.62,rnd):mix(.62,.82,rnd)); float f=rnd>.5?1.:-1.;
        vec3 p=b+r*position.x*w+vec3(0.,position.y*aT.w*1.03-.3,0.); vP=p; float col=(con>.5?0.:2.)+step(.5,fract(rnd*13.)); vU=vec2((col+.5+position.x*f*.985)/4.,uv.y); vC=aC.rgb; vC=pow(vC,vec3(2.2)); vN=normalize(r*position.x*1.9+vec3(d.x,0.,d.y)*.75+vec3(0.,.55,0.)); vH=position.y; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: AIR_GLSL + /* glsl */`varying vec2 vU; varying vec3 vC,vP,vN; varying float vH; uniform sampler2D uAt; uniform vec3 uSkyAmb; uniform float uSnow,uNight;
      void main(){ vec4 t=texture2D(uAt,vU); float a=t.a; a=clamp((a-.38)/max(fwidth(a),.0001)+.5,0.,1.); if(a<.02) discard; float l=t.r; vec3 alb=mix(vec3(dot(vC,vec3(.35,.5,.15))),vC,.86)*(.22+1.75*l)*vec3(.98,1.04,.92); alb=mix(alb,vec3(.78,.81,.86),uSnow*smoothstep(.36,.62,l)*.8);
        float n=max(dot(normalize(vN),uSunDir)*.72+.28,0.); vec3 V=normalize(cameraPosition-vP); float back=pow(max(dot(-V,uSunDir),0.),4.)*.55; vec3 o=alb*.3183*(uSunCol*(n+back)*smoothstep(-.1,.45,vH)*clamp(uSunDir.y*9.,0.,1.)+uSkyAmb*(.35+.65*vH)); gl_FragColor=vec4(throughAir(o,cameraPosition,vP),a); }` });
  for (const list of cells.values()) {
    const g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv);
    const a = new Float32Array(list.length * 4), c = new Uint8Array(list.length * 4); const bb = new THREE.Box3();
    list.sort(() => R() - 0.5); list.forEach((i, k) => { const x = trees.t[i * 4], z = trees.t[i * 4 + 2], h = trees.t[i * 4 + 1], y = ground.terrain(x, z); a.set([x, y, z, h], k * 4); c.set([trees.c[i * 4], trees.c[i * 4 + 1], trees.c[i * 4 + 2], trees.c[i * 4 + 3] ? 255 : 0], k * 4); bb.expandByPoint(new THREE.Vector3(x, y, z)); bb.expandByPoint(new THREE.Vector3(x, y + h, z)); });
    g.setAttribute('aT', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(c, 4, true)); g.instanceCount = list.length; g.boundingSphere = bb.getBoundingSphere(new THREE.Sphere());
    const m = new THREE.Mesh(g, mat); m.userData.full = list.length; m.renderOrder = 2; grp.add(m);
  }
  grp.userData.update = (cam) => { for (const m of grp.children) { const d = Math.max(0, m.geometry.boundingSphere.center.distanceTo(cam.position) - m.geometry.boundingSphere.radius); m.visible = d < reach; m.geometry.instanceCount = Math.ceil(m.userData.full * clamp(1.25 - d / reach, 0.25, 1)); } };
  return grp;
}

// Long shadows of trees and buildings, drawn straight into the shadow map of the valley floor.
export const splatShadows = (trees, blds) => (s, N, bx, bz, res, sun) => {
  const L = Math.hypot(sun.x, sun.z) / Math.max(sun.y, 0.05), dx = -sun.x / Math.hypot(sun.x, sun.z), dz = -sun.z / Math.hypot(sun.x, sun.z);
  const dot = (x, z, r, v) => { const u = (x - bx) / res, w = (z - bz) / res, k = Math.ceil(r); for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) { const a = Math.floor(u) + i, b = Math.floor(w) + j; if (a < 0 || b < 0 || a >= N || b >= N) continue; const q = Math.hypot(a + 0.5 - u, b + 0.5 - w); if (q > r + 0.5) continue; const o = b * N + a; s[o] = Math.min(s[o], 255 - v * clamp(r + 0.5 - q, 0, 1)); } };
  for (let i = 0; i < trees.n; i++) { const x = trees.t[i * 4], z = trees.t[i * 4 + 2], h = trees.t[i * 4 + 1], len = Math.min(h * L, 220), w = h * 0.24 / res; const n = Math.max(1, Math.ceil(len / res / 0.8)); for (let k = 0; k <= n; k++) { const t = k / n; dot(x + dx * len * t, z + dz * len * t, Math.max(0.35, w * (1 - t * 0.9)), 205); } }
  for (const b of blds) { // sweep the outline along the shadow direction
    const len = Math.min(b.h * L, 220), n = Math.max(1, Math.ceil(len / res)); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of b.p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const inside = (x, z) => { let c = false; for (let i = 0, j = b.p.length - 1; i < b.p.length; j = i++) { const [a, e] = b.p[i], [f, g] = b.p[j]; if ((e > z) !== (g > z) && x < (f - a) * (z - e) / (g - e) + a) c = !c; } return c; };
    for (let z = z0; z <= z1; z += res * 0.7) for (let x = x0; x <= x1; x += res * 0.7) if (inside(x, z)) for (let k = 0; k <= n; k++) { const u = Math.floor((x + dx * len * k / n - bx) / res), w = Math.floor((z + dz * len * k / n - bz) / res); if (u >= 0 && w >= 0 && u < N && w < N) s[w * N + u] = 18; }
  }
};

// ------------------------------------------------------------------ buildings
function facade(kind) {
  const c = document.createElement('canvas'), e = document.createElement('canvas'); c.width = e.width = 512; c.height = e.height = 256; const g = c.getContext('2d'), h = e.getContext('2d'), R = rng(kind * 77 + 5); h.fillStyle = '#000'; h.fillRect(0, 0, 512, 256);
  if (kind === 0) { // lodge: dark timber, stone base, tall glass  (12 m x 6 m)
    g.fillStyle = '#6a4b34'; g.fillRect(0, 0, 512, 256); for (let y = 0; y < 256; y += 9) { g.fillStyle = `rgba(${20 + R() * 30},${12 + R() * 16},6,${0.16 + R() * 0.24})`; g.fillRect(0, y, 512, 2 + R() * 3); }
    g.fillStyle = '#75706a'; g.fillRect(0, 206, 512, 50); for (let i = 0; i < 190; i++) { const v = 84 + R() * 62; g.fillStyle = `rgb(${v},${v * 0.96},${v * 0.9})`; g.beginPath(); g.ellipse(R() * 512, 208 + R() * 46, 5 + R() * 11, 4 + R() * 5, R(), 0, 7); g.fill(); }
    for (let i = 0; i < 4; i++) { const x = 14 + i * 128; g.fillStyle = '#2f2118'; g.fillRect(x - 6, 22, 112, 180); for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const q = g.createLinearGradient(0, 28, 0, 200); q.addColorStop(0, '#3a4a58'); q.addColorStop(1, '#161c22'); g.fillStyle = q; g.fillRect(x + a * 51, 28 + b * 88, 48, 82); h.fillStyle = `rgba(255,${190 + R() * 30},${110 + R() * 40},${R() < 0.85 ? 0.6 + R() * 0.4 : 0.1})`; h.fillRect(x + a * 51, 28 + b * 88, 48, 82); } g.fillStyle = '#54402f'; g.fillRect(x + 106, 0, 12, 256); }
  } else if (kind === 1) { // hangar: ribbed metal
    g.fillStyle = '#8b8577'; g.fillRect(0, 0, 512, 256); for (let x = 0; x < 512; x += 8) { g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x, 0, 3, 256); g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x + 4, 0, 2, 256); }
    g.fillStyle = '#5b4a3a'; g.fillRect(0, 0, 512, 24); for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(60,45,30,${R() * 0.14})`; g.fillRect(R() * 512, R() * 120, 3 + R() * 9, 140); } for (let i = 0; i < 3; i++) { g.fillStyle = '#2b333a'; g.fillRect(40 + i * 170, 40, 90, 26); h.fillStyle = 'rgba(255,225,170,.5)'; h.fillRect(40 + i * 170, 40, 90, 26); }
  } else { // houses: log and board, small windows
    g.fillStyle = '#7b6248'; g.fillRect(0, 0, 512, 256); for (let y = 0; y < 256; y += 14) { g.fillStyle = `rgba(30,18,8,${0.2 + R() * 0.2})`; g.fillRect(0, y, 512, 4); }
    for (let i = 0; i < 4; i++) { const x = 30 + i * 128, y = 70; g.fillStyle = '#e4dccb'; g.fillRect(x - 5, y - 5, 66, 96); g.fillStyle = '#27313a'; g.fillRect(x, y, 56, 86); g.fillStyle = '#e4dccb'; g.fillRect(x + 26, y, 4, 86); if (R() < 0.6) { h.fillStyle = 'rgba(255,200,120,.85)'; h.fillRect(x, y, 56, 86); } }
  }
  const mk = (q, s) => { const t = new THREE.CanvasTexture(q); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (s) t.colorSpace = THREE.SRGBColorSpace; return t; }; return [mk(c, 1), mk(e, 1)];
}
export function buildBuildings(meta, ground) {
  const grp = new THREE.Group(), walls = [[], [], []], roofs = [[], []], R = rng(12), all = [];
  const push = (arr, pos, uv, col) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); const c = []; for (let i = 0; i < pos.length / 3; i++) c.push(...col); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); arr.push(g); };
  const one = (b, apt) => {
    let P = b.p.map((p) => p.slice()); let area = 0; for (let i = 0; i < P.length; i++) { const [a, c] = P[i], [d, e] = P[(i + 1) % P.length]; area += a * e - d * c; } area /= 2; if (area < 0) P.reverse(); area = Math.abs(area);
    const cx = P.reduce((s, p) => s + p[0], 0) / P.length, cz = P.reduce((s, p) => s + p[1], 0) / P.length; let gy = 1e9; for (const p of P) gy = Math.min(gy, ground.terrain(p[0], p[1])); gy -= 0.4;
    const kind = apt ? (area > 2500 && b.q ? 1 : area > 4000 ? 0 : cz < -1700 ? 1 : 0) : 2, H = clamp(apt ? b.h : Math.min(b.h, 9), 2.8, 26), eave = b.q ? clamp(Math.min(b.e, H - 0.6), 2.4, H) : H, ridge = b.q ? Math.max(b.r, eave + 1.2) : H, sz = [[12, 6], [14, 8], [13, 4.2]][kind];
    const tint = kind === 2 ? [0.7 + R() * 0.5, 0.68 + R() * 0.45, 0.66 + R() * 0.4] : kind === 1 ? [0.95, 0.93, 0.9] : [1, 1, 1], rt = kind === 1 ? [0.30, 0.29, 0.27] : kind === 0 ? [0.155, 0.105, 0.075] : [[0.17, 0.12, 0.09], [0.11, 0.15, 0.12], [0.17, 0.17, 0.17], [0.22, 0.12, 0.08]][Math.floor(R() * 4)];
    let run = 0; for (let i = 0; i < P.length; i++) { const a = P[i], c = P[(i + 1) % P.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]), y0 = gy, y1 = gy + eave + 0.4; push(walls[kind], [a[0], y0, a[1], a[0], y1, a[1], c[0], y1, c[1], a[0], y0, a[1], c[0], y1, c[1], c[0], y0, c[1]], [run / sz[0], 0, run / sz[0], eave / sz[1], (run + L) / sz[0], eave / sz[1], run / sz[0], 0, (run + L) / sz[0], eave / sz[1], (run + L) / sz[0], 0], tint); run += L; }
    const yE = gy + eave + 0.4, yR = gy + ridge + 0.4;
    if (b.q) { // gable roof with overhang
      let [A, B, C, D] = P; const l1 = Math.hypot(B[0] - A[0], B[1] - A[1]), l2 = Math.hypot(C[0] - B[0], C[1] - B[1]); if (l1 < l2) [A, B, C, D] = [B, C, D, A]; const o = kind === 1 ? 0.3 : 0.9; const ux = (B[0] - A[0]) / Math.max(l1, l2), uz = (B[1] - A[1]) / Math.max(l1, l2), m = Math.min(l1, l2), vx = (D[0] - A[0]) / m, vz = (D[1] - A[1]) / m, sl = (yR - yE) / (m / 2), dr = sl * o;
      const q = (p, a, c, y) => [p[0] + ux * a * o + vx * c * o, y, p[1] + uz * a * o + vz * c * o]; const a = q(A, -1, -1, yE - dr), e = q(B, 1, -1, yE - dr), c = q(C, 1, 1, yE - dr), d = q(D, -1, 1, yE - dr), r1 = [(A[0] + D[0]) / 2 - ux * o, yR, (A[1] + D[1]) / 2 - uz * o], r2 = [(B[0] + C[0]) / 2 + ux * o, yR, (B[1] + C[1]) / 2 + uz * o];
      push(roofs[0], [...a, ...r1, ...r2, ...a, ...r2, ...e, ...c, ...r2, ...r1, ...c, ...r1, ...d], new Array(24).fill(0), rt);
      const A2 = [A[0], yE, A[1]], D2 = [D[0], yE, D[1]], B2 = [B[0], yE, B[1]], C2 = [C[0], yE, C[1]], m1 = [(A[0] + D[0]) / 2, yR - 0.05, (A[1] + D[1]) / 2], m2 = [(B[0] + C[0]) / 2, yR - 0.05, (B[1] + C[1]) / 2]; push(roofs[0], [...A2, ...D2, ...m1, ...B2, ...m2, ...C2, ...D2, ...A2, ...m1, ...m2, ...B2, ...C2], new Array(24).fill(0), tint.map((x) => x * 0.26));
    } else { const T = THREE.ShapeUtils.triangulateShape(P.map((p) => new THREE.Vector2(p[0], p[1])), []), v = []; for (const t of T) for (const i of [t[0], t[2], t[1]]) v.push(P[i][0], yE, P[i][1]); push(roofs[0], v, new Array(v.length / 3 * 2).fill(0), rt.map((x) => x * 1.1)); for (const t of T) { } }
    all.push({ p: P, h: ridge, y: gy });
  };
  meta.apt.forEach((b) => one(b, true)); meta.bld.forEach((b) => one(b, false));
  // control tower beside the terminal
  const tw = new THREE.Group(), tx = -262, tz = -1770, ty = ground.terrain(tx, tz); const shaft = new THREE.CylinderGeometry(3.6, 4.2, 20, 8), cab = new THREE.CylinderGeometry(5.6, 4.4, 4.2, 8), top = new THREE.CylinderGeometry(6.2, 6.4, 0.8, 8);
  const wm = new THREE.MeshStandardMaterial({ color: 0x7a6450, roughness: 0.9 }), gm = new THREE.MeshStandardMaterial({ color: 0x10181c, roughness: 0.12, metalness: 0.5, emissive: 0x000000 }); [[shaft, wm, 10], [cab, gm, 22], [top, wm, 24.5]].forEach(([g, m, y]) => { const q = new THREE.Mesh(g, m); q.position.set(tx, ty + y, tz); q.castShadow = false; tw.add(q); }); grp.add(tw); all.push({ p: [[tx - 4, tz - 4], [tx + 4, tz - 4], [tx + 4, tz + 4], [tx - 4, tz + 4]], h: 24, y: ty });
  const wallMats = [0, 1, 2].map((k) => { const [m, e] = facade(k); return new THREE.MeshStandardMaterial({ map: m, emissiveMap: e, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }); }), roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  roofMat.onBeforeCompile = withAir((s) => { s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnow;').replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.83,.87),uSnow*.85);'); });
  walls.forEach((w, k) => { if (w.length) grp.add(new THREE.Mesh(mergeGeometries(w), wallMats[k])); }); grp.add(new THREE.Mesh(mergeGeometries(roofs[0]), roofMat));
  grp.userData = { list: all, night: (v) => { wallMats.forEach((m) => { m.emissiveIntensity = v * 0.9; }); gm.emissive.setRGB(0.05 * v, 0.12 * v, 0.10 * v); }, tower: new THREE.Vector3(tx, ty + 22.5, tz) }; return grp;
}

// ------------------------------------------------------------------ lights
// Each lamp has a colour, a strength, a direction it faces, and a kind: 0 steady, 1 flasher, 2 PAPI, 3 beacon.
export function buildLights(ground) {
  const P = [], C = [], D = [], K = []; const add = (x, s, h, c, I, dir, kind = 0, ph = 0) => { P.push(x, (s > -100 && s < 2230 && Math.abs(x) < 36 ? ground.profile(s) : ground.terrain(x, -s)) + h, -s); C.push(...c); D.push(...dir); K.push(I, kind, ph); };
  const W = [1, 0.86, 0.66], Yl = [1, 0.62, 0.16], Gr = [0.10, 1, 0.42], Rd = [1, 0.07, 0.03], Bl = [0.06, 0.16, 1], L = RWY.length, all = [0, 0, 0], app = [0, 0.05, 1], dep = [0, 0.05, -1];
  for (let s = 0; s <= L + 1; s += L / 32) for (const x of [-24.6, 24.6]) { add(x, s, 0.35, s > L - 610 ? Yl : W, 900, app); add(x, s, 0.35, s < 610 ? Yl : W, 900, dep); }
  for (let i = 0; i < 16; i++) { const x = -23 + i * 46 / 15; if (Math.abs(x) < 9 && i % 2) continue; add(x, -1.5, 0.3, Gr, 1400, app); add(x, -1.5, 0.3, Rd, 500, dep); add(x, L + 1.5, 0.3, Gr, 900, dep); add(x, L + 1.5, 0.3, Rd, 500, app); }
  for (let k = 1; k <= 7; k++) { const s = -k * 60.96; for (let i = -2; i <= 2; i++) add(i * 1.03, s, 1.1 + k * 0.05, W, 5200, app); if (k === 5) for (const g of [-1, 1]) for (let i = 0; i < 5; i++) add(g * (7.5 + i * 1.6), s, 1.3, W, 5200, app); }
  for (let k = 0; k < 5; k++) add(0, -(8 + k) * 60.96, 1.8, [0.86, 0.93, 1], 26000, app, 1, (4 - k) / 5);
  for (const g of [-1, 1]) add(g * 30, -3, 0.9, [0.86, 0.93, 1], 15000, app, 1, 0.95);               // runway end strobes
  for (let i = 0; i < 4; i++) add(-(38 + i * 9), 332, 0.7, [1, 1, 1], 9000, [0, 0.052, 1], 2, [2.5, 2.83, 3.17, 3.5][3 - i]); // outermost unit turns red last... inner set steepest
  for (let s = -30; s <= 1960; s += 38) { for (const x of [-112, -134]) { if ((x === -112) && [[560, 680], [1180, 1310]].some(([a, b]) => s > a && s < b)) continue; if (s > 1905 || s < 0) continue; add(x, s, 0.4, Bl, 26, all); } }
  for (const s0 of [626, 1250]) for (const g of [-1, 1]) for (let i = 0; i < 4; i++) add(-36 - i * 19, s0 + g * (14 + Math.abs(i - 1.5) * 6), 0.4, Bl, 26, all);
  for (let s = 1160; s <= 1960; s += 80) { add(-233, s, 13, [1, 0.82, 0.55], 900, [0.7, -0.5, 0]); add(-250, s + 20, 13, [1, 0.82, 0.55], 300, all); }
  for (let i = 0; i < 40; i++) add(-290 - (i % 5) * 38, 1230 + Math.floor(i / 5) * 82, 8, [1, 0.74, 0.42], 120, all);
  add(-262, 1770, 27, [1, 1, 1], 30000, all, 3, 0);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(D, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(K, 3)); g.computeBoundingSphere();
  return lampPoints(g);
}
export function lampPoints(g) {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...air, uPx: { value: 1000 }, uDay: { value: 1 }, uGain: { value: 1 } },
    vertexShader: AIR_GLSL + /* glsl */`attribute vec3 aC,aD,aK; varying vec3 vC; uniform float uPx,uDay,uGain;
      void main(){ vec3 p=(modelMatrix*vec4(position,1.)).xyz; vec3 d=cameraPosition-p; float L=length(d); d/=L; float I=aK.x; vec3 c=aC; float k=aK.y;
        vec3 ad=mat3(modelMatrix)*aD; if(dot(aD,aD)>.01){ float a=dot(d,normalize(ad)); I*=smoothstep(.02,.35,a)*(.12+.88*smoothstep(.80,.995,a)); }
        if(k>.5&&k<1.5){ float ph=fract(uTime*2.+aK.z*.5); float f=fract(uTime*2.-aK.z*.45); I*=smoothstep(.06,.0,f)*1.; }
        else if(k>1.5&&k<2.5){ float el=asin(clamp(d.y,-1.,1.))*57.29578; float w=smoothstep(aK.z-.035,aK.z+.035,el); c=mix(vec3(1.,.05,.02),vec3(1.,.93,.80),w); I*=mix(.75,1.,w); }
        else if(k>2.5){ float a=uTime*2.1,b=atan(d.x,d.z); float q=pow(max(cos(b-a),0.),260.),r=pow(max(cos(b-a+3.14159),0.),260.); c=q>r?vec3(1.):vec3(.1,1.,.4); I*=max(q,r); }
        vec3 e,i; airBetween(cameraPosition,-d,L,e,i); float md,t=deckDepth(cameraPosition,-d,L,md); c*=e*exp(-t*.8);
        float px=uPx/L; float sz=clamp(.30*px,1.7,7.); float glow=clamp(sqrt(I/900.)*(uNight_()),0.,3.); gl_PointSize=sz+glow; float s2=gl_PointSize*gl_PointSize; vC=c*min(I*uGain*px*px*.0011/s2,(uDay>.5?40.:26.)*clamp(L/160.,.10,1.)); gl_Position=projectionMatrix*viewMatrix*vec4(p+d*min(1.5,L*.02),1.); if(I<.5) gl_Position=vec4(2.,2.,2.,1.); }`.replace('uNight_()', '1.-uDay'),
    fragmentShader: 'varying vec3 vC; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=exp(-r*r*3.2)*smoothstep(1.,.7,r); gl_FragColor=vec4(vC*a*2.,1.); }' });
  const p = new THREE.Points(g, m); p.renderOrder = 20; return p;
}

// ------------------------------------------------------------------ fixtures, signs, cars, antennas
export function buildFurniture(ground) {
  const grp = new THREE.Group(), R = rng(9), std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.7, ...o }), Y = (x, s) => ground.height(x, -s), M = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
  const inst = (g, m, L) => { const k = new THREE.InstancedMesh(g, m, L.length); L.forEach((l, i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), l.r || 0); M.compose(new THREE.Vector3(l.x, l.y, l.z), q, new THREE.Vector3(...(l.s || [1, 1, 1]))); k.setMatrixAt(i, M); if (l.c) k.setColorAt(i, col.setRGB(...l.c)); }); k.computeBoundingSphere(); grp.add(k); return k; };
  // edge lights
  const el = []; for (let s = 0; s <= RWY.length + 1; s += RWY.length / 32) for (const x of [-24.6, 24.6]) el.push({ x, y: Y(x, s), z: -s }); const body = mergeGeometries([new THREE.CylinderGeometry(0.09, 0.14, 0.24, 8).translate(0, 0.12, 0), new THREE.SphereGeometry(0.1, 8, 6).translate(0, 0.3, 0)]); inst(body, std({ color: 0xd8b23c }), el);
  // approach light frames
  const al = []; for (let k = 1; k <= 12; k++) { const s = -k * 60.96; al.push({ x: 0, y: Y(0, s) + 0.55, z: -s, s: [k < 8 ? 5 : 0.4, 0.06, 0.12] }); for (const x of k < 8 ? [-2, 0, 2] : [0]) al.push({ x, y: Y(0, s) + 0.5, z: -s, s: [0.08, 1.1, 0.08] }); if (k === 5) for (const g of [-1, 1]) al.push({ x: g * 10.7, y: Y(0, s) + 0.7, z: -s, s: [7.2, 0.06, 0.12] }); } inst(new THREE.BoxGeometry(1, 1, 1), std({ color: 0xc96f26 }), al);
  // PAPI boxes
  inst(new THREE.BoxGeometry(1.5, 0.5, 0.9), std({ color: 0xd0702a }), [0, 1, 2, 3].map((i) => ({ x: -(38 + i * 9), y: Y(-(38 + i * 9), 332) + 0.5, z: -332.6 })));
  // distance-to-go boards and taxiway signs
  const board = (txt, x, s, w, h, bg, fg, ry = 0) => { const c = document.createElement('canvas'); c.width = 64 * Math.max(1, Math.round(w / h)) * 2; c.height = 128; const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, c.width, 128); g.fillStyle = fg; g.font = '600 104px "Barlow Condensed",Arial Narrow,Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, c.width / 2, 70); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const m = std({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0 }); const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.25), [0, 1, 2, 3].map(() => std({ color: 0x222222 })).concat([m, m])); b.position.set(x, Y(x, s) + 0.5 + h / 2, -s); b.rotation.y = ry; grp.add(b); signs.push(m); }; const signs = [];
  for (let k = 1; k <= 5; k++) { board(String(6 - k), 33.5, RWY.length - (6 - k) * 304.8, 1.3, 1.5, '#0d0d0d', '#f4f4f4'); }
  board('A4', -37, 1210, 1.9, 0.95, '#0d0d0d', '#f6c61a'); board('A3', -37, 590, 1.9, 0.95, '#0d0d0d', '#f6c61a'); board('A', -96, 620, 1.1, 0.95, '#f6c61a', '#0d0d0d', 1.57); board('19-01', -76, 640, 3.2, 0.95, '#b3121b', '#fff', 1.57); board('19-01', -76, 1264, 3.2, 0.95, '#b3121b', '#fff', 1.57);
  // glideslope mast, its hut, and the localiser array beyond the far end
  const gsx = 122, gss = 320, gy = Y(gsx, gss); const mast = []; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) mast.push({ x: gsx + i * 0.6, y: gy + 7.5, z: -gss + j * 0.6, s: [0.06, 15, 0.06] }); for (let i = 0; i < 12; i++) mast.push({ x: gsx + 0.3, y: gy + 0.6 + i * 1.25, z: -gss + 0.3, s: [0.66, 0.05, 0.66] }); for (const h of [4.5, 9, 13.5]) mast.push({ x: gsx - 0.3, y: gy + h, z: -gss + 0.3, s: [0.3, 0.5, 2.6] }); mast.push({ x: gsx + 5, y: gy + 1.4, z: -gss, s: [3.4, 2.8, 3], c: [0.8, 0.8, 0.78] });
  for (let i = -7; i <= 7; i++) { const s = 2300; mast.push({ x: i * 2.4, y: Y(0, s) + 1.3, z: -s, s: [0.12, 2.2, 0.12] }, { x: i * 2.4, y: Y(0, s) + 2.3, z: -s + 0.8, s: [0.08, 0.08, 2.4] }, { x: i * 2.4, y: Y(0, s) + 2.3, z: -s + 1.8, s: [1.5, 0.06, 0.06] }); } inst(new THREE.BoxGeometry(1, 1, 1), std({ color: 0xd9501e }), mast);
  // cars in the real parking rows, and a few vehicles on the apron
  const cars = [], pal = [[0.55, 0.56, 0.57], [0.04, 0.04, 0.045], [0.62, 0.62, 0.6], [0.16, 0.17, 0.18], [0.08, 0.12, 0.22], [0.28, 0.03, 0.03], [0.33, 0.33, 0.34], [0.10, 0.14, 0.10]];
  for (let r = 0; r < 20; r++) for (let i = 0; i < 46; i++) { const s = 1196 + r * 17.2 + (r % 2 ? 5.4 : 0), x = -292 - i * 2.75; if (R() < 0.34 || x < -292 - Math.min(126, 62 + (1560 - s) * 0.24 + 20) || (s > 1420 && s < 1452)) continue; cars.push({ x, y: Y(x, s), z: -s, r: (R() < 0.5 ? 0 : Math.PI) + (R() - 0.5) * 0.06, c: pal[Math.floor(R() * pal.length)], s: [1, 0.92 + R() * 0.35, 0.94 + R() * 0.2] }); }
  const car = (() => { const b = new THREE.BoxGeometry(1.85, 0.72, 4.6, 1, 1, 1).translate(0, 0.68, 0), t = new THREE.BoxGeometry(1.6, 0.6, 2.5).translate(0, 1.3, 0.15), p = t.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 1.4) { p.setX(i, p.getX(i) * 0.84); p.setZ(i, p.getZ(i) * 0.76); } const dark = (g, v) => { const c = []; for (let i = 0; i < g.attributes.position.count; i++) c.push(v, v, v); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; }; return mergeGeometries([dark(b, 1), dark(t, 0.12), dark(new THREE.BoxGeometry(1.9, 0.5, 3.6).translate(0, 0.28, 0), 0.05)]); })(); inst(car, std({ vertexColors: true, roughness: 0.32, metalness: 0.35 }), cars);
  const box = [], add = (x, s, w, h, l, c, r = 0) => box.push({ x, y: Y(x, s) + h / 2 + 0.35, z: -s, s: [w, h, l], c, r }); const veh = [[-219, 1330], [-222, 1420], [-217, 1510], [-224, 1235], [-219, 1660]]; veh.forEach(([x, s], i) => { add(x, s, 2.3, 2, 2, [0.75, 0.75, 0.72]); add(x, s + 4.2, 2.3, i % 2 ? 2.5 : 1, 6, i % 2 ? [0.75, 0.75, 0.74] : [0.6, 0.4, 0.05]); for (let k = 0; k < 3; k++) add(x + 8, s - 8 - k * 3.3, 1.5, 1, 2.6, [0.25, 0.26, 0.28]); }); add(-206, 1745, 2.5, 2.6, 9, [0.8, 0.12, 0.06]); add(-212, 1745, 2.5, 2.6, 9, [0.8, 0.12, 0.06]); inst(new THREE.BoxGeometry(1, 1, 1), std({ roughness: 0.5 }), box);
  // windsocks
  const socks = [[-62, 420], [58, 1560]].map(([x, s]) => { const g = new THREE.Group(), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 6, 8), std({ color: 0xdddddd })); pole.position.y = 3; g.add(pole); const sg = new THREE.CylinderGeometry(0.46, 0.2, 3.6, 12, 10, true).rotateX(-Math.PI / 2).translate(0, 0, -1.8); const c = []; for (let i = 0; i < sg.attributes.position.count; i++) { const b = Math.floor(-sg.attributes.position.getZ(i) / 0.72) % 2; c.push(...(b ? [0.85, 0.85, 0.82] : [0.9, 0.22, 0.03])); } sg.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); const k = new THREE.Mesh(sg, std({ vertexColors: true, side: THREE.DoubleSide })); k.position.y = 6; k.userData.base = sg.attributes.position.array.slice(); g.add(k); g.position.set(x, Y(x, s), -s); grp.add(g); return k; });
  grp.userData = { night: (v) => signs.forEach((m) => { m.emissiveIntensity = v * 0.5; }), update: (t, w) => { const sp = Math.hypot(w[0], w[2]), yaw = Math.atan2(-w[0], -w[2]), fill = clamp(sp / 7.7, 0, 1); for (const k of socks) { k.rotation.y = yaw + Math.sin(t * 1.3) * 0.08; const p = k.geometry.attributes.position, b = k.userData.base; for (let i = 0; i < p.count; i++) { const z = -b[i * 3 + 2] / 3.6; p.setY(i, b[i * 3 + 1] - (1 - fill) * z * z * 2.9 + Math.sin(t * 9 - z * 7) * 0.09 * z * (0.3 + fill)); p.setZ(i, b[i * 3 + 2] * (1 - (1 - fill) * 0.45 * z)); } p.needsUpdate = true; } } }; return grp;
}
