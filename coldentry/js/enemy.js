/* Hostiles: sight and hearing, moving through the house, shooting back, being shot. */
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { baked, makeCube, canvas } from './materials.js';
import { Ragdoll, setWorldQuat } from './ragdoll.js';
import { Hands, makeAK, reach } from './weapon.js';
import { paintWound } from './gore.js';
const V = THREE.Vector3, Q = THREE.Quaternion, R = Math.random, rr = (a, b) => a + R() * (b - a), UP = new V(0, 1, 0), clamp = THREE.MathUtils.clamp;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/* walkable grid, 25cm cells, and A* over it */
export class Nav {
  constructor(solids) {
    this.W = 80; this.D = 96; this.g = new Uint8Array(this.W * this.D);
    for (let j = 0; j < this.D; j++) for (let i = 0; i < this.W; i++) { const x = -10 + (i + .5) * .25, z = -8 + (j + .5) * .25; let b = z > 13 && Math.abs(x) > 1.5; for (const s of solids) if (s.y0 < 1.7 && s.y1 > .12 && x > s.x0 - .27 && x < s.x1 + .27 && z > s.z0 - .27 && z < s.z1 + .27) { b = true; break; } this.g[j * this.W + i] = b ? 1 : 0; }
  }
  id(x, z) { return clamp(Math.floor((z + 8) * 4), 0, this.D - 1) * this.W + clamp(Math.floor((x + 10) * 4), 0, this.W - 1); }
  pt(k) { return new V(-10 + (k % this.W + .5) * .25, 0, -8 + ((k / this.W | 0) + .5) * .25); }
  free(k) { if (!this.g[k]) return k; for (let r = 1; r < 7; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const n = k + j * this.W + i; if (n >= 0 && n < this.g.length && !this.g[n]) return n; } return -1; }
  clear(a, b) { const d = a.distanceTo(b), n = Math.ceil(d / .1); for (let i = 1; i < n; i++) if (this.g[this.id(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n)]) return false; return true; }
  path(from, to) {
    const s = this.free(this.id(from.x, from.z)), e = this.free(this.id(to.x, to.z)); if (s < 0 || e < 0) return [];
    const W = this.W, cost = new Float32Array(this.g.length).fill(1e9), prev = new Int32Array(this.g.length).fill(-1), heap = [[0, s]]; cost[s] = 0; const ex = e % W, ey = e / W | 0;
    const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= heap[i][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return t; };
    const push = v => { heap.push(v); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    while (heap.length) { const [, k] = pop(); if (k === e) break; const x = k % W; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { if (!i && !j || x + i < 0 || x + i >= W) continue; const n = k + j * W + i; if (n < 0 || n >= this.g.length || this.g[n] || i && j && (this.g[k + i] || this.g[k + j * W])) continue; const c = cost[k] + (i && j ? 1.414 : 1); if (c < cost[n]) { cost[n] = c; prev[n] = k; push([c + Math.hypot(n % W - ex, (n / W | 0) - ey), n]); } } }
    if (prev[e] < 0 && e !== s) return []; const out = []; for (let k = e; k >= 0; k = prev[k]) out.push(this.pt(k)); out.reverse();
    const sm = [out[0]]; for (let i = 0; i < out.length - 1;) { let j = out.length - 1; while (j > i + 1 && !this.clear(out[i], out[j])) j--; sm.push(out[j]); i = j; } return sm;
  }
}

const ZONES = [['head', 'Head', 'HeadTop_End', .2, /Head|Neck/], ['torso', 'Spine1', 'Neck', .32, /Spine1|Spine2|Shoulder/], ['torso', 'Hips', 'Spine1', .28, /Hips|Spine$/], ['limb', 'LeftArm', 'LeftForeArm', .15, /LeftArm|LeftShoulder/], ['limb', 'LeftForeArm', 'LeftHand', .14, /LeftForeArm|LeftHand/], ['limb', 'RightArm', 'RightForeArm', .15, /RightArm|RightShoulder/], ['limb', 'RightForeArm', 'RightHand', .14, /RightForeArm|RightHand/], ['limb', 'LeftUpLeg', 'LeftLeg', .17, /LeftUpLeg/], ['limb', 'LeftLeg', 'LeftFoot', .16, /LeftLeg|LeftFoot|LeftToe/], ['limb', 'RightUpLeg', 'RightLeg', .17, /RightUpLeg/], ['limb', 'RightLeg', 'RightFoot', .16, /RightLeg|RightFoot|RightToe/]];
let triZones = null;
const t1 = new V(), t2 = new V(), t3 = new V(), t4 = new V(), t5 = new V(), tq = new Q(), ray = new THREE.Ray();
export const bonesOf = root => { const b = {}; root.traverse(o => { if (o.name.startsWith('mixamorig')) b[o.name.replace(/^mixamorig:?/, '')] = o; }); return b; };

export class Enemy {
  constructor(G, asset, spot, patrol) {
    this.G = G; this.cube = makeCube(); const s = this.obj = new THREE.Group(), body = this.body = clone(asset.scene); s.add(body); G.scene.add(s);
    this.pos = s.position.set(spot[0], 0, spot[1]); this.home = this.pos.clone(); this.yaw = R() * 6.28; this.patrol = patrol && new V(patrol[0], 0, patrol[1]); s.rotation.y = this.yaw;
    this.b = bonesOf(body); const img = asset.skins[R() * 3 | 0], c = canvas(768); this.ctx = c.getContext('2d'); this.ctx.drawImage(img, 0, 0, 768, 768); this.tex = new THREE.CanvasTexture(c); this.tex.flipY = false; this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    const m = new THREE.MeshStandardMaterial({ map: this.tex, normalMap: asset.normal, roughness: .72 }); m.userData.wet = true; baked(m, 'cube', this.cube);
    body.traverse(o => { if (o.isSkinnedMesh) { o.material = m; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; if (/Mesh/.test(o.name)) this.mesh = o; else this.visor = o; } });
    if (!triZones) { const g = this.mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, ix = g.index.array, B = this.mesh.skeleton.bones; triZones = ZONES.map(() => []); for (let i = 0; i < ix.length; i += 3) { let w = 0, n = ''; for (let k = 0; k < 4; k++) { const q = sw.getComponent(ix[i], k); if (q > w) { w = q; n = B[si.getComponent(ix[i], k)].name; } } ZONES.forEach((z, j) => { if (z[4].test(n)) triZones[j].push(i); }); } }
    this.mix = new THREE.AnimationMixer(body); this.act = {}; for (const a of asset.animations) this.act[a.name] = this.mix.clipAction(a);
    this.act.TPose.play(); this.mix.update(0); s.rotation.y = 0; s.updateMatrixWorld(true); this.hands = new Hands(this.b); s.rotation.y = this.yaw; this.act.TPose.stop();
    for (const k of ['Idle', 'Walk', 'Run']) { this.act[k].play(); this.act[k].time = R() * 2; this.act[k].setEffectiveWeight(k === 'Idle' ? 1 : 0); } this.w = { Idle: 1, Walk: 0, Run: 0 };
    this.gun = makeAK(this.cube); G.scene.add(this.gun); this.flash = new THREE.Sprite(G.view.flash.material); this.flash.position.set(0, .042, -.63); this.flash.visible = false; this.gun.add(this.flash);
    this.hp = 100; this.state = 'idle'; this.aware = 0; this.vel = new V(); this.speed = 0; this.path = []; this.pitch = 0; this.ready = 0; this.fl = new V(); this.flv = new V(); this.wait = rr(1, 5); this.skill = rr(.75, 1.25); this.bold = R(); this.err = 1; this.burst = 0; this.cool = 0; this.last = new V(); this.seenT = 9; this.stun = 0; this.stepT = 0; this.look = this.yaw; this.react = 0; this.ammo = 30;
  }
  eye(o = new V()) { return o.set(this.pos.x, 1.62, this.pos.z); }
  canSee() {
    const P = this.G.player, e = this.eye(t1), d = t2.set(P.pos.x - e.x, P.eye - .1 - e.y, P.pos.z - e.z), L = d.length(); if (L > 20) return false;
    const a = Math.abs(wrap(Math.atan2(-d.x, -d.z) - this.yaw)); if (a > (this.state === 'combat' ? 1.9 : 1.05) && L > 1.3) return false;
    return !this.G.blocked(e, d.multiplyScalar(1 / L), L - .1) || !this.G.blocked(e, t2.set(P.pos.x - e.x, P.eye * .55 - e.y, P.pos.z - e.z).normalize(), L - .2);
  }
  hear(p, loud) { if (this.dead || this.state === 'combat') return; const d = this.pos.distanceTo(p); if (d > loud) return; this.last.copy(p); this.aware = Math.max(this.aware, .55); if (this.state !== 'hunt' && this.state !== 'hold') { this.state = this.bold > .55 ? 'hunt' : 'hold'; this.wait = rr(.5, 2.8) + d * .12; this.path = []; } }
  flashed(k) { this.stun = Math.max(this.stun, 4.2 * k); this.aware = .6; this.state = 'hold'; this.wait = 1; }
  update(dt) {
    if (this.dead) { this.G.probes.at(...this.rag.p.w.x.toArray(), this.cube, .15); this.flash.visible = false; if (this.rag.awake) this.rag.update(dt, this.G.solids); this.dropGun(dt); return; }
    const G = this.G, P = G.player; this.think = (this.think || R() * .1) - dt; if (this.think < 0) { this.think = .09; this.sees = !P.dead && this.stun <= 0 && this.canSee(); }
    this.seenT = this.sees ? 0 : this.seenT + dt; this.stun -= dt; let want = this.look, go = 0, aim = false; const dist = Math.hypot(P.pos.x - this.pos.x, P.pos.z - this.pos.z);
    if (this.sees) { this.last.set(P.pos.x, 0, P.pos.z); this.aware += dt * (dist < 4 ? 4.2 : 2.6) * this.skill * G.diff; if (this.aware >= 1 && this.state !== 'combat') { this.state = 'combat'; this.cool = rr(.12, .35) / G.diff; this.err = 1; this.path = []; this.mv = rr(.4, 1.5); G.alert(this); } } else if (this.state === 'idle') this.aware = Math.max(0, this.aware - dt * .4);
    if (this.stun > 0) { want = this.yaw + Math.sin(G.time * 3 + this.skill * 9) * .7; }
    else if (this.state === 'combat') {
      aim = true; want = Math.atan2(-(this.last.x - this.pos.x), -(this.last.z - this.pos.z)); this.err = Math.max(.16, this.err - dt * .75 * this.skill * G.diff); this.cool -= dt; this.mv -= dt;
      if (this.sees && this.cool < 0 && Math.abs(wrap(want - this.yaw)) < .22) { if (this.burst <= 0) this.burst = 2 + R() * 4 | 0; this.fire(); this.burst--; this.cool = this.burst > 0 ? .1 : rr(.45, 1.1) / G.diff; if (this.burst <= 0 && R() < .55) this.mv = 0; }
      if (this.mv < 0 && !this.path.length) { this.mv = rr(1.2, 3.2); const a = R() * 6.28, r = rr(.8, 2.2), q = new V(this.pos.x + Math.cos(a) * r, 0, this.pos.z + Math.sin(a) * r), k = G.nav.id(q.x, q.z); if (!G.nav.g[k] && G.nav.clear(this.pos, q)) this.path = [q]; }
      if (this.path.length) go = 1.7;
      if (this.seenT > 1.4) { this.state = this.bold > .4 ? 'hunt' : 'hold'; this.wait = rr(.3, 1.8); this.path = []; }
    } else if (this.state === 'hunt') {
      this.wait -= dt; aim = true; if (this.wait < 0) { if (!this.path.length && !this.went) { this.path = G.nav.path(this.pos, this.last); this.went = true; } go = 2.1; if (!this.path.length) { this.state = 'hold'; this.wait = rr(3, 7); this.went = false; } } else want = Math.atan2(-(this.last.x - this.pos.x), -(this.last.z - this.pos.z));
    } else if (this.state === 'hold') {
      aim = true; this.wait -= dt; if (!this.hd || (this.hdT -= dt) < 0) { this.hdT = rr(1.5, 4); const p = G.nav.path(this.pos, this.last), n = p[1] || this.last; this.hd = Math.atan2(-(n.x - this.pos.x), -(n.z - this.pos.z)) + rr(-.25, .25); } want = this.hd; if (this.wait < -6 && this.bold > .3) { this.state = 'hunt'; this.wait = 0; this.went = false; }
    } else {
      this.wait -= dt; if (this.patrol) { if (!this.path.length && this.wait < 0) { const t = this.pos.distanceTo(this.home) < 1 ? this.patrol : this.home; this.path = G.nav.path(this.pos, t); this.wait = rr(3, 6); } go = 1.15; } else if (this.wait < 0) { this.look = this.yaw + rr(-1.3, 1.3); this.wait = rr(2, 6); }
    }
    if (this.path.length && go) { const n = this.path[0], dx = n.x - this.pos.x, dz = n.z - this.pos.z, d = Math.hypot(dx, dz); if (d < .18) this.path.shift(); else { t1.set(dx / d * go, 0, dz / d * go); this.vel.lerp(t1, 1 - Math.exp(-7 * dt)); if (this.state !== 'combat') want = this.look = Math.atan2(-dx, -dz); } G.openDoorNear(this.pos, t1, false); } else this.vel.multiplyScalar(Math.exp(-9 * dt));
    for (const o of G.enemies) if (o !== this && !o.dead) { const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z, d = Math.hypot(dx, dz); if (d < .7 && d > .01) { this.vel.x += dx / d * dt * 6; this.vel.z += dz / d * dt * 6; } }
    this.pos.addScaledVector(this.vel, dt); G.pushOut(this.pos, .26);
    this.yaw += clamp(wrap(want - this.yaw), -5.5 * dt, 5.5 * dt); this.obj.rotation.y = this.yaw; this.speed = this.vel.length(); this.ready += ((aim ? 1 : 0) - this.ready) * (1 - Math.exp(-8 * dt));
    this.stepT += this.speed * dt; if (this.stepT > .8) { this.stepT = 0; G.snd('step', this.pos, 1.3); }
    /* animation: blend legs by speed, then put the rifle where it is pointing and the hands on it */
    const s = this.speed, f = this.vel.x * -Math.sin(this.yaw) + this.vel.z * -Math.cos(this.yaw), run = clamp((s - 1.7) / 2, 0, 1), walk = clamp(s / .9, 0, 1) * (1 - run), T = { Idle: 1 - Math.max(walk, run), Walk: walk, Run: run }; for (const k in T) { this.w[k] += (T[k] - this.w[k]) * (1 - Math.exp(-10 * dt)); this.act[k].setEffectiveWeight(this.w[k]); } this.act.Walk.timeScale = (f < -.2 ? -1 : 1) * clamp(s / 1.5, .6, 1.5); this.mix.update(dt); this.flv.addScaledVector(this.fl, -140 * dt).multiplyScalar(Math.exp(-11 * dt)); this.fl.addScaledVector(this.flv, dt);
    this.poseArms(dt, dist); G.probes.at(this.pos.x, 1.2, this.pos.z, this.cube, .2); if ((this.ft -= dt) < 0) this.flash.visible = false;
  }
  poseArms(dt) {
    const B = this.b, P = this.G.player, r = this.ready; this.obj.updateMatrixWorld(true);
    const turn = (n, ax, a) => setWorldQuat(B[n], tq.setFromAxisAngle(ax, a).multiply(B[n].getWorldQuaternion(new Q())));
    const right = new V(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), fwd = new V(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), st = clamp(this.stun, 0, 1);
    turn('Spine', right, -.1 * r - .35 * st + this.fl.x); turn('Spine1', fwd, this.fl.z); turn('Spine', UP, this.fl.y - .25 * r);
    const ch = B.Neck.getWorldPosition(new V()); let pitch = 0; if (this.state === 'combat') { const d = Math.hypot(P.pos.x - this.pos.x, P.pos.z - this.pos.z); pitch = Math.atan2(P.eye - .25 - 1.4, Math.max(1, d)); } this.pitch += (pitch - this.pitch) * (1 - Math.exp(-9 * dt));
    const g = this.gun; g.position.copy(ch).addScaledVector(right, .1 - .02 * r).addScaledVector(fwd, .25 + .03 * r - (this.rc = (this.rc || 0) * Math.exp(-14 * dt))).addScaledVector(UP, -.27 + .15 * r - .2 * st);
    g.quaternion.setFromEuler(new THREE.Euler(this.pitch * r - .75 * (1 - r) - .6 * st, this.yaw + .75 * (1 - r) + this.fl.y, this.fl.z, 'YXZ')); g.updateMatrixWorld(true);
    const m = g.matrixWorld, w = (x, y, z) => new V(x, y, z).applyMatrix4(m), d = (x, y, z) => new V(x, y, z).transformDirection(m), H = this.hands, down = t5.set(0, -1, 0);
    reach(B.RightArm, B.RightForeArm, B.RightHand, w(.02, -.045, .092), right.clone().multiplyScalar(.7).add(down), H.quat('Right', d(-.12, -.12, -1), d(-1, .05, 0))); H.curl('Right', .95, .5, .5);
    reach(B.LeftArm, B.LeftForeArm, B.LeftHand, w(-.03, -.03, -.19), right.clone().multiplyScalar(-.5).add(down), H.quat('Left', d(.45, .2, -1), d(.25, 1, .1))); H.curl('Left', .62, .55, .3);
  }
  fire() {
    const G = this.G, P = G.player, o = new V(0, .042, -.6).applyMatrix4(this.gun.matrixWorld); this.rc = .045; this.ft = .05; this.flash.visible = true; const s = rr(.25, .42); this.flash.scale.set(s, s, 1); G.flashAt(o, 11); G.snd('ak', this.pos);
    const e = this.eye(), t = new V(P.pos.x, P.eye - rr(.12, .5), P.pos.z), d = t.sub(e), L = d.length(), sp = (.018 + .075 * this.err + Math.min(.03, P.speed * .008)); d.normalize().add(new V(rr(-sp, sp), rr(-sp, sp), rr(-sp, sp))).normalize(); G.enemyRound(e.addScaledVector(d, .3), d, L, this);
  }
  /* exact hit test: capsules first, then the real skinned triangles so the wound lands where the round did */
  raycast(o, d, max) {
    const B = this.b, c = this.dead ? this.rag.p.w.x : t1.set(this.pos.x, 1, this.pos.z); ray.set(o, d); if (ray.distanceSqToPoint(c) > 1.6) return null; const cand = [];
    ZONES.forEach((z, i) => { if (this.headless && z[0] === 'head') return; const p = B[z[1]].getWorldPosition(t2), q = B[z[2]].getWorldPosition(t3); if (ray.distanceSqToSegment(p, q) < z[3] * z[3]) cand.push(i); });
    if (!cand.length) return null; let best = null; const m = this.mesh, g = m.geometry, ix = g.index.array, uv = g.attributes.uv, a = new V(), b = new V(), e = new V(), h = new V(); let bt = max;
    for (const zi of cand) for (const i of triZones[zi]) { m.getVertexPosition(ix[i], a).applyMatrix4(m.matrixWorld); if (ray.distanceSqToPoint(a) > .05) continue; m.getVertexPosition(ix[i + 1], b).applyMatrix4(m.matrixWorld); m.getVertexPosition(ix[i + 2], e).applyMatrix4(m.matrixWorld); if (!ray.intersectTriangle(a, b, e, true, h)) continue; const t = h.distanceTo(o); if (t < bt && t > 0) { bt = t; best = { t, zone: ZONES[zi][0], bone: ZONES[zi][1] }; const w = THREE.Triangle.getBarycoord(h, a, b, e, new V()); if (w) best.uv = [uv.getX(ix[i]) * w.x + uv.getX(ix[i + 1]) * w.y + uv.getX(ix[i + 2]) * w.z, uv.getY(ix[i]) * w.x + uv.getY(ix[i + 1]) * w.y + uv.getY(ix[i + 2]) * w.z]; } }
    return best;
  }
  wound(h, size) { if (!h.uv) return; paintWound(this.ctx, this.G.gore.atlas, h.uv[0], h.uv[1], size); this.tex.needsUpdate = true; }
  hit(h, p, dir, dmg, dist) {
    const G = this.G, head = h.zone === 'head'; this.wound(h, head ? .05 : rr(.035, .055)); G.gore.impact(p, dir, head ? 1.3 : h.zone === 'limb' ? .6 : .9); G.snd(head ? 'head' : 'flesh', p, 1);
    if (this.dead) { this.rag.hit(p, dir, 13); if (head && !this.headless && dist < 5) this.burstHead(p, dir); return; }
    this.hp -= dmg; const s = new V(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), f = dir.dot(new V(-Math.sin(this.yaw), 0, -Math.cos(this.yaw))), l = dir.dot(s), k = h.zone === 'limb' ? 2.5 : 4; this.flv.x += -f * k; this.flv.z += l * k; this.flv.y += (new V().subVectors(p, this.pos).dot(s) > 0 ? -1 : 1) * k * .6 * Math.sign(-f || 1); this.err = Math.min(1, this.err + .45); this.cool = Math.max(this.cool, rr(.15, .4)); this.aware = 1; this.last.set(G.player.pos.x, 0, G.player.pos.z); if (this.state !== 'combat') { this.state = 'combat'; this.mv = 1; this.seenT = 0; }
    if (this.hp <= 0) this.die(h, p, dir, dist);
  }
  die(h, p, dir, dist) {
    const G = this.G, head = h.zone === 'head'; this.dead = true; this.obj.updateMatrixWorld(true); this.rag = new Ragdoll(this.b, this.vel, head ? 1 : R() * .5); this.rag.hit(p, dir, head ? 16 : 24); const ng = 8, me = this;
    let th = 0; this.rag.onHit = (q, v) => { if (v > 1.6 && G.time - th > .12) { th = G.time; G.snd('thud', q.x, Math.min(1, v / 5)); } };
    const bone = this.b[h.bone], local = bone.worldToLocal(p.clone()), ld = dir.clone().negate().applyQuaternion(bone.getWorldQuaternion(new Q()).invert());
    if (head && dist < 6) this.burstHead(p, dir); else G.gore.bleed(() => ({ p: local.clone().applyMatrix4(bone.matrixWorld), d: ld.clone().applyQuaternion(bone.getWorldQuaternion(new Q())) }), 2.6, head ? 1.6 : 1.1);
    this.poolAt = G.time + rr(1.3, 2); this.poolKey = head ? 'hd' : h.zone === 'limb' ? 'w' : 'w'; this.gq = [this.gun.position.clone(), this.gun.position.clone().addScaledVector(this.vel, -1 / 60)]; this.gs = new V(rr(-3, 3), rr(-2, 2), rr(-3, 3)); G.killed(this, head);
  }
  burstHead(p, dir) {
    const G = this.G, H = this.b.Head, c = H.getWorldPosition(new V()).addScaledVector(UP, .08); this.headless = true; H.scale.setScalar(.001); if (this.visor) this.visor.visible = false; G.gore.impact(c, dir, 2.2); G.gore.impact(c, new V(dir.x * .3, 1, dir.z * .3).normalize(), 1);
    for (let i = 0; i < 17; i++) G.gore.chunk(c, new V().copy(dir).multiplyScalar(rr(.5, 5)).add(new V(rr(-2, 2), rr(.2, 3.4), rr(-2, 2))), rr(.008, .027));
    const s = new THREE.Mesh(G.gore.chunkGeo, G.gore.meat), N = this.b.Neck, k = 1 / N.getWorldScale(t1).x; s.scale.set(.058 * k, .04 * k, .058 * k); s.position.set(0, .035 * k, 0); N.add(s); const bone = new THREE.Mesh(new THREE.CylinderGeometry(.011, .014, .05, 8), G.gore.boneMat ||= baked(new THREE.MeshStandardMaterial({ color: 0xa8906c, roughness: .4 }), 'cube', G.gore.cube)); bone.scale.setScalar(k); bone.position.set(0, .05 * k, .01 * k); N.add(bone);
    G.gore.bleed(() => ({ p: N.getWorldPosition(new V()).add(t1.set(0, .05, 0).applyQuaternion(N.getWorldQuaternion(tq))), d: new V(0, 1, 0).applyQuaternion(N.getWorldQuaternion(new Q())) }), 5, 2.6);
  }
  dropGun(dt) {
    if (this.poolAt && this.G.time > this.poolAt) { this.poolAt = 0; const q = this.rag.p[this.poolKey].x; this.G.gore.pool(q, rr(1.0, 1.6)); }
    if (!this.gq) return; const [x, o] = this.gq, v = new V().subVectors(x, o); o.copy(x); x.add(v.multiplyScalar(.99)); x.y -= 9.81 * dt * dt; const g = this.gun; g.rotation.x += this.gs.x * dt; g.rotation.y += this.gs.y * dt; g.rotation.z += this.gs.z * dt; this.G.pushOut(x, .05);
    if (x.y < .03) { x.y = .03; const e = g.rotation.y; g.rotation.set(0, e, Math.PI / 2 * (R() < .5 ? 1 : -1)); this.gq = null; this.G.snd('metal', x, .7); } g.position.copy(x);
  }
  remove() { this.G.scene.remove(this.obj, this.gun); this.tex.dispose(); }
}
