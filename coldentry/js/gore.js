/* Blood, wounds, bullet holes, dust and smoke. */
import * as THREE from 'three';
import { canvas, tex, normalFromHeight, baked, fbm } from './materials.js';
import { rayBoxes } from './level.js';
import { collide } from './ragdoll.js';
const V = THREE.Vector3, R = Math.random, rr = (a, b) => a + R() * (b - a);

/* 4x4 atlas: 0-3 radial splats, 4-7 directional spatter (travels toward +v), 8-9 pools, 10-11 drip runs, 12-13 single drops, 14 bullet hole, 15 wood hole */
function atlas() {
  const N = 1024, T = 256, c = canvas(N), x = c.getContext('2d'); x.fillStyle = '#fff';
  const blob = (cx, cy, r, w = .25, sx = 1) => { x.beginPath(); const s = R() * 9; for (let i = 0; i <= 28; i++) { const a = i / 28 * 6.283, q = r * (1 - w / 2 + w * fbm((Math.cos(a) * .2 + .5 + s) % 1, (Math.sin(a) * .2 + .5) % 1, 8, 3, 7)); x.lineTo(cx + Math.cos(a) * q * sx, cy + Math.sin(a) * q); } x.fill(); };
  const cell = (i, f) => { x.save(); x.beginPath(); x.rect((i & 3) * T, (i >> 2) * T, T, T); x.clip(); x.translate((i & 3) * T + T / 2, (i >> 2) * T + T / 2); f(); x.restore(); };
  for (let i = 0; i < 4; i++) cell(i, () => { blob(0, 0, rr(30, 44), .7); for (let k = 0; k < 120; k++) { const a = R() * 6.28, d = 30 + Math.pow(R(), 1.7) * 88, r = rr(1, 9) * (1 - d / 150); x.save(); x.rotate(a); x.beginPath(); x.ellipse(d, 0, r * rr(1, 3.2), r, 0, 0, 7); x.fill(); if (R() > .7) { x.beginPath(); x.moveTo(20, -3); x.lineTo(d, 0); x.lineTo(20, 3); x.fill(); } x.restore(); } });
  for (let i = 4; i < 8; i++) cell(i, () => { blob(0, 70, rr(10, 20), .6); for (let k = 0; k < 210; k++) { const t = Math.pow(R(), .8), y = 85 - t * 200, s = (12 + t * 72) * (R() + R() - 1), r = rr(.7, 6.5) * (1.1 - t * .7); x.beginPath(); x.ellipse(s, y, r, r * rr(1.2, 4), s / 190, 0, 7); x.fill(); } });
  for (let i = 8; i < 10; i++) cell(i, () => { for (let k = 0; k < 9; k++) { const a = R() * 6.28, d = R() * 42; blob(Math.cos(a) * d, Math.sin(a) * d, rr(44, 64), .28); } });
  for (let i = 10; i < 12; i++) cell(i, () => { for (let k = 0; k < 6; k++) { const s = rr(-70, 70), l = rr(60, 210), w = rr(2, 5); x.beginPath(); x.moveTo(s - w, -125); let p = s; for (let y = -125; y < -125 + l; y += 8) { p += rr(-1, 1); x.lineTo(p - w * .6, y); } x.arc(p, -125 + l, w, 3.1, 0, true); x.lineTo(s + w, -125); x.fill(); } });
  for (let i = 12; i < 14; i++) cell(i, () => { blob(0, 0, 62, .3); for (let k = 0; k < 16; k++) { const a = R() * 6.28, d = rr(74, 112); x.beginPath(); x.arc(Math.cos(a) * d, Math.sin(a) * d, rr(2, 7), 0, 7); x.fill(); } });
  const A = x.getImageData(0, 0, N, N).data, h = new Float32Array(N * N); for (let i = 0; i < N * N; i++) h[i] = A[i * 4 + 3] / 255;
  const b = canvas(N), y = b.getContext('2d'); { const q = canvas(N / 4), z = q.getContext('2d'); z.drawImage(c, 0, 0, N / 4, N / 4); y.drawImage(q, 0, 0, N, N); } /* soft copy: Safari has no canvas blur */ const Bl = y.getImageData(0, 0, N, N).data; for (let i = 0; i < N * N; i++) h[i] = h[i] * .25 + Bl[i * 4 + 3] / 255;
  const im = x.getImageData(0, 0, N, N);                    // thick blood is nearly black, thin edges stay red
  for (let i = 0; i < N * N; i++) { const t = Math.max(0, Bl[i * 4 + 3] / 255 - .3), k = 1 - t * .72; im.data[i * 4] = 104 * k; im.data[i * 4 + 1] = 5 * k; im.data[i * 4 + 2] = 4 * k; im.data[i * 4 + 3] = Math.min(255, A[i * 4 + 3] * 1.0); }
  x.putImageData(im, 0, 0);
  const hole = (i, rim, core, chips) => cell(i, () => { for (let k = 0; k < chips; k++) { const a = R() * 6.28, d = rr(8, 44); x.fillStyle = rim(rr(.35, .9)); blob(Math.cos(a) * d * .7, Math.sin(a) * d * .7, rr(8, 24), .8); } const g = x.createRadialGradient(0, 0, 6, 0, 0, 34); g.addColorStop(0, core); g.addColorStop(.5, core); g.addColorStop(1, 'rgba(20,16,12,0)'); x.fillStyle = g; x.fillRect(-60, -60, 120, 120); });
  hole(14, a => `rgba(190,182,168,${a})`, 'rgba(8,7,6,1)', 20); hole(15, a => `rgba(150,105,66,${a * .8})`, 'rgba(6,4,3,1)', 9);
  for (let j = 768; j < N; j++) for (let i = 512; i < N; i++) { const r = Math.hypot((i & 255) - 128, j - 896); h[j * N + i] = r < 60 ? -Math.max(0, 1 - r / 26) * 1.4 + R() * .12 * (1 - r / 60) : 0; }
  return { c, n: normalFromHeight(h, N, 3) };
}

export class Gore {
  constructor(scene, level, probes) {
    this.scene = scene; this.solids = level.solids; this.probes = probes; this.now = 0;
    const at = atlas(), t = tex(at.c, true), n = tex(at.n); this.atlas = at.c; t.wrapS = t.wrapT = n.wrapS = n.wrapT = THREE.ClampToEdgeWrapping;
    /* decals: one mesh, rewritten in place */
    const MAX = this.MAX = 700, g = this.dg = new THREE.BufferGeometry(), dyn = (k, s, T = Float32Array, norm) => { const a = new THREE.BufferAttribute(new T(MAX * 4 * s), s, norm); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a.array; };
    this.dp = dyn('position', 3); this.dn = dyn('normal', 3); this.du = dyn('uv', 2); this.db = dyn('bake', 3, Uint8Array, true);
    const ix = new Uint16Array(MAX * 6); for (let i = 0; i < MAX; i++) ix.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6); g.setIndex(new THREE.BufferAttribute(ix, 1));
    const dm = baked(new THREE.MeshStandardMaterial({ map: t, normalMap: n, normalScale: new THREE.Vector2(.9, .9), roughness: .2, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 'vertex');
    const holeFix = dm.onBeforeCompile; dm.onBeforeCompile = s => { holeFix(s); s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMapUv.y < .25 && vMapUv.x > .5 ? .95 : roughness;'); }; dm.customProgramCacheKey = () => 'decal';
    this.decals = new THREE.Mesh(g, dm); this.decals.frustumCulled = false; this.decals.receiveShadow = true; this.decals.renderOrder = 1; scene.add(this.decals);
    this.di = 0; this.grow = []; this.tmp = Array.from({ length: 6 }, () => new V());
    /* droplets and chunks: real geometry so the flashlight catches them */
    this.cube = Array.from({ length: 6 }, () => new V(.05, .05, .05));
    const wet = baked(new THREE.MeshStandardMaterial({ color: 0x6a0503, roughness: .15 }), 'cube', this.cube), meat = baked(new THREE.MeshStandardMaterial({ color: 0x5a0a08, roughness: .25 }), 'cube', this.cube);
    this.drops = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 1), wet, 260); this.dl = [];
    const cg = new THREE.IcosahedronGeometry(1, 1), cp = cg.attributes.position; for (let i = 0; i < cp.count; i++) { const k = .7 + .6 * (Math.abs(Math.sin(cp.getX(i) * 9 + cp.getY(i) * 7)) * .6 + Math.abs(Math.cos(cp.getZ(i) * 11)) * .4); cp.setXYZ(i, cp.getX(i) * k, cp.getY(i) * k * .7, cp.getZ(i) * k); } cg.computeVertexNormals(); this.chunkGeo = cg; this.meat = meat;
    this.chunks = new THREE.InstancedMesh(cg, meat, 70); this.cl = []; this.chunks.castShadow = true;
    for (const m of [this.drops, this.chunks]) { m.count = 0; m.frustumCulled = false; m.receiveShadow = true; scene.add(m); }
    /* puffs: blood mist, plaster dust, gun smoke */
    const pc = canvas(128), px = pc.getContext('2d'), pi = px.createImageData(128, 128); for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) { const d = Math.hypot(i - 64, j - 64) / 64, f = fbm(i / 128, j / 128, 4, 5, 3); pi.data.set([255, 255, 255, Math.max(0, Math.min(1, (1 - d) * 1.5)) * Math.max(0, f * 1.9 - .45) * 255], (j * 128 + i) * 4); } px.putImageData(pi, 0, 0);
    const pg = new THREE.PlaneGeometry(1, 1); this.pa = new THREE.InstancedBufferAttribute(new Float32Array(90), 1); pg.setAttribute('pa', this.pa);
    const pm = new THREE.MeshLambertMaterial({ map: tex(pc, true), transparent: true, depthWrite: false }); baked(pm, 'cube', this.cube);
    pm.onBeforeCompile = s => { s.uniforms.uCube = { value: this.cube }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float pa; varying float vPa;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPa = pa;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPa; uniform vec3 uCube[6];').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vPa;').replace('#include <lights_fragment_maps>', 'irradiance += ( uCube[2] + uCube[3] + uCube[0] + uCube[1] ) * .4;\n#include <lights_fragment_maps>'); }; pm.customProgramCacheKey = () => 'puff';
    this.puffs = new THREE.InstancedMesh(pg, pm, 90); this.puffs.setColorAt(0, new THREE.Color(1, 1, 1)); this.puffs.frustumCulled = false; this.puffs.renderOrder = 5; this.puffs.count = 0; scene.add(this.puffs); this.pl = [];
    this.bleeders = []; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.s = new V(); this.col = new THREE.Color();
  }
  clear() { this.dp.fill(0); this.dg.attributes.position.needsUpdate = true; this.di = 0; this.grow.length = this.dl.length = this.cl.length = this.pl.length = this.bleeders.length = 0; }

  /* place a decal on a flat face, trimmed so it never hangs over an edge. size = full width; dir = "up" of the picture */
  decal(tile, p, n, size, dir, o = {}) {
    const N = this.tmp[0].set(...n), up = this.tmp[1].copy(dir).addScaledVector(N, -dir.dot(N)); if (up.lengthSq() < 1e-4) up.set(R() - .5, R() - .5, R() - .5).cross(N); up.normalize();
    const ri = this.tmp[2].crossVectors(up, N), hw = size / 2, hh = size / 2 * (o.stretch || 1); let u0 = -hw, u1 = hw, v0 = -hh, v1 = hh;
    if (o.box && !o.raw) {                                 // largest rotated rectangle that still fits the face
      const b = o.box, lim = (ax, lo, hi) => { const a = [ri.x, ri.y, ri.z][ax], c = [up.x, up.y, up.z][ax], q = [p.x, p.y, p.z][ax]; for (let k = 0; k < 2; k++) for (const [s, e] of [[u0, 1], [u1, 2]]) for (const [t, f] of [[v0, 1], [v1, 2]]) { const w = q + a * s + c * t, ov = w > hi ? w - hi : w < lo ? w - lo : 0; if (!ov) continue; if (Math.abs(a) > Math.abs(c)) { const z = s - ov / a; e === 1 ? u0 = Math.min(0, Math.max(u0, z)) : u1 = Math.max(0, Math.min(u1, z)); } else { const z = t - ov / c; f === 1 ? v0 = Math.min(0, Math.max(v0, z)) : v1 = Math.max(0, Math.min(v1, z)); } } };
      if (!n[0]) lim(0, b.x0, b.x1); if (!n[1]) lim(1, Math.max(0, b.y0), Math.min(2.75, b.y1)); if (!n[2]) lim(2, b.z0, b.z1);
    }
    const i = o.slot ?? this.di++ % this.MAX, e = .002 + (i % 9) * .00035;
    [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].forEach(([u, v], k) => {
      const a = (i * 4 + k) * 3; this.dp[a] = p.x + ri.x * u + up.x * v + N.x * e; this.dp[a + 1] = p.y + ri.y * u + up.y * v + N.y * e; this.dp[a + 2] = p.z + ri.z * u + up.z * v + N.z * e; this.dn.set(n, a);
      const b = (i * 4 + k) * 2; this.du[b] = ((tile & 3) + .5 + u / hw * .49) / 4; this.du[b + 1] = 1 - ((tile >> 2) + .5 - v / hh * .49) / 4;
    });
    if (o.slot == null) { this.probes.at(p.x + N.x * .2, p.y + N.y * .2, p.z + N.z * .2, this.cb || (this.cb = Array.from({ length: 6 }, () => new V()))); const c = this.cb[n[0] > 0 ? 0 : n[0] < 0 ? 1 : n[1] > 0 ? 2 : n[1] < 0 ? 3 : n[2] > 0 ? 4 : 5]; for (let k = 0; k < 4; k++) this.db.set([c.x, c.y, c.z].map(v => Math.min(255, 255 * Math.sqrt(v / 4))), (i * 4 + k) * 3); }
    for (const k of ['position', 'normal', 'uv', 'bake']) this.dg.attributes[k].needsUpdate = true;
    return i;
  }
  hole(h, p, dir) { const wood = /wood|card|fabric/.test(h.box.tag); this.decal(wood ? 15 : 14, p, h.n, rr(.1, .15), new V(R() - .5, R() - .5, R() - .5), { box: h.box }); }
  ray(p, d, max) { return rayBoxes(this.solids, p.x, p.y, p.z, d.x || 1e-6, d.y || 1e-6, d.z || 1e-6, max); }

  /* a round going through someone: mist, droplets, and what lands on the wall behind */
  impact(p, dir, power) {
    for (let i = 0; i < 3 + power * 3; i++) this.puff(p, new V().copy(dir).multiplyScalar(rr(.3, 2.2)).add(new V(rr(-.5, .5), rr(-.2, .6), rr(-.5, .5))), [.065, .002, .002], rr(.1, .2), rr(.35, .7), rr(.35, .6) * Math.min(1, .5 + power * .4));
    for (let i = 0; i < 12 + power * 16; i++) { const back = R() < .22; this.drop(p, new V().copy(dir).multiplyScalar(back ? -rr(.6, 2) : rr(1.5, 6.5)).add(new V(rr(-1.3, 1.3), rr(-.6, 2.1), rr(-1.3, 1.3))), rr(.0035, .011)); }
    for (let i = 0; i < 2 + power * 2; i++) { const d = new V().copy(dir).add(new V(rr(-.2, .2), rr(-.28, .14), rr(-.2, .2)).multiplyScalar(i ? 1 : .25)).normalize(), h = this.ray(p, d, 3.6); if (!h) continue; const q = new V().copy(p).addScaledVector(d, h.t), s = (rr(.28, .5) + h.t * .16) * (.7 + power * .35); this.decal(h.n[1] ? 4 + (R() * 4 | 0) : R() * 4 | 0, q, h.n, s, h.n[1] ? d : new V(rr(-1, 1), rr(-1, 1), rr(-1, 1)), { box: h.box, stretch: h.n[1] ? 1.5 : 1 }); if (!h.n[1] && h.box.tag === 'wall' && R() < .6 * power) this.drip(q, h, s); }
  }
  drip(q, h, s) { const p = q.clone(), L = rr(.5, 1.0); this.grow.push({ t: 0, T: rr(3, 7), kind: 'drip', p, n: h.n, box: h.box, tile: 10 + (R() * 2 | 0), s: s * .55, L, slot: this.decal(10, p, h.n, .01, new V(0, 1, 0), { box: h.box }) }); }
  pool(p, size) {
    if (p.y > .5) { const h = this.ray(new V(p.x, p.y + .05, p.z), new V(0, -1, 0), 2); p = new V(p.x, h ? p.y + .05 - h.t : 0, p.z); } else p = new V(p.x, 0, p.z);
    const b = { x0: -99, x1: 99, z0: -99, z1: 99, y0: 0, y1: 2 }, c = new V(p.x, p.y + .04, p.z); for (const [k, x, z, s] of [['x1', 1, 0, 1], ['x0', -1, 0, -1], ['z1', 0, 1, 1], ['z0', 0, -1, -1]]) { const h = this.ray(c, new V(x, 0, z), 2); if (h && h.box.tag === 'wall') b[k] = (x ? p.x : p.z) + s * h.t; }
    const a = R() * 6.28, up = new V(Math.cos(a), 0, Math.sin(a)); this.grow.push({ t: 0, T: rr(14, 24), kind: 'pool', p, n: [0, 1, 0], box: b, tile: 8 + (R() * 2 | 0), s: size, up, slot: this.decal(8, p, [0, 1, 0], .01, up) });
  }
  drop(p, v, r) { if (this.dl.length >= 260) this.dl.shift(); this.dl.push({ x: p.clone(), v, r, t: 0 }); }
  chunk(p, v, r) { if (this.cl.length >= 70) this.cl.shift(); this.cl.push({ x: p.clone(), o: p.clone().addScaledVector(v, -1 / 60), r, e: new THREE.Euler(R() * 6, R() * 6, R() * 6), w: new V(rr(-9, 9), rr(-9, 9), rr(-9, 9)), t: 0, s: [rr(.7, 1.5), rr(.6, 1.1), rr(.6, 1.2)] }); }
  puff(p, v, c, s, T, a) { if (this.pl.length >= 90) this.pl.shift(); this.pl.push({ x: p.clone(), v, c, s, T, a, t: 0, r: R() * 6.28 }); }
  /* dust and splinters off a wall */
  debris(p, n, tag) { const N = new V(...n), c = /wood|card/.test(tag) ? [.3, .2, .12] : tag === 'metal' ? [.3, .3, .3] : [.55, .52, .47]; for (let i = 0; i < 4; i++) this.puff(p, N.clone().multiplyScalar(rr(.3, 1.8)).add(new V(rr(-.4, .4), rr(-.3, .5), rr(-.4, .4))), c, rr(.08, .16), rr(.6, 1.3), .5); }
  /* a severed neck or open artery: pumps in time with a dying heart */
  bleed(get, T, force) { this.bleeders.push({ get, t: 0, T, force, n: 0 }); }

  update(dt, cam) {
    this.now += dt; const P = this.probes, m = this.m, q = this.q, s = this.s; P.at(cam.position.x, 1.2, cam.position.z, this.cube, .2);
    for (let i = this.grow.length; i--;) { const g = this.grow[i]; g.t += dt; const k = 1 - Math.pow(1 - Math.min(1, g.t / g.T), 3); if (g.kind === 'pool') this.decal(g.tile, g.p, g.n, .05 + g.s * k, g.up, { box: g.box, slot: g.slot }); else { const L = .05 + g.L * k; this.decal(g.tile, this.tmp[5].set(g.p.x, g.p.y - L / 2, g.p.z), g.n, g.s, this.tmp[4].set(0, 1, 0), { box: g.box, slot: g.slot, stretch: L / g.s }); } if (g.t > g.T) this.grow.splice(i, 1); }
    for (let i = this.bleeders.length; i--;) { const b = this.bleeders[i]; b.t += dt; b.n += dt * 90 * Math.pow(Math.max(0, Math.sin(b.t * 7.5)), 2) * (1 - b.t / b.T); while (b.n > 1) { b.n--; const o = b.get(); this.drop(o.p, o.d.clone().multiplyScalar(b.force * (1 - b.t / b.T * .7) * rr(.7, 1.1)).add(new V(rr(-.3, .3), rr(-.1, .3), rr(-.3, .3))), rr(.004, .011)); } if (b.t > b.T) this.bleeders.splice(i, 1); }
    let n = 0;
    for (let i = this.dl.length; i--;) { const d = this.dl[i]; d.t += dt; d.v.y -= 9.81 * dt; const l = d.v.length() * dt, u = this.tmp[3].copy(d.v).normalize(), h = this.ray(d.x, u, l + .01);
      if (h || d.t > 2) { if (h && R() < .5) { const p = d.x.clone().addScaledVector(u, h.t); this.decal(12 + (R() * 2 | 0), p, h.n, d.r * rr(5, 11), d.v, { box: h.box, stretch: 1 + Math.min(1.5, Math.hypot(d.v.x, d.v.z) * .2) }); } this.dl.splice(i, 1); continue; }
      d.x.addScaledVector(d.v, dt); q.setFromUnitVectors(s.set(0, 1, 0), u); m.compose(d.x, q, s.set(d.r, d.r * (1 + d.v.length() * .5), d.r)); this.drops.setMatrixAt(n++, m); }
    this.drops.count = n; this.drops.instanceMatrix.needsUpdate = true; n = 0;
    for (const c of this.cl) { c.t += dt; if (c.t < 5) { const k = c.g ? .8 : .995, vx = (c.x.x - c.o.x) * k, vy = (c.x.y - c.o.y) * k, vz = (c.x.z - c.o.z) * k; c.o.copy(c.x); c.x.x += vx; c.x.y += vy - 9.81 * dt * dt; c.x.z += vz; const was = c.g; c.g = false; collide(c, this.solids); if (c.g && !was && !c.hit) { c.hit = 1; this.decal(12 + (R() * 2 | 0), this.tmp[5].set(c.x.x, c.x.y - c.r, c.x.z), [0, 1, 0], c.r * rr(5, 9), this.tmp[4].set(vx, 0, vz)); } if (!c.g) { c.e.x += c.w.x * dt; c.e.y += c.w.y * dt; c.e.z += c.w.z * dt; } } m.compose(c.x, q.setFromEuler(c.e), s.set(c.r * c.s[0], c.r * c.s[1], c.r * c.s[2])); this.chunks.setMatrixAt(n++, m); }
    this.chunks.count = n; this.chunks.instanceMatrix.needsUpdate = true; n = 0;
    for (let i = this.pl.length; i--;) { const p = this.pl[i]; p.t += dt; if (p.t > p.T) { this.pl.splice(i, 1); continue; } const k = p.t / p.T; p.v.multiplyScalar(Math.exp(-3.5 * dt)); p.x.addScaledVector(p.v, dt); q.copy(cam.quaternion).multiply(this.qz || (this.qz = new THREE.Quaternion())).multiply(new THREE.Quaternion().setFromAxisAngle(s.set(0, 0, 1), p.r + k * .5)); const z = p.s * (1 + 3.2 * Math.sqrt(k)); m.compose(p.x, q, s.set(z, z, z)); this.puffs.setMatrixAt(n, m); this.puffs.setColorAt(n, this.col.setRGB(...p.c)); this.pa.array[n++] = p.a * (1 - k) * Math.min(1, k * 12 + .3); }
    this.puffs.count = n; this.puffs.instanceMatrix.needsUpdate = this.puffs.instanceColor.needsUpdate = this.pa.needsUpdate = true;
  }
}

/* paint a wound straight onto someone's own texture at the exact spot the round went in */
export function paintWound(ctx, atlas, u, v, size) {
  const N = ctx.canvas.width, x = u * N, y = v * N, r = size * N; ctx.save(); ctx.translate(x, y); ctx.rotate(R() * 6.28);
  ctx.globalAlpha = .95; ctx.drawImage(atlas, (R() * 4 | 0) * 256, 0, 256, 256, -r, -r, r * 2, r * 2); ctx.rotate(R() * 6.28); ctx.drawImage(atlas, (R() * 2 | 0) * 256, 512, 256, 256, -r * .42, -r * .42, r * .84, r * .84);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * .17); g.addColorStop(0, '#050000'); g.addColorStop(.55, '#120101'); g.addColorStop(1, 'rgba(60,4,3,0)'); ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(-r, -r, r * 2, r * 2); ctx.restore();
}
