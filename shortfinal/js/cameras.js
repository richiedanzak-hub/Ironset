// Every viewpoint except the cockpit: chase, passenger window, tower, runway side, and the replay director that cuts between them.
import * as THREE from 'three';
import { DEG, clamp } from './physics.js';
const v = new THREE.Vector3(), a = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), e = new THREE.Euler();

export class Cameras {
  constructor(world) { this.w = world; this.pos = new THREE.Vector3(); this.aim = new THREE.Vector3(); this.fresh = true; }
  cut() { this.fresh = true; }
  clear(p, h = 1.5) { const g = this.w.ground.height(p.x, p.z) + h; if (p.y < g) p.y = g; return p; }
  // j: {p: Vector3, q: Quaternion, trk, ra}
  chase(cam, j, c, dt) {
    const yaw = -j.trk + c.look[0] * -1, el = clamp(0.17 + c.look[1] * 0.9, -0.12, 1.3), r = 47 * c.zoom; v.set(Math.sin(yaw) * Math.cos(el), Math.sin(el), Math.cos(yaw) * Math.cos(el)).multiplyScalar(r).add(j.p); this.clear(v, 1.6); const k = this.fresh ? 1 : 1 - Math.exp(-dt * 7); this.rel = this.rel || new THREE.Vector3(); a.copy(v).sub(j.p); if (this.fresh) this.rel.copy(a); else this.rel.lerp(a, k); this.fresh = false; cam.position.copy(j.p).add(this.rel); this.clear(cam.position, 1.5); v.copy(j.p); v.y += 2.5; cam.up.copy(up); cam.lookAt(v); this.fov(cam, 46);
  }
  window(cam, j, c) { v.set(1.34, 0.86, 7.2).applyQuaternion(j.q).add(j.p); cam.position.copy(v); e.set(-0.10 + clamp(c.look[1], -0.5, 0.4), -1.02 + clamp(c.look[0], -0.5, 0.5), 0, 'YXZ'); cam.quaternion.copy(j.q).multiply(this.q_ || (this.q_ = new THREE.Quaternion())); cam.quaternion.copy(j.q).multiply(this.q_.setFromEuler(e)); this.fov(cam, 50); this.fresh = true; }
  fixed(cam, j, p, size, c) { cam.position.copy(p); this.clear(cam.position, 1.7); const d = cam.position.distanceTo(j.p); if (this.fresh) this.aim.copy(j.p); else this.aim.lerp(j.p, 0.85); this.fresh = false; cam.up.copy(up); cam.lookAt(this.aim); this.fov(cam, clamp(2 * Math.atan(size / d / 2) / DEG, 3.5, 62) * (c ? c.zoom : 1)); }
  tower(cam, j, c) { v.copy(this.w.blds.userData.tower); v.y += 13; this.fixed(cam, j, v, 62, c); }
  side(cam, j, c) { this.fixed(cam, j, v.set(-46, 2.2, j.p.z > -500 ? -440 : j.p.z > -1150 ? -1050 : -1650), 66, c); }
  ride(cam, j, off, at, fov) { v.set(...off).applyQuaternion(j.q).add(j.p); cam.position.copy(v); this.clear(cam.position, 0.78); a.set(...at).applyQuaternion(j.q).add(j.p); cam.up.copy(up); cam.lookAt(a); this.fov(cam, fov); this.fresh = true; }
  fov(cam, f) { const A = cam.aspect; if (A < 1.1) f = clamp(2 * Math.atan(Math.tan(f * DEG / 2) * Math.min(1.1 / A, 2.0)) / DEG, 3, 84); if (Math.abs(cam.fov - f) > 0.01) { cam.fov = f; cam.updateProjectionMatrix(); } }
  // t: seconds relative to touchdown. Returns the playback speed the shot wants.
  direct(cam, j, t, td, dt) {
    const s = t < -46 ? 0 : t < -31 ? 1 : t < -14 ? 2 : t < -5.6 ? 3 : t < -1.5 ? 4 : t < 2.4 ? 5 : t < 9 ? 6 : t < 20 ? 7 : 8; if (s !== this.shot) { this.shot = s; this.fresh = true; this.t0 = t; } const k = t - this.t0;
    if (s === 0) { this.ride(cam, j, [27 + k * 0.22, 5, -30 + k * 0.5], [0, 1, 1], 42); return 1; }
    if (s === 1) { this.ride(cam, j, [-7, 5.4, 43 - k * 0.3], [0, 1.5, -40], 46); return 1; }
    if (s === 2) { this.ride(cam, j, [-31, -4 + k * 0.5, -23 + k * 0.9], [0, 0.5, 0], 44); return 1; }
    if (s === 3) { this.fixed(cam, j, v.set(13, 0, 330), 58); return 1; }
    if (s === 4) { this.fixed(cam, j, v.set(-40, 2.1, -(td ? td.s : 400) - 95), 52); return 1; }
    if (s === 5) { this.ride(cam, j, [-8.6, -2.15, 8.6], [-1.2, -2.9, -1.5], 50); return Math.abs(t - 0.25) < 1.0 ? 0.3 : 0.75; }
    if (s === 6) { this.ride(cam, j, [15, 2.6, 30], [0, 1, -8], 44); return 1; }
    if (s === 7) { this.fixed(cam, j, v.set(46, 2.2, -(td ? td.s : 400) - 1000), 60); return 1.15; }
    this.tower(cam, j); return 1.4;
  }
}

// The inside of a passenger window: one picture with a hole in it.
export class Cabin {
  constructor() {
    this.on = true; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 10); const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'); g.fillStyle = '#b9b4aa'; g.fillRect(0, 0, 1024, 1024); const l = g.createLinearGradient(0, 0, 1024, 0); l.addColorStop(0, 'rgba(20,20,26,.72)'); l.addColorStop(0.42, 'rgba(0,0,0,.08)'); l.addColorStop(0.6, 'rgba(0,0,0,.05)'); l.addColorStop(1, 'rgba(20,20,26,.66)'); g.fillStyle = l; g.fillRect(0, 0, 1024, 1024);
    const o = (x, y, w, h, r) => { g.beginPath(); g.roundRect(512 - w / 2 + x, 512 - h / 2 + y, w, h, r); }; for (let i = 0; i < 26; i++) { o(0, 0, 560 - i * 4, 740 - i * 4, 210 - i * 2); g.fillStyle = `rgba(${i < 13 ? '40,38,36' : '246,242,232'},.05)`; g.fill(); } o(0, 0, 452, 632, 168); g.fillStyle = '#4a4742'; g.fill(); o(0, 0, 438, 618, 162); g.globalCompositeOperation = 'destination-out'; g.fill(); g.globalCompositeOperation = 'source-over'; o(0, -262, 430, 90, 40); g.fillStyle = '#cfcac0'; g.fill(); g.fillStyle = '#8a857b'; g.fillRect(470, -2 + 246, 84, 9); g.beginPath(); g.arc(512, 806, 3.2, 0, 7); g.fillStyle = 'rgba(30,30,30,.8)'; g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; this.m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: t, transparent: true })); this.m.position.z = -0.5; this.scene.add(this.m);
  }
  set(w) { const L = w.light, k = (0.55 * (L.sky[1] + L.sun[1] * L.dir.y * 0.25)) * 0.62; this.m.material.color.setScalar(w.flight.night ? 0.006 : k); }
  fit(cam) { this.camera.fov = cam.fov; this.camera.aspect = cam.aspect; this.camera.updateProjectionMatrix(); const h = Math.tan(cam.fov * DEG / 2), W = h * cam.aspect, s = Math.max(h * 1.46, W * 1.02) * 1.0; this.m.scale.set(s * 1.25, s * 1.02, 1); if (cam.aspect > 1.2) this.m.scale.set(W * 1.30, W * 1.06, 1); }
}
