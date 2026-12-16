// The Santa's Secrets song: it plays in the lobby on every phone, at the same
// spot on all of them, with the words to sing along to.
//
// Each phone works out where the song should be from the server's clock: the
// lobby opened at `songAt`, so the song is (now - songAt) in, going round and
// round. It plays from there and keeps nudging itself back into step (a touch
// faster or slower for a small slip, a jump for a big one). That needs the
// server's time to within a few milliseconds, so it asks a few times and
// trusts the quickest answer.
import { html, useEffect, useState } from './lib.js';
import { store } from './api.js';
import { sfx } from './sfx.js';

export const SONG = {
  src: '/audio/santas-secrets.mp3',
  title: "Santa's Secrets",
  length: 171.26, // seconds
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

let clock = null; // { server, at, rtt }: the server's time at performance.now() `at`
let rough = null; // the live updates' idea of the server's clock, until then (a ref)
let syncing = null;

async function ask() {
  const t0 = performance.now();
  const res = await fetch('/api/time', { cache: 'no-store' });
  const { now } = await res.json();
  const t1 = performance.now();
  return { server: now + (t1 - t0) / 2, at: t1, rtt: t1 - t0 };
}

function syncClock() {
  syncing ||= (async () => {
    const answers = [];
    for (let i = 0; i < 5; i++) {
      try {
        answers.push(await ask());
      } catch {}
    }
    const best = answers.sort((a, b) => a.rtt - b.rtt)[0];
    if (best) clock = best;
  })().finally(() => (syncing = null));
  return syncing;
}

const serverNow = () => (clock ? clock.server + (performance.now() - clock.at) : Date.now() + (rough?.current || 0));

// ------------------------------------------------------------ the player

const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
const el = typeof Audio !== 'undefined' ? new Audio() : null;
if (el) el.preload = 'auto';

let songAt = null; // set while a lobby wants the song
let listening = store.get('rr:song') ?? !sfx.muted; // this phone's choice
let status = 'off'; // off | loading | playing | blocked | muted
let unlocked = false; // has this phone let the player make a sound yet?
let lead = 0.08; // seconds a jump takes to land; learned as it goes
let landing = false; // just jumped: learn from where it landed
let retryAt = 0;
const subs = new Set();
const setStatus = (next) => {
  if (next === status) return;
  status = next;
  subs.forEach((fn) => fn(status));
};

const mod = (x, n) => ((x % n) + n) % n;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const position = () => (songAt == null ? null : mod((serverNow() - songAt) / 1000, SONG.length));
const isSong = () => !!el && el.src.split('#')[0].endsWith(SONG.src);
const wanted = () => songAt != null && listening && !document.hidden;

function begin() {
  if (!el || !wanted()) return;
  const pos = mod(position() + lead, SONG.length);
  if (!isSong()) {
    // Starts at the right spot even before the phone knows how long the song
    // is (iPhones don't load a song until it's played).
    el.src = `${SONG.src}#t=${pos.toFixed(2)}`;
  } else if (el.readyState >= 1) {
    el.currentTime = pos;
  }
  el.loop = true;
  el.playbackRate = 1;
  if (status !== 'playing') setStatus('loading');
  el.play().then(
    () => {
      unlocked = true;
      if (wanted()) setStatus('playing');
      else el.pause();
    },
    (err) => {
      if (!wanted()) return;
      if (err?.name === 'NotAllowedError') setStatus('blocked'); // waits for a tap
      else if (err?.name !== 'AbortError') retryAt = performance.now() + 3000;
    },
  );
}

// A few times a second: play, stop, or nudge back into step.
function step() {
  if (!el) return;
  if (!wanted()) {
    if (isSong() && !el.paused) el.pause();
    setStatus(songAt == null ? 'off' : listening ? 'loading' : 'muted');
    return;
  }
  if (el.paused || !isSong()) {
    if (status !== 'blocked' && performance.now() > retryAt) begin();
    return;
  }
  if (el.seeking || el.readyState < 3) return;
  if (status !== 'playing') setStatus('playing');
  let drift = el.currentTime - position(); // ahead if more than 0
  if (drift > SONG.length / 2) drift -= SONG.length;
  if (drift < -SONG.length / 2) drift += SONG.length;
  if (landing) {
    landing = false;
    lead = clamp(lead - drift, 0, 0.5);
  }
  const off = Math.abs(drift);
  if (off > 0.2) {
    // Too far to catch up gently: jump.
    el.playbackRate = 1;
    el.currentTime = mod(position() + lead, SONG.length);
    landing = true;
  } else if (off > 0.03 || (el.playbackRate !== 1 && off > 0.01)) {
    const rate = drift > 0 ? 0.98 : 1.02;
    if (el.playbackRate !== rate) el.playbackRate = rate;
  } else if (el.playbackRate !== 1) {
    el.playbackRate = 1;
  }
}

function fadeOut() {
  if (!el || el.paused || !isSong()) return;
  let n = 0;
  const down = () => {
    if (songAt != null) return void (el.volume = 1); // back in a lobby already
    n += 1;
    try {
      el.volume = Math.max(0, 1 - n / 12); // (iPhones ignore this and just stop)
    } catch {}
    if (n < 12) setTimeout(down, 60);
    else {
      el.pause();
      el.volume = 1;
    }
  };
  down();
}

if (el) {
  el.addEventListener('playing', () => isSong() && step());
  // Phones only start sound from a tap. If the song is waiting on one, any tap
  // starts it. Before that, the first tap anywhere plays a moment of silence,
  // which lets the lobby start the song by itself later.
  const onTap = (e) => {
    if (e.target?.closest?.('.song-btn')) return; // it has its own say
    if (songAt != null) {
      if (listening && status === 'blocked') begin();
      return;
    }
    if (unlocked || isSong()) return;
    if (el.src !== SILENT) el.src = SILENT;
    el.loop = false;
    el.play().then(() => (unlocked = true), () => {});
  };
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(type, onTap, true);
  document.addEventListener('visibilitychange', () => {
    if (songAt == null) return;
    if (!document.hidden) syncClock();
    step();
  });
}

// The song's button: play it if it's waiting on a tap, otherwise turn it off
// or back on for this phone.
export function toggleSong() {
  if (listening && status !== 'blocked') {
    listening = false;
    step();
  } else {
    listening = true;
    retryAt = 0;
    begin();
  }
  store.set('rr:song', listening);
}

// While a lobby is on screen, the song plays. `offset` (a ref) is the live
// updates' rough idea of the server's clock, for the first moments.
export function useLobbySong(at, offset) {
  useEffect(() => {
    if (at == null || !el) return;
    rough = offset;
    songAt = at;
    retryAt = 0;
    if (status === 'blocked') setStatus('loading');
    syncClock().then(step);
    step();
    const tick = setInterval(step, 400);
    const resync = setInterval(syncClock, 60_000);
    return () => {
      clearInterval(tick);
      clearInterval(resync);
      songAt = null;
      setStatus('off');
      fadeOut();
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

// The line being sung now (from the song when it's playing, from the clock
// when it isn't, so phones with the sound off can sing along too).
function useLine(on) {
  const [line, setLine] = useState(-1);
  useEffect(() => {
    if (!on) return;
    const look = () => {
      const pos = el && isSong() && !el.paused && el.readyState >= 3 ? el.currentTime : position();
      if (pos != null) setLine(lineAt(pos));
    };
    look();
    const t = setInterval(look, 150);
    return () => clearInterval(t);
  }, [on]);
  return line;
}

// For tests: where this phone's song is.
export const songState = () => ({
  status,
  expected: position(),
  at: el && isSong() ? el.currentTime : null,
  paused: el?.paused ?? true,
  rate: el?.playbackRate ?? 1,
  synced: !!clock,
  lead,
});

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
