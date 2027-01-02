/* All sound is synthesised: layered noise and tones through a room reverb. No audio files. */
const R = Math.random;
export class Sound {
  start() {
    if (this.c) { this.c.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = this.c = new C();
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 8; comp.attack.value = .002; comp.release.value = .18; this.duck = c.createBiquadFilter(); this.duck.type = 'lowpass'; this.duck.frequency.value = 20000; this.out = c.createGain(); this.out.gain.value = .9; this.out.connect(this.duck).connect(comp).connect(c.destination);
    const n = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * 1.1, c.sampleRate); for (let k = 0; k < 2; k++) { const q = ir.getChannelData(k); let lp = 0; for (let i = 0; i < q.length; i++) { const t = i / c.sampleRate; lp += ((R() * 2 - 1) - lp) * (.75 * Math.exp(-t * 2.5) + .08); q[i] = lp * (Math.exp(-t * 7.5) + (i % 1871 < 3 && t < .12 ? 1.5 * Math.exp(-t * 18) : 0)); } }
    this.rev = c.createConvolver(); this.rev.buffer = ir; const g = c.createGain(); g.gain.value = .55; this.rev.connect(g).connect(this.out);
    const h = c.createOscillator(), h2 = c.createOscillator(), hg = c.createGain(), hf = c.createBiquadFilter(); h.type = h2.type = 'sawtooth'; h.frequency.value = 49.6; h2.frequency.value = 50.3; hf.frequency.value = 130; hg.gain.value = .035; h.connect(hf); h2.connect(hf); hf.connect(hg).connect(this.out); h.start(); h2.start();
    const w = this.src(.0, 0); w.loop = true; const wf = c.createBiquadFilter(), wg = c.createGain(); wf.type = 'bandpass'; wf.frequency.value = 260; wf.Q.value = .5; wg.gain.value = .022; w.connect(wf).connect(wg).connect(this.out); w.start(); c.resume();
  }
  src(off, rate = 1) { const s = this.c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = rate || 1; return s; }
  listen(x, z, yaw) { this.lx = x; this.lz = z; this.ly = yaw; }
  /* pos: {x,z}; muffled when a wall is between */
  bus(pos, vol, muffled, wet = .5) {
    const c = this.c, g = c.createGain(), w = c.createGain(); let v = vol, p = 0;
    if (pos) { const dx = pos.x - this.lx, dz = pos.z - this.lz, d = Math.hypot(dx, dz); v /= 1 + d * .28; p = d < .3 ? 0 : (dx * Math.cos(this.ly) - dz * Math.sin(this.ly)) / d * .85; }
    g.gain.value = v * (muffled ? .55 : 1); let o = g; if (muffled) { const f = c.createBiquadFilter(); f.frequency.value = 520; o.connect(f); o = f; }
    if (c.createStereoPanner) { const s = c.createStereoPanner(); s.pan.value = p; o.connect(s); o = s; } o.connect(this.out); w.gain.value = wet; o.connect(w).connect(this.rev); return g;
  }
  burst(b, { t = 0, a = .001, d = .1, f = 1000, type = 'bandpass', q = .7, v = 1, f2 }) { const c = this.c, T = c.currentTime + t, s = this.src(), F = c.createBiquadFilter(), g = c.createGain(); F.type = type; F.Q.value = q; F.frequency.setValueAtTime(f, T); if (f2) F.frequency.exponentialRampToValueAtTime(f2, T + d); g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(v, T + a); g.gain.exponentialRampToValueAtTime(.0008, T + a + d); s.connect(F).connect(g).connect(b); s.start(T, R() * 1.5, a + d + .05); }
  tone(b, { t = 0, f = 100, f2 = 50, d = .1, v = 1, type = 'sine' }) { const c = this.c, T = c.currentTime + t, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, T); o.frequency.exponentialRampToValueAtTime(f2, T + d); g.gain.setValueAtTime(v, T); g.gain.exponentialRampToValueAtTime(.0008, T + d); o.connect(g).connect(b); o.start(T); o.stop(T + d + .02); }
  play(name, pos, muffled, k = 1) { if (!this.c || this.c.state !== 'running') return; this[name](pos, muffled, k); }
  shot(p, m) { const b = this.bus(p, .95, m, .8); this.burst(b, { d: .045, f: 3200, type: 'highpass', v: 1.5 }); this.burst(b, { d: .16, f: 1500, f2: 260, type: 'lowpass', v: 2.3 }); this.burst(b, { t: .012, d: .34, f: 420, f2: 90, type: 'lowpass', v: 1.3 }); this.tone(b, { f: 165 + R() * 20, f2: 42, d: .14, v: 1.5 }); this.burst(b, { t: .045, d: .025, f: 4200, q: 3, v: .25 }); }
  ak(p, m) { const b = this.bus(p, 1.1, m, .9); this.burst(b, { d: .06, f: 2400, type: 'highpass', v: 1.3 }); this.burst(b, { d: .22, f: 1100, f2: 180, type: 'lowpass', v: 2.5 }); this.tone(b, { f: 130, f2: 36, d: .18, v: 1.7 }); }
  flesh(p, m, k) { const b = this.bus(p, .9 * k, m, .25); this.burst(b, { d: .07, f: 700, f2: 160, type: 'lowpass', v: 2.2 }); this.burst(b, { t: .012, d: .09, f: 1700, f2: 500, q: 2.5, v: .7 }); this.tone(b, { f: 120, f2: 55, d: .07, v: .9 }); }
  head(p, m) { const b = this.bus(p, 1, m, .3); this.burst(b, { d: .03, f: 2600, q: 1.5, v: 1.5 }); this.burst(b, { t: .01, d: .2, f: 900, f2: 180, type: 'lowpass', v: 2.3 }); for (let i = 0; i < 6; i++) this.burst(b, { t: .09 + R() * .5, d: .03, f: 500 + R() * 900, q: 4, v: .5 }); }
  wall(p, m) { const b = this.bus(p, .45, m, .4); this.burst(b, { d: .05, f: 1900, v: 1.2 }); this.burst(b, { t: .03, d: .25, f: 3600, type: 'highpass', v: .16 }); }
  metal(p, m) { const b = this.bus(p, .4, m, .6), f = 1400 + R() * 1400; this.burst(b, { d: .02, f: 4000, type: 'highpass', v: 1 }); for (const x of [1, 1.52, 2.31]) this.tone(b, { f: f * x, f2: f * x * .985, d: .35 / x, v: .25 }); }
  thud(p, m, k) { const b = this.bus(p, .8 * k, m, .3); this.tone(b, { f: 95, f2: 38, d: .16, v: 1.4 }); this.burst(b, { d: .1, f: 420, f2: 120, type: 'lowpass', v: 1.4 }); }
  step(p, m, k) { const b = this.bus(p, .2 * k, m, .3); this.tone(b, { f: 90 + R() * 25, f2: 45, d: .07, v: .9 }); this.burst(b, { d: .05, f: 600 + R() * 500, v: .9 }); this.burst(b, { t: .03, d: .05, f: 2400, v: .15 }); }
  shell(p) { const b = this.bus(p, .13, 0, .5), f = 3600 + R() * 1400; for (const [t, v] of [[0, 1], [.09 + R() * .05, .6], [.19, .3]]) { this.tone(b, { t, f, f2: f * .99, d: .09, v }); this.tone(b, { t, f: f * 1.63, f2: f * 1.6, d: .05, v: v * .6 }); } }
  click(p, m, k) { const b = this.bus(p, .3 * k, m, .2); this.burst(b, { d: .018, f: 2600, q: 2, v: 1.5 }); this.tone(b, { f: 420, f2: 240, d: .03, v: .5 }); }
  door(p, m) { const b = this.bus(p, 1, m, .7); this.tone(b, { f: 110, f2: 40, d: .22, v: 1.8 }); this.burst(b, { d: .12, f: 800, f2: 200, type: 'lowpass', v: 2 }); this.burst(b, { t: .02, d: .16, f: 2100, q: 1.2, v: .6 }); this.burst(b, { t: .2, d: .12, f: 500, type: 'lowpass', v: 1.2 }); }
  creak(p, m) { const b = this.bus(p, .25, m, .5); for (let i = 0; i < 9; i++) this.tone(b, { t: i * .05 + R() * .02, f: 330 + i * 22 + R() * 50, f2: 300, d: .05, v: .35, type: 'sawtooth' }); }
  bang(p, m) { const b = this.bus(p, 1.6, m, 1); this.burst(b, { d: .1, f: 2000, type: 'highpass', v: 2 }); this.burst(b, { d: .6, f: 900, f2: 60, type: 'lowpass', v: 3 }); this.tone(b, { f: 120, f2: 28, d: .4, v: 2 }); }
  ring(p, m, k) { const c = this.c, T = c.currentTime; this.duck.frequency.cancelScheduledValues(T); this.duck.frequency.setValueAtTime(700, T); this.duck.frequency.exponentialRampToValueAtTime(20000, T + 3.5 * k); const g = c.createGain(); g.connect(c.destination); this.tone(g, { f: 3150, f2: 3130, d: 4 * k, v: .05 * k }); }
  hurt() { const b = this.bus(null, .8, 0, .1); this.tone(b, { f: 150, f2: 60, d: .14, v: 1.3 }); this.burst(b, { d: .1, f: 500, f2: 150, type: 'lowpass', v: 1.8 }); }
  beat() { const b = this.bus(null, .5, 0, 0); this.tone(b, { f: 62, f2: 40, d: .12, v: 1.1 }); this.tone(b, { t: .17, f: 54, f2: 36, d: .13, v: .8 }); }
  win() { const b = this.bus(null, .25, 0, .8); [196, 293.7, 392].forEach((f, i) => this.tone(b, { t: i * .16, f, f2: f * .998, d: 1.4, v: .5, type: 'triangle' })); }
}
