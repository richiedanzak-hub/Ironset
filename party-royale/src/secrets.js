// Santa's Secrets: the Christmas party game.
//
// Everyone secretly writes one unique, silly, funny or just out-there story
// or fact about themselves that nobody knows. Then the secrets come out one
// at a time, with no names, and everyone guesses who wrote each one. A point
// for every right guess: whoever gets the most is the Top Detective. At the
// end, everyone votes for their favorite secret: the Best Secret. And,
// unless the host turns it off, whoever fooled the most people is crowned
// the Best Poker Face.
//
// Pure, like the other games: `now` for time and `rng` for randomness. Who
// wrote what never leaves the server until that secret is revealed.
//
// Phases:  lobby -> write -> guess -> vote -> final
//   write  everyone writes a secret (and can change it until the guessing starts)
//   guess  one secret at a time: everyone guesses who wrote it ('guess'), then
//          the writer is revealed ('reveal')
//   vote   everyone votes for their favorite secret (not their own)
//   final  the Top Detective, the Best Secret and (optionally) the Best Poker Face

import { GameError } from './game.js';

export const SECRETS_DEFAULTS = Object.freeze({
  kind: 'secret',    // shared screens read this
  guessSeconds: 0,   // time to guess each secret; 0 = until everyone has guessed
  favorite: true,    // vote for the best secret at the end
  pokerFace: true,   // crown whoever fooled the most people, a third winner
});

export const GUESS_SECONDS = [0, 30, 60, 90];
export const SECRET_MIN = 10;     // characters: a little more than "lol"
export const SECRET_MAX = 280;
export const MIN_SECRETS = 3;     // with two, everyone knows who wrote the other one

export function cleanSecretsSettings(current, patch) {
  const next = { ...current };
  const p = patch && typeof patch === 'object' ? patch : {};
  if (GUESS_SECONDS.includes(Number(p.guessSeconds))) next.guessSeconds = Number(p.guessSeconds);
  if (typeof p.favorite === 'boolean') next.favorite = p.favorite;
  if (typeof p.pokerFace === 'boolean') next.pokerFace = p.pokerFace;
  return next;
}

// ---------------------------------------------------------------- helpers

const here = (room) => room.order.map((id) => room.players[id]).filter((p) => p?.online);

function shuffle(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function personView(room, pid) {
  const p = room.players[pid] || room.alumni[pid];
  return p ? { id: pid, name: p.name, avatar: p.avatar, color: p.color } : null;
}

const cleanSecret = (text) => (typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, SECRET_MAX) : '');

const requireHost = (room, pid) => {
  if (room.hostId !== pid) throw new GameError('Only the host can do that', 403);
};

const requirePhase = (room, ...phases) => {
  if (!phases.includes(room.phase)) throw new GameError('That move is not available right now', 409);
};

// ---------------------------------------------------------------- the game

function startWriting(room) {
  room.phase = 'write';
  room.final = null;
  room.secrets = { written: {} };
}

function startGuessing(room, now, rng) {
  const s = room.secrets;
  const authors = Object.keys(s.written);
  if (authors.length < MIN_SECRETS) throw new GameError(`It takes at least ${MIN_SECRETS} secrets to play`);
  s.order = shuffle(authors, rng);                                 // the order they're read out
  s.texts = Object.fromEntries(authors.map((pid) => [pid, s.written[pid].text]));
  s.guesses = s.order.map(() => ({}));                             // per secret: guesser -> who they picked
  s.results = [];
  s.favorites = {};
  room.phase = 'guess';
  beginSecret(room, 0, now);
}

function beginSecret(room, index, now) {
  const s = room.secrets;
  s.index = index;
  s.stage = 'guess';
  s.endsAt = room.settings.guessSeconds ? now + room.settings.guessSeconds * 1000 : null;
}

// Everyone's picks are in (or time's up): who wrote it, and who got it.
function reveal(room) {
  const s = room.secrets;
  const author = s.order[s.index];
  const guesses = { ...s.guesses[s.index] };
  delete guesses[author]; // the writer's own pick was only for show
  s.results[s.index] = {
    author,
    guesses,
    right: Object.keys(guesses).filter((pid) => guesses[pid] === author),
  };
  s.stage = 'reveal';
  s.endsAt = null;
}

function finish(room, now) {
  room.phase = 'final';
  room.final = { at: now };
  room.secrets.stage = 'done';
}

// Who has done their part right now: written a secret, picked a writer, or
// voted for a favorite.
export function secretsDone(room, pid) {
  const s = room.secrets;
  if (!s) return false;
  if (room.phase === 'write') return !!s.written[pid];
  if (room.phase === 'guess') return s.stage === 'guess' && !!s.guesses[s.index][pid];
  if (room.phase === 'vote') return !!s.favorites[pid];
  return false;
}

// Everyone's done, or time's up.
export function settleSecrets(room, now) {
  const s = room.secrets;
  if (!s) return false;
  const people = here(room);
  if (room.phase === 'guess' && s.stage === 'guess') {
    const all = people.length > 0 && people.every((p) => s.guesses[s.index][p.id]);
    if (all || (s.endsAt && now >= s.endsAt)) {
      reveal(room);
      return true;
    }
  }
  if (room.phase === 'vote') {
    // Someone whose secret is the only one can't vote for another; nobody
    // waits on them.
    const voters = people.filter((p) => s.order.some((a) => a !== p.id));
    if (voters.length > 0 && voters.every((p) => s.favorites[p.id])) {
      finish(room, now);
      return true;
    }
  }
  return false;
}

// A player left. While writing, their secret goes with them; once the
// guessing has started, it stays in the game.
export function forgetSecretsPlayer(room, pid) {
  const s = room.secrets;
  if (!s) return;
  if (room.phase === 'write') delete s.written[pid];
  if (room.phase === 'guess' && s.stage === 'guess') delete s.guesses[s.index][pid];
  if (s.favorites) delete s.favorites[pid];
}

export function secretsAct(room, pid, action, now, rng = Math.random) {
  const s = room.secrets;
  switch (action.type) {
    case 'settings': {
      requireHost(room, pid);
      requirePhase(room, 'lobby');
      room.settings = cleanSecretsSettings(room.settings, action.settings);
      return {};
    }

    case 'start': {
      // Host: everyone writes their secret.
      requireHost(room, pid);
      requirePhase(room, 'lobby', 'final');
      startWriting(room);
      return {};
    }

    case 'write': {
      requirePhase(room, 'write');
      const text = cleanSecret(action.text);
      if (text.length < SECRET_MIN) throw new GameError('Tell us a little more! (at least a sentence)');
      s.written[pid] = { text, at: now };
      return {};
    }

    case 'guessing': {
      // Host: the secrets are in; let's guess.
      requireHost(room, pid);
      requirePhase(room, 'write');
      startGuessing(room, now, rng);
      return {};
    }

    case 'guess': {
      requirePhase(room, 'guess');
      if (s.stage !== 'guess' || action.index !== s.index) throw new GameError('Guesses for that one are closed', 409);
      if (action.playerId === pid) throw new GameError("You can't pick yourself 😉");
      if (!s.order.includes(action.playerId)) throw new GameError('Pick someone who wrote a secret');
      s.guesses[s.index][pid] = action.playerId;
      return {};
    }

    case 'reveal': {
      // Host: reveal it now, without waiting on stragglers.
      requireHost(room, pid);
      if (room.phase === 'guess' && s.stage === 'guess' && action.index === s.index) reveal(room);
      return {};
    }

    case 'next': {
      // Host: on to the next secret, or to the vote for the best one.
      requireHost(room, pid);
      if (room.phase !== 'guess' || s.stage !== 'reveal' || action.index !== s.index) return {};
      if (s.index + 1 < s.order.length) beginSecret(room, s.index + 1, now);
      else if (room.settings.favorite) room.phase = 'vote';
      else finish(room, now);
      return {};
    }

    case 'favorite': {
      requirePhase(room, 'vote');
      if (action.author === pid) throw new GameError("That's your own! Pick someone else's 🎁");
      if (!s.order.includes(action.author)) throw new GameError('Pick one of the secrets');
      s.favorites[pid] = action.author;
      return {};
    }

    case 'finish': {
      // Host: close the vote without waiting on stragglers.
      requireHost(room, pid);
      if (room.phase === 'vote' && Object.keys(s.favorites).length) finish(room, now);
      return {};
    }

    case 'again': {
      // Host: back to the lobby.
      requireHost(room, pid);
      room.phase = 'lobby';
      room.secrets = null;
      room.final = null;
      return {};
    }

    default:
      throw new GameError('That move is not available right now', 409);
  }
}

// ---------------------------------------------------------------- scores

// Top Detective: a point for every right guess (never for your own secret).
function detectives(room) {
  const s = room.secrets;
  const right = {};
  const tried = {};
  for (const r of s.results) {
    for (const pid of Object.keys(r.guesses)) tried[pid] = (tried[pid] || 0) + 1;
    for (const pid of r.right) right[pid] = (right[pid] || 0) + 1;
  }
  const ids = new Set([...room.order, ...Object.keys(tried)]);
  return [...ids]
    .map((pid) => ({ ...personView(room, pid), points: right[pid] || 0, tried: tried[pid] || 0 }))
    .filter((r) => r.id)
    .sort((x, y) => y.points - x.points || x.tried - y.tried);
}

function finalView(room) {
  const s = room.secrets;
  const votes = {};
  for (const author of Object.values(s.favorites)) votes[author] = (votes[author] || 0) + 1;
  const fooled = (r) => Object.keys(r.guesses).length - r.right.length;
  const recap = s.order.map((author, i) => {
    const r = s.results[i] || { guesses: {}, right: [] };
    return {
      id: author,
      text: s.texts[author],
      author: personView(room, author),
      right: r.right.length,
      guessed: Object.keys(r.guesses).length,
      fooled: fooled(r),
      votes: votes[author] || 0,
    };
  });
  const most = (list, key) => {
    const top = Math.max(0, ...list.map((x) => x[key]));
    return top > 0 ? list.filter((x) => x[key] === top) : [];
  };
  return {
    detectives: detectives(room),
    best: room.settings.favorite ? most(recap, 'votes') : [],
    pokerFace: room.settings.pokerFace ? most(recap, 'fooled') : [],
    recap,
  };
}

// ---------------------------------------------------------------- views

export function secretsView(room, pid) {
  const s = room.secrets;
  if (!s) return null;
  const people = here(room);
  const done = people.filter((p) => secretsDone(room, p.id)).length;

  if (room.phase === 'write') {
    return {
      mine: s.written[pid]?.text || null,
      count: Object.keys(s.written).length,
      done,
      min: MIN_SECRETS,
      max: SECRET_MAX,
    };
  }

  // The writers to choose from, in alphabetical order (never the order the
  // secrets are read out, which would give them away).
  const writers = s.order
    .map((a) => personView(room, a))
    .filter(Boolean)
    .sort((x, y) => x.name.localeCompare(y.name));

  if (room.phase === 'guess') {
    const author = s.order[s.index];
    const result = s.stage === 'reveal' ? s.results[s.index] : null;
    return {
      index: s.index,
      total: s.order.length,
      stage: s.stage,
      endsAt: s.endsAt,
      text: s.texts[author],
      mine: author === pid,
      candidates: writers.filter((w) => w.id !== pid),
      myGuess: s.guesses[s.index][pid] || null,
      done,
      result: result ? { author: personView(room, author), guesses: result.guesses, right: result.right } : null,
      scores: detectives(room),
    };
  }

  if (room.phase === 'vote') {
    return {
      secrets: s.order.map((a) => ({ id: a, text: s.texts[a], author: personView(room, a), mine: a === pid })),
      myFavorite: s.favorites[pid] || null,
      done,
      scores: detectives(room),
    };
  }

  if (room.phase === 'final') return finalView(room);
  return null;
}
