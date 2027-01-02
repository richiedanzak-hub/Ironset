// Six-degree-of-freedom flight model of a 150-seat twinjet with fly-by-wire.
// No rendering code in here, so the same file runs in the browser and in the Node tests.
//
// World frame: origin on the runway 19 threshold, -z is the landing direction, +x is right of it,
// y is up (metres above the threshold). Body frame: -z nose, +x right wing, +y up.

export const KT = 0.514444, FT = 0.3048, G = 9.80665, DEG = Math.PI / 180;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const toward = (v, t, d) => v < t ? Math.min(t, v + d) : Math.max(t, v - d);

export const ELEV = 1966.03;               // threshold elevation, m above sea level (6450 ft)
export const RWY = { length: 1920.2, width: 45.7, heading: 199.3, magHeading: 189, aim: 314, gs: 3.0 };

export const MASS = 60000;
const S = 122.6, B = 35.8, C = 4.19, AR = B * B / S;
const IXX = 1.05e6, IYY = 2.9e6, IZZ = 3.7e6;
const TMAX = 118000;                       // sea-level static thrust per engine, N

// Flap lever 0, 1, 2, 3, FULL
const FLAP = {
  cl0:   [0.26, 0.55, 0.80, 0.99, 1.17],
  clmax: [1.48, 1.98, 2.38, 2.58, 2.76],
  cd0:   [0.020, 0.031, 0.047, 0.060, 0.083],
  cm0:   [0.02, -0.02, -0.05, -0.07, -0.09],
};
export const VFE = [350, 230, 200, 185, 177];
export const FLAP_NAME = ['0', '1', '2', '3', 'FULL'];
const tab = (t, f) => { const i = Math.min(3, Math.floor(f)); return lerp(t[i], t[i + 1], f - i); };

// Where the wheels hang with the legs fully extended, relative to the centre of gravity.
export const GEAR = [
  { n: 'nose', x: 0,      y: -3.50, z: -11.55, k: 190e3, c: 52e3,  smax: 0.43 },
  { n: 'left', x: -3.795, y: -3.58, z: 1.09,   k: 700e3, c: 165e3, smax: 0.47 },
  { n: 'right', x: 3.795, y: -3.58, z: 1.09,   k: 700e3, c: 165e3, smax: 0.47 },
];
// Parts that should never touch the ground.
const HULL = [
  { n: 'tail',  x: 0,     y: -1.42, z: 10.0,   soft: true },
  { n: 'pod',   x: -5.75, y: -2.62, z: -4.2,  soft: true },
  { n: 'pod',   x: 5.75,  y: -2.62, z: -4.2,  soft: true },
  { n: 'wing',  x: -17.4, y: 0.55,  z: 5.0,   soft: true },
  { n: 'wing',  x: 17.4,  y: 0.55,  z: 5.0,   soft: true },
  { n: 'belly', x: 0,     y: -1.60, z: -9.5 },
  { n: 'belly', x: 0,     y: -1.95, z: 2 },
];

const rot = (q, v) => {                    // body -> world
  const [x, y, z, w] = q, [a, b, c] = v;
  const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a);
  return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx];
};
const inv = (q, v) => rot([-q[0], -q[1], -q[2], q[3]], v);
export const rotate = rot, unrotate = inv;

export function quatFrom(heading, pitch, roll) { // heading: + right of runway axis, radians
  const cy = Math.cos(-heading / 2), sy = Math.sin(-heading / 2), cp = Math.cos(pitch / 2), sp = Math.sin(pitch / 2),
    cr = Math.cos(-roll / 2), sr = Math.sin(-roll / 2);
  // q = Ry * Rx * Rz
  const a = [cy * sp, sy * cp, -sy * sp, cy * cp];
  return [a[0] * cr + a[1] * sr, a[1] * cr - a[0] * sr, a[3] * sr + a[2] * cr, a[3] * cr - a[2] * sr];
}

// ---------------------------------------------------------------- atmosphere and wind
export class Wind {
  constructor({ from = 199, kt = 0, gust = 0, turb = 0, rotor = 0, seed = 7 } = {}) {
    Object.assign(this, { from, kt, gust, turb, rotor });
    this.s = seed >>> 0; this.t = 0; this.u = this.v = this.w = this.p = 0; this.g = 0; this.next = 4; this.ev = null;
    const a = (from - RWY.heading) * DEG;  // direction the wind comes from, relative to the landing direction
    this.dir = [-Math.sin(a), 0, Math.cos(a)]; // where it blows to, in world axes
  }
  rnd() { this.s = (Math.imul(this.s, 1664525) + 1013904223) >>> 0; return this.s / 4294967296; }
  nrm() { return (this.rnd() + this.rnd() + this.rnd() + this.rnd() - 2) * 1.73; }
  step(dt, agl, V) {
    this.t += dt;
    const h = clamp(agl, 3, 600), L = clamp(h * 2.2, 60, 530), a = Math.min(1, V * dt / L), n = Math.sqrt(2 * a);
    const sig = this.turb * (0.6 + 0.4 * Math.min(1, h / 120)), sw = sig * clamp(h / 90, 0.25, 1) * 0.75;
    this.u += -this.u * a + n * sig * this.nrm();
    this.v += -this.v * a + n * sig * this.nrm();
    this.w += -this.w * a * 1.8 + n * 1.34 * sw * this.nrm();
    this.p += -this.p * Math.min(1, V * dt / 45) + Math.sqrt(2 * V * dt / 45) * sig * 0.012 * this.nrm();
    // separate one-minus-cosine gusts on top of the steady wind
    if (this.gust > this.kt && !this.ev && this.t > this.next) this.ev = { t: 0, d: 1.6 + this.rnd() * 3.2, a: (this.gust - this.kt) * (0.45 + 0.6 * this.rnd()) };
    if (this.ev) {
      this.ev.t += dt; this.g = this.ev.a * 0.5 * (1 - Math.cos(2 * Math.PI * Math.min(1, this.ev.t / this.ev.d)));
      if (this.ev.t > this.ev.d) { this.ev = null; this.g = 0; this.next = this.t + 1.5 + this.rnd() * 5; }
    }
  }
  at(agl) {                                // m/s, world axes
    const prof = clamp(Math.pow(Math.max(agl, 1.5) / 10, 0.15), 0.72, 1.55), k = (this.kt * prof + this.g) * KT;
    const roll = this.rotor * Math.sin(this.t * 0.37) * clamp(agl / 150, 0, 1);
    return [this.dir[0] * k + this.v, this.w + roll, this.dir[2] * k + this.u];
  }
}
export const density = (msl) => 1.225 * Math.pow(1 - 2.25577e-5 * Math.max(0, msl), 4.2559);

// ---------------------------------------------------------------- the aeroplane
export class Jet {
  constructor(env) { this.env = env; this.reset({}); }

  // env: { ground(x,z) -> height, surface(x,z) -> {mu, roll, paved}, wind: Wind }
  reset({ dist = 5556, ias = 133, flaps = 4, gear = 1, offX = 0, offH = 0, fuelTrim = 0, engOut = -1 } = {}) {
    const z = dist, y = (dist + RWY.aim) * Math.tan(RWY.gs * DEG) + offH;
    const rho = density(y + ELEV), V = ias * KT * Math.sqrt(1.225 / rho), g = dist > 60 ? -RWY.gs * DEG : 0;
    const w = this.env.wind.at(y), vx = 0, along = Math.sqrt(Math.max(0, (V * Math.cos(g)) ** 2 - w[0] ** 2)) - w[2];
    const vy = -along * Math.tan(-g), crab = Math.asin(clamp(-w[0] / V, -0.5, 0.5));
    this.pos = [offX, y, z]; this.vel = [vx, vy, -along]; this.w = [0, 0, 0];
    this.flapLever = flaps; this.flap = flaps; this.gearLever = gear; this.gear = gear;
    const qS = 0.5 * rho * V * V * S, cl = MASS * G * Math.cos(g) / qS, al = this.alphaFor(cl, flaps);
    this.q = quatFrom(crab, al + g, 0); this.alpha = al; this.beta = 0;
    const cd = this.drag(cl, flaps, gear, 0, 1), T = clamp(MASS * G * Math.sin(g) + cd * qS, 0, 2e5) / (engOut >= 0 ? 1 : 2);
    this.engOut = engOut;
    const n = this.n1For(T, rho, V); this.n1 = [n, n]; if (engOut >= 0) this.n1[engOut] = 0.06;
    this.lever = this.leverFor(n); this.rev = [0, 0]; this.revLever = 0;
    this.spoilerArm = true; this.speedbrake = 0; this.spoil = 0; this.autobrake = 2; this.brake = [0, 0]; this.pedal = 0;
    this.el = 0; this.ail = 0; this.rud = 0; this.ths = 0; this.trimmed = false;
    this.gRef = g; this.phiRef = 0; this.thRef = null; this.flareT = 0; this.betaI = 0;
    this.strut = [0, 0, 0]; this.strutV = [0, 0, 0]; this.load = [0, 0, 0]; this.spin = [0, 0, 0]; this.steer = 0; this.slip = [0, 0, 0];
    this.nz = 1; this.nzPeak = 1; this.ny = 0; this.ax = 0; this.time = 0; this.airborne = true; this.onGround = false; this.gndT = 0;
    this.td = null; this.bounces = 0; this.airT = 0; this.contact = {}; this.slide = false; this.crashed = null; this.events = [];
    this.athr = true; this.vtgt = ias; this.athrI = n; this.ap = false; this.apI = 0; this.apX = 0; this.goAround = false;
    this.aero = {}; this.collapsed = [false, false, false]; this.maxBank = 0; this.stopped = false; this.decel = 0; this.ias = ias;
    this.measure(0);
  }

  alphaFor(cl, f) { return (cl - tab(FLAP.cl0, f)) / 5.55; }
  lift(a, f, ge) {
    const c0 = tab(FLAP.cl0, f), m = tab(FLAP.clmax, f), lin = c0 + 5.55 * (1 + 0.075 * (1 - ge)) * a;
    const knee = m - 0.22;                 // rounded top of the lift curve, then a gentle break
    if (lin <= knee) return Math.max(lin, -0.9);
    const x = (lin - knee) / 0.44; return x < 1 ? knee + 0.22 * (2 * x - x * x) : m - 0.55 * (1 - Math.exp(-(x - 1) * 0.9));
  }
  drag(cl, f, gear, sp, ge) { return tab(FLAP.cd0, f) + 0.020 * gear + 0.055 * sp + cl * cl / (Math.PI * 0.81 * AR) * ge; }
  tmax(rho, V) { const m = V / 335; return TMAX * Math.pow(rho / 1.225, 0.78) * (1 - 0.62 * m + 0.35 * m * m); }
  n1For(T, rho, V) { return 0.18 + 0.82 * Math.pow(clamp(T / this.tmax(rho, V), 0.002, 1), 1 / 1.9); }
  thrustFor(n, rho, V) { return this.tmax(rho, V) * Math.pow(clamp((n - 0.18) / 0.82, 0, 1.05), 1.9); }
  leverFor(n) { return clamp((n - this.idle()) / (1 - this.idle()), 0, 1); }
  idle() { return this.onGround ? 0.22 : this.flapLever > 2 ? 0.31 : 0.27; }

  // Speeds the crew would read off the landing card, knots.
  speeds() {
    const vs = (f) => Math.sqrt(2 * MASS * G / (1.225 * S * tab(FLAP.clmax, f))) / KT;
    const f = this.flap, h = -(this.env.wind.at(10)[2]) / KT * -1;
    return { vs: vs(f), vls: vs(f) * (f > 3.5 || f < 0.5 ? 1.23 : 1.26), vref: vs(4) * 1.23, head: h };
  }
  vapp() { const s = this.speeds(); return Math.round(s.vref + clamp(s.head / 3, 5, 15)); }

  measure() {
    const f = rot(this.q, [0, 0, -1]), r = rot(this.q, [1, 0, 0]), u = rot(this.q, [0, 1, 0]);
    this.pitch = Math.asin(clamp(f[1], -1, 1)); this.hdg = Math.atan2(f[0], -f[2]);
    const lvl = Math.hypot(f[0], f[2]) || 1; this.roll = Math.atan2(-r[1], (u[1] * lvl - 0) || 1e-6);
    this.roll = Math.atan2(-r[1], u[1]);
    const gs = Math.hypot(this.vel[0], this.vel[2]); this.gs = gs; this.gamma = Math.atan2(this.vel[1], Math.max(gs, 0.5)); this.trk = gs > 1 ? Math.atan2(this.vel[0], -this.vel[2]) : this.hdg;
    this.agl = this.pos[1] - this.env.ground(this.pos[0], this.pos[2]);
    this.ra = this.agl + GEAR[1].y * Math.cos(this.pitch) - GEAR[1].z * Math.sin(this.pitch) + (this.onGround ? this.strut[1] : 0); // wheels to ground
    this.vs = this.vel[1];
  }

  // ---- one fixed step. ctl: {pitch:+nose up, roll:+right, yaw:+right, thr:0..1, brakeL, brakeR, rev:0..1}
  step(dt, ctl) {
    if (this.crashed && this.crashed.final) return;
    const env = this.env, wind = env.wind; this.time += dt; this.measure();
    wind.step(dt, Math.max(this.agl, 1), Math.max(this.gs, 20));
    const wv = wind.at(this.agl), rho = density(this.pos[1] + ELEV);
    const rel = inv(this.q, [this.vel[0] - wv[0], this.vel[1] - wv[1], this.vel[2] - wv[2]]);
    const V = Math.max(1, Math.hypot(...rel)), fwd = -rel[2], alpha = V > 15 ? Math.atan2(-rel[1], Math.max(fwd, 1)) : 0, beta = V > 15 ? Math.asin(clamp(rel[0] / V, -1, 1)) : 0;
    this.alpha = alpha; this.beta = beta; this.tas = V; const qb = 0.5 * rho * V * V; this.ias = Math.sqrt(2 * qb / 1.225) / KT; this.mach = V / 335;
    const qS = qb * S, effect = clamp(qb / 2800, 0, 1);

    // ---- systems
    this.flap = toward(this.flap, this.flapLever, dt / 4.5); this.gear = toward(this.gear, this.gearLever, dt / 9);
    const main = this.load[1] > 2e4 || this.load[2] > 2e4, both = this.load[1] > 2e4 && this.load[2] > 2e4;
    this.onGround = main || this.load[0] > 1e4; this.gndT = this.onGround ? this.gndT + dt : 0;
    const idleLever = ctl.thr < 0.06 || ctl.rev > 0;
    if (this.onGround && idleLever && (this.spoilerArm || ctl.rev > 0) && this.gs > 20) this.gspl = true;
    if (!this.onGround && this.airT > 2.5 || ctl.thr > 0.25) this.gspl = false;
    if (this.onGround && this.gs < 8) this.gspl = false;
    if (this.slide) { this.gspl = true; this.ap = this.athr = false; } // gear up on the runway: thrust off, lift dumped, full weight on the nacelles
    this.spoil = toward(this.spoil, this.gspl ? (both || this.slide ? 1 : 0.4) : this.speedbrake * 0.5, dt * 1.7);

    // ---- thrust
    let want = this.slide ? 0 : ctl.thr;
    if (this.athr && !this.onGround) {
      const e = this.vtgt - this.ias, acc = this.ax / KT; // kt, kt/s
      this.athrI = clamp(this.athrI + (e * 0.010 - acc * 0.03) * dt, 0.28, 0.98);
      let n = this.athrI + e * 0.020 - acc * 0.045;
      if (this.retard) n = this.idle();
      want = this.leverFor(clamp(n, this.idle(), 1));
      if (alpha > 13.5 * DEG && !this.retard) want = 1;
    }
    this.lever = want;
    const revOn = ctl.rev > 0 && this.onGround;
    for (let i = 0; i < 2; i++) {
      let tgt = lerp(this.idle(), 1, want); this.rev[i] = toward(this.rev[i], revOn ? 1 : 0, dt / 1.3);
      if (this.rev[i] > 0.02) tgt = revOn && this.rev[i] > 0.9 ? lerp(0.24, 0.74, ctl.rev) : 0.24;
      if (i === this.engOut) { tgt = 0.02 + 0.07 * Math.min(1, V / 80); }
      const n = this.n1[i], up = 0.035 + 0.26 * Math.max(0, (n - 0.22) / 0.55) ** 1.25; // slow to spool from idle
      this.n1[i] = n + clamp((tgt - n) * 1.1, -0.10, Math.min(up, 0.24)) * dt;
    }
    const T = [0, 1].map((i) => i === this.engOut ? -900 * effect : lerp(this.thrustFor(this.n1[i], rho, V), -0.42 * this.thrustFor(this.n1[i], rho, V), this.rev[i] > 0.5 ? 1 : 0));
    this.T = T;

    // ---- aerodynamics
    const hw = Math.max(0.4, this.agl + 0.6), gh = (16 * hw / B) ** 2, ge = gh / (1 + gh);
    const cl = this.lift(alpha, this.flap, ge) - this.spoil * (this.gspl ? 0.95 : 0.30);
    const cd = this.drag(cl, this.flap, this.gear, this.spoil * (this.gspl ? 1.9 : 1), ge) + 0.35 * beta * beta;
    const L = cl * qS, D = cd * qS, Y = -0.9 * beta * qS + 0.22 * this.rud * qS, ca = Math.cos(alpha), sa = Math.sin(alpha);
    this.cl = cl; this.stall = alpha > 15.2 * DEG && !this.onGround;
    const F = [Y, L * ca + D * sa, -(L * sa - D * ca)]; F[2] -= T[0] + T[1];

    // ---- control laws
    const p = -this.w[2], qr = this.w[0], r = -this.w[1];
    const k1 = qS * C * C / (2 * V), pb = qS * B * B / (2 * V);
    const cmBase = tab(FLAP.cm0, this.flap) - 0.95 * alpha - 0.10 * (1 - ge) + (this.gspl ? 0.10 : 0) * this.spoil;
    const mAero = qS * C * cmBase - 24 * k1 * qr + (T[0] + T[1]) * 0.9;
    const roll = this.roll, pit = this.pitch, inAir = !this.onGround;
    let qc, pc, bc = 0;
    const tanphi = Math.tan(clamp(Math.abs(roll), 0, 1)) * Math.sin(Math.min(Math.abs(roll), 1)) * G / V;
    // how fast the flight path is really bending, and the pitch rate needed to bend it as asked (the wing answers late)
    const gAct = (this.nz * Math.cos(roll) - Math.cos(this.gamma)) * G / V, bend = (gd) => gd + 1.5 * (gd - gAct) + tanphi;
    const low = this.ra < 50 * FT;
    let sp = ctl.pitch, sr = ctl.roll, sy = ctl.yaw;
    const law = this.ap ? this.autopilot(dt, V) : null, lawP = law || (this.flareHelp && inAir && this.ra < 15 && !this.goAround ? this.autopilot(dt, V) : null);
    if (inAir) {
      // pitch: the stick asks for load factor; let go and it holds the flight path
      if (lawP) { const gd = lawP.gdot + (lawP.gamma - this.gamma) * 0.85; qc = bend(clamp(gd, -0.05, 0.05)) + (law ? 0 : sp * 0.7 * DEG); this.gRef = this.gamma; this.thRef = pit; }
      else if (low && !this.goAround) { // flare law: holds pitch attitude and slowly lets the nose drop, so you have to pull
        if (this.thRef === null) { this.thRef = pit; this.flareT = 0; }
        if (this.ra < 30 * FT) { this.flareT += dt; if (this.flareT < 8) this.thRef -= 0.25 * DEG * dt; }
        this.thRef = clamp(this.thRef + sp * 3.6 * DEG * dt * (sp > 0 ? 1 : 1), pit - 2.5 * DEG, pit + 2.5 * DEG);
        qc = (this.thRef - pit) * 1.5 + sp * 3.0 * DEG; this.gRef = this.gamma;
      } else {
        this.thRef = null; const gd = sp * (sp > 0 ? 0.85 : 0.75) * G / V;
        this.gRef += gd * dt + (this.gamma - this.gRef) * dt * 0.22; this.gRef = clamp(this.gRef, this.gamma - 2 * DEG, this.gamma + 2 * DEG);
        if (Math.abs(sp) > 0.03) this.gRef += (this.gamma + gd * 0.9 - this.gRef) * Math.min(1, dt * 1.6);
        qc = bend(gd + (this.gRef - this.gamma) * 0.8);
      }
      const aMax = 14.5 * DEG; qc = Math.min(qc, (aMax - alpha) * 1.3 + 0.01); qc = clamp(qc, (-15 * DEG - pit) * 1.2, (30 * DEG - pit) * 1.2);
      // roll: the stick asks for roll rate; let go and it holds the bank
      if (law) { this.phiRef = law.phi; pc = clamp((law.phi - roll) * 1.15, -9 * DEG, 9 * DEG); bc = law.beta; }
      else {
        const lim = Math.abs(sr) > 0.04 ? 60 * DEG : 33 * DEG; this.phiRef = clamp(this.phiRef + sr * 15 * DEG * dt, -lim, lim);
        this.phiRef = clamp(this.phiRef, roll - 7 * DEG, roll + 7 * DEG); if (Math.abs(sr) < 0.02 && Math.abs(this.phiRef) < 0.8 * DEG) this.phiRef *= 1 - dt;
        pc = sr * 15 * DEG + (this.phiRef - roll) * 1.5; bc = -sy * 11 * DEG;
      }
    } else { this.gRef = this.gamma; this.phiRef = roll; this.thRef = pit; }

    let elC, ailC, rudC; const Kd = 1.75, qSC = Math.max(qS * C, 1), qSB = Math.max(qS * B, 1);
    const clBase = -0.14 * beta * 0.6 + 0.0, Lbase = qS * B * clBase - 0.52 * pb * p + 0.16 * pb * r * Math.max(cl, 0) * 0.5;
    const Nbase = qS * B * 0.135 * beta - 0.27 * pb * r + (T[0] - T[1]) * 5.75;
    if (inAir) {
      const qd = clamp((qc - qr) * 3.4, -0.35, 0.35); elC = -(IYY * qd - mAero - qSC * this.ths) / (qSC * Kd);
      const pd = (pc - p) * 2.6; ailC = (IXX * pd - Lbase) / (qSB * 0.115);
      const rc = G / V * Math.sin(roll) * Math.cos(pit); this.betaI = clamp(this.betaI + (beta - bc) * dt * 0.35, -0.3, 0.3);
      const rd = (rc - r) * 1.1 + (beta - bc) * 1.25 + this.betaI * 0.8; rudC = (IZZ * rd - Nbase) / (qSB * 0.13);
      this.ths = clamp(this.ths - clamp(this.el, -0.2, 0.2) * Kd * dt * 0.25, -0.5, 0.5);
    } else {
      if (law) { sy = law.yaw; sp = law.pitch; sr = clamp(-roll * 4, -1, 1); }
      elC = -sp * 0.42 - (qr > 0 || sp === 0 ? qr : qr * 0.6) * 2.2 - (this.load[0] < 1e4 && sp <= 0.02 ? 0 : 0) + 0.02; ailC = clamp(sr - p * 2, -1, 1); rudC = clamp(sy * 1.0 - r * 1.2 * 0, -1, 1);
      if (this.load[0] < 1e4) elC = clamp(((law ? -0.032 : -0.036 + clamp(sp, -0.5, 1) * 0.085) - qr) * -9 - 0.10, -0.5, 0.25); // lowers the nosewheel gently unless you hold it off
      elC += 0; this.thRef = pit;
    }
    const rate = (v, t, d) => toward(v, t, d * dt);
    this.el = rate(this.el, clamp(elC, -0.52, 0.28), 0.9); this.ail = rate(this.ail, clamp(ailC, -1, 1), 3.2); this.rud = rate(this.rud, clamp(rudC, -1, 1), 1.7);

    // ---- moments, body axes as (pitch, -yaw, -roll)
    const Mp = mAero + qSC * this.ths - Kd * qSC * this.el;
    const Ml = Lbase + qSB * 0.115 * this.ail + pb * wind.p * 0.52 * 2 * 1.5;
    const Mn = Nbase + qSB * 0.13 * this.rud * (this.onGround ? Math.max(0.55, 1 - 0.4 * Math.max(...this.rev)) : 1);
    const M = [Mp, -Mn, -Ml];

    // ---- wheels and anything else that touches
    const grd = this.wheels(dt, ctl, sy, law); for (let i = 0; i < 3; i++) { F[i] += grd.F[i]; M[i] += grd.M[i]; }

    // ---- integrate
    const a = rot(this.q, [F[0] / MASS, F[1] / MASS, F[2] / MASS]), w = this.w;
    this.nz += (F[1] / MASS / G - this.nz) * Math.min(1, dt * 22); this.ny = F[0] / MASS / G;
    const fv = this.gs > 3 ? (this.vel[0] * a[0] + this.vel[2] * a[2]) / this.gs : 0; this.ax += (fv - this.ax) * Math.min(1, dt * 2.2);
    a[1] -= G; for (let i = 0; i < 3; i++) { this.vel[i] += a[i] * dt; this.pos[i] += this.vel[i] * dt; }
    const wd = [(M[0] - (IYY * 0 + (IXX - IZZ)) * w[2] * w[1] * -1 * 0.0) / IYY, M[1] / IZZ, M[2] / IXX];
    for (let i = 0; i < 3; i++) this.w[i] = clamp(w[i] + wd[i] * dt, -2, 2);
    const q = this.q, [ox, oy, oz] = this.w, h = dt * 0.5;
    const n = [q[0] + h * (q[3] * ox + q[1] * oz - q[2] * oy), q[1] + h * (q[3] * oy + q[2] * ox - q[0] * oz), q[2] + h * (q[3] * oz + q[0] * oy - q[1] * ox), q[3] - h * (q[0] * ox + q[1] * oy + q[2] * oz)];
    const m = 1 / Math.hypot(...n); this.q = n.map((v) => v * m);

    if (this.onGround) { this.airT = 0; this.nzPeak = Math.max(this.nzPeak, this.nz); this.maxBank = Math.max(this.maxBank, Math.abs(roll)); this.decel += (-this.ax - this.decel) * Math.min(1, dt * 3); }
    else { if (this.td && this.airT < 0.3 && this.airT + dt >= 0.3) { this.bounces++; this.say('bounce'); } this.airT += dt; }
    if (this.onGround && this.gs < 0.6 && this.td) this.stopped = true;
  }

  wheels(dt, ctl, sy, law) {
    const F = [0, 0, 0], M = [0, 0, 0], env = this.env, vb = inv(this.q, this.vel), w = this.w, up = inv(this.q, [0, 1, 0]);
    const add = (x, y, z, f) => { F[0] += f[0]; F[1] += f[1]; F[2] += f[2]; M[0] += y * f[2] - z * f[1]; M[1] += z * f[0] - x * f[2]; M[2] += x * f[1] - y * f[0]; };
    const vAt = (x, y, z) => [vb[0] + w[1] * z - w[2] * y, vb[1] + w[2] * x - w[0] * z, vb[2] + w[0] * y - w[1] * x];
    // steering and brakes
    const steerMax = lerp(62, 6, clamp(this.gs / 22, 0, 1)) * DEG; this.steer = toward(this.steer, sy * steerMax, dt * 0.9);
    let bl = ctl.brakeL || 0, br = ctl.brakeR || 0; const manual = bl > 0.05 || br > 0.05;
    if (manual && this.onGround && this.gndT > 0.4) this.abOff = true;
    if (this.autobrake && this.gspl && !this.abOff && this.gndT > 1.1) {
      const tgt = [0, 1.7, 3.0][this.autobrake]; this.abI = clamp((this.abI || 0) + (tgt - this.decel) * dt * 0.5, 0, 1); bl = Math.max(bl, this.abI); br = Math.max(br, this.abI);
    } else this.abI = 0;
    this.brake[0] = toward(this.brake[0], bl, dt * 3); this.brake[1] = toward(this.brake[1], br, dt * 3);
    for (let i = 0; i < 3; i++) {
      const g = GEAR[i]; if (this.gear < 0.98 || this.collapsed[i]) { this.load[i] = 0; this.strut[i] = this.collapsed[i] ? g.smax : 0; continue; }
      const wp = rot(this.q, [g.x, g.y, g.z]), px = this.pos[0] + wp[0], py = this.pos[1] + wp[1], pz = this.pos[2] + wp[2];
      const gy = env.ground(px, pz), pen = gy - py, v = vAt(g.x, g.y, g.z), rate = -(rot(this.q, v)[1]);
      if (pen <= 0) { this.load[i] = 0; this.strut[i] = Math.max(0, this.strut[i] - dt * 1.5); this.spin[i] *= 1 - dt * 0.12; this.slip[i] = 0; continue; }
      const s = Math.min(pen, g.smax + 0.12), x = s / g.smax; this.strut[i] = s;
      let N = g.k * s * (1 + 1.1 * x * x) + g.c * clamp(rate, -1.2, 9) * (0.35 + 0.65 * Math.min(1, x * 4)); if (pen > g.smax) N += (pen - g.smax) * g.k * 9; N = Math.max(0, N);
      const sf = env.surface(px, pz);
      if (i && !this.td) this.touch(i, rate);
      if (!this.load[i] && N > 0) this.events.push({ t: 'contact', i, rate, x: px, z: pz, gs: this.gs, paved: sf.paved });
      if (rate > 7.2 && i) { this.collapsed[i] = true; this.crash('The landing gear collapsed', false); }
      this.load[i] = N; if (!sf.paved) this.offT = (this.offT || 0) + dt / 3;
      // tyre forces in the wheel's own direction
      const st = i ? 0 : this.steer, cs = Math.cos(st), sn = Math.sin(st); const vf = -v[2] * cs + v[0] * sn, vs = v[0] * cs + v[2] * sn;
      const sl = Math.atan2(vs, Math.abs(vf) + 1.2), muY = sf.mu * (i ? 0.85 : 0.75), fy = -muY * N * Math.tanh(sl * (i ? 9 : 7) / Math.max(muY, 0.05) * 0.8);
      const b = i ? this.brake[i - 1] : 0, want = b * MASS * G * 0.27, grip = Math.sqrt(Math.max(0, (sf.mu * 0.72 * N) ** 2 - (fy * 0.6) ** 2));
      const roll = (sf.roll + (sf.paved ? 0 : 0.00022 * this.gs * this.gs * 0.1)) * N; const fx = -(Math.min(want, grip) + roll) * Math.tanh(vf * 1.6);
      this.slip[i] = Math.abs(vs); this.spin[i] += (vf / (i ? 0.58 : 0.38) - this.spin[i]) * Math.min(1, dt * 14); this.skid = want > grip;
      // body frame: forward is -z
      const f = [fy * cs + fx * sn, 0, -(fx * cs) + fy * sn]; f[0] += up[0] * N; f[1] += up[1] * N; f[2] += up[2] * N;
      add(g.x, g.y + s, g.z, f);
    }
    for (const h of HULL) {
      const wp = rot(this.q, [h.x, h.y, h.z]), px = this.pos[0] + wp[0], py = this.pos[1] + wp[1], pz = this.pos[2] + wp[2], gy = env.ground(px, pz), pen = gy - py; if (pen <= 0) continue;
      const v = vAt(h.x, h.y, h.z), rate = -(rot(this.q, v)[1]), N = Math.max(0, 2.4e6 * pen + 2.2e5 * clamp(rate, -2, 8)), sp = Math.hypot(v[0], v[2]) + 0.1, fr = 0.42 * N;
      add(h.x, h.y, h.z, [up[0] * N - fr * v[0] / sp, up[1] * N, up[2] * N - fr * v[2] / sp]);
      if (!this.contact[h.n]) { this.contact[h.n] = { t: this.time, rate, gs: this.gs }; this.events.push({ t: 'strike', n: h.n, rate }); if (this.gear < 0.98 && !this.slide) { this.slide = true; if (!this.td) this.touch(1, rate); this.crash('You landed with the gear up', false); this.ap = this.athr = this.retard = false; } }
      if (rate > (h.soft ? 5.5 : 4.5)) this.crash(h.n === 'wing' ? 'A wing hit the ground' : 'The aircraft broke up on impact', true);
      else if (h.n === 'belly' && this.gear < 0.5) this.crash('You landed with the gear up', false);
      else if (h.n === 'wing' && this.gs > 30) this.crash('A wingtip dug in', true);
    }
    return { F, M };
  }

  touch(i, rate) {                          // first main wheel on the ground
    const along = -this.pos[2] - GEAR[1].z;
    this.td = { t: this.time, s: along, x: this.pos[0], fpm: rate / FT * 60, ias: this.ias, gs: this.gs / KT, pitch: this.pitch / DEG, roll: this.roll / DEG, crab: (this.hdg - this.trk) / DEG,
      vapp: this.vapp(), ms: rate, side: i === 1 ? 'left' : 'right', drift: this.vel[0] };
    this.nzPeak = 1; this.say('touchdown');
  }
  crash(why, final) { if (this.crashed && (this.crashed.final || !final)) return; this.crashed = { why, final, t: this.time }; this.say('crash'); }
  say(t, d) { this.events.push({ t, ...d }); }

  // ---- ILS autopilot with autoland and roll-out. Also flies the demo.
  autopilot(dt, V) {
    const x = this.pos[0], s = -this.pos[2], ra = this.ra, vx = this.vel[0], cz = this.env.wind.at(Math.max(this.agl, 3));
    if (this.onGround) {
      const yaw = clamp(-(x * 0.035 + vx * 0.16 + this.hdg * 1.6) - (-this.w[1]) * 1.2, -1, 1); return { yaw, pitch: this.load[0] > 1e4 ? -0.15 : 0 };
    }
    if (this.goAround) return { gamma: 7.5 * DEG, gdot: 0, phi: clamp(-(x * 0.0006 + vx * 0.03), -0.3, 0.3), beta: 0 };
    this.apX = clamp(this.apX + x * dt * 0.0016, -0.12, 0.12);
    let phi = clamp(-(clamp(x, -180, 180) * 0.0042 + vx * 0.052) - this.apX, -25 * DEG, 25 * DEG), beta = 0;
    if (ra < 11) { const k = clamp((11 - ra) / 6, 0, 1); beta = Math.asin(clamp(cz[0] / V, -0.25, 0.25)) * -0.85 * k; const need = 0.9 * 0.5 * density(this.pos[1] + ELEV) * V * V * S * beta / (MASS * G);
      phi = clamp(phi * 0.9 + need * 1.0, -5.5 * DEG, 5.5 * DEG); }
    const h = this.pos[1] + GEAR[1].y, on = (RWY.aim - s) * Math.tan(RWY.gs * DEG), e = on - h; let gamma, gdot = 0; // wheels track a beam that meets the runway at the aim point
    const fl = 11.5 + clamp(-this.vs - 3.3, 0, 2) * 3;
    if (ra < fl) { const vd = -Math.max(0.85, ra * 0.34 + 0.6); gamma = Math.atan2(vd, this.gs); gdot = clamp((vd - this.vs) * 0.9 + 0.33 * Math.max(0, -this.vs - 0.7) * 0.9, -0.4, 2.2) / V; }
    else { this.apI = clamp(this.apI + e * dt * 0.00035, -0.03, 0.03); gamma = clamp(-RWY.gs * DEG + clamp(e, -30, 30) * 0.0036 + this.apI, -6.5 * DEG, 3 * DEG); }
    this.retard = ra < 6.5; return { gamma, gdot, phi, beta };
  }
}

// ---------------------------------------------------------------- grading
export function grade(j) {
  const t = j.td; if (!t) return null; const out = []; let pts = 0, max = 0;
  const band = (v, good, bad) => clamp(1 - (v - good) / (bad - good), 0, 1);
  const add = (name, val, score, w, note) => { pts += score * w; max += w; out.push({ name, val, score, note }); };
  const f = t.fpm; add('Touchdown rate', `${Math.round(f)} ft/min`, f < 60 ? 0.9 : band(f, 190, 620), 32, f < 60 ? 'Very soft, maybe floated' : f < 200 ? 'Smooth' : f < 360 ? 'Firm but fine' : f < 600 ? 'Hard' : 'Very hard');
  const d = t.s, zone = d < 0 ? 0 : d < 150 ? 0.25 : d < 620 ? 1 : band(d, 620, 1050); add('Touchdown point', `${Math.round(d)} m`, zone, 24, d < 0 ? 'Short of the runway' : d < 150 ? 'Too close to the edge' : d < 620 ? 'In the touchdown zone' : 'Long');
  const c = Math.abs(t.x); add('Centreline', `${c.toFixed(1)} m ${c < 0.3 ? '' : t.x > 0 ? 'right' : 'left'}`.trim(), band(c, 1.5, 14), 16, c < 1.5 ? 'On the line' : c < 5 ? 'Slightly off' : 'Well off');
  const v = t.ias - t.vapp; add('Speed', `${Math.round(t.ias)} kt (${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v))})`, v > -8 ? band(Math.abs(v + 2), 7, 22) : band(-v, 8, 20), 12, v > 9 ? 'Fast' : v < -9 ? 'Slow' : 'On target');
  add('Crab and bank', `${Math.abs(t.crab).toFixed(1)}° / ${Math.abs(t.roll).toFixed(1)}°`, Math.min(band(Math.abs(t.crab), 3, 11), band(Math.abs(t.roll), 2.5, 9)), 8, Math.abs(t.crab) > 5 ? 'Still crabbed' : 'Straight');
  add('Load', `${j.nzPeak.toFixed(2)} g`, band(j.nzPeak, 1.45, 2.5), 8, j.nzPeak > 2.6 ? 'Inspection needed' : 'Within limits');
  let sc = pts / max * 100; sc -= j.bounces * 9; if (j.contact.tail) sc -= 30; if (j.contact.pod) sc -= 35; if ((j.offT || 0) > 0.6) sc -= 40; if (j.crashed) sc = Math.min(sc, j.crashed.final ? 0 : 12);
  sc = Math.round(clamp(sc, 0, 100)); return { score: sc, rows: out, letter: j.crashed ? 'F' : sc >= 94 ? 'A+' : sc >= 86 ? 'A' : sc >= 74 ? 'B' : sc >= 60 ? 'C' : sc >= 42 ? 'D' : 'E' };
}
