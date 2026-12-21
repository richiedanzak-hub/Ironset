// Santa's Secrets: the Christmas party game.
//
// Everyone secretly writes one unique, silly, funny or just out-there story
// or fact about themselves that nobody knows. Then the secrets come out one
// at a time, with no names, and everyone guesses who wrote each one. Nobody
// finds out who wrote what until every guess (and every vote) is in: then
// the host unwraps them, one at a time. A point for every right guess:
// whoever gets the most is the Top Detective. Everyone also votes for their
// favorite secret, the Best Secret. And, unless the host turns it off,
// whoever fooled the most people is crowned the Best Poker Face.
//
// Pure, like the other games: `now` for time and `rng` for randomness. Who
// wrote what never leaves the server until that secret is unwrapped.
//
// Phases:  lobby -> guess -> vote -> reveal -> (tiebreak) -> final
//   lobby   everyone writes a secret as soon as they join (and can change it
//           until the guessing starts); then the host starts the guessing
//   guess   one secret at a time, no names: everyone guesses who wrote it
//           ('guess'). Once everyone has (or time's up), the guesses lock
//           ('locked') and, a moment later, the next secret comes up
//   vote    everyone votes for their favorite secret (not their own), still
//           with no names
//   reveal  the host unwraps them one at a time: the guesses so far
//           ('wrapped'), then who wrote it and who got it right ('open')
//   tiebreak a tie for a crown? The tied players race their reindeer to the
//           North Pole, tapping as fast as they can, while everyone watches
//           ('ready', 'go', 'done'). Unless the house rules say to share it
//   final   the Top Detective, the Best Secret and (optionally) the Best Poker Face

import { GameError } from './game.js';

export const SECRETS_DEFAULTS = Object.freeze({
  kind: 'secret',    // shared screens read this
  guessSeconds: 0,   // time to guess each secret; 0 = until everyone has guessed
  favorite: true,    // vote for the best secret at the end
  pokerFace: true,   // crown whoever fooled the most people, a third winner
  ties: 'race',      // a tie for a crown: 'race' (a reindeer race) or 'share'
});

export const GUESS_SECONDS = [0, 30, 60, 90];
export const LOCK_MS = 2000;      // a moment to see the guesses lock before the next secret
export const SECRET_MIN = 10;     // characters: a little more than "lol"
export const SECRET_MAX = 280;
export const MIN_SECRETS = 3;     // with two, everyone knows who wrote the other one
export const TIES = ['race', 'share'];
export const RACE_GOAL = 30;             // taps to reach the North Pole
export const RACE_COUNTDOWN_MS = 3000;   // 3, 2, 1, go!
export const RACE_MS = 20_000;           // then the furthest along wins
const TAPS_PER_SECOND = 20;              // faster than any thumb: anything more is a glitch
const TAP_GRACE_MS = 300;                // a phone whose clock runs a little fast

export function cleanSecretsSettings(current, patch) {
  const next = { ...current };
  const p = patch && typeof patch === 'object' ? patch : {};
  if (GUESS_SECONDS.includes(Number(p.guessSeconds))) next.guessSeconds = Number(p.guessSeconds);
  if (typeof p.favorite === 'boolean') next.favorite = p.favorite;
  if (typeof p.pokerFace === 'boolean') next.pokerFace = p.pokerFace;
  if (TIES.includes(p.ties)) next.ties = p.ties;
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

function startGuessing(room, now, rng) {
  const s = room.secrets;
  const authors = Object.keys(s?.written || {});
  if (authors.length < MIN_SECRETS) throw new GameError(`It takes at least ${MIN_SECRETS} secrets to play`);
  room.final = null;
  s.order = shuffle(authors, rng);                                 // the order they're read out
  s.texts = Object.fromEntries(authors.map((pid) => [pid, s.written[pid].text]));
  s.guesses = s.order.map(() => ({}));                             // per secret: guesser -> who they picked
  s.favorites = {};                                                // voter -> whose secret
  room.phase = 'guess';
  beginSecret(room, 0, now);
}

function beginSecret(room, index, now) {
  const s = room.secrets;
  s.index = index;
  s.stage = 'guess';
  s.endsAt = room.settings.guessSeconds ? now + room.settings.guessSeconds * 1000 : null;
}

// Everyone's picked (or time's up): the guesses lock, with no word on who
// wrote it, and the next secret comes up a moment later.
function lock(room, now) {
  const s = room.secrets;
  s.stage = 'locked';
  s.endsAt = now + LOCK_MS;
}

// The last guesses are locked: the vote for the best secret, or straight
// to the big reveal.
function afterGuessing(room) {
  if (room.settings.favorite) room.phase = 'vote';
  else startReveal(room);
}

function startReveal(room) {
  const s = room.secrets;
  room.phase = 'reveal';
  s.index = 0;
  s.stage = 'wrapped';
  s.endsAt = null;
}

// Who wrote secret i, and who got it right. The writer picked someone too,
// so nobody could tell from who was still guessing: that pick was only for
// show (`decoy`).
function resultOf(s, i) {
  const author = s.order[i];
  const guesses = { ...s.guesses[i] };
  const decoy = guesses[author] || null;
  delete guesses[author];
  return { author, guesses, decoy, right: Object.keys(guesses).filter((pid) => guesses[pid] === author) };
}

// How many secrets have been unwrapped: none until the reveal, then one by one.
function unwrapped(room) {
  const s = room.secrets;
  if (room.phase === 'final' || room.phase === 'tiebreak') return s.order.length;
  if (room.phase !== 'reveal') return 0;
  return s.index + (s.stage === 'open' ? 1 : 0);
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
  if (room.phase === 'lobby') return !!s.written[pid];
  if (room.phase === 'guess') return !!s.guesses[s.index][pid];
  if (room.phase === 'vote') return !!s.favorites[pid];
  return false;
}

// Everyone's done, or time's up; after a lock, the next secret; and the end
// of a reindeer race nobody finished.
export function settleSecrets(room, now, rng = Math.random) {
  const s = room.secrets;
  if (!s) return false;
  const people = here(room);
  if (room.phase === 'guess' && s.stage === 'guess') {
    const all = people.length > 0 && people.every((p) => s.guesses[s.index][p.id]);
    if (all || (s.endsAt && now >= s.endsAt)) {
      lock(room, now);
      return true;
    }
  }
  if (room.phase === 'guess' && s.stage === 'locked' && now >= s.endsAt) {
    if (s.index + 1 < s.order.length) beginSecret(room, s.index + 1, now);
    else afterGuessing(room);
    return true;
  }
  if (room.phase === 'tiebreak' && s.stage === 'go' && now >= s.endsAt) {
    timeUp(room, rng);
    return true;
  }
  if (room.phase === 'vote') {
    // Someone whose secret is the only one can't vote for another; nobody
    // waits on them.
    const voters = people.filter((p) => s.order.some((a) => a !== p.id));
    if (voters.length > 0 && voters.every((p) => s.favorites[p.id])) {
      startReveal(room);
      return true;
    }
  }
  return false;
}

// A player left. Before the guessing, their secret goes with them; once the
// guessing has started, it stays in the game.
export function forgetSecretsPlayer(room, pid) {
  const s = room.secrets;
  if (!s) return;
  if (room.phase === 'lobby') delete s.written[pid];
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

    case 'write': {
      // Anyone in the lobby, as soon as they join: a secret for the box (a
      // second one replaces the first).
      requirePhase(room, 'lobby');
      const text = cleanSecret(action.text);
      if (text.length < SECRET_MIN) throw new GameError('Tell us a little more! (at least a sentence)');
      room.secrets ||= { written: {} };
      room.secrets.written[pid] = { text, at: now };
      return {};
    }

    case 'start': {
      // Host: the secrets are in; let's guess.
      requireHost(room, pid);
      requirePhase(room, 'lobby');
      startGuessing(room, now, rng);
      return {};
    }

    case 'guess': {
      requirePhase(room, 'guess');
      if (s.stage !== 'guess' || action.index !== s.index) throw new GameError('Guesses for that one are locked in', 409);
      if (action.playerId === pid) throw new GameError("You can't pick yourself 😉");
      if (!s.order.includes(action.playerId)) throw new GameError('Pick someone who wrote a secret');
      s.guesses[s.index][pid] = action.playerId;
      return {};
    }

    case 'lock': {
      // Host: lock this one in now, without waiting on stragglers.
      requireHost(room, pid);
      if (room.phase === 'guess' && s.stage === 'guess' && action.index === s.index) lock(room, now);
      return {};
    }

    case 'favorite': {
      // Secrets go by their place in the order, never by who wrote them.
      requirePhase(room, 'vote');
      const i = action.index;
      if (!Number.isInteger(i) || i < 0 || i >= s.order.length) throw new GameError('Pick one of the secrets');
      if (s.order[i] === pid) throw new GameError("That's your own! Pick someone else's 🎁");
      s.favorites[pid] = s.order[i];
      return {};
    }

    case 'closeVote': {
      // Host: close the vote without waiting on stragglers.
      requireHost(room, pid);
      if (room.phase === 'vote' && Object.keys(s.favorites).length) startReveal(room);
      return {};
    }

    case 'unwrap': {
      // Host: who wrote this one?
      requireHost(room, pid);
      if (room.phase === 'reveal' && s.stage === 'wrapped' && action.index === s.index) s.stage = 'open';
      return {};
    }

    case 'next': {
      // Host: on to the next secret, or the winners after the last one.
      requireHost(room, pid);
      if (room.phase !== 'reveal' || s.stage !== 'open' || action.index !== s.index) return {};
      if (s.index + 1 < s.order.length) {
        s.index += 1;
        s.stage = 'wrapped';
      } else wrapUp(room, now);
      return {};
    }

    case 'raceGo': {
      // Host: 3, 2, 1, go!
      requireHost(room, pid);
      if (room.phase !== 'tiebreak' || s.stage !== 'ready' || action.index !== s.race) return {};
      s.stage = 'go';
      s.startsAt = now + RACE_COUNTDOWN_MS;
      s.endsAt = s.startsAt + RACE_MS;
      return {};
    }

    case 'tap': {
      // A racer's taps so far, sent a few times a second (not one by one).
      // Never an error: a tap that lands after the finish just doesn't count.
      if (room.phase !== 'tiebreak' || s.stage !== 'go' || action.index !== s.race) return {};
      if (!s.races[s.race].racers.includes(pid) || now < s.startsAt - TAP_GRACE_MS) return {};
      const most = Math.floor((Math.max(0, now - s.startsAt + TAP_GRACE_MS) / 1000) * TAPS_PER_SECOND) + 3;
      const n = Math.min(Math.floor(Number(action.count)) || 0, most, RACE_GOAL);
      if (n > (s.taps[pid] || 0)) {
        s.taps[pid] = n;
        s.tapAt[pid] = now;
        if (n >= RACE_GOAL) endRace(room, pid, 'finish');
      }
      return {};
    }

    case 'share': {
      // Host: no race this time, they share the crown.
      requireHost(room, pid);
      if (room.phase === 'tiebreak' && s.stage !== 'done' && action.index === s.race) endRace(room, null, 'shared');
      return {};
    }

    case 'raceNext': {
      // Host: the next tie, or the winners.
      requireHost(room, pid);
      if (room.phase !== 'tiebreak' || s.stage !== 'done' || action.index !== s.race) return {};
      if (s.race + 1 < s.races.length) startRace(room, s.race + 1);
      else finish(room, now);
      return {};
    }

    case 'again': {
      // Host: back to the lobby for new secrets (and the song starts again
      // from the top).
      requireHost(room, pid);
      room.phase = 'lobby';
      room.secrets = null;
      room.final = null;
      room.songAt = now;
      return {};
    }

    default:
      throw new GameError('That move is not available right now', 409);
  }
}

// ---------------------------------------------------------------- scores

// Top Detective: a point for every right guess (never for your own secret),
// counting only the secrets unwrapped so far.
function detectives(room) {
  const s = room.secrets;
  const right = {};
  const tried = {};
  for (let i = 0; i < unwrapped(room); i++) {
    const r = resultOf(s, i);
    for (const pid of Object.keys(r.guesses)) tried[pid] = (tried[pid] || 0) + 1;
    for (const pid of r.right) right[pid] = (right[pid] || 0) + 1;
  }
  const ids = new Set([...room.order, ...Object.keys(tried)]);
  return [...ids]
    .map((pid) => ({ ...personView(room, pid), points: right[pid] || 0, tried: tried[pid] || 0 }))
    .filter((r) => r.id)
    .sort((x, y) => y.points - x.points || x.tried - y.tried);
}

// Every secret: who wrote it, how many guessed it right, how many it fooled,
// and its votes for the Best Secret.
function recapOf(room) {
  const s = room.secrets;
  const votes = {};
  for (const author of Object.values(s.favorites)) votes[author] = (votes[author] || 0) + 1;
  return s.order.map((author, i) => {
    const r = resultOf(s, i);
    const guessed = Object.keys(r.guesses).length;
    return {
      id: author,
      text: s.texts[author],
      author: personView(room, author),
      right: r.right.length,
      guessed,
      fooled: guessed - r.right.length,
      votes: votes[author] || 0,
    };
  });
}

// The best (ties and all), as long as somebody scored at all.
const most = (list, key) => {
  const top = Math.max(0, ...list.map((x) => x[key]));
  return top > 0 ? list.filter((x) => x[key] === top) : [];
};

// Who's in line for each crown (more than one means a tie).
function contenders(room) {
  const recap = recapOf(room);
  return {
    detective: most(detectives(room), 'points'),
    best: room.settings.favorite ? most(recap, 'votes') : [],
    poker: room.settings.pokerFace ? most(recap, 'fooled') : [],
  };
}
const CROWNS = ['detective', 'best', 'poker'];

// After the last secret is unwrapped: a reindeer race for each tied crown
// (if the house rules say so), then the winners.
function wrapUp(room, now) {
  const s = room.secrets;
  const c = contenders(room);
  s.races = room.settings.ties === 'race'
    ? CROWNS.filter((crown) => c[crown].length > 1).map((crown) => ({ crown, racers: c[crown].map((x) => x.id), winner: null, how: null }))
    : [];
  if (!s.races.length) return finish(room, now);
  room.phase = 'tiebreak';
  startRace(room, 0);
}

function startRace(room, i) {
  const s = room.secrets;
  s.race = i;
  s.stage = 'ready';
  s.startsAt = null;
  s.endsAt = null;
  s.taps = {};
  s.tapAt = {};
}

// how: 'finish' (first to the North Pole), 'time' (furthest along when time
// ran out), 'santa' (nobody tapped, so Santa picked) or 'shared'.
function endRace(room, winner, how) {
  const s = room.secrets;
  Object.assign(s.races[s.race], { winner, how, taps: { ...s.taps } });
  s.stage = 'done';
  s.endsAt = null;
}

// Time's up: the furthest along wins (level, whoever got there first).
function timeUp(room, rng) {
  const s = room.secrets;
  const { racers } = s.races[s.race];
  const best = Math.max(0, ...racers.map((id) => s.taps[id] || 0));
  if (!best) return endRace(room, racers[Math.floor(rng() * racers.length)], 'santa');
  const leaders = racers.filter((id) => (s.taps[id] || 0) === best).sort((a, b) => s.tapAt[a] - s.tapAt[b]);
  endRace(room, leaders[0], 'time');
}

function finalView(room) {
  const s = room.secrets;
  const recap = recapOf(room);
  // Crowns settled by a race go to the winner alone.
  const raced = Object.fromEntries((s.races || []).filter((r) => r.winner).map((r) => [r.crown, r.winner]));
  const only = (list, id) => (id ? list.filter((x) => x.id === id) : list);
  return {
    detectives: detectives(room),
    best: room.settings.favorite ? only(most(recap, 'votes'), raced.best) : [],
    pokerFace: room.settings.pokerFace ? only(most(recap, 'fooled'), raced.poker) : [],
    raced,
    recap,
  };
}

// ---------------------------------------------------------------- views

export function secretsView(room, pid) {
  const s = room.secrets;
  const people = here(room);
  const done = people.filter((p) => secretsDone(room, p.id)).length;

  // The lobby: your own secret, and how many are in the box (never whose).
  if (room.phase === 'lobby') {
    return {
      mine: s?.written[pid]?.text || null,
      count: s ? Object.keys(s.written).length : 0,
      done,
      min: MIN_SECRETS,
      max: SECRET_MAX,
    };
  }
  if (!s) return null;

  // The writers to choose from, in alphabetical order (never the order the
  // secrets are read out, which would give them away).
  const writers = s.order
    .map((a) => personView(room, a))
    .filter(Boolean)
    .sort((x, y) => x.name.localeCompare(y.name));

  // While guessing and voting: no names, no scores, nothing about who got
  // what right (that would give the writers away).
  if (room.phase === 'guess') {
    const author = s.order[s.index];
    return {
      index: s.index,
      total: s.order.length,
      stage: s.stage,
      endsAt: s.stage === 'guess' ? s.endsAt : null,
      text: s.texts[author],
      mine: author === pid,
      candidates: writers.filter((w) => w.id !== pid),
      myGuess: s.guesses[s.index][pid] || null,
      done,
    };
  }

  if (room.phase === 'vote') {
    const favorite = s.favorites[pid];
    return {
      secrets: s.order.map((a, i) => ({ index: i, text: s.texts[a], mine: a === pid })),
      myFavorite: favorite ? s.order.indexOf(favorite) : null,
      done,
    };
  }

  if (room.phase === 'reveal') {
    const author = s.order[s.index];
    const open = s.stage === 'open';
    const picks = s.guesses[s.index];
    // Before the unwrap: how the picks fell (counts only: who picked whom
    // could give the writer away).
    const counts = {};
    for (const picked of Object.values(picks)) counts[picked] = (counts[picked] || 0) + 1;
    const r = open ? resultOf(s, s.index) : null;
    return {
      index: s.index,
      total: s.order.length,
      stage: s.stage,
      text: s.texts[author],
      mine: author === pid,
      myGuess: picks[pid] || null,
      tally: Object.entries(counts)
        .map(([id, n]) => ({ ...personView(room, id), n }))
        .filter((x) => x.id)
        .sort((x, y) => y.n - x.n || x.name.localeCompare(y.name)),
      result: r
        ? {
            author: personView(room, author),
            guesses: Object.entries(r.guesses)
              .map(([by, picked]) => ({ by: personView(room, by), picked: personView(room, picked), right: picked === author }))
              .filter((g) => g.by && g.picked)
              .sort((x, y) => Number(y.right) - Number(x.right) || x.by.name.localeCompare(y.by.name)),
            decoy: r.decoy ? personView(room, r.decoy) : null,
            right: r.right,
          }
        : null,
      scores: detectives(room),
    };
  }

  if (room.phase === 'tiebreak') {
    const race = s.races[s.race];
    const tied = contenders(room)[race.crown];
    const by = { detective: 'points', best: 'votes', poker: 'fooled' }[race.crown];
    return {
      index: s.race,
      total: s.races.length,
      crown: race.crown,
      score: tied[0]?.[by] || 0,           // what they tied on: right guesses, votes or people fooled
      stage: s.stage,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      goal: RACE_GOAL,
      racing: race.racers.includes(pid),
      racers: race.racers.map((id) => ({ ...personView(room, id), taps: (race.taps || s.taps)[id] || 0 })).filter((r) => r.id),
      // Best Secret and Best Poker Face ties are about the secrets themselves.
      secrets: race.crown === 'detective' ? [] : race.racers.map((id) => ({ id, text: s.texts[id] })),
      winner: race.winner ? personView(room, race.winner) : null,
      how: race.how,
    };
  }

  if (room.phase === 'final') return finalView(room);
  return null;
}
