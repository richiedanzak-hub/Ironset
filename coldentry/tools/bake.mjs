/* Pre-computes soft shadows and one bounce of light for every vertex in the house, plus a
   grid of light probes that moving things (people, guns, blood) are lit from.
   node tools/bake.mjs   ->   assets/bake.bin   (re-run after any change in js/level.js) */
import fs from 'node:fs';
import { buildLevel, LIGHTS, rayBoxes } from '../js/level.js';
const { groups, solids } = buildLevel();
let sd = 1; const R = () => { sd = (sd + 0x6D2B79F5) | 0; let t = Math.imul(sd ^ sd >>> 15, 1 | sd); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const ALB = { wall: .42, floor: .22, ceil: .5 };
function direct(p, n, S, out) {
  for (const L of LIGHTS) {
    const ddx = L.p[0] - p[0], ddz = L.p[2] - p[2], dd = ddx * ddx + ddz * ddz; if (dd > 200) continue;
    let sum = 0;
    for (let s = 0; s < S; s++) {
      let x = L.p[0], y = L.p[1], z = L.p[2]; const a = (s + R()) / S - .5, b = R() - .5;
      if (L.dir) { if (L.dir[0]) { z += a * L.w; y += b * L.h; } else { x += a * L.w; z += b * L.h; } }
      else { x += (R() - .5) * 2 * L.r; y += (R() - .5) * 2 * L.r; z += (R() - .5) * 2 * L.r; }
      let dx = x - p[0], dy = y - p[1], dz = z - p[2]; const d = Math.hypot(dx, dy, dz); dx /= d; dy /= d; dz /= d;
      let c = n ? dx * n[0] + dy * n[1] + dz * n[2] : 1; if (c <= 0) continue;
      if (L.dir) { const e = -(dx * L.dir[0] + dy * L.dir[1] + dz * L.dir[2]); if (e <= 0) continue; c *= e * 1.6; }
      if (rayBoxes(solids, p[0], p[1], p[2], dx, dy, dz, d - .12, true)) continue;
      sum += c / Math.max(d * d, .03);
    }
    sum *= L.i / S; out[0] += sum * L.c[0]; out[1] += sum * L.c[1]; out[2] += sum * L.c[2];
  }
  return out;
}
function gather(p, n, rays, S) {
  const out = direct(p, n, S, [0, 0, 0]), acc = [0, 0, 0];
  const t = Math.abs(n[1]) > .9 ? [1, 0, 0] : [0, 1, 0], u = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]], ul = Math.hypot(...u); u.forEach((_, i) => u[i] /= ul);
  const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  for (let i = 0; i < rays; i++) {
    const r = Math.sqrt((i + R()) / rays), a = R() * 6.2832, w = Math.sqrt(1 - r * r), x = r * Math.cos(a), y = r * Math.sin(a);
    const d = [0, 1, 2].map(k => u[k] * x + v[k] * y + n[k] * w), h = rayBoxes(solids, p[0], p[1], p[2], d[0], d[1], d[2], 30);
    if (!h || h.t < .002) continue;
    const q = [0, 1, 2].map(k => p[k] + d[k] * h.t + h.n[k] * .01), al = ALB[h.box.tag] ?? .25;
    const e = direct(q, h.n, 1, [0, 0, 0]); for (let k = 0; k < 3; k++) acc[k] += Math.min(e[k], 6) * al + .012 * al;
  }
  for (let k = 0; k < 3; k++) out[k] += acc[k] / rays * 1.5;
  return out;
}
export const enc = e => Math.round(255 * Math.sqrt(Math.min(1, e / 4)));
const bytes = []; let nv = 0; const t0 = Date.now(), Q = +process.env.Q || 1;
for (const k of Object.keys(groups).sort()) {
  const { pos, nor } = groups[k], n = pos.length / 3, memo = new Map(); nv += n;
  for (let i = 0; i < n; i++) {
    const P = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], N = [nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]], key = [...P, ...N].map(x => Math.round(x * 200)).join();
    let e = memo.get(key);
    if (!e) {
      const o = P.map((x, a) => x + N[a] * .02);
      // vertices that touch a neighbouring wall sit inside it: nudge them out so seams don't go black
      for (const b of solids) if (b.tag === 'wall' && o[0] > b.x0 - .01 && o[0] < b.x1 + .01 && o[1] > b.y0 && o[1] < b.y1 && o[2] > b.z0 - .01 && o[2] < b.z1 + .01) {
        const c = [[b.x0 - .02 - o[0], 0], [b.x1 + .02 - o[0], 0], [b.z0 - .02 - o[2], 2], [b.z1 + .02 - o[2], 2]].filter(([, a]) => Math.abs(N[a]) < .5).sort((p, q) => Math.abs(p[0]) - Math.abs(q[0]))[0]; if (c && Math.abs(c[0]) < .13) o[c[1]] += c[0];
      }
      o[1] = Math.min(2.74, Math.max(.01, o[1])); e = gather(o, N, 40 * Q, 8 * Q).map(enc); memo.set(key, e);
    }
    bytes.push(...e);
  }
}
/* probes: x -10..10, z -8..16 every 0.5m, at two heights, six directions each */
const D = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
for (const y of [.45, 1.5]) for (let z = -8; z <= 16; z += .5) for (let x = -10; x <= 10; x += .5) {
  const p = [Math.max(-9.8, Math.min(9.8, x)), y, Math.max(-7.8, Math.min(15.8, z))];
  for (const b of solids) if (b.tag === 'wall' && y > b.y0 && y < b.y1 && p[0] > b.x0 - .03 && p[0] < b.x1 + .03 && p[2] > b.z0 - .03 && p[2] < b.z1 + .03) { b.x1 - b.x0 < b.z1 - b.z0 ? p[0] = b.x1 + .1 : p[2] = b.z1 + .1; }
  for (const d of D) bytes.push(...gather(p, d, 24, 6).map(enc));
}
fs.writeFileSync(new URL('../assets/bake.bin', import.meta.url), Buffer.from(bytes));
console.log(nv, 'vertices,', solids.length, 'solids,', bytes.length / 1024 | 0, 'KB,', (Date.now() - t0) / 1000 | 0, 's');
