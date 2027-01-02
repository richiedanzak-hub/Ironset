/* Ragdoll: 18 points joined by rods (position-based dynamics), then the character's real
   skeleton is posed from those points every frame. Stable on phones, no physics library. */
import * as THREE from 'three';
const V = THREE.Vector3, Q = THREE.Quaternion;
const P = { lh: 'LeftUpLeg', rh: 'RightUpLeg', w: 'Spine1', ls: 'LeftArm', rs: 'RightArm', n: 'Neck', hd: 'HeadTop_End', le: 'LeftForeArm', lw: 'LeftHand', re: 'RightForeArm', rw: 'RightHand', lk: 'LeftLeg', lf: 'LeftFoot', lt: 'LeftToeBase', rk: 'RightLeg', rf: 'RightFoot', rt: 'RightToeBase' };
const RAD = { lh: .12, rh: .12, w: .13, ls: .1, rs: .1, n: .09, hd: .09, le: .055, re: .055, lw: .05, rw: .05, lk: .075, rk: .075, lf: .06, rf: .06, lt: .045, rt: .045 };
const MASS = { lh: 11, rh: 11, w: 14, ls: 9, rs: 9, n: 5, hd: 4.5, le: 2.2, re: 2.2, lw: 1.3, rw: 1.3, lk: 4.5, rk: 4.5, lf: 2, rf: 2, lt: .8, rt: .8 };
const RIGID = 'lh-rh lh-w rh-w ls-rs ls-w rs-w ls-n rs-n w-n n-hd ls-le le-lw rs-re re-rw lh-lk lk-lf rh-rk rk-rf lf-lt rf-rt'.split(' ');
/* soft ranges stand in for joint limits: [a, b, min, max] as a fraction of the straight length */
const RANGE = [['lh', 'ls', .72, 1.06], ['rh', 'rs', .72, 1.06], ['lh', 'rs', .74, 1.08], ['rh', 'ls', .74, 1.08], ['hd', 'ls', .74, 1.3], ['hd', 'rs', .74, 1.3], ['hd', 'w', .8, 1.04], ['lk', 'lt', .9, 1.14], ['rk', 'rt', .9, 1.14], ['lk', 'w', .5, 1.03], ['rk', 'w', .5, 1.03], ['lk', 'rh', .72, 1.5], ['rk', 'lh', .72, 1.5]];
const MIN = [['lk', 'rk', .15], ['lf', 'rf', .13], ['le', 'w', .2], ['re', 'w', .2], ['lw', 'w', .17], ['rw', 'w', .17], ['lw', 'hd', .15], ['rw', 'hd', .15], ['lk', 'ls', .28], ['rk', 'rs', .28], ['lw', 'rw', .1]];
const LIMB = [['lh', 'lk', 'lf', 1], ['rh', 'rk', 'rf', 1], ['ls', 'le', 'lw', -1], ['rs', 're', 'rw', -1]];
const a = new V(), b = new V(), c = new V(), d = new V(), q = new Q(), q2 = new Q(), m4 = new THREE.Matrix4();

export function setWorldQuat(bone, w) { bone.parent.getWorldQuaternion(q2).invert(); bone.quaternion.copy(q2).multiply(w); bone.updateWorldMatrix(false, true); }
const frame = (L, R, lo, hi, out) => { a.subVectors(R, L).normalize(); b.subVectors(hi, lo); c.crossVectors(a, b).normalize(); b.crossVectors(c, a); return out.setFromRotationMatrix(m4.makeBasis(a, b, c)); };

export class Ragdoll {
  constructor(bones, vel, limp = 0) {
    this.bones = bones; this.p = {}; this.list = []; this.t = 0; this.still = 0; this.awake = true; this.limp = limp; this.hits = [];
    for (const k in P) { const x = bones[P[k]].getWorldPosition(new V()); this.list.push(this.p[k] = { k, x, o: x.clone().addScaledVector(vel, -1 / 120), r: RAD[k], w: 1 / MASS[k], g: false }); }
    const p = this.p, len = (i, j) => p[i].x.distanceTo(p[j].x);
    this.rods = RIGID.map(s => { const [i, j] = s.split('-'); return [p[i], p[j], len(i, j)]; });
    const straight = { lkw: .7, rkw: .7 };
    this.ranges = RANGE.map(([i, j, lo, hi]) => { const L = i.endsWith('k') && j === 'w' ? .72 : i === 'lk' && j === 'rh' || i === 'rk' && j === 'lh' ? .47 : i.endsWith('k') ? .47 : len(i, j); return [p[i], p[j], lo * L, hi * L]; });
    this.mins = MIN.map(([i, j, l]) => [p[i], p[j], l]);
    this.limbs = LIMB.map(([i, j, k, s]) => ({ a: p[i], b: p[j], c: p[k], s, full: len(i, j) + len(j, k) }));
    const wq = n => bones[n].getWorldQuaternion(new Q());
    this.pf0 = frame(p.lh.x, p.rh.x, mid(p.lh.x, p.rh.x), p.w.x, new Q()).invert(); this.cf0 = frame(p.ls.x, p.rs.x, p.w.x, mid(p.ls.x, p.rs.x), new Q()).invert();
    this.fwdP = new V(0, 0, -1).applyQuaternion(bones.Hips.parent.parent.getWorldQuaternion(new Q())); this.q0 = {};
    for (const n of ['Hips', 'Spine1', 'Head', 'Neck', 'LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot']) this.q0[n] = wq(n);
    this.d0 = {}; for (const [n, i, j] of SEG) this.d0[n] = new V().subVectors(p[j].x, p[i].x).normalize();
    this.hipOff = bones.Hips.getWorldPosition(new V()).sub(mid(p.lh.x, p.rh.x)); this.Dp = new Q(); this.Dc = new Q();
  }
  /* push the body at a world point. j = impulse in kg·m/s */
  hit(pt, dir, j) {
    this.awake = true; this.still = 0; let sum = 0; const w = this.list.map(p => { const k = Math.exp(-p.x.distanceToSquared(pt) / .035) + .012; sum += k; return k; });
    this.list.forEach((p, i) => p.o.addScaledVector(dir, -j * w[i] / sum * p.w / 120));
  }
  blast(pt, j) { this.awake = true; this.still = 0; for (const p of this.list) { a.subVectors(p.x, pt); const l = Math.max(.4, a.length()); p.o.addScaledVector(a.normalize(), -j / (l * l) * p.w / 120); } }
  step(h, boxes) {
    const L = this.list, near = this.near; this.t += h;
    const tone = Math.max(0, 1 - this.t / (.42 - this.limp * .4));     // muscles let go over the first moments
    for (const p of L) {
      const vx = p.x.x - p.o.x, vy = p.x.y - p.o.y, vz = p.x.z - p.o.z; p.o.copy(p.x); const k = p.g ? .86 : .9985; p.g = false;
      p.x.x += vx * k; p.x.y += vy * k - 9.81 * h * h; p.x.z += vz * k;
    }
    this.fp = a.set(0, 0, 0) && this.fwdP.clone().applyQuaternion(this.Dp); this.fc = this.fwdP.clone().applyQuaternion(this.Dc);
    for (let it = 0; it < 7; it++) {
      for (const r of this.rods) solve(r[0], r[1], r[2], 1);
      for (const r of this.ranges) { const l = r[0].x.distanceTo(r[1].x); if (l < r[2]) solve(r[0], r[1], r[2], .35); else if (l > r[3]) solve(r[0], r[1], r[3], .35); }
      for (const r of this.mins) if (r[0].x.distanceToSquared(r[1].x) < r[2] * r[2]) solve(r[0], r[1], r[2], .5);
      for (const l of this.limbs) {
        const mn = l.full * (l.s > 0 ? .36 + tone * .5 : .32), L2 = l.a.x.distanceTo(l.c.x); if (L2 < mn) solve(l.a, l.c, mn, .4);
        const f = l.s > 0 ? this.fp : this.fc;                       // knees and elbows only fold one way
        a.addVectors(l.a.x, l.c.x).multiplyScalar(.5); b.subVectors(l.b.x, a); const s = b.dot(f) * l.s; if (s < .012) { const k = (.012 - s) * .5 * l.s; l.b.x.addScaledVector(f, k); l.a.x.addScaledVector(f, -k * .3); l.c.x.addScaledVector(f, -k * .7); }
      }
      for (const p of L) collide(p, near, this);
    }
  }
  update(dt, boxes) {
    if (!this.awake) return;
    a.set(0, 0, 0); for (const p of this.list) a.add(p.x); a.multiplyScalar(1 / this.list.length);
    this.near = boxes.filter(o => !o.off && a.x > o.x0 - 1.6 && a.x < o.x1 + 1.6 && a.z > o.z0 - 1.6 && a.z < o.z1 + 1.6);
    this.acc = Math.min(.05, (this.acc || 0) + dt); let n = 0; while (this.acc >= 1 / 120 && n++ < 6) { this.step(1 / 120); this.acc -= 1 / 120; }
    let mv = 0; for (const p of this.list) mv = Math.max(mv, p.x.distanceToSquared(p.o)); this.speed = Math.sqrt(mv) * 120;
    this.still = this.speed < .09 ? this.still + dt : 0; if (this.still > .7 || this.t > 14 && this.speed < .4) this.awake = false;
    this.pose();
  }
  pose() {
    const p = this.p, B = this.bones, q0 = this.q0;
    frame(p.lh.x, p.rh.x, mid(p.lh.x, p.rh.x), p.w.x, this.Dp).multiply(this.pf0); frame(p.ls.x, p.rs.x, p.w.x, mid(p.ls.x, p.rs.x), this.Dc).multiply(this.cf0);
    const h = B.Hips; d.copy(this.hipOff).applyQuaternion(this.Dp).add(mid(p.lh.x, p.rh.x)); h.parent.worldToLocal(d); h.position.copy(d);
    setWorldQuat(h, q.copy(this.Dp).multiply(q0.Hips)); setWorldQuat(B.Spine1, q.copy(this.Dc).multiply(q0.Spine1));
    const D = { c: this.Dc, p: this.Dp };
    for (const [n, i, j, par] of SEG) {
      const base = D[par], sw = new Q().setFromUnitVectors(a.copy(this.d0[n]).applyQuaternion(base), b.subVectors(p[j].x, p[i].x).normalize()).multiply(base); D[n] = sw;
      setWorldQuat(B[n], q.copy(sw).multiply(q0[n]));
    }
  }
}
const SEG = [['Neck', 'n', 'hd', 'c'], ['LeftArm', 'ls', 'le', 'c'], ['LeftForeArm', 'le', 'lw', 'LeftArm'], ['RightArm', 'rs', 're', 'c'], ['RightForeArm', 're', 'rw', 'RightArm'], ['LeftUpLeg', 'lh', 'lk', 'p'], ['LeftLeg', 'lk', 'lf', 'LeftUpLeg'], ['LeftFoot', 'lf', 'lt', 'LeftLeg'], ['RightUpLeg', 'rh', 'rk', 'p'], ['RightLeg', 'rk', 'rf', 'RightUpLeg'], ['RightFoot', 'rf', 'rt', 'RightLeg']];
const _m = [new V(), new V(), new V(), new V()]; let _i = 0;
function mid(x, y) { return _m[_i = (_i + 1) & 3].addVectors(x, y).multiplyScalar(.5); }
const e = new V();
function solve(A, B, L, k) { e.subVectors(B.x, A.x); const l = e.length() || 1e-6, f = (l - L) / l / (A.w + B.w) * k; A.x.addScaledVector(e, f * A.w); B.x.addScaledVector(e, -f * B.w); }
/* sphere against boxes; used by bodies, shells, magazines and grenades alike */
export function collide(p, boxes, self) {
  const x = p.x, r = p.r; let hit = false;
  if (x.y < r) { const v = p.o.y - x.y; if (v > .012 && self?.onHit) self.onHit(p, v * 120); x.y = r; p.g = hit = true; }
  for (const o of boxes) {
    if (x.x < o.x0 - r || x.x > o.x1 + r || x.y < o.y0 - r || x.y > o.y1 + r || x.z < o.z0 - r || x.z > o.z1 + r || o.off) continue;
    const l = x.x - o.x0 + r, R = o.x1 - x.x + r, D = x.y - o.y0 + r, U = o.y1 - x.y + r, n = x.z - o.z0 + r, f = o.z1 - x.z + r, m = Math.min(l, R, D, U, n, f);
    if (m === U) { x.y = o.y1 + r; p.g = true; } else if (m === l) x.x = o.x0 - r; else if (m === R) x.x = o.x1 + r; else if (m === n) x.z = o.z0 - r; else if (m === f) x.z = o.z1 + r; else x.y = o.y0 - r;
    hit = true;
  }
  return hit;
}
