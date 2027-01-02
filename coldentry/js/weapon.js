/* Guns, your arms, and everything the gun does in your hands: aim, recoil, sway, reload. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { baked, makeCube } from './materials.js';
import { setWorldQuat } from './ragdoll.js';
const V = THREE.Vector3, Q = THREE.Quaternion;

/* barrel along -z, origin at the top of the pistol grip */
function builder() {
  const g = { steel: [], poly: [], wood: [], lens: [] };
  const add = (m, geo, x, y, z, rx = 0, ry = 0, rz = 0) => { geo = geo.index ? geo.toNonIndexed() : geo; geo.rotateX(rx); geo.rotateY(ry); geo.rotateZ(rz); geo.translate(x, y, z); g[m].push(geo); };
  const box = (m, x, y, z, w, h, d, r = .003, rx = 0) => add(m, new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), x, y, z, rx);
  const tube = (m, x, y, z, r, l, r2 = r, seg = 14) => add(m, new THREE.CylinderGeometry(r2, r, l, seg), x, y, z, -Math.PI / 2);
  /* curved box magazine: w wide, d deep, length l, swinging forward by 'bend' radians */
  const mag = (m, y, z, w, d, l, bend) => { const f = [], b = []; let cy = 0, cz = 0; for (let i = 0; i <= 10; i++) { const t = i / 10, a = bend * t; f.push([cz - Math.cos(a) * d / 2, cy + Math.sin(a) * d / 2]); b.push([cz + Math.cos(a) * d / 2, cy - Math.sin(a) * d / 2]); cy -= Math.cos(a) * l / 10; cz -= Math.sin(a) * l / 10; } const sh = new THREE.Shape([...f, ...b.reverse()].map(p => new THREE.Vector2(...p))), e = new THREE.ExtrudeGeometry(sh, { depth: w - .005, bevelSize: .002, bevelThickness: .0025, bevelSegments: 2, steps: 1 }); e.translate(0, 0, -(w - .005) / 2); e.rotateY(-Math.PI / 2); add(m, e, 0, y, z); };
  return { g, box, tube, add, mag };
}
function rifle() {
  const { g, box, tube, add } = builder();
  box('steel', 0, .032, -.03, .04, .046, .2, .005); box('steel', 0, .058, -.055, .036, .026, .25, .006); box('steel', .021, .05, -.045, .004, .018, .062, .001); box('steel', .024, .047, -.0, .01, .008, .012);
  for (let i = 0; i < 21; i++) box('steel', 0, .0755, .05 - i * .0225, .021, .006, .0125, .001);
  box('steel', 0, .0715, -.18, .016, .006, .47, .001);
  box('poly', 0, .049, -.3, .046, .046, .25, .008); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { box('steel', s * .0226, .05, -.205 - i * .036, .003, .012, .024, .001); box('steel', s * .01, .0262, -.205 - i * .036, .007, .003, .024, .001); }
  tube('steel', 0, .05, -.47, .0085, .12); tube('steel', 0, .05, -.54, .0125, .055, .0115); for (let i = 0; i < 3; i++) tube('steel', 0, .05, -.525 - i * .014, .0138, .004);
  box('poly', 0, -.032, .018, .03, .092, .042, .012, .32); box('steel', 0, -.007, -.033, .008, .004, .06, .001); box('steel', 0, .004, -.022, .005, .022, .006, .002, .3);
  tube('steel', 0, .045, .13, .014, .14); box('poly', 0, .034, .185, .034, .062, .115, .01); box('poly', 0, .018, .242, .034, .115, .018, .006); box('poly', 0, .06, .16, .03, .018, .1, .008);
  box('steel', 0, .004, -.075, .03, .024, .062, .004);
  // red dot sight
  box('steel', 0, .083, -.06, .032, .012, .05, .003); for (const s of [-1, 1]) box('steel', s * .0195, .109, -.06, .0042, .044, .046, .002); box('steel', 0, .1315, -.06, .043, .0042, .046, .002); box('steel', .024, .1, -.055, .009, .014, .014, .004);
  add('lens', new THREE.PlaneGeometry(.035, .04), 0, .109, -.07);
  // light on the side rail
  tube('poly', -.034, .05, -.35, .0125, .085); tube('poly', -.034, .05, -.405, .0165, .03, .015); box('steel', -.026, .05, -.34, .012, .016, .03, .002); add('lens', new THREE.CircleGeometry(.014, 16).rotateY(Math.PI), -.034, .05, -.4215);
  return g;
}
function magazine() { const { g, mag, box } = builder(); mag('poly', .002, -.075, .024, .058, .155, .32); for (let i = 0; i < 4; i++) box('steel', 0, -.05 - i * .022, -.078 - i * i * .0022, .0255, .003, .05, .001, -.09 * i); return g; }
function ak() {
  const { g, box, tube, mag } = builder();
  box('steel', 0, .035, -.05, .036, .05, .26, .004); box('steel', 0, .064, -.03, .03, .022, .22, .01); box('steel', 0, .082, -.17, .014, .02, .03, .002);
  box('wood', 0, .035, -.255, .042, .04, .14, .011); box('wood', 0, .069, -.255, .03, .022, .12, .01); tube('steel', 0, .042, -.44, .0085, .27); tube('steel', 0, .067, -.37, .008, .12); box('steel', 0, .07, -.515, .006, .046, .01, .002); tube('steel', 0, .042, -.585, .012, .04);
  box('wood', 0, -.035, .025, .028, .09, .038, .011, .3); box('steel', 0, -.008, -.03, .008, .004, .07, .001); box('wood', 0, .018, .15, .032, .05, .16, .01, -.1); box('wood', 0, .002, .25, .034, .092, .1, .01, -.1);
  mag('steel', .012, -.1, .023, .062, .2, .62);
  return g;
}
const mats = {
  steel: () => new THREE.MeshStandardMaterial({ color: 0x1b1c1e, metalness: .75, roughness: .42 }), poly: () => new THREE.MeshStandardMaterial({ color: 0x151613, roughness: .62 }),
  wood: () => new THREE.MeshStandardMaterial({ color: 0x4a2410, roughness: .45 }), lens: () => new THREE.MeshStandardMaterial({ color: 0x223038, roughness: .04, transparent: true, opacity: .16, depthWrite: false, side: THREE.DoubleSide }),
};
const sharedMats = new Map();
function assemble(g, cube) {
  let M = sharedMats.get(cube); if (!M) { M = {}; for (const k in mats) M[k] = baked(mats[k](), 'cube', cube); sharedMats.set(cube, M); }
  const o = new THREE.Group(); for (const k in g) if (g[k].length) { const m = new THREE.Mesh(mergeGeometries(g[k]), M[k]); m.receiveShadow = true; m.castShadow = k !== 'lens'; o.add(m); } return o;
}
let akGeo; export const makeAK = cube => assemble(akGeo ||= ak(), cube);

/* rotate shoulder and elbow so the hand lands on target, elbow leaning toward pole */
const a = new V(), b = new V(), c = new V(), d = new V(), e = new V(), f = new V(), q = new Q(), q1 = new Q();
export function reach(up, fore, hand, target, pole, handQ) {
  up.getWorldPosition(a); fore.getWorldPosition(b); hand.getWorldPosition(c);
  const l1 = a.distanceTo(b), l2 = b.distanceTo(c); d.subVectors(target, a); const D = Math.min(d.length(), (l1 + l2) * .999); d.normalize();
  e.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(); const x = (l1 * l1 - l2 * l2 + D * D) / (2 * D), y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  f.copy(a).addScaledVector(d, x).addScaledVector(e, y);                                          // where the elbow goes
  q.setFromUnitVectors(b.sub(a).normalize(), e.subVectors(f, a).normalize()).multiply(up.getWorldQuaternion(q1)); setWorldQuat(up, q);
  fore.getWorldPosition(b); hand.getWorldPosition(c); e.copy(a).addScaledVector(d, D).sub(b).normalize();
  q.setFromUnitVectors(c.sub(b).normalize(), e).multiply(fore.getWorldQuaternion(q1)); setWorldQuat(fore, q);
  if (handQ) setWorldQuat(hand, handQ);
}
/* which way fingers and palm point in the model's rest pose, so hands can be aimed by meaning */
const basis = (finger, palm) => { const z = finger.clone().normalize(), y = palm.clone().addScaledVector(z, -palm.dot(z)).normalize(), x = new V().crossVectors(y, z); return new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); };
export class Hands {
  constructor(bones) {
    this.b = bones; this.rest = {};
    for (const s of ['Left', 'Right']) {
      const h = bones[s + 'Hand'], w = h.getWorldQuaternion(new Q()), p = h.getWorldPosition(new V()), fd = bones[s + 'HandMiddle1'].getWorldPosition(new V()).sub(p).normalize(), pd = new V(0, -1, 0);
      this.rest[s] = basis(fd, pd).invert().multiply(w); const ax = new V().crossVectors(fd, pd).normalize(); this.rest[s + 'c'] = [];
      for (const n of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) for (const i of [1, 2, 3]) { const o = bones[`${s}Hand${n}${i}`]; this.rest[s + 'c'].push({ o, n, i, q: o.quaternion.clone(), ax: ax.clone().applyQuaternion(o.getWorldQuaternion(new Q()).invert()) }); }
    }
  }
  quat(s, finger, palm) { return basis(finger, palm).multiply(this.rest[s]); }
  curl(s, k, index = k, thumb = .35) { for (const r of this.rest[s + 'c']) { const v = r.n === 'Thumb' ? thumb * (r.i === 1 ? .5 : 1) : (r.n === 'Index' ? index : k) * [1.15, 1.5, 1][r.i - 1]; r.o.quaternion.copy(r.q).multiply(q.setFromAxisAngle(r.ax, v)); } }
}

export class ViewModel {
  constructor(camera, soldier, bones, mesh, skinMat) {
    this.cam = camera; this.cube = makeCube(); this.gun = new THREE.Group(); camera.add(this.gun);
    this.gun.add(assemble(rifle(), this.cube)); this.mag = assemble(magazine(), this.cube); this.gun.add(this.mag); this.gun.traverse(o => { o.castShadow = false; o.frustumCulled = false; });
    this.muzzle = new THREE.Object3D(); this.muzzle.position.set(0, .05, -.57); this.gun.add(this.muzzle); this.eject = new THREE.Object3D(); this.eject.position.set(.025, .055, -.05); this.gun.add(this.eject);
    const dc = document.createElement('canvas'); dc.width = dc.height = 64; const x = dc.getContext('2d'), rg = x.createRadialGradient(32, 32, 0, 32, 32, 30); rg.addColorStop(0, '#fff'); rg.addColorStop(.18, '#ff5040'); rg.addColorStop(.3, 'rgba(255,20,10,.35)'); rg.addColorStop(1, 'rgba(255,0,0,0)'); x.fillStyle = rg; x.fillRect(0, 0, 64, 64);
    this.dot = new THREE.Mesh(new THREE.PlaneGeometry(.0036, .0036), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(dc), color: new THREE.Color(5, 2, 2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); this.dot.position.set(0, .111, -.0695); this.dot.renderOrder = 6; this.gun.add(this.dot);
    /* muzzle flash: crossed petals */
    const fc = document.createElement('canvas'); fc.width = fc.height = 128; const y = fc.getContext('2d'); y.translate(64, 64); y.globalCompositeOperation = 'lighter'; for (let i = 0; i < 9; i++) { y.rotate(.7 + Math.random() * .3); const l = 26 + Math.random() * 36, g = y.createLinearGradient(0, 0, l, 0); g.addColorStop(0, 'rgba(255,230,170,.9)'); g.addColorStop(1, 'rgba(255,110,20,0)'); y.fillStyle = g; y.beginPath(); y.moveTo(0, -7); y.quadraticCurveTo(l * .5, -6, l, 0); y.quadraticCurveTo(l * .5, 6, 0, 7); y.fill(); } const g2 = y.createRadialGradient(0, 0, 0, 0, 0, 30); g2.addColorStop(0, 'rgba(255,240,210,1)'); g2.addColorStop(1, 'rgba(255,140,40,0)'); y.fillStyle = g2; y.fillRect(-64, -64, 128, 128);
    this.flashTex = new THREE.CanvasTexture(fc); this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashTex, color: new THREE.Color(7, 5, 3), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); this.flash.visible = false; this.muzzle.add(this.flash);
    /* your arms: the same body, keeping only triangles that belong to the arms */
    this.b = bones; this.root = soldier; camera.add(soldier); soldier.rotation.set(0, 0, 0); soldier.position.set(0, -1.66, .1);
    const geo = mesh.geometry.clone(), si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, ix = geo.index.array, keep = [], arm = mesh.skeleton.bones.map(n => /(Left|Right)(Arm|ForeArm|Hand)/.test(n.name));
    const isArm = v => { let w = 0; for (let k = 0; k < 4; k++) if (arm[si.getComponent(v, k)]) w += sw.getComponent(v, k); return w > .6; };
    for (let i = 0; i < ix.length; i += 3) if (isArm(ix[i]) && isArm(ix[i + 1]) && isArm(ix[i + 2])) keep.push(ix[i], ix[i + 1], ix[i + 2]);
    geo.setIndex(keep); mesh.geometry = geo; mesh.material = baked(skinMat, 'cube', this.cube); mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true;
    camera.updateMatrixWorld(true); this.restQ = ['LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm'].map(n => [bones[n], bones[n].quaternion.clone()]); this.hands = new Hands(bones); this.ls0 = bones.LeftShoulder.position.clone();
    this.ads = 0; this.kick = new V(); this.kv = new V(); this.rot = new V(); this.rv = new V(); this.sway = new V(); this.bob = 0; this.pull = 0; this.reload = 0; this.sprint = 0;
  }
  shoot() { const k = 1 - this.ads * .35; this.kv.z += 2.0 * k; this.kv.y += .18 * k; this.rv.x += 4.2 * k * (.8 + Math.random() * .4); this.rv.z += (Math.random() - .5) * 5 * k; this.rv.y += (Math.random() - .5) * 2.4 * k; this.ft = .045; this.flash.visible = true; this.flash.material.rotation = Math.random() * 6.28; const s = .2 + Math.random() * .16; this.flash.scale.set(s, s, 1); }
  update(dt, st) {                                         // st: {aim, speed, dx, dy, wall, sprint, reload (0..1), crouch}
    this.ads += ((st.aim ? 1 : 0) - this.ads) * (1 - Math.exp(-14 * dt)); this.pull += (st.wall - this.pull) * (1 - Math.exp(-12 * dt)); this.sprint += ((st.sprint ? 1 : 0) - this.sprint) * (1 - Math.exp(-9 * dt));
    for (let n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; n--;) { this.kv.addScaledVector(this.kick, -260 * h).multiplyScalar(Math.exp(-22 * h)); this.kick.addScaledVector(this.kv, h); this.rv.addScaledVector(this.rot, -240 * h).multiplyScalar(Math.exp(-18 * h)); this.rot.addScaledVector(this.rv, h); }
    this.sway.x += (THREE.MathUtils.clamp(-st.dx * .9, -.07, .07) - this.sway.x) * (1 - Math.exp(-9 * dt)); this.sway.y += (THREE.MathUtils.clamp(-st.dy * .9, -.05, .05) - this.sway.y) * (1 - Math.exp(-9 * dt));
    this.bob += dt * (3 + st.speed * 2.7); const t = performance.now() / 1000, A = this.ads, k = 1 - A * .88, mv = Math.min(1, st.speed / 3), sp = this.sprint * (1 - A);
    const bx = Math.sin(this.bob) * .011 * mv * k + Math.sin(t * .9) * .0016 * k, by = -Math.abs(Math.cos(this.bob)) * .013 * mv * k + Math.sin(t * 1.7) * .0018 * k;
    const g = this.gun, r = st.reload, R = r > 0 ? Math.sin(Math.min(1, r * 4) * Math.PI / 2) * Math.min(1, (1 - r) * 5) : 0;
    g.position.set(.105 * (1 - A) + bx + this.sway.x * .35 - sp * .05, -.16 * (1 - A) - .111 * A + by + this.sway.y * .25 - R * .02 - sp * .05, -.33 + .08 * A + this.pull * .16 + this.kick.z * .6).add(d.set(this.kick.x, this.kick.y, 0));
    g.rotation.set(this.rot.x * .09 + this.sway.y * .6 * k + R * .32 - this.pull * .5 * (1 - A * .4) - sp * .35, this.rot.y * .06 + this.sway.x * .9 * k + .03 * (1 - A) + sp * .75, this.rot.z * .05 - this.sway.x * .8 * k - R * .55 + sp * .2);
    this.mag.visible = !(r > .22 && r < .5); this.mag.position.y = r > .12 && r < .22 ? -(r - .12) * 1.6 : r >= .5 && r < .64 ? -(.64 - r) * 1.1 : 0;
    if ((this.ft = (this.ft || 0) - dt) < 0) this.flash.visible = false;
    const B0 = this.b; for (const [o, z] of this.restQ) o.quaternion.copy(z); this.root.position.set(0, -1.68 - this.kick.z * .1, .1 + this.pull * .1); B0.LeftShoulder.position.copy(this.ls0); this.cam.updateMatrixWorld(true); { const o = B0.LeftShoulder; o.getWorldPosition(d).add(new V(.04, -.2, -.42 + .06 * this.ads).transformDirection(this.cam.matrixWorld).multiplyScalar(.47)); o.parent.worldToLocal(d); o.position.copy(d); o.updateWorldMatrix(false, true); }
    const m = g.matrixWorld, w = (x, y, z) => new V(x, y, z).applyMatrix4(m), dir = (x, y, z) => new V(x, y, z).transformDirection(m), cd = (x, y, z) => new V(x, y, z).transformDirection(this.cam.matrixWorld), B = this.b, H = this.hands;
    reach(B.RightArm, B.RightForeArm, B.RightHand, w(.022, -.045, .088), cd(.75, -1, .1), H.quat('Right', dir(-.12, -.12, -1), dir(-1, .05, 0))); H.curl('Right', .95, st.fire ? .62 : .45, .5);
    let L = w(-.052, -.024, -.235), lf = dir(.72, .1, -.8), lp = dir(.12, 1, .1);
    if (r > 0) { const u = r < .12 ? r / .12 : r > .82 ? (1 - r) / .18 : 1, away = THREE.MathUtils.smoothstep(r, .18, .3) * (1 - THREE.MathUtils.smoothstep(r, .42, .62)), s = THREE.MathUtils.smoothstep(u, 0, 1); L.lerp(w(-.035, -.155 - away * .2, -.02 + away * .1), s); lf.lerp(dir(.35, .55, -.8), s); lp.lerp(dir(.9, .3, 0), s); }
    reach(B.LeftArm, B.LeftForeArm, B.LeftHand, L, cd(-.5, -1, -.1), H.quat('Left', lf, lp)); H.curl('Left', r > 0 ? .7 : .62, r > 0 ? .7 : .55, .3);
  }
}
