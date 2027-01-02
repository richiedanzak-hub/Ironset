/* Surfaces. Textures are mostly painted here at load (plaster, concrete, tile, cloth...),
   and every material is patched to read the baked light from tools/bake.mjs. */
import * as THREE from 'three';

const hash = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
function noise(x, y, p, s) {                       // value noise that tiles every p cells
  const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = ((xi % p) + p) % p, b = (a + 1) % p, c = ((yi % p) + p) % p, d = (c + 1) % p;
  const t = hash(a, c, s), u = hash(b, c, s), v = hash(a, d, s), w = hash(b, d, s);
  return t + (u - t) * fx + (v - t) * fy + (t - u - v + w) * fx * fy;
}
const fbm = (u, v, p, o, s) => { let a = .5, r = 0, n = 0; for (let i = 0; i < o; i++) { r += a * noise(u * p, v * p, p, s + i); n += a; a *= .5; p *= 2; } return r / n; };
const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export function normalFromHeight(h, n, strength) {
  const c = canvas(n), x = c.getContext('2d'), im = x.createImageData(n, n), d = im.data;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = (h[j * n + (i + 1) % n] - h[j * n + (i + n - 1) % n]) * strength, b = (h[((j + 1) % n) * n + i] - h[((j + n - 1) % n) * n + i]) * strength, l = 1 / Math.hypot(a, b, 1), k = (j * n + i) * 4;
    d[k] = 127.5 - a * l * 127.5; d[k + 1] = 127.5 + b * l * 127.5; d[k + 2] = 127.5 + l * 127.5; d[k + 3] = 255;
  }
  x.putImageData(im, 0, 0); return c;
}
let aniso = 4;
const tex = (c, srgb) => { const t = new THREE.Texture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
/* fn(u,v) -> [r,g,b (0..1), height, roughness] */
function paint(n, strength, fn) {
  const c = canvas(n), x = c.getContext('2d'), im = x.createImageData(n, n), r = canvas(n), y = r.getContext('2d'), rm = y.createImageData(n, n), h = new Float32Array(n * n);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
    const o = fn(i / n, j / n); im.data[k * 4] = o[0] * 255; im.data[k * 4 + 1] = o[1] * 255; im.data[k * 4 + 2] = o[2] * 255; im.data[k * 4 + 3] = 255; h[k] = o[3]; rm.data[k * 4 + 1] = o[4] * 255; rm.data[k * 4 + 3] = 255;
  }
  x.putImageData(im, 0, 0); y.putImageData(rm, 0, 0);
  return { map: tex(c, true), normalMap: tex(normalFromHeight(h, n, strength)), roughnessMap: tex(r) };
}
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k], mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);

const PAINT = {
  plaster: () => paint(512, 5, (u, v) => { const a = fbm(u, v, 4, 5, 1), b = fbm(u, v, 24, 3, 9), st = ss(.52, .75, fbm(u, v, 3, 4, 30)), cr = Math.abs(fbm(u, v, 5, 4, 60) - .5), k = ss(.006, 0, cr) * ss(.5, .68, a) * .5; const c = mul(mix([.62, .59, .53], [.43, .37, .29], st * .7), .84 + a * .2 + b * .1 - k * .3); return [...c, a * .5 + b * .35 - k * .12, .82 - st * .12]; }),
  green: () => paint(512, 4, (u, v) => { const a = fbm(u, v, 4, 5, 3), b = fbm(u, v, 30, 3, 4), ch = ss(.64, .66, fbm(u, v, 6, 5, 77)); const c = mix(mul([.36, .43, .36], .8 + a * .35), mul([.56, .53, .47], .8 + b * .25), ch); return [...c, b * .3 - ch * .4, .5 + ch * .35 + a * .1]; }),
  paper: () => paint(512, 3, (u, v) => { const a = fbm(u, v, 3, 5, 5), b = fbm(u, v, 40, 2, 6), s = .5 + .5 * Math.cos(u * Math.PI * 2 * 12), X = ((u * 12 + .5) % 1) - .5, Y = ((v * 8 + ((u * 12 + .5 | 0) & 1) * .5) % 1) - .5, d = Math.hypot(X, Y * .7) + .05 * Math.cos(4 * Math.atan2(Y, X)), m = ss(.25, .19, d) * ss(.07, .1, d), st = ss(.5, .74, fbm(u, v, 2, 5, 41)); let c = mix([.34, .2, .16], [.41, .25, .19], s); c = mix(c, [.55, .42, .27], m * .38); c = mix(c, [.2, .15, .1], st * .6); return [...mul(c, .8 + a * .3 + b * .1), b * .25 + m * .05, .78]; }),
  concrete: () => paint(512, 5, (u, v) => { const a = fbm(u, v, 3, 6, 11), b = fbm(u, v, 48, 2, 12), w = ss(.5, .68, fbm(u, v, 3, 4, 90)), p = ss(.78, .86, fbm(u, v, 20, 2, 15)), cr = ss(.005, 0, Math.abs(fbm(u, v, 3, 5, 66) - .5)) * ss(.5, .62, a) * .6; return [...mul([.36, .355, .34], .7 + a * .45 + b * .15 - w * .22 - cr * .45 - p * .25), a * .4 + b * .3 - p * .3 - cr * .2, .92 - w * .3]; }),
  tile: () => paint(512, 4, (u, v) => { const X = u * 4, Y = v * 4, i = X | 0, j = Y | 0, e = Math.min(X - i, 1 - X + i, Y - j, 1 - Y + j), g = ss(.035, .018, e), a = fbm(u, v, 4, 5, 21), k = hash(i, j, 5), d = (i + j) & 1 ? [.55, .53, .47] : [.17, .17, .16]; return [...mix(mul(d, .72 + a * .4 + k * .12), [.14, .12, .1], g), (1 - g) * .6 + a * .08, g ? .9 : .28 + a * .35]; }),
  carpet: () => paint(512, 6, (u, v) => { const a = fbm(u, v, 3, 5, 31), b = noise(u * 170, v * 170, 170, 2), st = ss(.55, .75, fbm(u, v, 3, 4, 19)); return [...mul(mix([.2, .2, .23], [.13, .1, .08], st * .7), .6 + a * .4 + b * .5), b, .97]; }),
  ceiling: () => paint(512, 4, (u, v) => { const a = fbm(u, v, 3, 5, 51), b = fbm(u, v, 60, 2, 52), q = fbm(u, v, 2, 5, 53), st = ss(.5, .6, q) * .6 + ss(.03, 0, Math.abs(q - .55)) * .3; return [...mix(mul([.56, .54, .5], .8 + a * .25), [.3, .21, .12], st * .7), b * .5, .95]; }),
  fabric: () => paint(256, 5, (u, v) => { const t = Math.sin(u * 402) * Math.cos(v * 402), b = fbm(u, v, 8, 4, 61); return [...mul([.25, .19, .14], .65 + b * .6 + t * .14), t * .5 + .5, .95]; }),
  fabric2: () => paint(256, 5, (u, v) => { const t = Math.sin((u + v) * 402), b = fbm(u, v, 6, 4, 62); return [...mul([.2, .1, .09], .6 + b * .7 + t * .12), t * .5 + .5, .95]; }),
  sheet: () => paint(256, 9, (u, v) => { const a = fbm(u + .1 * fbm(u, v, 3, 2, 2), v, 4, 4, 71), st = ss(.5, .75, fbm(u, v, 2, 4, 72)); return [...mix(mul([.56, .54, .5], .8 + a * .3), [.4, .33, .22], st * .6), a, .9]; }),
  metal: () => paint(256, 2, (u, v) => { const a = fbm(u, v, 4, 5, 81), b = noise(u * 4, v * 120, 120, 3), s = ss(.6, .72, a); return [...mix(mul([.33, .34, .35], .8 + b * .25), [.24, .14, .08], s * .8), a * .3 + b * .05, .42 + s * .45 + b * .1]; }),
  rust: () => paint(256, 4, (u, v) => { const a = fbm(u, v, 4, 5, 84), s = ss(.45, .6, a); return [...mix(mul([.12, .2, .26], .8 + a * .4), mul([.34, .16, .07], .5 + fbm(u, v, 20, 3, 8)), s), a * .6, .5 + s * .4]; }),
  card: () => paint(256, 2, (u, v) => { const a = fbm(u, v, 4, 4, 91), b = noise(u * 90, v * 4, 180, 92); return [...mul([.42, .31, .2], .75 + a * .35 + b * .08), b * .3, .92]; }),
  white: () => paint(256, 3, (u, v) => { const a = fbm(u, v, 4, 5, 95), ch = ss(.735, .75, fbm(u, v, 10, 5, 96)); return [...mix(mul([.6, .58, .52], .72 + a * .4), [.3, .22, .15], ch), a * .2 - ch * .4, .48 + ch * .4]; }),
  granite: () => paint(256, 1, (u, v) => { const b = noise(u * 64, v * 64, 64, 3), a = noise(u * 128, v * 128, 128, 4); return [...mul([.2, .19, .18], .5 + b * .5 + a * .5), b * .1, .25]; }),
};

/* ---- baked light ---- */
const SCALE = '4.0';
/* mode 'vertex': static house, light per vertex.  mode 'cube': anything that moves, lit from probes. */
export function baked(mat, mode, cube) {
  mat.onBeforeCompile = s => {
    if (mode === 'vertex') {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 bake; varying vec3 vBake;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvBake = bake * bake * ${SCALE};`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBake;');
    } else {
      s.uniforms.uCube = { value: cube };
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uCube[6];');
    }
    const get = mode === 'vertex' ? 'vec3 bk = vBake;' : 'vec3 wn = inverseTransformDirection( normal, viewMatrix ); vec3 w2 = wn * wn; vec3 bk = w2.x * ( wn.x > 0. ? uCube[0] : uCube[1] ) + w2.y * ( wn.y > 0. ? uCube[2] : uCube[3] ) + w2.z * ( wn.z > 0. ? uCube[4] : uCube[5] );';
    s.fragmentShader = s.fragmentShader
      .replace('#include <lights_fragment_maps>', `${get}\nirradiance += bk * 1.3;\n#include <lights_fragment_maps>\nradiance *= min( 1.5, dot( bk, vec3( .5 ) ) + .03 );`);
    if (mat.userData.wet) s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nfloat wet = smoothstep( .35, .8, ( diffuseColor.r - 2.2 * max( diffuseColor.g, diffuseColor.b ) ) / max( diffuseColor.r, .004 ) );\nroughnessFactor = mix( roughnessFactor, .22, wet );');
  };
  mat.customProgramCacheKey = () => mode + (mat.userData.wet ? 'w' : '');
  return mat;
}
export const makeCube = () => Array.from({ length: 6 }, () => new THREE.Vector3(.02, .02, .02));
export class Probes {
  constructor(bytes) { this.b = bytes; }
  at(x, y, z, cube, k = 1) {                       // trilinear in x/z, two heights in y
    const fx = Math.min(39.99, Math.max(0, (x + 10) * 2)), fz = Math.min(47.99, Math.max(0, (z + 8) * 2)), ty = Math.min(1, Math.max(0, (y - .45) / 1.05)), i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j;
    for (let d = 0; d < 6; d++) {
      let r = 0, g = 0, b = 0;
      for (let a = 0; a < 8; a++) { const w = (a & 1 ? tx : 1 - tx) * (a & 2 ? tz : 1 - tz) * (a & 4 ? ty : 1 - ty), o = ((((a & 4) >> 2) * 49 + j + ((a & 2) >> 1)) * 41 + i + (a & 1)) * 18 + d * 3, B = this.b; r += w * B[o] * B[o]; g += w * B[o + 1] * B[o + 1]; b += w * B[o + 2] * B[o + 2]; }
      const s = 4 / 65025; const c = cube[d]; c.x += (r * s - c.x) * k; c.y += (g * s - c.y) * k; c.z += (b * s - c.z) * k;
    }
  }
}

const load = (u, srgb) => new THREE.TextureLoader().loadAsync(u).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; });
export const loadTexture = load;
const tick = () => new Promise(r => setTimeout(r));

export async function houseMaterials(maxAniso, onStep) {
  aniso = Math.min(8, maxAniso);
  const [wc, wb, wr, bc, bb] = await Promise.all([load('assets/wood-color.jpg', 1), load('assets/wood-bump.jpg'), load('assets/wood-rough.jpg'), load('assets/brick-color.jpg', 1), load('assets/brick-bump.jpg')]);
  const S = (o) => new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, ...o }), M = {};
  M.wood = S({ map: wc, bumpMap: wb, bumpScale: 2, roughnessMap: wr, roughness: .75, color: 0x9a8472 });
  M.darkwood = S({ map: wc, bumpMap: wb, bumpScale: 1, roughness: .55, color: 0x6a4a36 });
  M.brick = S({ map: bc, bumpMap: bb, bumpScale: 5, roughness: .93, color: 0xb0a49c });
  const names = Object.keys(PAINT); let i = 0;
  for (const k of names) { M[k] = S(PAINT[k]()); onStep?.(++i / names.length); await tick(); }
  M.metal.metalness = .55; M.rust.metalness = .2;
  M.metalin = S({ color: 0xffc890, emissive: 0xff9a4a, emissiveIntensity: 1.6, roughness: .6, side: THREE.DoubleSide });
  M.plastic = S({ color: 0x0c0d0e, roughness: .38 }); M.red = S({ color: 0x4a1510, roughness: .8 });
  M.glass = S({ color: 0x1a2a1c, roughness: .08, metalness: .1, transparent: true, opacity: .75 });
  for (const k in M) baked(M[k], 'vertex');
  M.metal.side = THREE.DoubleSide;
  const E = (r, g, b, o) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), ...o });
  M.glowbulb = E(9, 5.6, 2.9); M.glowtube = E(5, 6.4, 7); M.exit = E(3, .1, .06); M.warm = E(2.6, 1.25, .5, { side: THREE.DoubleSide });
  const win = canvas(256), q = win.getContext('2d'); { const im = q.createImageData(256, 256); for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const a = fbm(x / 256, y / 256, 4, 5, 5), b = fbm(x / 256, y / 256, 40, 2, 6), e = ss(.5, .2, Math.min(y, 255 - y) / 128), v = Math.max(0, (.3 + a * .7 - b * .18) * (1 - e * .5)) * 255, k = (y * 256 + x) * 4; im.data[k] = v * .6; im.data[k + 1] = v * .78; im.data[k + 2] = v; im.data[k + 3] = 255; } q.putImageData(im, 0, 0); }
  const wt = tex(win, true); wt.repeat.set(.6, .6); M.moon = E(.85, .85, .85, { map: wt });
  const tv = canvas(64, 64), t = tv.getContext('2d'); { const im = t.createImageData(64, 64); for (let p = 0; p < 4096; p++) { const v = 60 + Math.random() * 195; im.data.set([v * .7, v * .85, v, 255], p * 4); } t.putImageData(im, 0, 0); }
  const tt = tex(tv, true); tt.magFilter = THREE.NearestFilter; tt.repeat.set(3, 3); M.tv = E(1.5, 1.5, 1.5, { map: tt }); M.tv.userData.tex = tt;
  return M;
}

export function houseMeshes(level, mats, bake, scene) {
  let o = 0;
  for (const k of Object.keys(level.groups).sort()) {
    const g = level.groups[k], n = g.pos.length / 3, geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
    geo.setAttribute('bake', new THREE.BufferAttribute(bake.subarray(o, o + n * 3).slice(), 3, true)); o += n * 3; geo.setIndex(g.idx);
    if (!mats[k]) throw new Error('no material ' + k);
    const m = new THREE.Mesh(geo, mats[k]); m.receiveShadow = !mats[k].isMeshBasicMaterial; m.castShadow = k === 'darkwood'; m.matrixAutoUpdate = false; m.name = k; scene.add(m);
  }
  /* shadows of everything else come from the plain collision boxes: 12 triangles each instead of thousands */
  const p = [], idx = []; for (const b of level.solids) { if (b.tag === 'floor' || b.tag === 'ceil') continue; const q = p.length / 3; for (let i = 0; i < 8; i++) p.push(i & 1 ? b.x1 : b.x0, i & 2 ? b.y1 : b.y0, i & 4 ? b.z1 : b.z0); for (const f of [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]]) idx.push(q + f[0], q + f[1], q + f[2], q + f[0], q + f[2], q + f[3]); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); sg.setIndex(idx);
  const sm = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); sm.castShadow = true; sm.frustumCulled = false; scene.add(sm);
  return bake.subarray(o);
}
export { canvas, fbm, ss, tex, tick };
