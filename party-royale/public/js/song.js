// The Santa's Secrets song: it plays in the lobby on every phone, at the same
// spot on all of them, with the words to sing along to.
//
// Each phone works out where the song should be from the server's clock: the
// lobby opened at `songAt`, so the song is (now - songAt) in, going round and
// round. The phone loads the whole song first, then starts it at an exact
// moment on its own speaker's clock (the Web Audio API can do that to a
// fraction of a millisecond) and after that leaves it alone. No jumping about
// and no speed changes you could hear: those made phones stutter. If a phone's
// clock slowly wanders off, the song plays a hair faster or slower (at most
// 0.3%, a twentieth of a semitone) until it's back in step.
import { html, useEffect, useState } from './lib.js';
import { store } from './api.js';
import { sfx } from './sfx.js';

export const SONG = {
  src: '/audio/santas-secrets.mp3',
  title: "Santa's Secrets",
  length: 171.2, // seconds, then round again
};

// When each line is sung: [from, to, words] in seconds.
export const LYRICS = [
  [9.62, 12.88, 'Santa’s Secrets, gather near,'],
  [12.88, 18.0, 'Christmas guessing time is here!'],
  [18.0, 20.95, 'Pick a story, pick a fact,'],
  [20.95, 24.22, 'Something true from your own track.'],
  [24.22, 27.01, 'Keep it tucked away from view,'],
  [27.01, 30.28, 'Santa’s Secrets waits for you!'],
  [30.28, 33.42, 'Pass the clues around the room,'],
  [33.42, 39.16, 'Who chose which? Make your guess soon!'],
  [39.16, 42.01, 'Santa’s Secrets, Santa’s Secrets,'],
  [42.01, 45.1, 'Who picked what? Can you detect it?'],
  [45.1, 48.35, 'Santa’s Secrets, sing along,'],
  [48.35, 51.49, 'Guess your friends and prove them wrong!'],
  [51.49, 54.63, 'Santa’s Secrets, Santa’s Secrets,'],
  [54.63, 57.9, 'Share a tale but don’t disclose it!'],
  [57.9, 61.01, 'Hear the clues and take your shot,'],
  [61.01, 67.41, 'Who chose which? Who did what?'],
  [67.41, 70.61, 'Maybe it’s a hobby, maybe something strange,'],
  [70.61, 73.76, 'A little-known adventure or a favorite change.'],
  [73.76, 76.93, 'Listen to each clue, then point to who you think,'],
  [76.93, 81.0, 'Santa’s Secrets keeps the guesses on the brink!'],
  [81.0, 84.18, 'Read the room and make your case,'],
  [84.18, 86.79, 'Match each secret to a face!'],
  [86.79, 89.63, 'Santa’s Secrets, Santa’s Secrets,'],
  [89.63, 92.69, 'Who picked what? Can you detect it?'],
  [92.69, 95.93, 'Santa’s Secrets, sing along,'],
  [95.93, 99.08, 'Guess your friends and prove them wrong!'],
  [99.08, 102.22, 'Santa’s Secrets, Santa’s Secrets,'],
  [102.22, 105.48, 'Share a tale but don’t disclose it!'],
  [105.48, 108.61, 'Hear the clues and take your shot,'],
  [108.61, 112.82, 'Who chose which? Who did what?'],
  [112.82, 115.85, 'One by one, the truth comes out,'],
  [115.85, 119.01, 'Cheers and laughter all about!'],
  [119.01, 121.67, 'Santa’s Secrets, keep it sweet,'],
  [121.67, 127.99, 'Now the whole group’s in on the treat!'],
  [127.99, 130.88, 'Santa’s Secrets, Santa’s Secrets,'],
  [130.88, 134.13, 'Who picked what? Can you detect it?'],
  [134.13, 138.15, 'Santa’s Secrets, start the fun,'],
  [138.15, 140.71, 'Guess together, everyone!'],
  [140.71, 143.58, 'Santa’s Secrets, Santa’s Secrets,'],
  [143.58, 146.8, 'Every clue has got a secret!'],
  [146.8, 149.99, 'Listen close and take your shot,'],
  [149.99, 156.62, 'Santa’s Secrets, guess the lot!'],
  [156.62, 159.92, 'Santa’s Secrets, here we go,'],
  [159.92, 167.8, 'Pick your secret, keep it so!'],
];

// ------------------------------------------------------------ the clock

// The server's time is performance.now() + offset. The phone asks a few times
// and trusts the quickest answer (the one the network threw off least).
let clock = null; // { offset, rtt, at }
let rough = null; // the live updates' idea of the server's clock, until then (a ref)
let syncing = null;
let syncAfter = 0;

async function ask() {
  const t0 = performance.now();
  const res = await fetch('/api/time', { cache: 'no-store' });
  const { now } = await res.json();
  const t1 = performance.now();
  return { offset: now - (t0 + t1) / 2, rtt: t1 - t0, at: t1 };
}

function syncClock() {
  syncing ||= (async () => {
    let best = null;
    for (let i = 0; i < 6; i++) {
      try {
        const answer = await ask();
        if (!best || answer.rtt < best.rtt) best = answer;
      } catch {}
    }
    if (!best) {
      syncAfter = performance.now() + 5000;
      return;
    }
    // A later check only takes over if it's about as quick, or the old answer
    // is getting stale (clocks wander apart, slowly).
    if (!clock || best.rtt <= clock.rtt * 1.5 + 4 || best.at - clock.at > 5 * 60_000) clock = best;
  })().finally(() => (syncing = null));
  return syncing;
}

const mod = (x, n) => ((x % n) + n) % n;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const serverAt = (perf) => perf + (clock ? clock.offset : Date.now() - performance.now() + (rough?.current || 0));

let songAt = null; // set while a lobby wants the song
// Where the song is (seconds in) at a moment on performance.now().
const songPos = (perf) => mod((serverAt(perf) - songAt) / 1000, SONG.length);
const position = () => (songAt == null ? null : songPos(performance.now()));

// ------------------------------------------------------------ the sound

const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
let ctx = null; // the phone's sound
let buffer = null; // the whole song, ready to play
let loading = null;
let loadAfter = 0;
let begins = 0.025; // where the music begins in `buffer` (see findStart)
let voice = null; // what's playing: { src, gain, when, pos, rate }
let listening = store.get('rr:song') ?? !sfx.muted; // this phone's choice
let status = 'off'; // off | loading | playing | blocked | muted
let unlocked = false; // has this phone let the page make a sound yet?
let waking = false;
let drifts = []; // the last few measurements, in seconds (more than 0: ahead)
let jumpedAt = -Infinity;
let idle = null;
let idleAt = 0;
let retry = null;
let misses = 0;
let runningSince = 0;
const counts = { starts: 0, crossfades: 0, nudges: 0 }; // for tests
const subs = new Set();
const setStatus = (next) => {
  if (next === status) return;
  status = next;
  subs.forEach((fn) => fn(status));
};
const wanted = () => songAt != null && listening && !document.hidden;

function audio() {
  if (!ctx && AC) {
    try {
      ctx = new AC();
      ctx.onstatechange = changed;
    } catch {
      ctx = null;
    }
  }
  return ctx;
}

// iPhones mute web sounds with the silent switch, unless the page says it's
// playing music (like a music app does). Safari 16.4 and up.
function session(type) {
  try {
    if (navigator.audioSession && navigator.audioSession.type !== type) navigator.audioSession.type = type;
  } catch {}
}

// A moment of silence: some iPhones want a sound started during the tap.
function blip(c) {
  try {
    const src = c.createBufferSource();
    src.buffer = c.createBuffer(1, 1, 22050);
    src.connect(c.destination);
    src.start(0);
  } catch {}
}

// Where the music begins in the decoded song. Phones put a different sliver
// of silence in front of it (a few hundredths of a second), and the first note
// is loud, so it's the first sample over a low bar.
function findStart(buf) {
  const chans = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
  const n = Math.min(buf.length, Math.round(buf.sampleRate * 0.15));
  for (let i = 0; i < n; i++) for (const c of chans) if (Math.abs(c[i]) > 0.012) return i / buf.sampleRate;
  return 0.025;
}

function load() {
  if (buffer || loading || performance.now() < loadAfter) return;
  loading = (async () => {
    const res = await fetch(SONG.src);
    if (!res.ok) throw new Error(`song: ${res.status}`);
    const bytes = await res.arrayBuffer();
    const song = await new Promise((resolve, reject) => ctx.decodeAudioData(bytes, resolve, reject)?.catch?.(reject));
    if (songAt == null) return; // left the lobby meanwhile
    begins = findStart(song);
    buffer = song;
  })()
    .catch(() => (loadAfter = performance.now() + 5000))
    .finally(() => {
      loading = null;
      ensure();
    });
}

// What the speaker is playing right now: the sound's own clock (contextTime)
// for the bit coming out, and when that is on performance.now().
function stamp() {
  if (!ctx || ctx.state !== 'running') return null;
  const now = performance.now();
  if (ctx.getOutputTimestamp) {
    const ts = ctx.getOutputTimestamp();
    // (Not one left over from before it last went to sleep.)
    if (ts.contextTime > 0 && ts.performanceTime >= runningSince && Math.abs(now - ts.performanceTime) < 1000) {
      misses = 0;
      return ts;
    }
    if (++misses < 20) return null; // only just woke up: give it a moment
  }
  const latency = (ctx.baseLatency || 0) + (ctx.outputLatency || 0);
  return { contextTime: Math.max(0, ctx.currentTime - latency), performanceTime: now };
}

// The song position coming out of the speaker at a moment on performance.now().
function heardAt(perf) {
  const s = voice && stamp();
  if (!s) return null;
  const t = s.contextTime + (perf - s.performanceTime) / 1000;
  return t < voice.when ? null : mod(voice.pos + (t - voice.when) * voice.rate, SONG.length);
}

function soon(ms = 120) {
  retry ||= setTimeout(() => {
    retry = null;
    ensure();
  }, ms);
}

// Start the song in step, a moment from now: fading in, or crossfading from
// what was playing if that had wandered off.
function play(fade = 0.2) {
  const s = stamp();
  if (!s) return soon();
  const queued = Math.max(0, ctx.currentTime - s.contextTime); // made, but not out of the speaker yet
  const perf = performance.now() + Math.max(0.12, queued + 0.06) * 1000;
  const when = s.contextTime + (perf - s.performanceTime) / 1000;
  const pos = songPos(perf);
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  src.buffer = buffer;
  src.loop = true;
  src.loopStart = begins;
  src.loopEnd = Math.min(buffer.duration, begins + SONG.length);
  gain.gain.value = 0;
  gain.gain.setValueAtTime(0, when);
  gain.gain.linearRampToValueAtTime(1, when + fade);
  src.connect(gain);
  gain.connect(ctx.destination);
  src.start(when, begins + pos);
  const old = voice;
  voice = { src, gain, when, pos, rate: 1 };
  drifts = [];
  counts.starts += 1;
  if (old) {
    counts.crossfades += 1;
    fadeOut(old, when, fade);
  }
  setStatus('playing');
}

// Fade a voice from wherever it is at `t` down to nothing, then let it go.
function fadeOut(v, t, fade) {
  const g = v.gain.gain;
  try {
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t);
    else {
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
    }
    g.linearRampToValueAtTime(0, t + fade);
  } catch {}
  finish(v, t + fade);
}

function finish(v, at) {
  v.src.onended = () => {
    v.src.disconnect();
    v.gain.disconnect();
  };
  try {
    v.src.stop(at + 0.05);
  } catch {}
}

// Once a second: how far off is this phone? A slow wander gets a tiny change
// of speed; way off (it was paused, or the clock was wrong) starts over in
// step, crossfading.
function steer() {
  const s = stamp();
  if (!s || s.contextTime < voice.when + 0.3) return;
  const heard = mod(voice.pos + (s.contextTime - voice.when) * voice.rate, SONG.length);
  let d = heard - songPos(s.performanceTime);
  if (d > SONG.length / 2) d -= SONG.length;
  if (d < -SONG.length / 2) d += SONG.length;
  drifts.push(d);
  if (drifts.length > 5) drifts.shift();
  if (drifts.length < 3) return;
  const m = [...drifts].sort((a, b) => a - b)[drifts.length >> 1];
  if (Math.abs(m) > 0.25 && performance.now() - jumpedAt > 10_000) {
    jumpedAt = performance.now();
    return play(0.3);
  }
  // Starts at 12ms off, stops under 4ms; back in step within half a minute.
  const off = Math.abs(m) > (voice.rate === 1 ? 0.012 : 0.004);
  const rate = off ? 1 + Math.round(clamp(-m / 15, -0.003, 0.003) * 2000) / 2000 : 1;
  if (rate === voice.rate) return;
  const t = ctx.currentTime + 0.05;
  voice.pos = mod(voice.pos + (t - voice.when) * voice.rate, SONG.length);
  voice.when = t;
  voice.rate = rate;
  voice.src.playbackRate.setValueAtTime(rate, t);
  counts.nudges += 1;
}

// Nothing to play: fade out, then let the phone's sound sleep (and, once the
// lobby's gone, let the song go from memory till the next one).
function quiet(fade) {
  if (voice) {
    const v = voice;
    voice = null;
    fadeOut(v, ctx.currentTime, fade);
    sleepAfter(fade * 1000 + 400);
  } else if (!idle && (ctx?.state === 'running' || (songAt == null && buffer))) {
    sleepAfter(300);
  }
}

function sleepAfter(ms) {
  const at = performance.now() + ms;
  if (idle && at <= idleAt) return;
  clearTimeout(idle);
  idleAt = at;
  idle = setTimeout(() => {
    idle = null;
    if (voice || wanted()) return;
    if (ctx.state === 'running') ctx.suspend().catch(() => {});
    session('auto');
    if (songAt == null) buffer = null;
  }, ms);
}

// The phone's sound is asleep: wake it. Phones only allow that from a tap
// unless they've allowed it once already, so if it won't wake, ask for a tap.
function wake() {
  if (status === 'blocked') return;
  setStatus('loading');
  if (waking) return;
  waking = true;
  ctx.resume().catch(() => {});
  setTimeout(() => {
    waking = false;
    if (wanted() && ctx.state !== 'running') setStatus('blocked');
  }, 800);
}

function changed() {
  if (ctx.state === 'running') {
    unlocked = true;
    runningSince = performance.now();
    misses = 0;
  } else if (voice) {
    // Paused from outside (a phone call, the screen going off): it'll start
    // over in step when the sound's back.
    const v = voice;
    voice = null;
    finish(v, 0);
  }
  ensure();
}

// Make the sound match what's wanted. Runs often; cheap when nothing changes.
function ensure() {
  if (typeof document === 'undefined') return;
  if (!wanted()) {
    if (ctx) quiet(songAt == null ? 0.8 : 0.15);
    setStatus(songAt == null ? 'off' : listening ? 'loading' : 'muted');
    return;
  }
  clearTimeout(idle);
  idle = null;
  if (!clock && !syncing && performance.now() > syncAfter) syncClock().then(ensure);
  const c = audio();
  if (!c) return setStatus('off'); // no sound on this browser: just the words
  session('playback');
  load();
  if (c.state !== 'running') return wake();
  if (!buffer || !clock) return setStatus('loading');
  if (!voice) return play();
  steer();
}

// Phones only start sound from a tap. The first tap anywhere wakes the sound
// for a moment, which lets the lobby start the song by itself later; and if
// the song is waiting on a tap, any tap starts it.
function onTap(e) {
  if (!AC || e.target?.closest?.('.song-btn')) return; // it has its own say
  const want = wanted();
  if (unlocked && !want) return;
  const c = audio();
  if (!c || c.state === 'running') return;
  if (want) session('playback');
  c.resume().catch(() => {});
  blip(c);
  if (status === 'blocked') setStatus('loading');
}

if (typeof document !== 'undefined') {
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(type, onTap, true);
  document.addEventListener('visibilitychange', () => {
    if (songAt == null) return;
    if (!document.hidden) syncClock().then(ensure);
    ensure();
  });
}

// The song's button: play it if it's waiting on a tap, otherwise turn it off
// or back on for this phone.
export function toggleSong() {
  listening = !(listening && status !== 'blocked');
  store.set('rr:song', listening);
  const c = listening && songAt != null ? audio() : null;
  if (c && c.state !== 'running') {
    session('playback');
    c.resume().catch(() => {});
    blip(c);
    if (status === 'blocked') setStatus('loading');
  }
  ensure();
}

// While a lobby is on screen, the song plays. `offset` (a ref) is the live
// updates' rough idea of the server's clock, for the words until the phone
// has asked the server itself.
export function useLobbySong(at, offset) {
  useEffect(() => {
    if (at == null) return;
    rough = offset;
    songAt = at;
    syncClock().then(ensure);
    ensure();
    const tick = setInterval(ensure, 1000);
    const resync = setInterval(() => syncClock().then(ensure), 60_000);
    return () => {
      clearInterval(tick);
      clearInterval(resync);
      songAt = null;
      ensure();
    };
  }, [at]);
}

export function useSongStatus() {
  const [s, set] = useState(status);
  useEffect(() => {
    subs.add(set);
    set(status);
    return () => subs.delete(set);
  }, []);
  return s;
}

const lineAt = (pos) => LYRICS.findIndex(([from, to]) => pos >= from && pos < to);

// The line being sung now, by the clock (so phones with the sound off can
// sing along too).
function useLine(on) {
  const [line, setLine] = useState(-1);
  useEffect(() => {
    if (!on) return;
    const look = () => {
      const pos = position();
      if (pos != null) setLine(lineAt(pos));
    };
    look();
    const t = setInterval(look, 150);
    return () => clearInterval(t);
  }, [on]);
  return line;
}

// For tests: what this phone is doing, and where its speaker is in the song at
// a moment (in Date.now() milliseconds) next to where the server says it
// should be.
export const songState = () => ({
  status,
  songAt,
  audio: ctx?.state ?? null,
  synced: !!clock,
  rtt: clock?.rtt ?? null,
  loaded: !!buffer,
  begins,
  rate: voice?.rate ?? null,
  drift: drifts.length ? drifts[drifts.length - 1] : null,
  expected: position(),
  heard: heardAt(performance.now()),
  ...counts,
});
export const songAtTime = (ms) => {
  const perf = ms - performance.timeOrigin;
  return { heard: heardAt(perf), expected: songAt == null ? null : songPos(perf) };
};

const ICON = { playing: '🔊', muted: '🔇', blocked: '▶\uFE0E', loading: '🎵', off: '🎵' };

// Now playing, with the words.
export function LobbySong({ at, offset }) {
  useLobbySong(at, offset);
  const s = useSongStatus();
  const line = useLine(at != null);
  const now = LYRICS[line];
  const next = line >= 0 ? LYRICS[line + 1] : LYRICS.find(([from]) => from > (position() ?? 0));
  const note = s === 'blocked'
    ? 'Tap anywhere to hear it 🎶'
    : s === 'muted'
      ? 'Song off on this phone · tap 🔇 for it'
      : `Next: ${(next || LYRICS[0])[2]}`;
  return html`<div class="card song-card ${s}">
    <button class="song-btn" type="button" onClick=${toggleSong}
      aria-label=${s === 'blocked' || s === 'muted' ? 'Play the song' : 'Turn the song off'}>
      ${ICON[s]}
    </button>
    <div class="song-main">
      <span class="song-title" title=${SONG.title}>🎶 Sing along${s === 'playing' ? html`<span class="eq" aria-hidden="true"><i /><i /><i /></span>` : null}</span>
      <p class="song-line" key=${line}>${now ? now[2] : '♪ ♫ ♪'}</p>
      <p class="song-next">${note}</p>
    </div>
  </div>`;
}
