/* Cold Entry: the loop, the player, doors, shooting, and the screen. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { buildLevel, rayBoxes, roomAt, SPAWNS, START } from './level.js';
import { houseMaterials, houseMeshes, Probes, baked, makeCube, loadTexture, canvas } from './materials.js';
import { Gore } from './gore.js';
import { Enemy, Nav, bonesOf } from './enemy.js';
import { ViewModel } from './weapon.js';
import { Sound } from './audio.js';
import { collide } from './ragdoll.js';
const V = THREE.Vector3, $ = id => document.getElementById(id), R = Math.random, rr = (a, b) => a + R() * (b - a), clamp = THREE.MathUtils.clamp;
const touch = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch'); document.body.classList.toggle('t', touch);

const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(70, 1, .02, 40); cam.rotation.order = 'YXZ'; scene.add(cam); scene.background = new THREE.Color(0);

/* ---- picture: bloom, filmic tone curve, grain, lens edges, blood at the edge of sight ---- */
const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: touch ? 2 : 4 }), composer = new EffectComposer(renderer, rt); composer.addPass(new RenderPass(scene, cam));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .32, .7, 1.1); composer.addPass(bloom);
const film = new ShaderPass({ uniforms: { tDiffuse: { value: null }, t: { value: 0 }, hurt: { value: 0 }, white: { value: 0 }, asp: { value: 1 } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float t, hurt, white, asp; varying vec2 v;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
  vec3 aces(vec3 x){ const mat3 a = mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777), b = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x = a * x; x = (x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(b * x, 0., 1.); }
  void main(){ vec2 c = v - .5; float r2 = dot(c, c); vec2 o = c * r2 * .007; vec3 k = vec3(texture2D(tDiffuse, v + o).r, texture2D(tDiffuse, v).g, texture2D(tDiffuse, v - o).b);
    k *= mix(1., .35, smoothstep(.12, .62, r2)); float g = dot(k, vec3(.3,.6,.1)); k = mix(k, vec3(g) * vec3(.92,1.,1.06), .12 + hurt * .35);
    float e = smoothstep(.2, .75, length(c * vec2(1., .9)) + (n(v * vec2(asp,1.) * 7.) * .5 + n(v * vec2(asp,1.) * 23.) * .22 - .3) * .6) * hurt; k = mix(k, vec3(.11,.002,.001) * (.35 + g), e * .93);
    k = aces(k * 1.3 + white * 6.); k = pow(k, vec3(1./2.2)); k += (h(v * 917. + fract(t) * 31.) - .5) * (.03 - .015 * g); gl_FragColor = vec4(k, 1.); }` });
film.material.toneMapped = false; composer.addPass(film);
let ratio = Math.min(devicePixelRatio || 1, touch ? 1.5 : 1.75);
function size() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); composer.setPixelRatio(ratio); composer.setSize(w, h); bloom.setSize(w * ratio / 2, h * ratio / 2); cam.aspect = w / h; film.uniforms.asp.value = w / h; baseFov = w > h ? 62 : 78; cam.updateProjectionMatrix(); }
let baseFov = 62; addEventListener('resize', size); size();

/* ---- lights that move: your torch, and two muzzle flashes ---- */
const torch = new THREE.SpotLight(0xf2f5ff, 27, 26, .46, .75, .7); torch.position.set(-.02, -.1, -.72); torch.target.position.set(.01, -.02, -6); cam.add(torch, torch.target); torch.castShadow = true; torch.shadow.mapSize.setScalar(touch ? 1024 : 2048); torch.shadow.camera.near = .25; torch.shadow.bias = -.0006; torch.shadow.normalBias = .02; torch.shadow.radius = 3;
{ const c = canvas(256), x = c.getContext('2d'), g = x.createRadialGradient(128, 128, 0, 128, 128, 128); for (const [s, v] of [[0, 255], [.14, 245], [.3, 120], [.44, 78], [.5, 92], [.78, 48], [1, 0]]) g.addColorStop(s, `rgb(${v},${v},${v})`); x.fillStyle = g; x.fillRect(0, 0, 256, 256); torch.map = new THREE.CanvasTexture(c); }
const fl1 = new THREE.PointLight(0xffb060, 0, 11, 1.8), fl2 = new THREE.PointLight(0xffa050, 0, 11, 1.8), spill = new THREE.PointLight(0xdfe6ff, 0, 7, 2); scene.add(fl1, fl2, spill);

/* ---- shared game object ---- */
const snd = new Sound();
const G = window.G = { scene, enemies: [], time: 0, diff: 1, state: 'load', player: { pos: new V(START.x, 0, START.z), vel: new V(), yaw: START.yaw, pitch: 0, eye: 1.64, hp: 100, speed: 0, dead: false },
  snd(n, p, k) { snd.play(n, p, p ? G.blockedFromEar(p) : false, k); },
  blockedFromEar(p) { const e = cam.position, d = new V(p.x - e.x, 1.3 - e.y, p.z - e.z), L = d.length(); return L > .5 && rayBoxes(walls, e.x, e.y, e.z, d.x / L || 1e-6, d.y / L || 1e-6, d.z / L || 1e-6, L - .2, true); },
  blocked(o, d, L) { return rayBoxes(G.sight, o.x, o.y, o.z, d.x || 1e-6, d.y || 1e-6, d.z || 1e-6, L, true); },
  flashAt(p, i) { fl2.position.copy(p); fl2.intensity = i; },
  pushOut(p, r) { for (const o of G.solids) { if (o.off || o.y0 > 1.5 || o.y1 < .14 || p.x < o.x0 - r || p.x > o.x1 + r || p.z < o.z0 - r || p.z > o.z1 + r) continue; const cx = clamp(p.x, o.x0, o.x1), cz = clamp(p.z, o.z0, o.z1), dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz; if (d2 > r * r) continue; if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = cx + dx / d * r; p.z = cz + dz / d * r; } else { const l = p.x - o.x0, rt = o.x1 - p.x, n = p.z - o.z0, f = o.z1 - p.z, m = Math.min(l, rt, n, f); if (m === l) p.x = o.x0 - r; else if (m === rt) p.x = o.x1 + r; else if (m === n) p.z = o.z0 - r; else p.z = o.z1 + r; } } },
  noise(p, loud) { for (const e of G.enemies) e.hear(p, loud * (roomAt(e.pos.x, e.pos.z) === roomAt(p.x, p.z) ? 2 : 1)); },
  alert(who) { for (const e of G.enemies) if (e !== who && !e.dead && e.pos.distanceTo(who.pos) < 7) e.hear(P.pos, 99); },
  openDoorNear(p, v, kick) { for (const d of doors) if (!d.open && Math.hypot(d.x - p.x, d.z - p.z) < .85 && (d.x - p.x) * v.x + (d.z - p.z) * v.z > 0) openDoor(d, p, kick); },
  killed(e, head) { G.kills++; if (head) G.heads++; mark(true); hud(); if (G.enemies.every(x => x.dead)) { G.slow = 1.6; setTimeout(() => G.state === 'play' && finish(true), 3400); } },
};
const P = G.player; let walls = [], doors = [], view, asset, tv;

/* ---- doors ---- */
function makeDoors(level, mat) {
  const lvl = level.doors.map(D => {
    const g = new THREE.Group(), cube = makeCube(), m = mat.clone(); m.color.set(0xd8cfbd); baked(m, 'cube', cube); const add = (w, h, d, x, y, z, mm = m) => { const q = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 1, .004), mm); q.position.set(x, y, z); q.castShadow = q.receiveShadow = true; g.add(q); };
    const w = D.w - .012; add(w, D.h, .038, w / 2, D.h / 2 + .008, 0); for (const s of [-1, 1]) for (const [y, h] of [[.5, .68], [1.42, .86]]) for (const k of [-1, 1]) add(w * .34, h, .012, w / 2 + k * w * .22, y, s * .021);
    const km = baked(new THREE.MeshStandardMaterial({ color: 0x8a7a50, metalness: .8, roughness: .35 }), 'cube', cube); for (const s of [-1, 1]) { const k = new THREE.Mesh(new THREE.SphereGeometry(.028, 14, 10), km); k.position.set(w - .07, 1.0, s * .065); g.add(k); add(.02, .02, .05, w - .07, 1.0, s * .04, km); }
    const x = D.ax === 'x' ? D.m : D.c, z = D.ax === 'x' ? D.c : D.m; g.position.set(D.ax === 'x' ? D.m - w / 2 : D.c, 0, D.ax === 'x' ? D.c : D.m + w / 2); const base = D.ax === 'x' ? 0 : Math.PI / 2; g.rotation.y = base; scene.add(g);
    const box = D.ax === 'x' ? { x0: D.m - w / 2, x1: D.m + w / 2, z0: D.c - .02, z1: D.c + .02 } : { z0: D.m - w / 2, z1: D.m + w / 2, x0: D.c - .02, x1: D.c + .02 }; Object.assign(box, { y0: 0, y1: D.h, tag: 'door' });
    return { ...D, g, cube, base, box, x, z, w, a: 0, v: 0, to: 0, open: false, slots: [] };
  });
  return lvl;
}
function lightDoor(d) { const c = Math.cos(d.g.rotation.y), s = Math.sin(d.g.rotation.y), x = d.g.position.x + c * d.w / 2, z = d.g.position.z - s * d.w / 2, a = makeCube(), b = makeCube(); G.probes.at(x + s * .5, 1.2, z + c * .5, a); G.probes.at(x - s * .5, 1.2, z - c * .5, b); d.cube.forEach((v, i) => v.copy((i === 0 ? s > 0 : i === 1 ? s < 0 : i === 4 ? c > 0 : i === 5 ? c < 0 : true) ? a[i] : b[i])); }
function openDoor(d, p, kick) {
  d.open = true; d.box.off = true; const side = d.ax === 'x' ? Math.sign(p.z - d.z) : Math.sign(p.x - d.x); d.to = side * 1.75; d.k = kick ? 70 : 14; d.v = side * (kick ? 7 : 1.5); G.snd(kick ? 'door' : 'creak', d); G.dirty = true;
  for (const s of d.slots) { G.gore.dp.fill(0, s * 12, s * 12 + 12); } G.gore.dg.attributes.position.needsUpdate = true; d.slots.length = 0;
  if (kick) { G.noise(d, 8); shake(.5); for (const e of G.enemies) if (!e.dead && Math.hypot(e.pos.x - d.x, e.pos.z - d.z) < 1.25) { e.flashed(.35); e.flv.x -= 5; } for (let i = 0; i < 5; i++) G.gore.puff(new V(d.x + rr(-.3, .3), rr(.5, 1.6), d.z + rr(-.3, .3)), new V(rr(-.6, .6), rr(-.1, .4), rr(-.6, .6)), [.5, .45, .38], .15, 1.2, .35); }
}
const nearDoor = () => doors.find(d => { if (d.open) return false; const dx = d.x - P.pos.x, dz = d.z - P.pos.z, l = Math.hypot(dx, dz); return l < 1.5 && (-Math.sin(P.yaw) * dx - Math.cos(P.yaw) * dz) / (l || 1) > .45; });

/* ---- shells, dropped magazines, flashbangs ---- */
const bits = [], brass = new THREE.MeshStandardMaterial({ color: 0xb08a3c, metalness: .85, roughness: .32 }), shells = new THREE.InstancedMesh(new THREE.CylinderGeometry(.0042, .0046, .032, 8), brass, 90); shells.frustumCulled = false; shells.count = 0; scene.add(shells); let bang = null;
const bm = new THREE.Matrix4(), bq = new THREE.Quaternion(), one = new V(1, 1, 1);
function eject() { const x = view.eject.getWorldPosition(new V()), r = new V(1, 0, 0).applyQuaternion(cam.quaternion), v = r.multiplyScalar(rr(1.5, 2.6)).add(new V(rr(-.3, .3), rr(1, 1.9), rr(-.3, .3))).add(P.vel); if (bits.length >= 90) bits.shift(); bits.push({ x, o: x.clone().addScaledVector(v, -1 / 60), r: .006, e: new THREE.Euler(R() * 6, R() * 6, R() * 6), w: rr(12, 30), n: 0, s: 0 }); }
function stepBit(b, dt, bounce) { const k = b.g ? .8 : .998, v = new V().subVectors(b.x, b.o).multiplyScalar(k); b.o.copy(b.x); b.x.add(v); b.x.y -= 9.81 * dt * dt; b.g = false; const y = v.y, px = b.x.clone(); if (collide(b, G.solids)) { const n = px.sub(b.x); if (n.lengthSq() > 1e-12) { n.normalize(); const vn = v.dot(n); if (vn > 0) b.o.copy(b.x).sub(v.addScaledVector(n, -vn * (1 + bounce)).multiplyScalar(.75)); if (vn > .012) return true; } } return false; }
function stepBits(dt) {
  let n = 0; for (const b of bits) { if (!b.s) { const h = stepBit(b, dt, .45); if (h) { b.w = rr(-25, 25); if (b.n++ < 1) G.snd('shell', b.x); } const q = b.x.distanceToSquared(b.o) < 1e-7 && b.g; b.still = q ? (b.still || 0) + 1 : 0; if (b.still > 12) { b.s = 1; b.e.set(Math.PI / 2, 0, R() * 6); } else if (!b.g || h) { b.e.x += b.w * dt; b.e.z += b.w * .7 * dt; } } bm.compose(b.x, bq.setFromEuler(b.e), one); shells.setMatrixAt(n++, bm); } shells.count = n; shells.instanceMatrix.needsUpdate = true;
  if (bang) { bang.t -= dt; if (stepBit(bang, dt, .4)) G.snd('metal', bang.x, .5); bang.m.position.copy(bang.x); bang.m.rotation.x += dt * 9; if (bang.t < 0) explode(); }
}
function throwBang() { if (P.bangs < 1 || bang || P.reload > 0) return; P.bangs--; const d = cam.getWorldDirection(new V()), x = cam.position.clone().addScaledVector(d, .35), v = d.multiplyScalar(8.5).add(new V(0, 1.8, 0)).add(P.vel), m = new THREE.Mesh(new THREE.CylinderGeometry(.022, .022, .11, 12), brass.clone()); m.material.color.set(0x33362e); m.castShadow = true; scene.add(m); bang = { x, o: x.clone().addScaledVector(v, -1 / 60), r: .03, t: 1.5, m }; G.snd('click', null, 1.5); hud(); }
function explode() {
  const x = bang.x.clone(); x.y += .15; scene.remove(bang.m); bang = null; G.snd('bang', x); G.flashAt(x, 260); for (let i = 0; i < 12; i++) G.gore.puff(x, new V(rr(-3, 3), rr(0, 2), rr(-3, 3)), [.7, .7, .7], .35, 2.2, .5); G.noise(x, 10);
  const see = (p) => { const d = new V().subVectors(p, x), L = d.length(); return G.blocked(x, d.multiplyScalar(1 / L), L - .15) ? 0 : clamp(1.35 - L / 9, 0, 1); };
  for (const e of G.enemies) { if (e.dead) { if (e.pos.distanceTo(x) < 2.5) e.rag.blast(x, 9); continue; } const k = see(e.eye()); if (k > 0) e.flashed(k); }
  const k = see(cam.position), f = cam.getWorldDirection(new V()).dot(x.clone().sub(cam.position).normalize()); if (k > 0) { P.white = Math.max(P.white, k * (f > .2 ? 1 : .3)); G.snd('ring', null, k * (f > .2 ? 1 : .6)); } shake(1.2 * k + .2);
}

/* ---- shooting ---- */
let trauma = 0; const shake = k => trauma = Math.min(1, trauma + k * .5);
const mark = k => { const m = $('mark'); m.className = k ? 'k' : ''; m.animate([{ opacity: 1, transform: 'scale(.8)' }, { opacity: 0, transform: 'scale(1.25)' }], { duration: k ? 420 : 200 }); };
function fire() {
  if (P.reload > 0 || P.cool > 0) return; if (P.mag < 1) { G.snd('click', null, 1); P.cool = .25; if (P.res) reload(); return; }
  P.mag--; P.cool = .082; G.shots++; view.shoot(); eject(); G.snd('shot', null); G.noise(P.pos, 11); if (touch) navigator.vibrate?.(12); const a = view.ads;
  const m = view.muzzle.getWorldPosition(new V()); fl1.position.copy(m); fl1.intensity = 7; G.gore.puff(m, cam.getWorldDirection(new V()).multiplyScalar(1.5).add(new V(0, .3, 0)), [.5, .5, .52], .05, .9, .2);
  const d = cam.getWorldDirection(new V()), s = (.012 + P.speed * .006 + P.heat * .012) * (1 - a * .88); d.add(new V(rr(-s, s), rr(-s, s), rr(-s, s))).normalize(); P.heat = Math.min(1, P.heat + .16); P.kick += (.0125 + .004 * P.heat) * (1 - a * .2); P.kickY += rr(-.0055, .0055); shake(.09); round(cam.position.clone(), d, 1); hud();
}
function round(o, d, power) {                            // power drops as it goes through doors and people
  for (let pass = 0; pass < 4 && power > .2; pass++) {
    const h = rayBoxes(G.solids, o.x, o.y, o.z, d.x || 1e-6, d.y || 1e-6, d.z || 1e-6, 40), max = h ? h.t : 40; let best = null, who; for (const e of G.enemies) { const q = e.raycast(o, d, best ? best.t : max); if (q) { best = q; who = e; } }
    if (best) { const p = o.clone().addScaledVector(d, best.t), live = !who.dead; if (live) { G.hits++; mark(false); } who.hit(best, p, d, (best.zone === 'head' ? 190 : best.zone === 'torso' ? 42 : 25) * power, best.t); power *= .45; o = p.addScaledVector(d, .35); continue; }
    if (!h) return; const p = o.clone().addScaledVector(d, h.t), thin = h.box.tag === 'door'; const before = G.gore.di; G.gore.hole(h, p, d); if (thin) doors.find(x => x.box === h.box)?.slots.push(before % G.gore.MAX); G.gore.debris(p, h.n, thin ? 'wood' : h.box.tag); G.snd(h.box.tag === 'metal' ? 'metal' : 'wall', p); if (!thin) return; o = p.addScaledVector(d, .06); power *= .7;
  }
}
G.enemyRound = (o, d, L, who) => {
  const h = rayBoxes(G.solids, o.x, o.y, o.z, d.x || 1e-6, d.y || 1e-6, d.z || 1e-6, 40), t = h ? h.t : 40, top = new V(P.pos.x, P.eye + .05, P.pos.z), bot = new V(P.pos.x, .2, P.pos.z), on = new V(), k = new THREE.Ray(o, d).distanceSqToSegment(bot, top, on);
  if (!P.dead && k < .055 && on.distanceTo(o) < t) return hurt(rr(9, 16) * (.6 + G.diff * .4), who);
  if (h) { const p = o.clone().addScaledVector(d, h.t); G.gore.hole(h, p, d); G.gore.debris(p, h.n, h.box.tag); G.snd('wall', p); } if (k < 1) shake(.12);
};
function hurt(n, who) {
  P.hp -= n; P.hurtT = 0; P.pain = Math.min(1, P.pain + .5); P.kick += rr(-.02, .04); P.kickY += rr(-.035, .035); shake(.7); G.snd('hurt'); if (touch) navigator.vibrate?.(45); hud();
  if (P.hp <= 0) { P.dead = true; P.deadT = 0; P.fall = R() < .5 ? -1 : 1; G.snd('ring', null, .8); setTimeout(() => finish(false), 2600); }
}
function reload() { if (P.reload > 0 || P.mag > 30 || !P.res || P.dead) return; P.reload = .0001; P.aim = false; $('bAim').classList.remove('on'); P.rl = 0; }

/* ---- screen text ---- */
function hud() { const n = G.enemies.filter(e => !e.dead).length; $('foes').textContent = n ? n + (n > 1 ? ' hostiles left' : ' hostile left') : 'House clear'; $('mag').textContent = P.mag; $('res').textContent = P.res; $('bangs').textContent = P.bangs + (P.bangs === 1 ? ' flashbang' : ' flashbangs'); $('ammo').classList.toggle('low', P.mag < 8); $('life').firstElementChild.style.width = Math.max(0, P.hp) + '%'; }
function menu(head, sub, go, stats) { $('head').textContent = head; $('sub').textContent = sub; $('go').textContent = go; $('stats').hidden = !stats; if (stats) { $('stats').replaceChildren(...stats.flatMap(([k, v]) => { const d = document.createElement('dd'), t = document.createElement('dt'); d.textContent = v; t.textContent = k; return [d, t]; })); $('stats').style.gridAutoFlow = 'column'; $('stats').style.gridTemplateRows = 'auto auto'; } $('menu').classList.remove('off'); $('hud').hidden = true; document.exitPointerLock?.(); keys.clear(); P.fire = false; }
function finish(won) { if (G.state !== 'play') return; G.state = 'over'; const t = G.time - G.t0, s = `${t / 60 | 0}:${String(t % 60 | 0).padStart(2, '0')}`; if (won) G.snd('win'); menu(won ? 'House clear' : 'You were killed', won ? 'Every hostile is down.' : `${G.enemies.filter(e => !e.dead).length} still inside.`, won ? 'Run it again' : 'Try again', [['Time', s], ['Kills', G.kills], ['Headshots', G.heads], ['Accuracy', (G.shots ? Math.min(100, Math.round(G.hits / G.shots * 100)) : 0) + '%']]); $('diff').hidden = false; }
function pause() { if (G.state !== 'play' || P.dead) return; G.state = 'pause'; menu('Paused', 'The house will wait.', 'Resume'); $('diff').hidden = true; }

function reset() {
  for (const e of G.enemies) e.remove(); G.enemies.length = 0; G.gore.clear(); bits.length = 0; if (bang) { scene.remove(bang.m); bang = null; }
  for (const d of doors) { d.open = false; d.box.off = false; d.a = d.v = d.to = 0; d.g.rotation.y = d.base; d.slots.length = 0; lightDoor(d); }
  Object.assign(P, { yaw: START.yaw, pitch: 0, eye: 1.64, hp: 100, mag: 31, res: 120, bangs: 2, reload: 0, cool: 0, heat: 0, kick: 0, kickY: 0, pain: 0, white: 0, hurtT: 99, dead: false, aim: false, duck: false, fire: false, lean: 0, step: 0, speed: 0 }); P.pos.set(START.x, 0, START.z); P.vel.set(0, 0, 0);
  G.diff = +document.querySelector('[name=d]:checked').value; Object.assign(G, { kills: 0, heads: 0, shots: 0, hits: 0, t0: G.time, slow: 0 });
  for (const s of SPAWNS) { const at = [...s.at].sort(() => R() - .5); if (s.room === 'hall') G.enemies.push(new Enemy(G, asset, s.at[0], s.at[1])); else for (let i = 0; i < s.n; i++) G.enemies.push(new Enemy(G, asset, at[i], R() < .45 ? at[i + 1] : null)); }
  $('bAim').classList.remove('on'); $('bDuck').classList.remove('on'); hud();
}

/* ---- input ---- */
const keys = new Set(), stick = { id: null, x: 0, y: 0 }, looks = new Map(); let ldx = 0, ldy = 0;
addEventListener('keydown', e => { if (G.state !== 'play') return; const k = e.code; if (/Space|Arrow|Tab/.test(k)) e.preventDefault(); if (e.repeat) return; keys.add(k); if (k === 'KeyR') reload(); if (k === 'KeyE' || k === 'Space') kickDoor(); if (k === 'KeyG') throwBang(); if (k === 'KeyC' || k === 'ControlLeft') P.duck = !P.duck; if (k === 'KeyF') { torch.visible = !torch.visible; G.snd('click'); } if (k === 'Escape' || k === 'KeyP') pause(); });
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); pause(); }); document.addEventListener('visibilitychange', () => document.hidden && pause()); addEventListener('contextmenu', e => e.preventDefault());
const kickDoor = () => { const d = nearDoor(); if (d && !P.dead) openDoor(d, P.pos, true); };
const look = (dx, dy, k) => { ldx += dx; ldy += dy; const z = 1 - view.ads * .45; P.yaw -= dx * k * z; P.pitch = clamp(P.pitch - dy * k * z, -1.45, 1.45); };
const cv = $('view'); let locked = false; document.addEventListener('pointerlockchange', () => { const was = locked; locked = document.pointerLockElement === cv; if (was && !locked && G.state === 'play') pause(); });
if (!touch) {
  let dragging = false; cv.addEventListener('mousedown', e => { if (G.state !== 'play') return; if (!locked) { lock(); } if (e.button === 2) P.aim = true; else if (e.button === 0) { P.fire = true; } dragging = true; }); addEventListener('mouseup', e => { if (e.button === 2) P.aim = false; else P.fire = false; dragging = false; });
  addEventListener('mousemove', e => { if (G.state === 'play' && !P.dead && (locked || !canLock)) look(clamp(e.movementX, -250, 250), clamp(e.movementY, -250, 250), .0019); });
}
let canLock = true; const lock = () => { if (touch || !canLock) return; try { const p = cv.requestPointerLock(); p?.catch?.(() => { canLock = false; }); } catch { canLock = false; } };
if (touch) {
  const sens = () => { let k = .0052; if (G.onTarget) k *= .5; return k; };
  cv.addEventListener('pointerdown', e => { if (G.state !== 'play') return; cv.setPointerCapture(e.pointerId); if (e.clientX < innerWidth * .42 && stick.id == null) { stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY; const s = $('stick').style; s.left = e.clientX - 56 + 'px'; s.top = e.clientY - 56 + 'px'; s.bottom = 'auto'; } else looks.set(e.pointerId, [e.clientX, e.clientY]); });
  const mv = e => { if (e.pointerId === stick.id) { let x = (e.clientX - stick.ox) / 50, y = (e.clientY - stick.oy) / 50; const l = Math.hypot(x, y); stick.run = l > 1.5 && y < -1; if (l > 1) { x /= l; y /= l; } stick.x = x; stick.y = y; $('stick').firstElementChild.style.transform = `translate(${x * 40}px,${y * 40}px)`; } const q = looks.get(e.pointerId); if (q && G.state === 'play' && !P.dead) { look(e.clientX - q[0], e.clientY - q[1], sens()); q[0] = e.clientX; q[1] = e.clientY; } };
  const up = e => { if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; stick.run = false; const s = $('stick'); s.removeAttribute('style'); s.firstElementChild.style.transform = ''; } looks.delete(e.pointerId); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  const btn = (id, dn, upf, drag) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); if (drag) looks.set(e.pointerId, [e.clientX, e.clientY]); dn(b); }); if (upf) for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, () => upf(b)); };
  btn('bFire', b => { P.fire = true; b.classList.add('on'); }, b => { P.fire = false; b.classList.remove('on'); }, true); btn('bAim', b => b.classList.toggle('on', P.aim = !P.aim), null, true); btn('bReload', reload); btn('bBang', throwBang); btn('bDuck', b => b.classList.toggle('on', P.duck = !P.duck)); btn('bDoor', kickDoor);
}
$('bPause').addEventListener('click', pause);
$('go').addEventListener('click', () => { snd.start(); if (G.state !== 'pause') reset(); G.state = 'play'; $('menu').classList.add('off'); $('hud').hidden = false; $('go').blur(); lock(); if (touch) { try { document.documentElement.requestFullscreen?.()?.then(() => screen.orientation?.lock?.('landscape')?.catch(() => {})).catch(() => {}); } catch { } } });

/* ---- player ---- */
function player(dt) {
  const k = (...c) => c.some(x => keys.has(x)) ? 1 : 0; let mx = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + stick.x, mz = k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp') + stick.y; const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; } if (P.dead) mx = mz = 0;
  const run = (k('ShiftLeft', 'ShiftRight') || stick.run) && mz < -.5 && !P.aim && !P.duck && !P.fire && P.reload <= 0, top = P.duck ? 1.5 : P.aim ? 1.8 : run ? 4.7 : 3.0, c = Math.cos(P.yaw), s = Math.sin(P.yaw), q = 1 - Math.exp(-11 * dt);
  P.vel.x += ((mx * c + mz * s) * top - P.vel.x) * q; P.vel.z += ((-mx * s + mz * c) * top - P.vel.z) * q; P.pos.addScaledVector(P.vel, dt); const bx = P.pos.x, bz = P.pos.z; G.pushOut(P.pos, .27); for (const e of G.enemies) if (!e.dead) { const dx = P.pos.x - e.pos.x, dz = P.pos.z - e.pos.z, d = Math.hypot(dx, dz); if (d < .55 && d > .01) { P.pos.x = e.pos.x + dx / d * .55; P.pos.z = e.pos.z + dz / d * .55; } } G.pushOut(P.pos, .27);
  P.speed = Math.hypot(P.vel.x, P.vel.z); P.step += P.speed * dt; if (P.step > (run ? 1.15 : .82)) { P.step = 0; G.snd('step', null, P.duck ? .35 : run ? 1.5 : .8); if (!P.duck) G.noise(P.pos, run ? 5 : 1.6); }
  P.eye += ((P.duck ? 1.02 : 1.64) - P.eye) * (1 - Math.exp(-10 * dt)); P.cool -= dt; P.heat = Math.max(0, P.heat - dt * 2); if (P.fire && !P.dead) fire();
  if (P.reload > 0) { const was = P.reload; P.reload += dt / 2.1; const at = (t, f) => was < t && P.reload >= t && f(); at(.16, () => G.snd('click', null, 1)); at(.6, () => G.snd('click', null, 1.5)); at(.8, () => G.snd('click', null, 1.2)); at(.66, () => { const n = Math.min((P.mag ? 31 : 30) - P.mag, P.res); P.mag += n; P.res -= n; hud(); }); if (P.reload >= 1) P.reload = 0; }
  P.hurtT += dt; if (P.hurtT > 5 && P.hp < 60 && !P.dead) { P.hp = Math.min(60, P.hp + dt * 7); $('life').firstElementChild.style.width = P.hp + '%'; } P.pain = Math.max(0, P.pain - dt * .9); P.white = Math.max(0, P.white - dt * (P.white > .5 ? .22 : .4)); if (P.hp < 35 && !P.dead) { P.bt = (P.bt || 0) - dt; if (P.bt < 0) { P.bt = .85; G.snd('beat'); } }
  P.pitch = clamp(P.pitch + P.kick * Math.min(1, dt * 22), -1.45, 1.45); P.yaw += P.kickY * Math.min(1, dt * 22); P.kick *= Math.exp(-22 * dt); P.kickY *= Math.exp(-22 * dt);
  trauma = Math.max(0, trauma - dt * 1.7); const t = G.time, sh = trauma * trauma, bob = Math.min(1, P.speed / 3) * (1 - view.ads * .7); let y = P.eye + Math.sin(view.bob * 2) * .016 * bob, roll = -mx * .012 + Math.sin(view.bob) * .004 * bob; let pit = P.pitch;
  if (P.dead) { P.deadT += dt; const f = THREE.MathUtils.smoothstep(Math.min(1, P.deadT / .85), 0, 1); y = P.eye + (.17 - P.eye) * f * f; roll += P.fall * 1.25 * f; pit = P.pitch * (1 - f) + .12 * f; }
  cam.position.set(P.pos.x, y, P.pos.z); cam.rotation.set(pit + Math.sin(t * 61) * sh * .035, P.yaw + Math.sin(t * 53 + 2) * sh * .035, roll + Math.sin(t * 47 + 4) * sh * .05); cam.updateMatrixWorld(true);
  const f = cam.getWorldDirection(new V()), w = rayBoxes(G.solids, cam.position.x, cam.position.y, cam.position.z, f.x || 1e-6, f.y || 1e-6, f.z || 1e-6, .85); view.gun.visible = view.root.visible = !P.dead;
  view.update(dt, { aim: P.aim && P.reload <= 0 && !P.dead, speed: P.speed, dx: ldx * .004, dy: ldy * .004, wall: w ? 1 - w.t / .85 : 0, sprint: run && P.speed > 3.4, reload: P.reload, fire: P.fire }); ldx = ldy = 0;
  G.probes.at(P.pos.x, P.eye - .2, P.pos.z, view.cube, .2); const fov = baseFov * (1 - view.ads * .24); if (Math.abs(fov - cam.fov) > .01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  /* light bouncing back off whatever the torch is pointed at */
  const fh = torch.visible && rayBoxes(G.solids, cam.position.x, cam.position.y, cam.position.z, f.x || 1e-6, f.y || 1e-6, f.z || 1e-6, 12); if (fh) { spill.position.copy(cam.position).addScaledVector(f, Math.max(.15, fh.t * .55)); spill.intensity = .2 * fh.t; } else spill.intensity = 0;
  torch.intensity += (27 * clamp((fh ? fh.t : 9) / 2.6, .1, 1) ** 1.3 - torch.intensity) * (1 - Math.exp(-12 * dt));   // like your eyes adjusting up close
  torch.position.z = -.72 + .6 * Math.min(1, view.pull * 1.5);
  const d = nearDoor(); $('bDoor').hidden = !d; $('hint').textContent = P.dead ? '' : d && !touch ? 'E to kick the door' : P.mag < 1 && !P.reload ? (P.res ? 'Reload' : 'Out of ammunition') : ''; $('place').textContent = roomAt(P.pos.x, P.pos.z)?.name || ''; $('cross').style.opacity = view.ads > .4 || P.dead ? 0 : 1; $('cross').style.setProperty('--g', 6 + P.speed * 3 + P.heat * 12 + 'px');
  G.onTarget = false; if (touch) for (const e of G.enemies) if (!e.dead && e.sees !== undefined) { const a = new V(e.pos.x, 1.35, e.pos.z).sub(cam.position), L = a.length(); if (a.multiplyScalar(1 / L).dot(f) > Math.cos(.05 + .3 / L) && !G.blocked(cam.position, a, L - .4)) G.onTarget = true; }
}

function world(dt) {
  G.time += dt; for (const d of doors) if (d.open && (Math.abs(d.v) > .01 || Math.abs(d.to - d.a) > .01)) { d.v += (d.to - d.a) * d.k * dt; d.v *= Math.exp(-(d.k > 20 ? 7 : 6) * dt); d.a += d.v * dt; if (Math.abs(d.a) > 1.85) { d.a = 1.85 * Math.sign(d.a); d.v *= -.3; } d.g.rotation.y = d.base + d.a; lightDoor(d); }
  for (const e of G.enemies) e.update(dt); G.gore.update(dt, cam); stepBits(dt); fl1.intensity *= Math.exp(-38 * dt); fl2.intensity *= Math.exp(-26 * dt); if (fl1.intensity < .05) fl1.intensity = 0; if (fl2.intensity < .05) fl2.intensity = 0;
  if (tv) { tv.offset.set(R(), R()); } snd.listen(P.pos.x, P.pos.z, P.yaw);
}
let last = 0, slowT = 0, frames = 0, acc = 0;
function frame(now) {
  requestAnimationFrame(frame); const raw = Math.min(.25, (now - last) / 1000 || 0); last = now; let dt = Math.min(.05, raw);
  if (G.state === 'play' || G.state === 'over') { if (G.slow > 0) { G.slow -= dt; dt *= .28; } if (G.state === 'play') player(dt); world(dt); } else if (G.state === 'menu') { cam.position.set(.35 + Math.sin(now / 5200) * .08, 1.5, 12.2); cam.rotation.set(-.04, .05 + Math.sin(now / 7000) * .05, 0); cam.updateMatrixWorld(); for (const e of G.enemies) e.rag ? 0 : 0; G.gore.update(0, cam); }
  if (G.state === 'pause') { if (frames++ % 20) return; }
  draw(now);
  /* keep it smooth: drop resolution when the phone can't hold ~45fps */
  if (G.state === 'play' && !document.hidden) { acc += raw; if (++frames % 60 === 0) { const fps = 60 / acc; acc = 0; if (fps < 42 && ratio > .7) { ratio = Math.max(.7, ratio * .86); size(); } } }
}
function draw(now) { film.uniforms.t.value = now / 1000 % 10; film.uniforms.hurt.value = P.dead ? 1 : clamp((1 - P.hp / 75) * .75 + (P.pain || 0) * .5, 0, 1) || 0; film.uniforms.white.value = Math.pow(P.white || 0, 1.5); composer.render(); }
Object.assign(G, { cam, renderer, composer, draw, world, playerStep: player, reset, doors: () => doors, throwBang, round, openDoor, torch });

/* ---- load ---- */
(async () => {
  const bar = v => $('bar').firstElementChild.style.width = v * 100 + '%';
  const A = 'assets/', [glb, buf, nrm, ...imgs] = await Promise.all([new GLTFLoader().loadAsync(A + 'soldier.glb'), fetch(A + 'bake.bin').then(r => { if (!r.ok) throw Error('light data missing'); return r.arrayBuffer(); }), loadTexture(A + 'merc-normal.jpg'), ...['a', 'b', 'c'].map(k => loadTexture(A + `merc-${k}.jpg`, 1))]); bar(.3);
  nrm.flipY = false; imgs.forEach(t => t.flipY = false); asset = { scene: glb.scene, animations: glb.animations, normal: nrm, skins: imgs.map(t => t.image) };
  const M = await houseMaterials(renderer.capabilities.getMaxAnisotropy(), v => bar(.3 + v * .5)), level = buildLevel(); tv = M.tv.userData.tex;
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .35;
  G.probes = new Probes(houseMeshes(level, M, new Uint8Array(buf), scene)); doors = makeDoors(level, M.white); walls = level.solids.filter(s => s.tag === 'wall'); level.solids.push(...doors.map(d => d.box)); walls.push(...doors.map(d => d.box)); G.solids = level.solids; G.sight = level.solids.filter(s => s.tag !== 'floor' && s.tag !== 'ceil');
  G.nav = new Nav(level.solids.filter(s => s.tag !== 'door')); G.gore = new Gore(scene, level, G.probes);
  const arms = clone(glb.scene), mix = new THREE.AnimationMixer(arms); mix.clipAction(glb.animations.find(a => a.name === 'TPose')).play(); mix.update(0); let am; arms.traverse(o => { if (o.isSkinnedMesh) { if (/Mesh/.test(o.name)) am = o; else o.visible = false; } });
  view = G.view = new ViewModel(cam, arms, bonesOf(arms), am, new THREE.MeshStandardMaterial({ map: imgs[2], normalMap: nrm, roughness: .8 }));
  bar(.9); await new Promise(r => setTimeout(r)); reset(); view.gun.visible = view.root.visible = false; cam.position.set(.35, 1.5, 12.2); cam.rotation.set(-.04, .05, 0); cam.updateMatrixWorld(true); torch.visible = true; G.world(.016); draw(0); bar(1); $('bar').hidden = true; $('go').disabled = false; $('go').textContent = 'Enter the house'; G.state = 'menu'; requestAnimationFrame(frame);
})().catch(e => { console.error(e); $('go').textContent = 'Could not load'; $('sub').textContent = 'Something failed to load (' + e.message + '). Reload the page to try again.'; });
