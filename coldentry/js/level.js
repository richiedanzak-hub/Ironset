/* The house: layout, furniture, lights, spawn points. Pure data and plain arrays,
   no three.js, so the same module runs in the browser and in tools/bake.mjs.
   Changing any geometry or light here means re-running `node tools/bake.mjs`. */

export const H = 2.75;                       // ceiling height
export const ROOMS = [
  { id: 'entry',   name: 'Entry',    x0: -1.5, x1: 1.5,  z0: 13,  z1: 16,  wall: 'plaster',  floor: 'tile' },
  { id: 'hall',    name: 'Hallway',  x0: -1.5, x1: 1.5,  z0: 0,   z1: 13,  wall: 'plaster',  floor: 'wood' },
  { id: 'living',  name: 'Living room', x0: -10, x1: -1.5, z0: 6, z1: 13,  wall: 'paper',    floor: 'wood' },
  { id: 'kitchen', name: 'Kitchen',  x0: -10,  x1: -1.5, z0: 0,   z1: 6,   wall: 'green',    floor: 'tile' },
  { id: 'office',  name: 'Office',   x0: 1.5,  x1: 10,   z0: 7.5, z1: 13,  wall: 'plaster',  floor: 'carpet' },
  { id: 'bedroom', name: 'Bedroom',  x0: 1.5,  x1: 10,   z0: 0,   z1: 7.5, wall: 'paper',    floor: 'carpet' },
  { id: 'storage', name: 'Storage',  x0: -10,  x1: 3,    z0: -8,  z1: 0,   wall: 'brick',    floor: 'concrete' },
  { id: 'back',    name: 'Back room', x0: 3,   x1: 10,   z0: -8,  z1: 0,   wall: 'concrete', floor: 'concrete' },
];
export const roomAt = (x, z) => ROOMS.find(r => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1);

/* walls: axis 'x' runs along x at z=c; axis 'z' runs along z at x=c.
   openings: [centre, width, height, door?] */
const T = 0.08, DW = 1.0, DH = 2.08;
const WALLS = [
  ['x', 16, -1.5, 1.5, []],
  ['x', 13, -10, 10, [[0, DW, DH, 1]]],
  ['x', 6, -10, -1.5, [[-7, 1.5, 2.2, 0]]],
  ['x', 7.5, 1.5, 10, [[7.6, DW, DH, 1]]],
  ['x', 0, -10, 10, [[0, DW, DH, 1], [7, DW, DH, 1]]],
  ['x', -8, -10, 10, []],
  ['z', -10, -8, 13, []], ['z', 10, -8, 13, []],
  ['z', -1.5, 0, 16, [[3, 1.4, 2.2, 0], [10, DW, DH, 1]]],
  ['z', 1.5, 0, 16, [[3.6, DW, DH, 1], [11, DW, DH, 1]]],
  ['z', 3, -8, 0, [[-4.6, DW, DH, 1]]],
];

/* pos, colour, intensity (candela-ish), radius; dir = one-sided emitter with a w/h extent */
export const LIGHTS = [
  { p: [0, 2.45, 14.4], c: [1, .62, .34], i: 1.5, r: .06 },
  { p: [0, 2.5, 5.2], c: [1, .66, .38], i: 2.1, r: .08 },
  { p: [-8.9, 1.32, 12.1], c: [1, .55, .25], i: 2.6, r: .12 },                  // living lamp
  { p: [-9.55, 1.05, 9.1], c: [.35, .55, 1], i: 1.7, r: .1, dir: [1, 0, 0], w: 1.1, h: .6 }, // tv
  { p: [-5.9, 2.1, 2.9], c: [1, .72, .42], i: 3.6, r: .1 },                     // kitchen pendant
  { p: [8.9, 1.2, 12.0], c: [1, .6, .3], i: 1.5, r: .07 },                      // desk lamp
  { p: [9.9, 1.55, 9.9], c: [.38, .5, .8], i: 2.6, r: .1, dir: [-1, 0, 0], w: 1.5, h: 1.1 }, // office window
  { p: [9.9, 1.55, 3.4], c: [.38, .5, .8], i: 3.0, r: .1, dir: [-1, 0, 0], w: 1.7, h: 1.1 }, // bedroom window
  { p: [2.1, .85, 6.9], c: [1, .5, .22], i: .8, r: .09 },                       // bedside
  { p: [-6.6, 2.55, -4], c: [.78, .95, 1], i: 4.2, r: .1, dir: [0, -1, 0], w: 1.3, h: .15 }, // strip light
  { p: [6.6, 2.2, -4.3], c: [1, .5, .25], i: 3.0, r: .09 },                     // interrogation lamp
  { p: [2.9, 2.35, -7.2], c: [1, .07, .04], i: .8, r: .06 },                    // exit light
];

/* kind of spawn is only flavour: 'post' stands still, 'walk' patrols to the second point */
export const SPAWNS = [
  { room: 'hall', at: [[.7, 1.0], [-.7, 6.5]] },
  { room: 'living', at: [[-8.2, 7.2], [-4.2, 7.0], [-3.0, 12.2], [-7.4, 11.6]], n: 2 },
  { room: 'kitchen', at: [[-8.6, 1.9], [-3.2, 1.6], [-8.4, 4.9], [-3.4, 4.9]], n: 2 },
  { room: 'office', at: [[8.0, 11.0], [3.2, 8.6], [6.0, 9.2]], n: 1 },
  { room: 'bedroom', at: [[8.8, 1.2], [3.0, 1.0], [8.6, 6.3], [5.9, 1.3]], n: 2 },
  { room: 'storage', at: [[-8.6, -6.8], [-3.0, -6.4], [1.6, -2.0], [-8.4, -1.2], [-1.2, -4.2]], n: 3 },
  { room: 'back', at: [[8.8, -1.4], [4.6, -6.9], [8.6, -6.8]], n: 2 },
];
export const START = { x: 0, z: 15.1, yaw: 0 };

export function buildLevel() {
  const groups = {}, solids = [], doors = [];
  const g = m => groups[m] || (groups[m] = { pos: [], nor: [], uv: [], idx: [] });
  const SC = { wood: .42, darkwood: .8, tile: .5, carpet: .5, plaster: .34, paper: .5, green: .34, concrete: .3, brick: .42, ceiling: .3, fabric: 1.2, fabric2: 1.2, sheet: .9, metal: .8, white: .8, card: 1, plastic: 1 };
  const push = (b, m, p, n) => {
    const s = SC[m] || 1, ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    b.pos.push(...p); b.nor.push(...n);
    if (ay >= ax && ay >= az) b.uv.push(p[0] * s, p[2] * s); else if (ax >= az) b.uv.push(p[2] * s, p[1] * s); else b.uv.push(p[0] * s, p[1] * s);
  };
  /* flat grid from corner o along u and v; normal = u x v */
  const quad = (mat, o, u, v, step = .25) => {
    const lu = Math.hypot(...u), lv = Math.hypot(...v), nu = Math.max(1, Math.round(lu / step)), nv = Math.max(1, Math.round(lv / step));
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]].map(x => x / (lu * lv) + 0);
    const b = g(mat), base = b.pos.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) push(b, mat, [0, 1, 2].map(k => o[k] + u[k] * i / nu + v[k] * j / nv), n);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, c = a + nu + 1; b.idx.push(a, a + 1, c, a + 1, c + 1, c); }
  };
  const solid = (x0, y0, z0, x1, y1, z1, tag = 'wall') => solids.push({ x0, y0, z0, x1, y1, z1, tag });

  /* rounded box centred at x,z sitting with its base at y. o: {ry, r, step, solid:tag|false} */
  const box = (mat, x, y, z, w, h, d, o = {}) => {
    const r = Math.min(o.r ?? .012, w / 2.01, h / 2.01, d / 2.01), hs = [w / 2, h / 2, d / 2], st = o.step || .3, ry = o.ry || 0, c = Math.cos(ry), s = Math.sin(ry), rz = o.rz || 0, cz = Math.cos(rz), sz = Math.sin(rz);
    const ticks = a => { const q = hs[a], e = q - r, out = r > .03 ? [-q, -q + r * .3, -e] : [-q, -e], n = Math.max(1, Math.round(2 * e / st)); for (let i = 1; i < n; i++) out.push(-e + 2 * e * i / n); return out.concat(r > .03 ? [e, q - r * .3, q] : [e, q]); };
    const b = g(mat);
    for (let a = 0; a < 3; a++) for (const sg of [-1, 1]) {
      const A = (a + 1) % 3, B = (a + 2) % 3, ta = ticks(A), tb = ticks(B), base = b.pos.length / 3;
      for (const v of tb) for (const u of ta) {
        const p = []; p[a] = sg * hs[a]; p[A] = u; p[B] = v;
        const inn = p.map((q, k) => Math.max(-hs[k] + r, Math.min(hs[k] - r, q))), dd = p.map((q, k) => q - inn[k]), l = Math.hypot(...dd) || 1, n = dd.map(q => q / l);
        let q = inn.map((t, k) => t + n[k] * r), nn = n;
        if (rz) { q = [q[0] * cz - q[1] * sz, q[0] * sz + q[1] * cz, q[2]]; nn = [nn[0] * cz - nn[1] * sz, nn[0] * sz + nn[1] * cz, nn[2]]; }
        push(b, mat, [x + q[0] * c + q[2] * s, y + h / 2 + q[1], z - q[0] * s + q[2] * c], [nn[0] * c + nn[2] * s, nn[1], -nn[0] * s + nn[2] * c]);
      }
      const W = ta.length;
      for (let j = 0; j < tb.length - 1; j++) for (let i = 0; i < W - 1; i++) { const q = base + j * W + i, e = q + W; sg > 0 ? b.idx.push(q, q + 1, e, q + 1, e + 1, e) : b.idx.push(q, e, q + 1, q + 1, e, e + 1); }
    }
    if (o.solid) { const ex = (Math.abs(w * c) + Math.abs(d * s)) / 2, ez = (Math.abs(w * s) + Math.abs(d * c)) / 2; solid(x - ex, y, z - ez, x + ex, y + h, z + ez, o.solid); }
  };
  /* lathe: profile [[r,y],...] bottom to top */
  const lathe = (mat, x, y, z, prof, seg = 16) => {
    const b = g(mat);
    for (let k = 0; k < prof.length - 1; k++) {
      const [r0, y0] = prof[k], [r1, y1] = prof[k + 1], base = b.pos.length / 3, l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = (r0 - r1) / l;
      for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); for (const [r, yy] of [[r0, y0], [r1, y1]]) push(b, mat, [x + c * r, y + yy, z + s * r], [c * nr, ny, s * nr]); }
      for (let i = 0; i < seg; i++) { const q = base + i * 2; b.idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
  };
  const cyl = (mat, x, y, z, r, h, seg) => lathe(mat, x, y, z, [[0, 0], [r, 0], [r, h], [0, h]], seg);

  /* ---- shell ---- */
  for (const r of ROOMS) {
    quad(r.floor, [r.x0, 0, r.z1], [r.x1 - r.x0, 0, 0], [0, 0, r.z0 - r.z1]);
    quad('ceiling', [r.x0, H, r.z0], [r.x1 - r.x0, 0, 0], [0, 0, r.z1 - r.z0], .3);
  }
  solid(-10.5, -1, -8.5, 10.5, 0, 16.5, 'floor'); solid(-10.5, H, -8.5, 10.5, H + 1, 16.5, 'ceil');
  const face = (ax, c, a, b, y0, y1, sgn) => {            // one side of a wall run
    if (b - a < .01 || y1 - y0 < .01) return;
    const t = c + sgn * T, mid = (a + b) / 2;
    const rm = ax === 'x' ? roomAt(mid, c + sgn * .3) : roomAt(c + sgn * .3, mid);
    if (!rm) return;
    if (ax === 'x') sgn > 0 ? quad(rm.wall, [a, y0, t], [b - a, 0, 0], [0, y1 - y0, 0]) : quad(rm.wall, [b, y0, t], [a - b, 0, 0], [0, y1 - y0, 0]);
    else sgn > 0 ? quad(rm.wall, [t, y0, b], [0, 0, a - b], [0, y1 - y0, 0]) : quad(rm.wall, [t, y0, a], [0, 0, b - a], [0, y1 - y0, 0]);
    if (y0 === 0 && !/brick|concrete/.test(rm.wall)) {
      const L = b - a, q = c + sgn * (T + .009);
      ax === 'x' ? box('white', mid, 0, q, L, .11, .018, { r: .004 }) : box('white', q, 0, mid, .018, .11, L, { r: .004 });
    }
  };
  for (const [ax, c, a, b, ops] of WALLS) {
    const cuts = [a, b];                                   // split where rooms meet so each face gets one finish
    for (const r of ROOMS) for (const q of ax === 'x' ? [r.x0, r.x1] : [r.z0, r.z1]) if (q > a && q < b) cuts.push(q);
    for (const [m, w] of ops) cuts.push(m - w / 2, m + w / 2);
    cuts.sort((p, q) => p - q);
    for (let i = 0; i < cuts.length - 1; i++) {
      const p = cuts[i], q = cuts[i + 1]; if (q - p < .005) continue;
      const op = ops.find(o => p >= o[0] - o[1] / 2 - .001 && q <= o[0] + o[1] / 2 + .001), y0 = op ? op[2] : 0;
      for (const s of [-1, 1]) face(ax, c, p, q, y0, H, s);
      const e0 = i === 0 ? T : 0, e1 = i === cuts.length - 2 ? T : 0;
      ax === 'x' ? solid(p - e0, y0, c - T, q + e1, H, c + T) : solid(c - T, y0, p - e0, c + T, H, q + e1);
    }
    for (const [m, w, h, door] of ops) {                   // frames
      const F = .07, D = T * 2 + .05, fr = (u, y, lw, lh) => ax === 'x' ? box('white', u, y, c, lw, lh, D, { r: .008 }) : box('white', c, y, u, D, lh, lw, { r: .008 });
      fr(m - w / 2, 0, F, h + F / 2); fr(m + w / 2, 0, F, h + F / 2); fr(m, h - F / 2 + .03, w + F, F);
      if (door) doors.push({ ax, c, m, w: w - F, h: h - .03 });
    }
  }
  /* windows with moonlight behind dirty glass */
  for (const [x, z, w] of [[10, 9.9, 1.5], [10, 3.4, 1.7]]) {
    const q = x - T; quad('moon', [q - .004, 1.0, z - w / 2], [0, 0, w], [0, 1.1, 0], 1);
    for (const k of [-1, 0, 1]) box('white', q - .02, .97, z + k * w / 2, .05, 1.16, k ? .07 : .035, { r: .006 });
    for (const y of [.94, 1.53, 2.07]) box('white', q - .02, y, z, y < 1 ? .14 : .05, y === 1.53 ? .035 : .07, w + .1, { r: .006 });
  }

  /* ---- furniture ---- */
  const table = (m, x, z, w, d, h = .75) => { box(m, x, h - .045, z, w, .045, d, { r: .008 }); solid(x - w / 2, h - .06, z - d / 2, x + w / 2, h, z + d / 2, 'wood'); for (const a of [-1, 1]) for (const b of [-1, 1]) { box(m, x + a * (w / 2 - .06), 0, z + b * (d / 2 - .06), .055, h - .045, .055); solid(x + a * (w / 2 - .06) - .03, 0, z + b * (d / 2 - .06) - .03, x + a * (w / 2 - .06) + .03, h, z + b * (d / 2 - .06) + .03, 'wood'); } };
  const chair = (m, x, z, ry, seat = m) => {
    const c = Math.cos(ry), s = Math.sin(ry), at = (a, b) => [x + a * c + b * s, z - a * s + b * c];
    for (const a of [-.19, .19]) for (const b of [-.19, .19]) { const [p, q] = at(a, b); box(m, p, 0, q, .036, b > 0 ? .95 : .44, .036, { ry }); }
    box(seat, x, .43, z, .44, .045, .44, { ry, r: .018 });
    for (const y of [.6, .74, .87]) { const [p, q] = at(0, .19); box(m, p, y, q, .38, .065, .02, { ry }); }
    solid(x - .2, .02, z - .2, x + .2, .47, z + .2, 'wood');
  };
  const sofa = (m, x, z, w, ry) => {
    const c = Math.cos(ry), s = Math.sin(ry), P = (a, b) => [x + a * c + b * s, z - a * s + b * c];
    const B = (a, y, b, W, h, d, r, t) => { const [p, q] = P(a, b); box(m, p, y, q, W, h, d, { ry, r, solid: t, step: .2 }); };
    B(0, .08, 0, w, .24, .86, .03, 'fabric'); B(0, .3, .36, w, .52, .2, .07, 'fabric');
    for (const a of [-1, 1]) B(a * (w / 2 - .1), .1, 0, .2, .52, .88, .08, 'fabric');
    const n = Math.round((w - .4) / .75), cw = (w - .4) / n;
    for (let i = 0; i < n; i++) { const a = -w / 2 + .2 + cw * (i + .5); B(a, .3, -.07, cw - .01, .16, .68, .06); B(a, .44, .2, cw - .02, .38, .17, .075); }
  };
  const shelf = (m, x, z, w, d, h, ry0, fill) => {          // ry0: 0 faces ±z, 1 faces ±x
    const B = (mm, a, y, b, W, hh, D, o) => ry0 ? box(mm, x + b, y, z + a, D, hh, W, o) : box(mm, x + a, y, z + b, W, hh, D, o);
    for (const a of [-1, 1]) B(m, a * (w / 2 - .015), 0, 0, .03, h, d);
    const n = Math.round(h / .42);
    let seed = Math.abs(x * 7.3 + z * 3.1); const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    for (let i = 0; i <= n; i++) {
      const y = .04 + (h - .08) * i / n; B(m, 0, y, 0, w - .04, .028, d);
      if (i < n && fill) for (let a = -w / 2 + .06; a < w / 2 - .12;) {
        if (fill === 'books') { const t = .022 + rnd() * .035, hh = .18 + rnd() * .12; if (rnd() > .16) B(['fabric', 'card', 'plastic', 'darkwood', 'white', 'red'][rnd() * 6 | 0], a + t / 2, y + .028, .01, t, hh, d * .7, { r: .003, step: 1 }); a += t + .002; }
        else { const t = .16 + rnd() * .24; if (a + t < w / 2 - .03 && rnd() > .2) { const hh = .12 + rnd() * .2; rnd() > .35 ? B('card', a + t / 2, y + .028, 0, t, hh, d * .8, { r: .006 }) : ry0 ? cyl('metal', x, y + .028, z + a + t / 2, t * .36, hh) : cyl('metal', x + a + t / 2, y + .028, z, t * .36, hh); } a += t + .04; }
      }
    }
    const e = ry0 ? [d, w] : [w, d]; solid(x - e[0] / 2, 0, z - e[1] / 2, x + e[0] / 2, h, z + e[1] / 2, 'wood');
  };
  const crate = (x, y, z, s, ry = 0) => { box('darkwood', x, y + .02, z, s - .05, s - .04, s - .05, { ry, solid: 'wood' }); const c = Math.cos(ry), q = Math.sin(ry); for (const a of [-1, 1]) for (const b of [-1, 1]) box('darkwood', x + (a * c + b * q) * (s / 2 - .035), y, z + (-a * q + b * c) * (s / 2 - .035), .075, s, .075, { ry }); for (const yy of [0, s - .075]) for (const a of [-1, 1]) { box('darkwood', x + a * q * (s / 2 - .02), y + yy, z + a * c * (s / 2 - .02), s - .1, .075, .045, { ry }); box('darkwood', x + a * c * (s / 2 - .02), y + yy, z - a * q * (s / 2 - .02), .045, .075, s - .1, { ry }); } };
  const drum = (x, z, m = 'rust') => { lathe(m, x, 0, z, [[0, 0], [.28, 0], [.29, .02], [.28, .04], [.28, .29], [.295, .305], [.28, .32], [.28, .58], [.295, .595], [.28, .61], [.28, .85], [.29, .87], [.28, .885], [.265, .87], [0, .87]], 20); solid(x - .25, 0, z - .25, x + .25, .88, z + .25, 'metal'); };
  const shade = (x, y, z, r0, r1, h, m = 'warm') => lathe(m, x, y, z, [[r0, 0], [r1, h]], 20);

  // entry + hall
  box('glowbulb', 0, H - .17, 14.4, .2, .09, .2, { r: .044 }); cyl('metal', 0, H - .08, 14.4, .13, .08);
  box('darkwood', 0, 0, 15.9, 1.0, 2.08, .05); box('metal', .4, .98, 15.86, .03, .12, .05, { r: .01 });
  box('fabric2', 0, .0, 14, .9, .012, .6, { r: .005 });
  box('glowbulb', 0, H - .17, 5.2, .22, .09, .22, { r: .044 }); cyl('metal', 0, H - .08, 5.2, .14, .08);
  table('darkwood', -1.22, 7.4, .38, 1.1, .8); cyl('white', -1.22, .8, 7.1, .05, .2); box('card', -1.2, .8, 7.6, .24, .05, .3, { ry: .3 });
  box('fabric2', 0, 0, 6.5, 1.1, .012, 9, { r: .005 });
  crate(1.15, 0, 1.0, .5, .1); box('card', -1.18, 0, .5, .46, .36, .5, { ry: .12, solid: 'card' }); box('card', -1.15, .36, .5, .36, .26, .4, { ry: -.2, solid: 'card' });
  for (const [z, s] of [[8.6, 1], [6, 1], [13, 0]]) if (s) { box('darkwood', 1.5 - T - .012, 1.35, z, .024, .5, .66); box('card', 1.5 - T - .026, 1.4, z, .004, .4, .56, { r: .001 }); }
  // living
  box('fabric2', -6.9, 0, 9.3, 3.0, .014, 2.4, { r: .006 });
  sofa('fabric', -5.1, 9.2, 2.3, Math.PI / 2); sofa('fabric', -7.2, 11.9, 1.5, 0);
  table('darkwood', -7.2, 9.3, .7, 1.2, .42); box('card', -7.1, .42, 9.0, .22, .03, .3, { ry: .4 }); cyl('glass', -7.3, .42, 9.5, .035, .22); cyl('glass', -7.05, .42, 9.65, .035, .22); cyl('metal', -7.35, .42, 9.25, .06, .025);
  box('darkwood', -9.62, .0, 9.1, .46, .5, 1.9, { solid: 'wood' }); box('plastic', -9.62, .5, 9.1, .2, .03, .5); box('plastic', -9.62, .7, 9.1, .05, .7, 1.22, { r: .012, solid: 'glass' }); quad('tv', [-9.59, .73, 9.68], [0, 0, -1.16], [0, .64, 0], 1);
  cyl('metal', -8.9, 0, 12.1, .14, .025); cyl('metal', -8.9, 0, 12.1, .014, 1.25, 8); shade(-8.9, 1.18, 12.1, .2, .13, .28); solid(-9.0, 0, 12.0, -8.8, .1, 12.2, 'metal');
  shelf('darkwood', -3.6, 12.74, 1.7, .3, 2.0, 0, 'books'); shelf('darkwood', -5.5, 12.74, 1.1, .3, 2.0, 0, 'books');
  table('darkwood', -3.2, 7.4, .9, 1.3); chair('darkwood', -3.9, 7.5, Math.PI / 2 + .3); chair('darkwood', -2.5, 8.35, .25 + Math.PI);
  box('darkwood', -6, 1.4, 6 + T + .012, 0.9, .6, .024); box('card', -6, 1.45, 6 + T + .026, .78, .48, .004, { r: .001 });
  // kitchen
  for (let i = 0; i < 6; i++) { const z = .42 + i * .6; box('white', -9.6, .1, z + .05, .58, .76, .585, { r: .006, step: .2 }); box('metal', -9.29, .74, z + .05, .02, .018, .2); if (i < 4) { box('white', -9.74, 1.5, z + .05, .34, .7, .585, { r: .006 }); box('metal', -9.55, 1.54, z + .05, .02, .14, .018); } }
  box('plastic', -9.62, 0, 1.97, .5, .1, 3.58); box('granite', -9.59, .86, 1.97, .64, .04, 3.64, { r: .008 }); solid(-9.92, 0, .15, -9.28, .9, 3.8, 'wood'); solid(-9.92, 1.5, .15, -9.56, 2.2, 2.5, 'wood');
  box('metal', -9.6, .0, 4.35, .66, 1.85, .7, { r: .03, solid: 'metal' }); box('plastic', -9.255, .8, 4.1, .03, .7, .025);
  cyl('metal', -9.6, .9, 2.9, .12, .14); cyl('glass', -9.7, .9, 1.2, .04, .26); box('plastic', -9.65, .9, .7, .34, .26, .46, { r: .02 });
  table('wood', -5.9, 2.9, 1.0, 1.9); chair('darkwood', -6.75, 2.5, -Math.PI / 2 + .1); chair('darkwood', -5.0, 3.3, Math.PI / 2 - .2); chair('darkwood', -5.05, 2.2, Math.PI / 2 + .5); chair('darkwood', -5.9, 4.3, .1);
  cyl('white', -5.7, .75, 2.5, .12, .018); cyl('white', -6.1, .75, 3.3, .12, .018); cyl('glass', -5.8, .75, 3.2, .035, .24); box('card', -6.0, .75, 2.8, .3, .05, .3, { ry: .3 });
  cyl('metal', -5.9, 2.25, 2.9, .008, .5, 6); shade(-5.9, 2.02, 2.9, .24, .05, .24, 'metal'); shade(-5.9, 2.021, 2.9, .235, .045, .236, 'metalin'); box('glowbulb', -5.9, 2.03, 2.9, .09, .11, .09, { r: .044 });
  box('white', -2.1, 0, .5, .7, .88, .62, { r: .01, solid: 'metal' }); box('metal', -2.9, 0, .5, .66, .88, .62, { r: .01, solid: 'metal' }); box('plastic', -2.9, .88, .5, .58, .015, .54);
  // office
  box('darkwood', 8.9, .71, 11.6, 1.0, .045, 2.0, { r: .008 }); box('darkwood', 8.9, 0, 10.75, .9, .71, .4, { solid: 'wood' }); box('darkwood', 8.9, 0, 12.45, .9, .71, .4, { solid: 'wood' }); solid(8.4, .68, 10.6, 9.4, .76, 12.6, 'wood');
  box('plastic', 9.1, .755, 11.3, .2, .02, .26); box('plastic', 9.12, .86, 11.3, .03, .36, .6, { r: .008 }); box('plastic', 8.72, .755, 11.35, .16, .02, .44); box('card', 8.75, .755, 12.1, .22, .03, .3, { ry: .2 });
  cyl('metal', 8.9, .755, 12.0, .07, .02); cyl('metal', 8.9, .755, 12.0, .008, .4, 6); shade(8.9, 1.1, 12.0, .14, .07, .16);
  cyl('plastic', 8.0, .04, 11.4, .28, .05, 5); cyl('metal', 8.0, .08, 11.4, .025, .36, 8); box('fabric2', 8.0, .43, 11.4, .5, .09, .5, { r: .04, solid: 'fabric' }); box('fabric2', 7.76, .56, 11.4, .08, .6, .46, { r: .035 });
  shelf('darkwood', 5.4, 12.74, 1.8, .3, 2.1, 0, 'books'); shelf('darkwood', 3.5, 12.74, 1.5, .3, 2.1, 0, 'books');
  for (const z of [8.0, 8.52]) { box('metal', 9.55, 0, z, .62, 1.32, .48, { r: .01, solid: 'metal' }); for (const y of [.1, .5, .9]) box('plastic', 9.235, y + .25, z, .015, .03, .16); }
  sofa('fabric2', 4.2, 8.15, 1.7, Math.PI); table('darkwood', 4.9, 10.2, 1.1, .6, .42);
  // bedroom
  box('darkwood', 3.6, .12, 5.9, 2.0, .2, 1.7, { solid: 'wood' }); box('sheet', 3.65, .3, 5.9, 1.92, .26, 1.62, { r: .08, step: .15, solid: 'fabric' }); box('fabric2', 4.05, .36, 5.9, 1.2, .235, 1.7, { r: .07, step: .15 }); box('darkwood', 2.56, 0, 5.9, .07, 1.1, 1.75, { solid: 'wood' });
  for (const z of [5.5, 6.3]) box('sheet', 2.95, .53, z, .4, .15, .62, { r: .07, step: .1 });
  box('darkwood', 2.1, 0, 6.95, .5, .52, .44, { solid: 'wood' }); cyl('metal', 2.1, .52, 6.95, .06, .14); shade(2.1, .7, 6.95, .12, .07, .18); solid(5.9, 0, 6.85, 6.7, 2.05, 7.42, 'wood');
  box('darkwood', 6.3, 0, 7.13, .8, 2.05, .56); box('darkwood', 6.11, .06, 6.84, .37, 1.93, .02); box('darkwood', 6.5, .06, 6.84, .37, 1.93, .02); box('metal', 6.27, .95, 6.82, .02, .14, .02);
  box('darkwood', 9.5, 0, 5.6, .7, .85, 1.4, { solid: 'wood' }); for (const y of [.08, .34, .6]) for (const z of [5.27, 5.93]) { box('darkwood', 9.14, y, z, .02, .22, .62); box('metal', 9.12, y + .1, z, .02, .02, .1); }
  box('fabric2', 5.6, 0, 3.4, 2.6, .014, 1.8, { r: .006 }); chair('darkwood', 8.9, 2.1, 2.2, 'fabric'); box('card', 2.1, 0, 1.0, .5, .4, .4, { ry: .2, solid: 'card' });
  // storage
  crate(-5.6, 0, -2.6, .95, .08); crate(-4.55, 0, -2.45, .8, -.1); crate(-5.4, .95, -2.6, .65, .35); crate(-2.0, 0, -5.6, 1.0, .05); crate(-2.1, 1.0, -5.65, .6, -.2); crate(-.9, 0, -5.9, .7, .3);
  crate(-6.6, 0, -6.3, .9, .15); crate(1.9, 0, -5.9, .85, -.1);
  drum(-9.4, -4.8); drum(-9.35, -4.15, 'metal'); drum(-8.75, -4.6); drum(.9, -.6); drum(2.5, -.55, 'metal');
  shelf('metal', -4, -7.66, 2.4, .5, 2.1, 0, 'junk'); shelf('metal', -.6, -7.66, 2.2, .5, 2.1, 0, 'junk'); shelf('metal', -9.66, -1.8, 2.2, .5, 2.1, 1, 'junk');
  table('darkwood', -3.6, -.55, 1.8, .7, .9); box('metal', -4.0, .9, -.6, .4, .2, .2, { ry: .2 }); box('card', -3.2, .9, -.55, .3, .2, .3, { ry: .5 });
  box('metal', -6.6, H - .12, -4, 1.4, .05, .2, { r: .008 }); box('glowtube', -6.6, H - .16, -4.04, 1.3, .035, .035, { r: .016 }); box('glowtube', -6.6, H - .16, -3.96, 1.3, .035, .035, { r: .016 });
  box('plastic', 2.9, 2.28, -7.2, .05, .16, .34); box('exit', 2.868, 2.3, -7.2, .012, .12, .3, { r: .003 });
  for (const x of [-7.5, -1.5]) box('metal', x, H - .1, -4, .09, .09, 7.9, { r: .04 });
  // back room
  chair('metal', 6.6, -4.3, .2); cyl('metal', 6.6, 2.35, -4.3, .008, .4, 6); shade(6.6, 2.12, -4.3, .2, .05, .2, 'metal'); shade(6.6, 2.121, -4.3, .195, .045, .195, 'metalin'); box('glowbulb', 6.6, 2.13, -4.3, .09, .11, .09, { r: .044 });
  table('metal', 9.3, -4.4, .8, 2.0, .85); box('plastic', 9.3, .85, -3.8, .36, .12, .5, { r: .02 }); box('card', 9.25, .85, -4.6, .4, .24, .3, { ry: .2 }); cyl('glass', 9.1, .85, -5.1, .04, .25);
  crate(3.75, 0, -.75, .9, .05); crate(3.7, .9, -.75, .6, .3); drum(9.5, -7.5); drum(8.9, -7.55, 'metal'); crate(6.2, 0, -7.3, .8, .1); box('sheet', 4.6, .1, -5.0, .9, .16, 1.9, { r: .07, step: .12, ry: .1 }); solid(4.1, 0, -5.95, 5.1, .24, -4.05, 'fabric');
  return { groups, solids, doors };
}

/* nearest hit of a ray against axis-aligned boxes. Returns {t, n:[x,y,z], box} or null. */
export function rayBoxes(boxes, ox, oy, oz, dx, dy, dz, max, any) {
  let best = max, hb = null, hn = 0, hs = 0;
  const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i]; if (b.off) continue;
    let a = (b.x0 - ox) * ix, c = (b.x1 - ox) * ix, t0 = a < c ? a : c, t1 = a < c ? c : a, ax = 0;
    if (t1 < 0 || t0 > best) continue;
    a = (b.y0 - oy) * iy; c = (b.y1 - oy) * iy; let n = a < c ? a : c, f = a < c ? c : a;
    if (n > t0) { t0 = n; ax = 1; } if (f < t1) t1 = f; if (t0 > t1) continue;
    a = (b.z0 - oz) * iz; c = (b.z1 - oz) * iz; n = a < c ? a : c; f = a < c ? c : a;
    if (n > t0) { t0 = n; ax = 2; } if (f < t1) t1 = f; if (t0 > t1 || t0 < 0 || t0 >= best) continue;
    if (any) return true;
    best = t0; hb = b; hn = ax; hs = (ax === 0 ? dx : ax === 1 ? dy : dz) > 0 ? -1 : 1;
  }
  if (!hb) return any ? false : null;
  const n = [0, 0, 0]; n[hn] = hs; return { t: best, n, box: hb };
}
