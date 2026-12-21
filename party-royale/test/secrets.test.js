import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as game from '../src/game.js';
import { LOCK_MS, MIN_SECRETS, RACE_COUNTDOWN_MS, RACE_GOAL, RACE_MS, SECRET_MAX } from '../src/secrets.js';

const T0 = 1_700_000_000_000;
const rng = () => 0;

function party(names = ['Mom', 'Dad', 'Kid', 'Gran'], settings = null) {
  const room = game.createRoom('XMAS', T0, { game: 'secrets' });
  const ids = names.map((name) => game.joinRoom(room, { name, avatar: '🎅' }, T0).player.id);
  for (const id of ids) game.connect(room, id, T0);
  if (settings) game.act(room, ids[0], { type: 'settings', settings }, T0);
  return { room, ids };
}

const SECRETS = {
  Mom: 'I once won a hot dog eating contest in Ohio.',
  Dad: 'I was an extra in a shampoo commercial in 1998.',
  Kid: 'I have never seen a single Star Wars movie.',
  Gran: 'I can still do a cartwheel, and I did one last week.',
};

// Everyone writes their secret in the lobby, then the host starts the guessing.
function toGuessing(names = ['Mom', 'Dad', 'Kid', 'Gran'], settings = null) {
  const { room, ids } = party(names, settings);
  names.forEach((name, i) => game.act(room, ids[i], { type: 'write', text: SECRETS[name] }, T0));
  game.act(room, ids[0], { type: 'start' }, T0, rng);
  return { room, ids };
}

const author = (room) => room.secrets.order[room.secrets.index];
const guess = (room, pid, playerId, t = T0) => game.act(room, pid, { type: 'guess', index: room.secrets.index, playerId }, t, rng);
// The guesses are locked: a moment later, the next secret (or what comes after the last one).
const later = (room) => game.tick(room, room.secrets.endsAt, rng);
const lockNow = (room, host) => game.act(room, host, { type: 'lock', index: room.secrets.index }, T0, rng);
const unwrap = (room, host) => game.act(room, host, { type: 'unwrap', index: room.secrets.index }, T0, rng);
const next = (room, host) => game.act(room, host, { type: 'next', index: room.secrets.index }, T0, rng);
const keysOf = (x) => (x && typeof x === 'object' ? Object.entries(x).flatMap(([k, v]) => [k, ...keysOf(v)]) : []);

// Through the guessing without anyone guessing.
function skipGuessing(room, host) {
  while (room.phase === 'guess') {
    lockNow(room, host);
    later(room);
  }
}

// The host unwraps every secret, one at a time.
function revealAll(room, host) {
  while (room.phase === 'reveal') {
    unwrap(room, host);
    next(room, host);
  }
}

test("santa's secrets: its own kind of party, with its own rules", () => {
  const { room, ids } = party();
  assert.equal(room.game, 'secrets');
  assert.deepEqual([room.settings.guessSeconds, room.settings.favorite, room.settings.pokerFace, room.settings.ties], [0, true, true, 'race']);
  game.act(room, ids[0], { type: 'settings', settings: { guessSeconds: 60, favorite: false, pokerFace: false, ties: 'share' } }, T0);
  game.act(room, ids[0], { type: 'settings', settings: { guessSeconds: 7, pokerFace: 'yes', ties: 'coin toss' } }, T0);
  assert.deepEqual([room.settings.guessSeconds, room.settings.favorite, room.settings.pokerFace, room.settings.ties], [60, false, false, 'share'], 'only the offered choices');
  assert.throws(() => game.act(room, ids[1], { type: 'settings', settings: { guessSeconds: 30 } }, T0), /Only the host/);
  assert.throws(() => game.act(room, ids[1], { type: 'start' }, T0), /Only the host/);
  assert.throws(() => game.act(room, ids[0], { type: 'add', item: { title: 'x' } }, T0), /not available/);
  assert.equal(game.viewFor(room, ids[0], T0).game, 'secrets');
});

test('writing: as soon as you join, one secret each, kept private, and yours to change until the guessing starts', () => {
  const { room, ids } = party();
  const [mom, dad, kid] = ids;
  assert.deepEqual(game.viewFor(room, kid, T0).secrets, { mine: null, count: 0, done: 0, min: MIN_SECRETS, max: SECRET_MAX }, 'the box is open in the lobby');
  assert.throws(() => game.act(room, dad, { type: 'write', text: 'lol' }, T0), /a little more/);
  game.act(room, dad, { type: 'write', text: '  I was an extra in   a shampoo\n commercial.  ' }, T0);
  assert.equal(room.secrets.written[dad].text, 'I was an extra in a shampoo commercial.', 'tidied up');
  game.act(room, dad, { type: 'write', text: SECRETS.Dad }, T0);
  assert.equal(room.secrets.written[dad].text, SECRETS.Dad, 'a second write replaces the first');
  game.act(room, mom, { type: 'write', text: 'x'.repeat(SECRET_MAX + 50) }, T0);
  assert.equal(room.secrets.written[mom].text.length, SECRET_MAX);

  const kidSees = game.viewFor(room, kid, T0);
  assert.equal(kidSees.secrets.mine, null);
  assert.equal(kidSees.secrets.count, 2);
  assert.ok(!JSON.stringify(kidSees).includes('shampoo'), "nobody sees anyone else's secret");
  assert.equal(game.viewFor(room, dad, T0).secrets.mine, SECRETS.Dad, 'but you see yours');
  assert.equal(kidSees.players.find((p) => p.id === dad).voted, true, 'faces show who has written');
  assert.equal(kidSees.players.find((p) => p.id === kid).voted, false);
  assert.equal(kidSees.secrets.done, 2);
  assert.equal(room.phase, 'lobby', 'writing never starts anything');

  // The host starts the guessing, once there are enough secrets.
  assert.throws(() => game.act(room, mom, { type: 'start' }, T0, rng), new RegExp(`at least ${MIN_SECRETS}`));
  game.act(room, kid, { type: 'write', text: SECRETS.Kid }, T0);
  assert.throws(() => game.act(room, dad, { type: 'start' }, T0, rng), /Only the host/);
  game.act(room, mom, { type: 'start' }, T0, rng);
  assert.equal(room.phase, 'guess');
  assert.deepEqual([...room.secrets.order].sort(), [mom, dad, kid].sort(), 'Gran had not written one, so hers is not in it');
  assert.throws(() => game.act(room, ids[3], { type: 'write', text: SECRETS.Gran }, T0), /not available/, 'the box closes when the guessing starts');
});

test('guessing: the secret, but never who wrote it, not even once everyone has guessed', () => {
  const { room, ids } = toGuessing();
  const [mom] = ids;
  assert.equal(room.phase, 'guess');
  assert.equal(room.secrets.order.length, 4);
  const writer = author(room);
  const someone = ids.find((p) => p !== writer);
  const v = game.viewFor(room, someone, T0).secrets;
  assert.equal(v.stage, 'guess');
  assert.equal(v.total, 4);
  assert.equal(v.text, room.secrets.texts[writer]);
  assert.equal(v.mine, false);
  assert.deepEqual(v.candidates.map((c) => c.name), ['Dad', 'Gran', 'Kid', 'Mom'].filter((n) => n !== room.players[someone].name), 'alphabetical, not the order they come up');
  const seen = JSON.stringify(game.viewFor(room, someone, T0));
  for (const name of Object.keys(SECRETS)) {
    if (SECRETS[name] !== v.text) assert.ok(!seen.includes(SECRETS[name]), 'no other secrets yet');
  }
  assert.ok(!('order' in v) && !('texts' in v) && !('result' in v) && !('scores' in v));
  assert.equal(game.viewFor(room, writer, T0).secrets.mine, true, 'the writer knows it is theirs');

  assert.throws(() => guess(room, someone, someone), /yourself/);
  assert.throws(() => guess(room, someone, 'nobody'), /wrote a secret/);
  // Everyone else guesses right, except one wrong guess; the writer picks
  // someone too, so nobody can tell from who's still guessing.
  const others = ids.filter((p) => p !== writer);
  guess(room, others[0], writer);
  guess(room, others[1], writer);
  guess(room, others[2], writer);
  guess(room, others[2], others[0]);
  assert.equal(room.secrets.guesses[0][others[2]], others[0], 'you can change your mind until the guesses lock');
  assert.equal(room.secrets.stage, 'guess', 'still waiting on the writer');
  assert.equal(game.viewFor(room, mom, T0).secrets.done, 3);
  guess(room, writer, others[0]);
  assert.equal(room.secrets.stage, 'locked', 'everyone has guessed');
  assert.throws(() => guess(room, others[2], writer), /locked in/);
  const locked = game.viewFor(room, others[2], T0);
  assert.equal(locked.secrets.myGuess, others[0]);
  assert.equal(locked.secrets.done, 4);
  assert.ok(!('result' in locked.secrets) && !('scores' in locked.secrets), 'and still no word on who wrote it');

  game.tick(room, T0 + LOCK_MS - 1, rng);
  assert.equal(room.secrets.stage, 'locked');
  game.tick(room, T0 + LOCK_MS, rng);
  assert.deepEqual([room.phase, room.secrets.index, room.secrets.stage], ['guess', 1, 'guess'], 'a moment later, the next secret');
  assert.equal(game.viewFor(room, others[2], T0).secrets.myGuess, null);
});

test('the host can lock the guesses early, and a timer locks them by itself', () => {
  const { room, ids } = toGuessing(['Mom', 'Dad', 'Kid'], { guessSeconds: 30 });
  const host = ids[0];
  assert.equal(game.viewFor(room, host, T0).secrets.endsAt, T0 + 30_000);
  assert.throws(() => game.act(room, ids[1], { type: 'lock', index: 0 }, T0), /Only the host/);
  lockNow(room, host);
  assert.equal(room.secrets.stage, 'locked');
  assert.equal(game.viewFor(room, host, T0).secrets.endsAt, null, 'no countdown once locked');
  later(room);
  assert.equal(room.secrets.index, 1);
  const started = T0 + LOCK_MS;
  assert.equal(room.secrets.endsAt, started + 30_000, 'a fresh clock for each secret');
  game.act(room, host, { type: 'lock', index: 0 }, T0, rng);
  assert.equal(room.secrets.stage, 'guess', 'a late tap for the last one does nothing');
  game.tick(room, started + 29_000, rng);
  assert.equal(room.secrets.stage, 'guess');
  game.tick(room, started + 30_000, rng);
  assert.equal(room.secrets.stage, 'locked', "time's up");
});

test('nothing gives a writer away until their secret is unwrapped', () => {
  const { room, ids } = toGuessing(undefined, { ties: 'share' });
  const telling = ['author', 'right', 'decoy', 'result', 'scores', 'points'];
  const leaks = () => ids.flatMap((pid) => keysOf(game.viewFor(room, pid, T0).secrets).filter((k) => telling.includes(k)));
  while (room.phase === 'guess') {
    for (const pid of ids) {
      guess(room, pid, ids.find((p) => p !== pid));
      assert.deepEqual(leaks(), [], `guessing, ${room.secrets.stage}`);
    }
    later(room);
  }
  assert.equal(room.phase, 'vote');
  ids.forEach((pid, i) => {
    assert.deepEqual(leaks(), [], 'voting');
    game.act(room, pid, { type: 'favorite', index: room.secrets.order.findIndex((a) => a !== pid) }, T0, rng);
    if (i < ids.length - 1) assert.equal(room.phase, 'vote');
  });
  assert.equal(room.phase, 'reveal');
  for (let i = 0; i < ids.length; i++) {
    for (const pid of ids) {
      const v = game.viewFor(room, pid, T0).secrets;
      assert.equal(v.result, null, 'wrapped');
      assert.ok(!keysOf(v).includes('author'));
    }
    unwrap(room, ids[0]);
    for (const pid of ids) assert.equal(game.viewFor(room, pid, T0).secrets.result.author.id, room.secrets.order[i], 'unwrapped');
    next(room, ids[0]);
  }
  assert.equal(room.phase, 'final');
});

// Mom always guesses right; Dad always guesses Kid; the others guess Mom. Then
// everyone votes: Mom and Dad for Gran's secret, Kid and Gran for Dad's.
function playTo(room, ids, end = 'reveal') {
  const [mom, dad, kid, gran] = ids;
  while (room.phase === 'guess') {
    const writer = author(room);
    for (const pid of ids) {
      const pick = pid === mom ? writer : pid === dad ? kid : mom;
      guess(room, pid, pick === pid ? ids.find((p) => p !== pid) : pick);
    }
    later(room);
  }
  const at = (pid) => room.secrets.order.indexOf(pid);
  [[mom, gran], [dad, gran], [kid, dad], [gran, dad]].forEach(([pid, a]) => game.act(room, pid, { type: 'favorite', index: at(a) }, T0, rng));
  if (end === 'end') revealAll(room, mom);
}

test('after the guessing: the vote for the best secret, still with no names, then the big reveal', () => {
  const { room, ids } = toGuessing(undefined, { ties: 'share' });
  const [mom, dad, kid, gran] = ids;
  const name = (pid) => room.players[pid].name;
  // Mom always guesses right; Dad always guesses Kid; the others guess Mom.
  for (let i = 0; i < 4; i++) {
    const writer = author(room);
    for (const pid of ids) {
      const pick = pid === mom ? writer : pid === dad ? kid : mom;
      guess(room, pid, pick === pid ? ids.find((p) => p !== pid) : pick);
    }
    assert.equal(room.secrets.stage, 'locked', `secret ${i + 1} locked`);
    later(room);
  }
  assert.equal(room.phase, 'vote');
  const v = game.viewFor(room, kid, T0).secrets;
  assert.deepEqual(v.secrets.map((x) => x.text), room.secrets.order.map((a) => SECRETS[name(a)]), 'every secret, in the order they came up');
  assert.ok(v.secrets.every((x) => !('author' in x) && !('id' in x)), 'but still no names');
  assert.deepEqual(v.secrets.filter((x) => x.mine).map((x) => x.text), [SECRETS.Kid], 'you know which one is yours');

  const at = (pid) => room.secrets.order.indexOf(pid);
  const fav = (pid, index) => game.act(room, pid, { type: 'favorite', index }, T0, rng);
  assert.throws(() => fav(kid, at(kid)), /your own/);
  assert.throws(() => fav(kid, 9), /one of the secrets/);
  assert.throws(() => fav(kid, 'length'), /one of the secrets/);
  fav(mom, at(gran));
  fav(dad, at(gran));
  fav(kid, at(dad));
  assert.equal(game.viewFor(room, kid, T0).secrets.myFavorite, at(dad));
  assert.equal(room.phase, 'vote');
  fav(gran, at(dad));
  assert.equal(room.phase, 'reveal', 'everyone voted: the big reveal');

  // The host unwraps them one at a time, in the order they came up.
  const first = room.secrets.order[0];
  let r = game.viewFor(room, kid, T0).secrets;
  assert.deepEqual([r.index, r.total, r.stage, r.result], [0, 4, 'wrapped', null]);
  assert.equal(r.text, room.secrets.texts[first]);
  assert.equal(r.tally.reduce((n, x) => n + x.n, 0), 4, "how the picks fell, the writer's too");
  assert.equal(r.myGuess, mom, 'Kid always picked Mom');
  assert.ok(r.scores.every((x) => x.points === 0), 'no points until something is unwrapped');
  assert.throws(() => game.act(room, kid, { type: 'unwrap', index: 0 }, T0), /Only the host/);
  next(room, mom);
  assert.equal(room.secrets.stage, 'wrapped', 'unwrap it before moving on');
  unwrap(room, mom);
  r = game.viewFor(room, kid, T0).secrets;
  assert.equal(r.stage, 'open');
  assert.equal(r.result.author.id, first);
  assert.equal(r.result.guesses.length, 3, 'everyone but the writer');
  assert.ok(r.result.decoy, "and the writer's own pick, just for show");
  assert.equal(r.result.right.includes(mom), first !== mom);
  assert.equal(r.scores.find((x) => x.id === mom).points, first !== mom ? 1 : 0, 'points as the secrets are unwrapped');
  next(room, mom);
  assert.deepEqual([room.secrets.index, room.secrets.stage], [1, 'wrapped']);
  game.act(room, mom, { type: 'next', index: 0 }, T0, rng);
  assert.equal(room.secrets.index, 1, 'a double tap does nothing');
  revealAll(room, mom);
  assert.equal(room.phase, 'final');

  const f = game.viewFor(room, kid, T0).secrets;
  assert.equal(f.detectives[0].id, mom, 'Mom guessed every one she could');
  assert.equal(f.detectives[0].points, 3);
  assert.equal(f.detectives[0].tried, 3);
  assert.equal(f.detectives.find((x) => x.id === dad).points, 1, 'Dad was right once: about Kid');
  assert.deepEqual(f.best.map((x) => name(x.id)).sort(), ['Dad', 'Gran'], 'a tie: two Best Secrets');
  assert.equal(f.best[0].votes, 2);
  // Dad's and Gran's secrets each fooled two people: two Best Poker Faces.
  assert.deepEqual(f.pokerFace.map((x) => name(x.id)).sort(), ['Dad', 'Gran']);
  assert.ok(f.pokerFace.every((x) => x.fooled === 2 && x.text));
  assert.equal(f.recap.length, 4);
  assert.deepEqual(f.recap.map((x) => x.text).sort(), Object.values(SECRETS).sort());
});

test('without the favorite vote, the guessing goes straight to the reveal; the host can close a vote', () => {
  const { room, ids } = toGuessing(['Mom', 'Dad', 'Kid'], { favorite: false });
  skipGuessing(room, ids[0]);
  assert.equal(room.phase, 'reveal');
  revealAll(room, ids[0]);
  assert.equal(room.phase, 'final');
  assert.deepEqual(game.viewFor(room, ids[0], T0).secrets.best, []);

  const other = toGuessing(['Mom', 'Dad', 'Kid']);
  skipGuessing(other.room, other.ids[0]);
  assert.equal(other.room.phase, 'vote');
  game.act(other.room, other.ids[0], { type: 'closeVote' }, T0, rng);
  assert.equal(other.room.phase, 'vote', 'nothing to count yet');
  assert.throws(() => game.act(other.room, other.ids[1], { type: 'closeVote' }, T0, rng), /Only the host/);
  game.act(other.room, other.ids[1], { type: 'favorite', index: other.room.secrets.order.indexOf(other.ids[0]) }, T0, rng);
  game.act(other.room, other.ids[0], { type: 'closeVote' }, T0, rng);
  assert.equal(other.room.phase, 'reveal');
});

test('the Best Poker Face can be switched off', () => {
  const { room, ids } = toGuessing(['Mom', 'Dad', 'Kid'], { favorite: false, pokerFace: false });
  for (let i = 0; i < 3; i++) {
    for (const pid of ids) guess(room, pid, ids.find((p) => p !== pid && p !== author(room)) || ids.find((p) => p !== pid));
    later(room);
  }
  revealAll(room, ids[0]);
  assert.equal(room.phase, 'final');
  const f = game.viewFor(room, ids[0], T0).secrets;
  assert.deepEqual(f.pokerFace, []);
  assert.ok(f.recap.some((r) => r.fooled > 0), 'people were fooled, but nobody is crowned for it');
});

test('people coming and going', () => {
  const { room, ids } = party();
  game.act(room, ids[3], { type: 'write', text: SECRETS.Gran }, T0);
  game.act(room, ids[3], { type: 'leave' }, T0, rng);
  assert.equal(room.secrets.written[ids[3]], undefined, 'leaving before the guessing takes the secret along');
  // Someone who wrote one and then put their phone down is still in it.
  game.act(room, ids[2], { type: 'write', text: SECRETS.Kid }, T0);
  game.disconnect(room, ids[2], T0);
  game.tick(room, T0 + 60 * 60_000, rng);
  assert.equal(room.players[ids[2]].online, false);
  assert.equal(room.secrets.written[ids[2]].text, SECRETS.Kid, 'a phone going to sleep keeps its secret in the box');

  const g = toGuessing();
  const writer = author(g.room);
  const leaver = g.ids.find((p) => p !== writer && p !== g.ids[0]);
  game.act(g.room, leaver, { type: 'leave' }, T0, rng);
  assert.ok(g.room.secrets.order.includes(leaver), 'once the guessing starts, it stays');
  assert.ok(game.viewFor(g.room, g.ids[0], T0).secrets.candidates.some((c) => c.id === leaver) || g.ids[0] === leaver, 'and can still be guessed');
  // A late arrival can guess too.
  const late = game.joinRoom(g.room, { name: 'Uncle' }, T0).player.id;
  game.connect(g.room, late, T0);
  guess(g.room, late, writer);
  assert.equal(g.room.secrets.guesses[0][late], writer);
});

test('play again: back to the lobby with the same crowd, to write new secrets', () => {
  const { room, ids } = toGuessing(['Mom', 'Dad', 'Kid'], { favorite: false });
  skipGuessing(room, ids[0]);
  revealAll(room, ids[0]);
  assert.throws(() => game.act(room, ids[0], { type: 'start' }, T0, rng), /not available/, 'new secrets first');
  game.act(room, ids[0], { type: 'again' }, T0);
  assert.equal(room.phase, 'lobby');
  assert.equal(room.secrets, null);
  assert.equal(room.order.length, 3);
  assert.equal(game.viewFor(room, ids[1], T0).secrets.count, 0, 'an empty box');
  game.act(room, ids[1], { type: 'write', text: SECRETS.Dad }, T0);
  assert.equal(game.viewFor(room, ids[1], T0).secrets.mine, SECRETS.Dad);
});

test('the lobby song: every phone gets the same start, and a new game starts it again', () => {
  const { room, ids } = party();
  assert.equal(game.viewFor(room, ids[1], T0 + 5000).songAt, T0, 'from when the party was made');
  assert.equal(game.viewFor(room, ids[2], T0 + 9000).songAt, T0, 'the same for everyone, whenever they joined');
  assert.equal(game.viewFor(room, ids[1], T0 + 30_000).songAt, T0, 'writing secrets does not restart it');
  ['Mom', 'Dad', 'Kid'].forEach((name, i) => game.act(room, ids[i], { type: 'write', text: SECRETS[name] }, T0 + 30_000));
  game.act(room, ids[0], { type: 'start' }, T0 + 60_000, rng);
  assert.equal(game.viewFor(room, ids[1], T0 + 60_000).songAt, undefined, 'only in the lobby');
  game.act(room, ids[0], { type: 'again' }, T0 + 90_000);
  assert.equal(game.viewFor(room, ids[1], T0 + 90_000).songAt, T0 + 90_000, 'from the top for the next game');
});

test('a tie for a crown: the tied players race their reindeer to the North Pole', () => {
  const { room, ids } = toGuessing();
  const [mom, dad, kid, gran] = ids;
  playTo(room, ids, 'end');
  // Dad and Gran tie twice: 2 votes each for the Best Secret, and 2 people
  // fooled each for the Best Poker Face. Mom is the only Top Detective.
  assert.equal(room.phase, 'tiebreak');
  assert.deepEqual(room.secrets.races.map((r) => r.crown), ['best', 'poker']);

  let v = game.viewFor(room, kid, T0).secrets;
  assert.deepEqual([v.index, v.total, v.crown, v.score, v.stage, v.goal, v.racing], [0, 2, 'best', 2, 'ready', RACE_GOAL, false]);
  assert.deepEqual(v.racers.map((r) => r.id).sort(), [dad, gran].sort());
  assert.deepEqual(v.secrets.map((x) => x.text).sort(), [SECRETS.Dad, SECRETS.Gran].sort(), 'the tied secrets');
  assert.equal(game.viewFor(room, dad, T0).secrets.racing, true);

  assert.throws(() => game.act(room, dad, { type: 'raceGo', index: 0 }, T0), /Only the host/);
  game.act(room, mom, { type: 'raceGo', index: 0 }, T0, rng);
  const go = T0 + RACE_COUNTDOWN_MS;
  assert.deepEqual([room.secrets.stage, room.secrets.startsAt, room.secrets.endsAt], ['go', go, go + RACE_MS]);
  const tap = (pid, count, t) => game.act(room, pid, { type: 'tap', index: 0, count }, t, rng);
  tap(dad, 5, T0 + 1000);
  assert.equal(room.secrets.taps[dad], undefined, 'no jumping the gun');
  tap(kid, 5, go + 500);
  assert.equal(room.secrets.taps[kid], undefined, 'only the racers race');
  tap(gran, 12, go + 1000);
  tap(dad, 40, go + 1000);
  assert.equal(room.secrets.taps[gran], 12);
  assert.ok(room.secrets.taps[dad] < RACE_GOAL, 'nobody taps that fast');
  tap(dad, 10, go + 1100);
  assert.ok(room.secrets.taps[dad] > 10, 'counts only go up');
  tap(dad, RACE_GOAL, go + 2000);
  assert.equal(room.secrets.stage, 'done');
  v = game.viewFor(room, kid, T0).secrets;
  assert.deepEqual([v.winner.id, v.how], [dad, 'finish'], 'first to the North Pole');
  tap(gran, RACE_GOAL, go + 2100);
  assert.equal(room.secrets.races[0].winner, dad, 'too late');

  game.act(room, mom, { type: 'raceNext', index: 0 }, T0, rng);
  v = game.viewFor(room, kid, T0).secrets;
  assert.deepEqual([v.index, v.crown, v.stage, v.winner], [1, 'poker', 'ready', null]);
  assert.ok(v.racers.every((r) => r.taps === 0), 'a fresh race');
  assert.throws(() => game.act(room, kid, { type: 'share', index: 1 }, T0), /Only the host/);
  game.act(room, mom, { type: 'share', index: 1 }, T0, rng);
  v = game.viewFor(room, kid, T0).secrets;
  assert.deepEqual([v.stage, v.winner, v.how], ['done', null, 'shared']);
  game.act(room, mom, { type: 'raceNext', index: 1 }, T0, rng);
  assert.equal(room.phase, 'final');

  const f = game.viewFor(room, kid, T0).secrets;
  assert.deepEqual(f.raced, { best: dad });
  assert.deepEqual(f.best.map((x) => x.id), [dad], 'the Best Secret goes to the winner of the race');
  assert.deepEqual(f.pokerFace.map((x) => x.id).sort(), [dad, gran].sort(), 'a shared crown');
  assert.equal(f.detectives[0].id, mom);
});

test("a race nobody finishes: furthest along wins, and if nobody taps, Santa picks", () => {
  const { room, ids } = toGuessing();
  const [mom, dad, , gran] = ids;
  playTo(room, ids, 'end');
  game.act(room, mom, { type: 'raceGo', index: 0 }, T0, rng);
  const go = T0 + RACE_COUNTDOWN_MS;
  game.act(room, gran, { type: 'tap', index: 0, count: 10 }, go + 2000, rng);
  game.act(room, dad, { type: 'tap', index: 0, count: 10 }, go + 2500, rng);
  game.tick(room, go + RACE_MS - 1, rng);
  assert.equal(room.secrets.stage, 'go');
  game.tick(room, go + RACE_MS, rng);
  assert.deepEqual([room.secrets.stage, room.secrets.races[0].winner, room.secrets.races[0].how], ['done', gran, 'time'], 'level, but Gran got there first');

  game.act(room, mom, { type: 'raceNext', index: 0 }, T0, rng);
  game.act(room, mom, { type: 'raceGo', index: 1 }, T0, rng);
  game.tick(room, go + RACE_MS, rng);
  const race = room.secrets.races[1];
  assert.equal(race.how, 'santa');
  assert.equal(race.winner, race.racers[0], 'Santa picks (with this rng, the first)');
});

test('with ties shared, the tied players share the crown', () => {
  const { room, ids } = toGuessing(undefined, { ties: 'share' });
  playTo(room, ids, 'end');
  assert.equal(room.phase, 'final');
  const f = game.viewFor(room, ids[0], T0).secrets;
  assert.deepEqual(f.raced, {});
  assert.equal(f.best.length, 2);
});
