/* Strips a mixamo-rigged GLB down to what the game uses: positions, normals, one
   UV set, skinning, and the Idle/Run/Walk/TPose clips. Textures come out as JPEGs.
   node tools/prep-model.mjs <Soldier.glb> <outdir> */
import fs from 'node:fs';
const [,, src, out] = process.argv;
const b = fs.readFileSync(src), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
const view = i => { const v = j.bufferViews[i]; return bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); };
j.images.forEach((im, i) => fs.writeFileSync(`${out}/soldier-${i ? 'color' : 'normal'}.jpg`, view(im.bufferView)));
const CT = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, NT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const acc = [], views = [], chunks = [], map = new Map(); let off = 0;
const keep = i => {
  if (map.has(i)) return map.get(i);
  const a = { ...j.accessors[i] }, v = j.bufferViews[a.bufferView], el = CT[a.componentType] * NT[a.type], st = v.byteStride || el;
  const from = (v.byteOffset || 0) + (a.byteOffset || 0), buf = Buffer.alloc(Math.ceil(a.count * el / 4) * 4);
  for (let k = 0; k < a.count; k++) bin.copy(buf, k * el, from + k * st, from + k * st + el);
  views.push({ buffer: 0, byteOffset: off, byteLength: buf.length }); chunks.push(buf); off += buf.length;
  a.bufferView = views.length - 1; delete a.byteOffset; acc.push(a); map.set(i, acc.length - 1); return acc.length - 1;
};
for (const m of j.meshes) for (const p of m.primitives) {
  for (const k of Object.keys(p.attributes)) if (/TEXCOORD_[1-9]/.test(k)) delete p.attributes[k]; else p.attributes[k] = keep(p.attributes[k]);
  p.indices = keep(p.indices);
}
for (const s of j.skins) s.inverseBindMatrices = keep(s.inverseBindMatrices);
for (const a of j.animations) {
  // mixamo bakes scale and limb-offset tracks that never change; only the hips move
  a.channels = a.channels.filter(c => c.target.path === 'rotation' || (c.target.path === 'translation' && /Hips/.test(j.nodes[c.target.node].name)));
  const used = [...new Set(a.channels.map(c => c.sampler))];
  a.samplers = used.map(i => ({ ...a.samplers[i], input: keep(a.samplers[i].input), output: keep(a.samplers[i].output) }));
  a.channels.forEach(c => c.sampler = used.indexOf(c.sampler));
}
j.materials = j.materials.map(m => ({ name: m.name })); delete j.images; delete j.textures; delete j.samplers;
j.accessors = acc; j.bufferViews = views; j.buffers = [{ byteLength: off }];
let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 32)]);
const h = Buffer.alloc(20); h.write('glTF'); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + off, 8); h.writeUInt32LE(js.length, 12); h.write('JSON', 16);
const h2 = Buffer.alloc(8); h2.writeUInt32LE(off, 0); h2.write('BIN\0', 4);
fs.writeFileSync(`${out}/soldier.glb`, Buffer.concat([h, js, h2, ...chunks]));
console.log('soldier.glb', ((28 + js.length + off) / 1024 | 0) + 'KB');
