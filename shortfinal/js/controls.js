// Keyboard, touch, mouse and gamepad, all turned into the same few numbers.
import { clamp } from './physics.js';
const $ = (i) => document.getElementById(i);
const expo = (v) => Math.sign(v) * Math.pow(Math.abs(v), 1.45);

export class Controls {
  constructor(view, act) {
    this.act = act; this.key = {}; this.pitch = this.roll = this.yaw = 0; this.brake = 0; this.tp = [0, 0]; this.ty = 0; this.look = [0, 0]; this.zoom = 1; this.inv = false; this.mouse = false; this.mp = [0, 0]; this.lever = 0; this.leverMoved = false; this.on = false; this.pad = null;
    const map = { KeyG: 'gear', KeyF: 'flapDown', KeyV: 'flapUp', KeyT: 'athr', KeyZ: 'ap', KeyC: 'view', KeyP: 'pause', Escape: 'pause', KeyX: 'speedbrake', KeyH: 'hud', Backspace: 'goaround' };
    addEventListener('keydown', (e) => { if (!this.on || e.metaKey || e.ctrlKey) return; if (/^Arrow|Space|Backspace/.test(e.code)) e.preventDefault(); if (!this.key[e.code] && map[e.code]) act(map[e.code]); if (!this.key[e.code] && e.code === 'KeyM') { this.mouse = !this.mouse; this.mp = [0, 0]; act('mouse'); } this.key[e.code] = true; });
    addEventListener('keyup', (e) => { this.key[e.code] = false; }); addEventListener('blur', () => { this.key = {}; });
    // look around by dragging on the view
    let drag = null; view.addEventListener('pointerdown', (e) => { if (!this.on && !this.freeLook) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { view.setPointerCapture(e.pointerId); } catch (x) { /* synthetic event */ } });
    view.addEventListener('pointermove', (e) => { if (drag && drag.id === e.pointerId) { const k = e.pointerType === 'touch' ? 0.0042 : 0.0030; this.look[0] += (e.clientX - drag.x) * k; this.look[1] += (e.clientY - drag.y) * k; drag.x = e.clientX; drag.y = e.clientY; this.lookT = performance.now(); } else if (this.mouse && e.pointerType === 'mouse') this.mp = [clamp((e.clientX / innerWidth - 0.5) * 3.2, -1, 1), clamp((e.clientY / innerHeight - 0.5) * 3.2, -1, 1)]; });
    const up = () => { drag = null; }; view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up); view.addEventListener('dblclick', () => { this.look = [0, 0]; }); view.addEventListener('wheel', (e) => { this.zoom = clamp(this.zoom * Math.exp(e.deltaY * 0.0011), 0.45, 2.6); e.preventDefault(); }, { passive: false });
    // thumb controls
    const hold = (el, move, end) => { let id = null; el.addEventListener('pointerdown', (e) => { if (!this.on) return; id = e.pointerId; try { el.setPointerCapture(id); } catch (x) { /* synthetic event */ } move(e, true); e.preventDefault(); }); el.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); }); const u = (e) => { if (e.pointerId === id) { id = null; end(); } }; el.addEventListener('pointerup', u); el.addEventListener('pointercancel', u); };
    const st = $('stick'), kn = st.firstElementChild; hold(st, (e) => { const r = st.getBoundingClientRect(), R = r.width * 0.40; let x = (e.clientX - r.left - r.width / 2) / R, y = (e.clientY - r.top - r.height / 2) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.tp = [x, y]; kn.style.transform = `translate(${x * R}px,${y * R}px)`; }, () => { this.tp = [0, 0]; kn.style.transform = ''; });
    const ru = $('rudder'), rk = ru.querySelector('i'); hold(ru, (e) => { const r = ru.getBoundingClientRect(), R = r.width / 2 - 30; this.ty = clamp((e.clientX - r.left - r.width / 2) / R, -1, 1); rk.style.transform = `translateX(${this.ty * R}px)`; }, () => { this.ty = 0; rk.style.transform = ''; });
    const th = $('throttle'); hold(th, (e) => { const r = th.getBoundingClientRect(), f = clamp((e.clientY - r.top) / r.height, 0.03, 0.95); act('lever', f < 0.72 ? clamp((0.72 - f) / 0.67, 0, 1) : -clamp((f - 0.75) / 0.19, 0, 1)); }, () => act('leverEnd')); $('autoLab').style.pointerEvents = 'auto'; $('autoLab').addEventListener('pointerdown', (e) => { e.stopPropagation(); act('athr', true); });
    const b = $('bBrk'); hold(b, () => { this.tb = 1; b.classList.add('on'); }, () => { this.tb = 0; b.classList.remove('on'); });
    for (const [id, a] of [['bView', 'view'], ['bAp', 'ap'], ['bGa', 'goaround'], ['bPause', 'pause'], ['bGear', 'gear'], ['bFup', 'flapUp'], ['bFdn', 'flapDown']]) $(id).addEventListener('click', (e) => { act(a); e.currentTarget.blur(); });
  }
  reset() { this.pitch = this.roll = this.yaw = 0; this.look = [0, 0]; this.zoom = 1; this.key = {}; this.tp = [0, 0]; this.ty = 0; this.tb = 0; }
  showLever(f) { $('lever').style.top = f >= 0 ? `${72 - f * 67}%` : `${75 - f * 19}%`; }
  update(dt) {
    const k = this.key, ax = (a, b) => (k[a] ? 1 : 0) - (k[b] ? 1 : 0), go = (v, t, up, dn) => { const r = t !== 0 && (Math.sign(t) === Math.sign(v) || v === 0) ? up : dn; return v < t ? Math.min(t, v + r * dt) : Math.max(t, v - r * dt); };
    this.kp = go(this.kp || 0, ax('ArrowDown', 'ArrowUp') * 0.75, 1.9, 4.5); this.kr = go(this.kr || 0, ax('ArrowRight', 'ArrowLeft') * 0.85, 2.3, 5); this.ky = go(this.ky || 0, ax('KeyD', 'KeyA') * 0.9, 1.3, 3.2);
    let p = this.kp + expo(this.tp[1]), r = this.kr + expo(this.tp[0]), y = this.ky + expo(this.ty); if (this.mouse) { p += expo(this.mp[1]); r += expo(this.mp[0]); } this.brake = k.KeyB || k.Space || this.tb ? 0.9 : 0; let lv = ax('KeyW', 'KeyS') * dt * 0.55;
    const g = navigator.getGamepads ? [...navigator.getGamepads()].find(Boolean) : null; if (g && g.axes.length >= 2) { const dz = (v) => Math.abs(v) < 0.09 ? 0 : expo((Math.abs(v) - 0.09) / 0.91 * Math.sign(v)), B = (i) => g.buttons[i] && g.buttons[i].pressed, V = (i) => g.buttons[i] ? g.buttons[i].value : 0; r += dz(g.axes[0]); p += dz(g.axes[1]); y += V(7) - V(6); if (g.axes.length > 3) lv -= dz(g.axes[3]) * dt * 0.6; if (B(0)) this.brake = 0.9; const ed = this.ed || (this.ed = {}); for (const [i, a] of [[1, 'gear'], [2, 'flapDown'], [3, 'view'], [4, 'flapUp'], [5, 'flapDown'], [9, 'pause'], [8, 'ap']]) { const n = B(i); if (n && !ed[i] && this.on) this.act(a); ed[i] = n; } }
    this.pitch = clamp(p * (this.inv ? -1 : 1), -1, 1); this.roll = clamp(r, -1, 1); this.yaw = clamp(y, -1, 1); if (lv && this.on) this.act('leverBy', lv);
  }
}
