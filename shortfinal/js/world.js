// Puts the scene together: loads the data, sets up a flight's light and weather, and renders it.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { air, buildSky, makeDome } from './atmos.js';
import { Ground, buildTerrain, digitsTexture } from './terrain.js';
import { loadTrees, buildTrees, buildBuildings, buildLights, buildFurniture, splatShadows } from './scenery.js';
import { Clouds, Snow, Puffs, Skids } from './weather.js';
import { JetModel, parkedJet } from './jet.js';
import { RWY, clamp } from './physics.js';

class ScenePass extends Pass { // outside world first, then the cockpit on a fresh depth buffer
  constructor(w) { super(); this.w = w; this.needsSwap = false; }
  render(r, wb, rb) { const w = this.w; r.autoClear = false; r.setRenderTarget(rb); r.clear(true, true, true); r.render(w.scene, w.camera); if (w.inner && w.inner.on) { r.clearDepth(); r.render(w.inner.scene, w.inner.camera); } r.autoClear = true; }
}
const FILM = {
  uniforms: { tDiffuse: { value: null }, uExp: { value: 1 }, uT: { value: 0 }, uFade: { value: 0 }, uVig: { value: 0.22 }, uRes: { value: new THREE.Vector2(1, 1) }, uShock: { value: 0 }, uWarm: { value: new THREE.Vector3(1, 1, 1) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
  fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uExp,uT,uFade,uVig,uShock; uniform vec2 uRes; uniform vec3 uWarm;
  vec3 aces(vec3 c){ mat3 a=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); c=a*c; c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(b*c,0.,1.); }
  float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  void main(){ vec2 u=vUv; vec3 c=texture2D(tDiffuse,u).rgb; if(uShock>0.){ vec2 o=(u-.5)*uShock*.012; c.r=texture2D(tDiffuse,u+o).r; c.b=texture2D(tDiffuse,u-o).b; }
    c*=uExp*uWarm*1.55; vec2 q=(u-.5)*vec2(1.,.82); c*=1.-uVig*smoothstep(.12,.62,dot(q,q)*2.2); c=aces(c); c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c)); c+=(h(gl_FragCoord.xy+fract(uT)*61.)-.5)*.014; c=mix(c,vec3(0.),uFade); gl_FragColor=vec4(c,1.); }` };

export const FLIGHTS = {
  morning: { name: 'First light', sunAz: -84, sunEl: 9.5, haze: 7e-6, cirrus: 0.75, wind: { from: 210, kt: 6, turb: 0.15 }, mist: { d: 2.6e-4, h: 42, base: -14 }, clouds: { n: 16, cover: 0.55, base: 2300, over: 'peaks' }, metar: 'KJAC 091353Z 21006KT 50SM FEW120 M02/M04 A3021', tower: 't_clear' },
  cross: { name: 'Crosswind', sunAz: 52, sunEl: 27, haze: 9e-6, cirrus: 0.4, wind: { from: 260, kt: 22, gust: 33, turb: 1.25, rotor: 0.8 }, clouds: { n: 40, cover: 0.85, base: 1750, over: 'all' }, metar: 'KJAC 082053Z 26022G33KT 30SM SCT058 BKN120 12/M01 A2988', tower: 't_wind' },
  snow: { name: 'Snow showers', sunAz: 10, sunEl: 20, haze: 1.1e-5, cirrus: 0, grey: 1, gain: 0.62, wind: { from: 160, kt: 8, turb: 0.45 }, deck: { base: 130, top: 1250, d: 0.020, rough: 46 }, fog: { d: 7.5e-4, h: 1500, base: 0 }, snow: 1, mu: 0.30, clouds: { n: 0 }, metar: 'KJAC 161553Z 16008KT 1 1/2SM -SN OVC004 M04/M05 A2979', tower: 't_snow' },
  night: { name: 'Night', sunAz: 70, sunEl: 38, haze: 5e-6, cirrus: 0.12, night: true, wind: { from: 0, kt: 0, turb: 0.05 }, clouds: { n: 0 }, metar: 'KJAC 100353Z 00000KT 50SM CLR M01/M05 A3024', tower: 't_night' },
  engine: { name: 'One engine out', sunAz: 47, sunEl: 7, haze: 1.3e-5, cirrus: 1, wind: { from: 200, kt: 9, turb: 0.4 }, clouds: { n: 26, cover: 0.7, base: 2050, over: 'all' }, engOut: 0, metar: 'KJAC 090053Z 20009KT 40SM FEW070 SCT200 08/M02 A3002', tower: 't_eng' },
};

export class World {
  constructor(canvas, { touch = false, quality = 1 } = {}) {
    this.touch = touch; this.q = quality; const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.Fog(0, 1, 2); this.camera = new THREE.PerspectiveCamera(50, 1, 1.2, 160000);
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: touch ? 2 : 4 }); this.composer = new EffectComposer(r, rt); this.composer.addPass(new ScenePass(this)); this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.35, 0.55, 1.0); this.composer.addPass(this.bloom); this.film = new ShaderPass(FILM); this.composer.addPass(this.film);
    this.pr = Math.min(window.devicePixelRatio || 1, touch ? 1.75 : 2) * quality; this.time = 0;
  }
  async load(base, onStep = () => {}) {
    const meta = this.meta = await (await fetch(base + 'meta.json')).json(), L = new THREE.TextureLoader(), maxA = this.renderer.capabilities.getMaxAnisotropy(), small = this.touch, tex = this.tex = {};
    let done = 0; const small4k = new Set(), names = ['c_far', 'm_far', 'c_mid', 'm_mid', 'c_near', 'm_near', 'c_apt', 'd_sage', 'd_asph', 'noise', 'trees_atlas', 'vol'], total = names.length + 3, step = (w) => onStep(++done / total, w);
    await Promise.all([...names.map(async (n) => {
      let t = await L.loadAsync(base + n + (n === 'noise' || n === 'trees_atlas' || n === 'vol' ? '.png' : '.jpg')); const srgb = n[0] === 'c';
      if (small && t.image.width >= 4096 && n !== 'c_apt') { const c = document.createElement('canvas'), k = n === 'c_near' ? 0.75 : 0.625; c.width = t.image.width * k; c.height = t.image.height * k; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(t.image, 0, 0, c.width, c.height); t = new THREE.CanvasTexture(c); small4k.add(t); }
      t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = n === 'vol' ? 1 : Math.min(maxA, srgb ? (small ? 6 : 12) : 4); if (n[0] === 'd' || n === 'noise') t.wrapS = t.wrapT = THREE.RepeatWrapping; if (n === 'trees_atlas') t.flipY = true; tex[n] = t; t.onUpdate = () => { if (small4k.has(t)) { const c = t.image; setTimeout(() => { c.width = c.height = 1; }); } /* the GPU has it now, so free the phone's copy */ }; step(n);
    }), (this.ground = new Ground()).load(base, meta).then(() => step('heights')), loadTrees(base, meta).then((t) => { this.treeData = t; step('trees'); })]);
    air.uNoise.value = tex.noise; tex.digits = digitsTexture(); await new Promise((r) => setTimeout(r)); this.build(); step('done');
  }
  build() {
    const s = this.scene, g = this.ground; this.dome = makeDome(); s.add(this.dome); this.terrain = buildTerrain(g, this.tex, { detail: this.touch ? 0.62 : 1.1 }); s.add(this.terrain); this.tu = this.terrain.userData.uni;
    this.trees = buildTrees(this.treeData, g, this.tex, this.tu.uSkyAmb, { reach: this.touch ? 6000 : 9000 }); s.add(this.trees);
    this.blds = buildBuildings(this.meta, g); s.add(this.blds); this.lights = buildLights(g); s.add(this.lights); this.furn = buildFurniture(g); s.add(this.furn);
    this.jet = new JetModel({ tex: this.touch ? 2048 : 4096 }); s.add(this.jet.root);
    this.jet.update({ flap: 0, ail: 0, el: 0, rud: 0, spoil: 0, gspl: false, lift: 0, n1: [0, 0], rev: [0, 0], gear: 1, strut: [0.25, 0.33, 0.33], spin: [0, 0, 0], steer: 0 }, 0, 0);
    const pk = parkedJet(this.jet); this.parked = new THREE.Group(); for (const [x, z] of [[-196, -1260], [-196, -1356], [-194, -1638]]) { const c = pk.clone(); c.rotation.y = Math.PI / 2; c.position.set(x, g.terrain(x, z) + 3.27, z); this.parked.add(c); } s.add(this.parked);
    this.parked.add(bizJets(g));
    { /* throws the jet's shadow while the jet itself is hidden, as in the cockpit */ const m = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, fog: false }); this.proxy = new THREE.Group(); for (const o of pk.children) { const q = new THREE.Mesh(o.geometry, m); q.castShadow = true; q.frustumCulled = false; this.proxy.add(q); } s.add(this.proxy); } this.skids = new Skids(); s.add(this.skids.mesh);
    const sun = this.sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.mapSize.set(this.touch ? 1024 : 2048, this.touch ? 1024 : 2048); const c = sun.shadow.camera; c.left = c.bottom = -23; c.right = c.top = 23; c.near = 1; c.far = 900;  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; s.add(sun, sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1); s.add(this.hemi);
    this.clouds = new Clouds(this.tex.vol, this.touch); s.add(this.clouds.group); this.snow = new Snow(this.touch ? 2500 : 6000); s.add(this.snow.points); this.puffs = new Puffs(this.tex.noise); s.add(this.puffs.mesh);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
  }
  setFlight(id) {
    const f = this.flight = { ...FLIGHTS[id], id }, sky = buildSky(f), sunE = sky.sun, s = this.scene; this.light = sky; const U = this.tu, night = !!f.night;
    air.uHaze.value.set(f.fog ? f.fog.d : f.haze * 1.3, f.fog ? f.fog.h : 1300, f.fog ? f.fog.base : 0, 1); air.uSnow.value = f.snow || 0; air.uWet.value = f.snow ? 0.25 : 0; air.uNight.value = night ? 1 : 0; U.uNight.value = night ? 1 : 0;
    if (f.deck) for (let k = 0; k < 3; k++) { sky.sky[k] *= 0.74; } const lum = (c) => c[0] * 0.25 + c[1] * 0.6 + c[2] * 0.15, Eg = lum(sunE) * Math.max(sky.dir.y, 0) + lum(sky.sky); this.exposure = night ? 12 : (f.deck ? 1.42 : 2.35) / Math.pow(Eg, 0.88); this.film.uniforms.uExp.value = this.exposure; this.film.uniforms.uWarm.value.set(...(f.snow ? [0.99, 1, 1.02] : [1, 1, 1]));
    U.uSkyAmb.value.setRGB(...sky.sky); const gal = f.snow ? 0.7 : 0.1; U.uGroundAmb.value.setRGB(...[0, 1, 2].map((k) => (sunE[k] * sky.dir.y + sky.sky[k]) * gal * [1.1, 1, 0.9][k]));
    if (f.mist) { /* valley fog along the river, a thin exponential layer */ air.uHaze.value.w = 1; } air.uHazeCol.value.setRGB(0, 0, 0);
    if (f.deck) { const d = f.deck, c = sky.sky; air.uDeck.value.set(d.base, d.top, d.d, d.rough); air.uDeckLow.value.setRGB(c[0] * 0.295, c[1] * 0.30, c[2] * 0.31); air.uHaze.value.w = 0; air.uHazeCol.value.setRGB(c[0] * 0.285, c[1] * 0.293, c[2] * 0.305); air.uDeckTop.value.setRGB(c[0] * 0.62, c[1] * 0.64, c[2] * 0.67); } else air.uDeck.value.set(1e5, 1e5 + 1, 0, 0);
    this.dome.material.uniforms.uCirrus.value = f.cirrus; this.dome.material.uniforms.uDisc.value = f.deck ? 0 : 1; this.dome.material.uniforms.uStars.value = night ? 0.05 : 0; this.dome.material.uniforms.uSkyAmb.value.setRGB(...sky.sky);
    const sp = this.ground.light(sky.dir, splatShadows(this.treeData, this.blds.userData.list)); U.uL0.value = sp.far; U.uL1.value = sp.mid; U.uL2.value = sp.near; U.uObj.value = sp.obj;
    this.sun.color.setRGB(...sunE.map((x) => x / Math.max(...sunE, 1e-6))); this.sun.intensity = Math.max(...sunE); this.hemi.intensity = night ? 1 : 0.0; this.hemi.color.setRGB(...sky.sky); this.hemi.groundColor.copy(U.uGroundAmb.value);
    this.blds.userData.night(night ? 0.20 : f.snow ? 0.25 : 0); this.furn.userData.night(night ? 0.10 : 0); const g = night ? 0.15 : f.snow ? 1.1 : sky.dir.y < 0.2 ? 1.15 : 1.5; this.lampDay = night ? 0 : f.snow ? 0.6 : 1; for (const p of [this.lights, this.jet.lp]) { p.material.uniforms.uGain.value = g; p.material.uniforms.uDay.value = this.lampDay; }
    this.bloom.strength = night ? 0.5 : f.snow ? 0.3 : 0.16; this.bloom.threshold = 2.2 / this.exposure * (night ? 0.3 : f.snow ? 0.7 : 1); this.bloom.radius = 0.6;
    // reflections: the sky over a ground-coloured floor
    const es = new THREE.Scene(), d = makeDome(); d.material.uniforms.uCirrus.value = 0; d.material.uniforms.uDisc.value = 0; es.add(d); const gm = new THREE.Mesh(new THREE.CircleGeometry(60, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ fog: false })); gm.material.color.copy(U.uGroundAmb.value).multiplyScalar(0.3183); gm.position.y = -1.5; es.add(gm); if (this.env) this.env.dispose(); this.env = this.pmrem.fromScene(es, 0, 0.1, 200); s.environment = this.env.texture; s.environmentIntensity = 1;
    this.clouds.set(f, sky); this.snow.points.visible = !!f.snow; this.snow.tint(sky.sky); this.puffs.tint(sunE, sky); this.time = 0;
  }
  shift(k) { const c = this.camera; if ((this.sk || 0) === k) return; this.sk = k; if (k) c.setViewOffset(this.w, this.h, this.w * k, 0, this.w, this.h); else c.clearViewOffset(); }
  resize(w, h) { this.sk = 0; this.camera.clearViewOffset(); this.w = w; this.h = h; this.renderer.setPixelRatio(this.pr); this.renderer.setSize(w, h, false); this.composer.setPixelRatio(this.pr); this.composer.setSize(w, h); this.bloom.resolution.set(w * this.pr, h * this.pr); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.film.uniforms.uRes.value.set(w, h); }
  // pose: jet position/quaternion already applied to this.jet.root
  update(dt, wind, showJet = true) {
    this.time += dt; air.uTime.value = this.time; const cam = this.camera; cam.updateMatrixWorld(); const px = this.h * this.pr / (2 * Math.tan(cam.fov * Math.PI / 360)); this.lights.material.uniforms.uPx.value = this.jet.lp.material.uniforms.uPx.value = px;
    air.uWindOff.value.x += wind[0] * dt; air.uWindOff.value.y += wind[2] * dt; this.trees.userData.update(cam); this.furn.userData.update(this.time, wind); this.furn.visible = cam.position.length() < 9000;
    for (const p of this.parked.children) p.visible = cam.position.distanceTo(p.position) < 5000;
    this.proxy.visible = showJet && !this.jet.root.visible; if (this.proxy.visible) { this.proxy.position.copy(this.jet.root.position); this.proxy.quaternion.copy(this.jet.root.quaternion); } const jp = this.jet.root.position, low = jp.y - this.ground.height(jp.x, jp.z), sun = this.sun, useS = showJet && !this.flight.deck && !this.flight.night; sun.castShadow = useS; sun.target.position.copy(jp); sun.position.copy(jp).addScaledVector(this.light.dir, 60); const far = 60 + clamp((low + 26) / Math.max(this.light.dir.y, 0.1) + 60, 60, 1140); if (Math.abs(sun.shadow.camera.far - far) > 30) { sun.shadow.camera.far = far; sun.shadow.camera.updateProjectionMatrix(); }
    const U = this.tu, sm = sun.shadow; U.uShadowOn.value = useS && sm.map ? 1 : 0; if (sm.map) { U.uShadow.value = sm.map.texture; U.uShadowM.value = sm.matrix; }
    const on = this.lampOn === undefined ? 1 : this.lampOn, q = this.jet.root.quaternion, v = this._v || (this._v = new THREE.Vector3()); U.uLampDir.value.set(0, -0.06, -1).applyQuaternion(q).normalize(); const dark = this.flight.night ? 1 : this.flight.snow ? 1 : 0; [[2.35, -0.72, -3.35], [-2.35, -0.72, -3.35]].forEach((p, i) => { v.set(...p).applyQuaternion(q).add(jp); U.uLamp.value[i].set(v.x, v.y, v.z, (this.flight.night ? 820 : 430) * on * dark); });
    { const st = (this.time * 0.9) % 1 < 0.045 ? 1 : 0; v.set(0, 0, 0).applyQuaternion(q).add(jp); U.uLamp.value[2].set(v.x, v.y, v.z, dark * st * 260); }
    this.clouds.update(this.renderer, cam, this.time); this.snow.update(dt, cam, wind, this.camVel || [0, 0, 0]); this.puffs.update(dt, cam, wind); this.film.uniforms.uT.value = this.time;
  }
  render() { this.renderer.info.reset(); this.composer.render(); }
}

function bizJets(g) { // small private jets on the ramp
  const grp = new THREE.Group(), mk = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.3, metalness: 0.05, side: THREE.DoubleSide }), body = new THREE.LatheGeometry([[0, 0], [0.35, 0.4], [0.75, 1.5], [0.98, 3], [1.02, 5], [1.02, 10], [0.9, 12.4], [0.5, 15], [0.1, 16.6]].map(([a, b]) => new THREE.Vector2(a, b)), 20).rotateX(Math.PI / 2).translate(0, 2.1, -8);
  const wing = (pts, y0, y1) => { const P = []; const [a, b, c, d] = pts; for (const s of [1, -1]) P.push(a[0] * s, y0, a[1], b[0] * s, y1, b[1], c[0] * s, y1, c[1], a[0] * s, y0, a[1], c[0] * s, y1, c[1], d[0] * s, y0, d[1]); const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(P.length / 3 * 2).fill(0), 2)); q.computeVertexNormals(); return q; };
  const spots = []; for (let i = 0; i < 9; i++) spots.push([-205 + (i % 2) * 34, -1735 - i * 27, 1.57 + (i % 3 - 1) * 0.12]); spots.push([-188, -1905, 1.5], [-205, -560 + 190, 0.1]); const paint = [0xf2f2ef, 0xe9e6df, 0xf4f4f4, 0x23303d]; const fin = new THREE.BoxGeometry(0.18, 2.6, 2).translate(0, 4.3, 7); { const p = fin.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 4.5) p.setZ(i, p.getZ(i) + 1.5); }
  const eng = new THREE.CylinderGeometry(0.5, 0.42, 2.9, 16).rotateX(Math.PI / 2), win = new THREE.BoxGeometry(2.06, 0.3, 5.2).translate(0, 2.45, -1.2), gear = new THREE.BoxGeometry(0.25, 1.3, 0.5);
  for (const [x, z, r] of spots) { const q = new THREE.Group(), m = mk(paint[Math.floor(Math.abs(x * 7 + z)) % 4]), d = mk(0x15181b), add = (ge, mm, px = 0, py = 0, pz = 0) => { const k = new THREE.Mesh(ge, mm); k.position.set(px, py, pz); q.add(k); }; add(body, m); add(wing([[0.6, -1.5], [9, 3], [9, 4], [0.6, 2.6]], 1.6, 2.1), m); add(wing([[0.1, 7.8], [3.4, 9.6], [3.4, 10.4], [0.1, 9.8]], 5.55, 5.6), m); add(fin, m); for (const s of [1, -1]) { add(eng, m, s * 1.65, 2.7, 4.2); add(gear, d, s * 1.5, 0.65, 1); } add(gear, d, 0, 0.65, -5.6); add(win, d); q.rotation.y = r; q.position.set(x, g.terrain(x, z), z); grp.add(q); }
  return grp;
}
