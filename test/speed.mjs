/* Bar speed. The reader is given a made-up garage rather than anyone's footage: a noisy
   wall, a bar with two plates and a lifter, moved by numbers this file knows. */
import { open } from './harness.mjs';
let F = 0;
const say = (ok, m) => { if (!ok) F++; console.log((ok ? 'PASS ' : 'FAIL ') + m); };
const { b, p, errs } = await open();
const run = (kind, extra = {}) => p.evaluate(([kind, x]) => {
  const W = 200, H = 356, fps = 24, seed = (n) => { let s = n; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
  // Blocky texture: something to hold on to, as a real room has.
  const tex = (w, h, n, lo, hi) => { const r = seed(n), g = new Uint8Array(w * h), c = 4, m = {};
    for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { const k = (y / c | 0) * 999 + (i / c | 0); if (m[k] == null) m[k] = lo + r() * (hi - lo); g[y * w + i] = m[k]; } return g; };
  const wall = tex(W + 40, H + 80, 7, 40, 130), plate = tex(34, 70, 11, 0, 255), body = tex(60, 90, 23, 60, 220);
  const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
  const ups = x.ups || [1.2, 1.3, 1.8], depth = 70, evs = []; let t = 3;
  const squat = kind !== 'pull';
  for (const u of ups) { if (squat) { evs.push([t, 1.2, 0, depth]); t += 1.2 + (x.pause || 0.1); evs.push([t, u, depth, 0]); t += u + 1; }
    else { evs.push([t, u, depth, 0]); t += u + 0.5; evs.push([t, 1, 0, depth]); t += 1.6; } }
  const dur = t + 2, frames = [], times = [], noise = seed(5);
  const at = (s) => { let y = squat ? 0 : depth; for (const [a, d, f, g] of evs) if (s >= a) y = f + (g - f) * ease((s - a) / d);
    if (x.unrack && s < 2) y = 26 * (1 - ease(s / 1.2)); if (kind === 'still') y = 0; return y; };
  for (let i = 0; i < dur * fps; i++) {
    const s = i / fps, cam = x.cam && s < 2 ? Math.round(60 * (1 - ease(s / 1.8))) : 0, y = Math.round(110 + at(s)) - cam, g = new Uint8Array(W * H);
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) g[r * W + c] = wall[(r + cam) * (W + 40) + c] + noise() * 8;
    const put = (tx, w, h, px, py) => { for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const yy = py + r; if (yy >= 0 && yy < H) g[yy * W + px + c] = tx[r * w + c]; } };
    put(plate, 34, 70, 8, y); put(plate, 34, 70, 158, y); put(body, 60, 90, 70, y + 10);
    frames.push(g); times.push(s);
  }
  const o = readBar(frames, times, W, H, { floor: !squat, reps: x.logged || ups.length });
  // Smoothstep spends this share of its time between 5% and 95% of the way.
  return { got: o.reps.map((r) => +r.up.toFixed(2)), want: ups.map((u) => +(u * 0.729).toFixed(2)), why: o.why, votes: o.votes };
}, [kind, extra]);
const close = (o) => o.got.length === o.want.length && o.got.every((v, i) => Math.abs(v - o.want[i]) <= 0.1);
const line = (o) => ` got ${o.got.join(' ') || o.why} want ${o.want.join(' ')}`;
let o = await run('squat'); say(close(o), 'a squat triple, nothing marked:' + line(o));
o = await run('pull'); say(close(o), 'a pull starts from the floor:' + line(o));
o = await run('squat', { unrack: true }); say(close(o), 'the un-rack is not a rep:' + line(o));
o = await run('squat', { cam: true }); say(close(o), 'nor is setting the phone down:' + line(o));
o = await run('squat', { ups: [1.4], pause: 1 }); say(close(o), 'a pause at the bottom is not counted as time up:' + line(o));
o = await run('squat', { logged: 5 }); say(o.got.length === 3, 'a wrong rep count in the log does not invent reps: ' + o.got.length);
o = await run('still'); say(o.got.length === 0, 'and nothing moving is no reps, not a guess: ' + (o.why || o.got));
const low = await p.evaluate(() => ['Conventional Deadlift', 'Romanian Deadlift', 'Low-Bar Squat', 'Overhead Press', 'Competition Bench', 'Cambered Bench'].map(startsLow).join());
say(low === 'true,false,false,true,false,false', 'and it knows which lifts start at the bottom');
if (errs.length) { F++; console.log('  ' + errs[0].slice(0, 200)); }
await b.close();
console.log(F ? 'FAILS ' + F : 'ALL PASS');
