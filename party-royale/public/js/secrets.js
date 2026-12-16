// Santa's Secrets, the Christmas game: everyone writes a secret nobody knows,
// then guesses who wrote each one, with the big reveal at the end. Crowns
// for the Top Detective, the Best Secret (by vote) and the Best Poker Face
// (fooled the most people).
import { html, useState, useEffect, useMemo, useRef } from './lib.js';
import { Avatar, Confetti, Countdown, Seg, Sheet, XMAS_COLORS, places, useGame, useNow } from './ui.js';
import { sendAction } from './api.js';
import { ShareBody, WhosHere } from './lobby.js';
import { Podium } from './final.js';
import { saveParty } from './past.js';
import { GuideSheet, useGuide } from './howto.js';
import { sfx } from './sfx.js';
import { LobbySong } from './song.js';

const listNames = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} & ${names.at(-1)}` : names[0] || '');

// Ideas for anyone stuck on what to write: sentence starters, by topic.
export const IDEAS = [
  { id: 'xmas', label: '🎄 Christmas', prompts: [
    'The weirdest present I ever got was',
    'The worst present I ever gave was',
    'My most embarrassing Christmas moment:',
    'A Christmas tradition I secretly can’t stand:',
    'One Christmas, I accidentally',
    'I once secretly re-gifted',
    'The strangest thing I’ve done at a holiday party:',
  ] },
  { id: 'kid', label: '👶 Growing up', prompts: [
    'As a kid, I once got away with',
    'Something I believed way too long as a kid:',
    'My weirdest childhood nickname was',
    'As a kid, I was totally obsessed with',
    'The worst trouble I ever got into at school:',
    'When I was little, I wanted to be',
    'My imaginary friend was',
  ] },
  { id: 'oops', label: '😳 Embarrassing', prompts: [
    'My most embarrassing moment ever:',
    'I once got stuck in',
    'The silliest way I’ve ever hurt myself:',
    'The most embarrassing thing I’ve said out loud:',
    'I once walked around all day with',
    'I once waved at someone who',
    'The strangest place I ever fell asleep was',
  ] },
  { id: 'trip', label: '🌍 Adventures', prompts: [
    'The strangest place I’ve ever been is',
    'I once got completely lost in',
    'The wildest thing I’ve done on vacation:',
    'I once missed a flight (or a train) because',
    'The most daring thing I’ve ever done:',
    'A place I’ve been that nobody here knows about:',
    'My closest call ever:',
  ] },
  { id: 'quirk', label: '🤹 Talents & quirks', prompts: [
    'My most useless talent is',
    'A weird trick I can do:',
    'I have a totally irrational fear of',
    'I secretly collect',
    'A strange habit of mine:',
    'I’m secretly really good at',
    'Something I know by heart for no reason:',
  ] },
  { id: 'food', label: '🍪 Food', prompts: [
    'A food everyone loves that I secretly can’t stand:',
    'The weirdest food combo I love:',
    'The most I’ve ever eaten in one go:',
    'My worst kitchen disaster:',
    'The strangest thing I’ve ever eaten:',
    'A snack I hide from everyone:',
    'I once ate something that wasn’t meant for me:',
  ] },
  { id: 'work', label: '💼 Jobs & school', prompts: [
    'The weirdest job I ever had was',
    'My first paycheck went on',
    'My worst job interview:',
    'I once got sent to the principal’s office for',
    'A job I almost had:',
    'I once got in trouble at work for',
    'The class I nearly failed was',
  ] },
  { id: 'fame', label: '⭐ Fame & luck', prompts: [
    'A famous person I once met is',
    'The closest I came to being famous was',
    'I was once on TV (or in the paper) for',
    'The luckiest thing that ever happened to me:',
    'I once won',
    'Something that sounds made up but really happened to me:',
    'A famous person I’ve been mistaken for:',
  ] },
  { id: 'pets', label: '🐾 Animals', prompts: [
    'The strangest pet I’ve ever had was',
    'An animal once chased me because',
    'I once got bitten (or pecked) by',
    'An animal I’m secretly scared of:',
    'I once rescued',
    'The wildest animal I’ve ever touched:',
    'I once named a pet',
  ] },
  { id: 'fess', label: '🙊 Confessions', prompts: [
    'Something I’ve never told anyone in this room:',
    'I still haven’t owned up to',
    'I once pretended to be',
    'A secret I’ve kept since I was a kid:',
    'I once broke something and blamed',
    'A fib I told that went way too far:',
    'Something I do when nobody’s watching:',
  ] },
];

// The crowns this party hands out, by its house rules.
export const crownsFor = (s) => ['🔍 Top Detective', s.favorite ? '⭐ Best Secret' : null, s.pokerFace ? '🥸 Best Poker Face' : null].filter(Boolean);

function sleepsTillChristmas(now = new Date()) {
  if (now.getMonth() !== 11 || now.getDate() > 25) return null;
  const n = 25 - now.getDate();
  return n ? `🎅 ${n} ${n === 1 ? 'sleep' : 'sleeps'} till Christmas!` : '🎄 Merry Christmas!';
}

// A little tree with presents, glowing.
const XmasArt = ({ small }) => html`<div class="xmas-art ${small ? 'small' : ''}" aria-hidden="true">
  <span class="xa-gift">🎁</span><span class="xa-tree">🎄</span><span class="xa-gift g2">🎁</span>
</div>`;

function Faces({ people }) {
  return html`<div class="face-row">
    ${people.map((p) => html`<${Avatar} key=${p.id} p=${p} size=${36} className=${p.voted ? '' : 'waiting'} badge=${p.voted ? '✓' : null} />`)}
  </div>`;
}

function Detectives({ rows, meId, limit = Infinity }) {
  const at = places(rows, (r) => r.points);
  return html`<div class="road qz-standings">
    ${rows.slice(0, limit).map(
      (r, i) => html`<div class="road-row ${r.id === meId ? 'me' : ''}" key=${r.id}>
        <span class="r">#${at[i]}</span>
        <${Avatar} p=${r} size=${32} />
        <span class="grow"><span class="w">${r.id === meId ? 'You' : r.name}</span><br /><span class="small muted">${r.points} of ${r.tried} right</span></span>
        <span class="score">🔍 ${r.points}</span>
      </div>`,
    )}
  </div>`;
}

// ------------------------------------------------------------ lobby

export function secretsSummary(s) {
  return [
    '✍️ One secret each',
    s.guessSeconds ? `⏱ ${s.guessSeconds}s a secret` : '⏱ No timer',
    ...crownsFor(s),
    s.ties === 'share' ? '🤝 Ties share the crown' : '🦌 Ties: reindeer race',
  ];
}

export function SecretsRules() {
  const { view, act } = useGame();
  const s = view.settings;
  const set = (patch) => {
    sfx.tap();
    act({ type: 'settings', settings: patch });
  };
  if (!view.me.host || view.phase !== 'lobby') {
    return html`<div class="rules-summary">${secretsSummary(s).map((t) => html`<span class="pill">${t}</span>`)}</div>`;
  }
  const onOff = (on) => (on ? 'on' : 'off');
  return html`<div class="card">
    <div class="rule rule-col">
      <div class="rule-text"><strong>⏱ Time to guess</strong><span>${s.guessSeconds ? 'Then the next one, ready or not' : 'Next one once everyone’s guessed'}</span></div>
      <${Seg} label="Time to guess" value=${s.guessSeconds}
        options=${[[0, 'No timer'], [30, '30s'], [60, '60s'], [90, '90s']]}
        onChange=${(v) => set({ guessSeconds: v })} />
    </div>
    <div class="rule rule-col">
      <div class="rule-text"><strong>⭐ Best Secret</strong><span>${s.favorite ? 'Vote for a favorite before the big reveal' : 'Off: no vote'}</span></div>
      <${Seg} label="Best Secret vote" value=${onOff(s.favorite)}
        options=${[['on', '⭐ On'], ['off', 'Off']]}
        onChange=${(v) => set({ favorite: v === 'on' })} />
    </div>
    <div class="rule rule-col">
      <div class="rule-text"><strong>🥸 Best Poker Face</strong><span>${s.pokerFace ? 'Crowns whoever fooled the most people' : 'Off: no poker face crown'}</span></div>
      <${Seg} label="Best Poker Face" value=${onOff(s.pokerFace)}
        options=${[['on', '🥸 On'], ['off', 'Off']]}
        onChange=${(v) => set({ pokerFace: v === 'on' })} />
    </div>
    <div class="rule rule-col">
      <div class="rule-text"><strong>🦌 Ties</strong><span>${s.ties === 'share' ? 'Tied for a crown? They share it' : 'Tied for a crown? Race your reindeer for it'}</span></div>
      <${Seg} label="Ties" value=${s.ties}
        options=${[['race', '🦌 Reindeer race'], ['share', '🤝 Share it']]}
        onChange=${(v) => set({ ties: v })} />
    </div>
  </div>`;
}

export function SecretsLobby() {
  const { view, act, code, offset } = useGame();
  const host = view.players.find((p) => p.host);
  const sleeps = sleepsTillChristmas();
  const crowns = crownsFor(view.settings).length;
  const start = () => {
    sfx.jingle();
    act({ type: 'start' });
  };
  return html`<div>
    <div class="xmas-hero">
      <${XmasArt} />
      <h1 class="xmas-logo">Santa's <span>Secrets</span></h1>
      <p class="screen-sub">Write a secret. Guess who wrote each one.</p>
      ${sleeps ? html`<span class="pill pill-gold xmas-sleeps">${sleeps}</span>` : null}
    </div>

    ${view.songAt != null ? html`<${LobbySong} at=${view.songAt} offset=${offset} />` : null}

    <div class="card card-glow share-card section"><${ShareBody} code=${code} /></div>
    <${WhosHere} />

    <section class="section">
      <div class="xmas-steps">
        <div><span aria-hidden="true">✍️</span><strong>Write</strong><small>a secret</small></div>
        <div><span aria-hidden="true">🕵️</span><strong>Guess</strong><small>who wrote it</small></div>
        <div><span aria-hidden="true">👑</span><strong>Win</strong><small>${crowns} ${crowns === 1 ? 'crown' : 'crowns'}</small></div>
      </div>
    </section>

    <section class="section">
      <div class="section-head"><h2>House rules</h2>${view.me.host ? html`<span class="tag">tap to change</span>` : null}</div>
      <${SecretsRules} />
    </section>

    <div class="dock">
      ${view.me.host
        ? html`<div>
            <button class="btn btn-gold btn-block btn-xl" onClick=${start}>🎁 Start: write your secrets</button>
            <p class="dock-note">${view.players.length < 3 ? 'You need at least 3 people' : 'Late arrivals can still write one'}</p>
          </div>`
        : html`<div class="card center" style=${{ padding: '16px' }}>
            <strong class="dots">Waiting for ${host ? host.name : 'the host'} to start</strong>
          </div>`}
    </div>
  </div>`;
}

// ------------------------------------------------------------ writing

// Topics to browse, or a random one.
function Ideas({ onPick }) {
  const [topic, setTopic] = useState(IDEAS[0].id);
  const row = useRef(null);
  const group = IDEAS.find((g) => g.id === topic) || IDEAS[0];
  // Keep the chosen topic in view as the row scrolls sideways.
  useEffect(() => {
    const el = row.current;
    const chip = el?.querySelector('.chip.on');
    if (el && chip) el.scrollTo({ left: chip.offsetLeft - (el.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' });
  }, [topic]);
  const surprise = () => {
    const all = IDEAS.flatMap((g) => g.prompts.map((p) => [g.id, p]));
    const [id, p] = all[Math.floor(Math.random() * all.length)];
    setTopic(id);
    onPick(p);
  };
  return html`<section class="section ideas-box">
    <div class="section-head"><h2>💡 Need ideas?</h2><button class="chip soft surprise" onClick=${surprise}>🎲 Surprise me</button></div>
    <div class="idea-topics" ref=${row}>
      ${IDEAS.map((g) => html`<button class="chip ${g.id === topic ? 'on' : ''}" key=${g.id} aria-pressed=${g.id === topic} onClick=${() => (sfx.tap(), setTopic(g.id))}>${g.label}</button>`)}
    </div>
    <div class="idea-sparks" key=${topic}>
      ${group.prompts.map((p) => html`<button class="idea-spark" key=${p} onClick=${() => onPick(p)}><span>${p.replace(/:$/, '')}…</span><b aria-hidden="true">✍️</b></button>`)}
    </div>
  </section>`;
}

export function SecretsWrite() {
  const { view, act } = useGame();
  const sx = view.secrets;
  const [text, setText] = useState(sx.mine || '');
  const [editing, setEditing] = useState(!sx.mine);
  const [busy, setBusy] = useState(false);
  const [guide, setGuide] = useGuide('secrets-write', { delay: 400 });
  const box = useRef(null);
  const idea = useRef('');
  const here = view.players.filter((p) => p.online);
  const waiting = here.filter((p) => !p.voted);
  const host = view.players.find((p) => p.host);
  const open = editing || !sx.mine;

  const wrap = async () => {
    setBusy(true);
    const out = await act({ type: 'write', text });
    setBusy(false);
    if (!out) return;
    sfx.jingle();
    setEditing(false);
  };
  const start = () => {
    if (waiting.length && !confirm(`${listNames(waiting.map((p) => p.name))} ${waiting.length === 1 ? "hasn't" : "haven't"} written one yet. Start the guessing anyway?`)) return;
    sfx.whoosh();
    act({ type: 'guessing' });
  };
  // Start the letter with an idea (checking first if it would wipe out
  // something they wrote themselves).
  const takeIdea = (p) => {
    const mine = text.trim();
    if (mine && mine !== idea.current && !confirm('Swap what you wrote for this idea?')) return;
    sfx.tap();
    idea.current = p;
    setText(`${p} `);
    setTimeout(() => {
      const el = box.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 30);
  };

  return html`<div>
    <p class="eyebrow">🎄 Santa's Secrets</p>
    <h1 class="screen-title">Write your secret</h1>
    <p class="screen-sub">Something nobody here knows about you 🤫</p>
    <button class="chip soft howto-chip" onClick=${() => (sfx.tap(), setGuide(true))}>❓ How to play</button>

    ${open
      ? html`<div class="card section xmas-letter">
            <span class="letter-stamp" aria-hidden="true">🎅</span>
            <span class="letter-head">Dear Santa, here's my secret…</span>
            <textarea class="input secret-input" ref=${box} rows="5" maxlength=${sx.max} value=${text}
              placeholder="e.g. I once got stuck in a revolving door for 20 minutes…"
              aria-label="Your secret" onInput=${(e) => setText(e.target.value)} />
            <div class="row" style=${{ marginTop: '8px' }}>
              <span class="small muted">${sx.max - text.length} characters left</span>
              <div class="spacer" />
              ${sx.mine ? html`<button class="btn btn-quiet btn-sm" onClick=${() => (setText(sx.mine), setEditing(false))}>Cancel</button>` : null}
            </div>
            <button class="btn btn-hot btn-block btn-xl" style=${{ marginTop: '10px' }} disabled=${busy || text.trim().length < 10} onClick=${wrap}>
              🎁 ${sx.mine ? 'Re-wrap it' : 'Wrap it up'}
            </button>
          </div>
          <${Ideas} onPick=${takeIdea} />`
      : html`<div class="card section gift-card">
          <span class="gift-bow" aria-hidden="true">🎀</span>
          <strong>Your secret is wrapped!</strong>
          <p class="secret-quote">“${sx.mine}”</p>
          <p class="small muted">Only you can see this 🤫</p>
          <button class="btn btn-ghost btn-sm" onClick=${() => (setText(sx.mine), setEditing(true))}>✏️ Change it</button>
        </div>`}

    <div class="voters">
      <p class="small muted" style=${{ fontWeight: 800 }}>🎁 ${sx.count} of ${here.length} wrapped</p>
      <${Faces} people=${here} />
    </div>

    <div class="dock">
      ${view.me.host
        ? html`<div>
            <button class="btn btn-gold btn-block btn-xl" disabled=${sx.count < sx.min} onClick=${start}>🕵️ Start guessing</button>
            <p class="dock-note">${sx.count < sx.min
              ? `It takes ${sx.min} secrets (${sx.count} so far)`
              : waiting.length ? `Still writing: ${listNames(waiting.map((p) => p.name))}` : "Everyone's in! 🎄"}</p>
          </div>`
        : sx.mine && !editing
          ? html`<div class="card center" style=${{ padding: '14px' }}>
              <strong class="dots">${waiting.length ? `Waiting on ${listNames(waiting.map((p) => p.name).slice(0, 3))}` : `Waiting for ${host ? host.name : 'the host'}`}</strong>
            </div>`
          : null}
    </div>
    <${GuideSheet} part="secrets-write" open=${guide} onClose=${() => setGuide(false)} />
  </div>`;
}

// ------------------------------------------------------------ guessing

// One secret at a time, with no names. Once everyone has guessed (or time's
// up), the guesses lock and the next secret comes up. Who wrote what waits
// for the big reveal at the end.
export function SecretsGuess() {
  const { view, act, offset } = useGame();
  const sx = view.secrets;
  const [pending, setPending] = useState(null);
  const [guide, setGuide] = useGuide('secrets-guess', { delay: 300 });
  useEffect(() => setPending(null), [sx.index]);

  // A whoosh for each new secret, a pop when the guesses lock.
  const heard = useRef({});
  useEffect(() => {
    const key = `${sx.index}:${sx.stage}`;
    if (heard.current[key]) return;
    heard.current[key] = true;
    if (sx.stage === 'locked') sfx.pop();
    else sfx.whoosh();
  }, [sx.index, sx.stage]);

  const here = view.players.filter((p) => p.online);
  const waitingOn = here.filter((p) => !p.voted);
  const locked = sx.stage === 'locked';
  const last = sx.index + 1 === sx.total;
  const myGuess = pending || sx.myGuess;

  const pick = async (pid) => {
    if (locked) return;
    sfx.tap();
    setPending(pid);
    if (!(await act({ type: 'guess', index: sx.index, playerId: pid }))) setPending(null);
  };
  const lockIn = () => {
    sfx.tap();
    act({ type: 'lock', index: sx.index });
  };

  return html`<div>
    <div class="round-row">
      <span class="pill pill-hot">🎁 Secret ${sx.index + 1} of ${sx.total}</span>
      ${!locked && sx.endsAt ? html`<${Countdown} endsAt=${sx.endsAt} offset=${offset} />` : null}
    </div>
    <div class="progress"><i style=${{ width: `${Math.max(4, ((sx.index + (locked ? 1 : 0)) / sx.total) * 100)}%` }} /></div>

    <div key=${`guess${sx.index}`}>
      <h1 class="duel-title">Who <span class="hl">wrote it?</span></h1>
      <div class="secret-tag"><span class="tag-hole" aria-hidden="true" /><p class="secret-quote">“${sx.text}”</p></div>
      ${locked
        ? html`<div class="card center lock-note">
            <strong>🔒 Locked in!</strong>
            <span>${!last ? 'Next secret coming up…' : view.settings.favorite ? 'Next: vote for the best one ⭐' : 'Next: the big reveal 🎁'}</span>
          </div>`
        : sx.mine
          ? html`<div class="card center mine-note">
              <strong>🤫 This one's yours!</strong>
              <span>Straight face! Pick someone anyway.</span>
            </div>`
          : html`<p class="center small muted" style=${{ marginTop: '14px', fontWeight: 800 }}>Read it out loud, then tap who wrote it</p>`}
      <div class="suspects ${locked ? 'locked' : ''}">
        ${sx.candidates.map(
          (c) => html`<button class="suspect ${myGuess === c.id ? 'on' : ''}" key=${c.id} disabled=${locked} onClick=${() => pick(c.id)} aria-pressed=${myGuess === c.id}>
            <${Avatar} p=${c} size=${54} />
            <span class="suspect-name">${c.name}</span>
            ${myGuess === c.id ? html`<b class="suspect-check">✓</b>` : null}
          </button>`,
        )}
      </div>
      <div class="voters">
        <p class="small muted" style=${{ fontWeight: 800 }}>${sx.done} of ${here.length} guessed</p>
        <${Faces} people=${here} />
        ${view.me.host && !locked && sx.done > 0 && waitingOn.length
          ? html`<button class="btn btn-quiet btn-sm" style=${{ marginTop: '12px' }} onClick=${lockIn}>⏭ Lock it in now</button>`
          : null}
      </div>
    </div>
    <${GuideSheet} part="secrets-guess" open=${guide} onClose=${() => setGuide(false)} />
  </div>`;
}

// ------------------------------------------------------------ the best secret

// Still no names: vote for the story, not the storyteller.
export function SecretsVote() {
  const { view, act } = useGame();
  const sx = view.secrets;
  const [pending, setPending] = useState(null);
  const here = view.players.filter((p) => p.online);
  const waitingOn = here.filter((p) => !p.voted);
  const fav = pending ?? sx.myFavorite;
  useEffect(() => sfx.whoosh(), []);
  const vote = async (index) => {
    sfx.tap();
    setPending(index);
    if (!(await act({ type: 'favorite', index }))) setPending(null);
  };
  const close = () => {
    sfx.whoosh();
    act({ type: 'closeVote' });
  };
  return html`<div>
    <p class="eyebrow">🎄 Santa's Secrets</p>
    <h1 class="screen-title">Best secret? ⭐</h1>
    <p class="screen-sub">Tap your favorite. Then: the big reveal! 🎁</p>
    <div class="stack section">
      ${sx.secrets.map(
        (x) => html`<button class="vote-secret ${fav === x.index ? 'on' : ''} ${x.mine ? 'mine' : ''}" key=${x.index} disabled=${x.mine} onClick=${() => vote(x.index)}>
          <p class="secret-quote">“${x.text}”</p>
          ${x.mine ? html`<span class="vote-by">🤫 Yours</span>` : null}
          ${fav === x.index ? html`<b class="vote-star">⭐</b>` : null}
        </button>`,
      )}
    </div>
    <div class="voters">
      <p class="small muted" style=${{ fontWeight: 800 }}>${sx.done} of ${here.length} voted</p>
      <${Faces} people=${here} />
    </div>
    <div class="dock">
      ${view.me.host && sx.done > 0 && waitingOn.length
        ? html`<div class="card center" style=${{ padding: '14px' }}>
            <strong class="dots">Waiting on ${listNames(waitingOn.map((p) => p.name).slice(0, 3))}</strong>
            <div style=${{ marginTop: '8px' }}><button class="btn btn-quiet btn-sm" onClick=${close}>🎁 Close the vote now</button></div>
          </div>`
        : null}
    </div>
  </div>`;
}

// ------------------------------------------------------------ the big reveal

// How this one went for you.
function Verdict({ r, meId }) {
  if (r.author.id === meId) {
    const n = r.guesses.length;
    return html`<div class="qz-verdict good">🤫 Yours! ${n ? `You fooled ${n - r.right.length} of ${n}` : 'Nobody even guessed'}</div>`;
  }
  const mine = r.guesses.find((g) => g.by.id === meId);
  if (!mine) return html`<div class="qz-verdict bad">⏱ No guess this time</div>`;
  return mine.right
    ? html`<div class="qz-verdict good">✓ You got it! +1 🔍</div>`
    : html`<div class="qz-verdict bad">✗ Nope! You guessed ${mine.picked.name}</div>`;
}

// The host unwraps the secrets one at a time: first how everyone guessed,
// then who wrote it.
export function SecretsReveal() {
  const { view, act } = useGame();
  const sx = view.secrets;
  const meId = view.me.id;
  const [sheet, setSheet] = useState(false);
  const open = sx.stage === 'open';
  const r = sx.result;
  const last = sx.index + 1 === sx.total;
  const host = view.players.find((p) => p.host);
  const me = sx.scores.find((x) => x.id === meId);
  const guessed = sx.tally.find((x) => x.id === sx.myGuess);
  const most = Math.max(1, ...sx.tally.map((t) => t.n));
  const you = (p) => (p.id === meId ? 'You' : p.name);

  // A whoosh for each new secret, sleigh bells as it pops open.
  const heard = useRef({});
  useEffect(() => {
    const key = `${sx.index}:${sx.stage}`;
    if (heard.current[key]) return;
    heard.current[key] = true;
    if (open) sfx.jingle();
    else sfx.whoosh();
  }, [sx.index, sx.stage]);

  const unwrap = () => {
    sfx.drumroll();
    act({ type: 'unwrap', index: sx.index });
  };
  const next = () => {
    sfx.tap();
    act({ type: 'next', index: sx.index });
  };

  return html`<div>
    <div class="round-row">
      <span class="pill pill-gold">🎁 The big reveal · ${sx.index + 1} of ${sx.total}</span>
      <button class="pill qz-me" onClick=${() => (sfx.tap(), setSheet(true))} aria-label="Detective standings">🔍 ${me?.points || 0}</button>
    </div>
    <div class="progress"><i style=${{ width: `${Math.max(4, ((sx.index + (open ? 1 : 0)) / sx.total) * 100)}%` }} /></div>

    ${open
      ? html`<div key=${`open${sx.index}`}>
          <${Confetti} burst=${`reveal${sx.index}`} colors=${XMAS_COLORS} />
          <div class="reveal-who">
            <span class="banner-sub">It was…</span>
            <div class="unwrap">
              <span class="unwrap-gift" aria-hidden="true">🎁</span>
              <${Avatar} p=${r.author} size=${104} crown=${false} />
            </div>
            <h1 class="reveal-name">${r.author.id === meId ? 'You!' : `${r.author.name}!`}</h1>
            <p class="reveal-story">🎙️ ${r.author.id === meId ? 'Tell everyone the story!' : `${r.author.name}, tell us the story!`}</p>
          </div>
          <div class="secret-tag small"><p class="secret-quote">“${sx.text}”</p></div>
          <${Verdict} r=${r} meId=${meId} />
          <section class="section">
            <div class="section-head"><h2>🕵️ The guesses</h2><span class="tag">${r.right.length} of ${r.guesses.length} got it</span></div>
            <div class="card qz-answers">
              ${r.guesses.length
                ? r.guesses.map(
                    (g) => html`<div class="qz-answer-row ${g.right ? 'good' : 'bad'}" key=${g.by.id}>
                      <${Avatar} p=${g.by} size=${30} />
                      <span class="grow"><span class="w">${you(g.by)}</span><span class="qz-said">guessed ${g.picked.id === meId ? 'you' : g.picked.name}</span></span>
                      <span class="qz-mark">${g.right ? '+1' : '✗'}</span>
                    </div>`,
                  )
                : html`<p class="small muted center">Nobody guessed this one!</p>`}
              ${r.decoy
                ? html`<div class="qz-answer-row decoy">
                    <${Avatar} p=${r.author} size=${30} />
                    <span class="grow"><span class="w">${you(r.author)}</span><span class="qz-said">picked ${r.decoy.id === meId ? 'you' : r.decoy.name}, to throw everyone off</span></span>
                    <span class="qz-mark">🥸</span>
                  </div>`
                : null}
            </div>
          </section>
          <section class="section">
            <div class="section-head"><h2>🔍 Detectives</h2>${sx.scores.length > 5 ? html`<button class="chip soft" onClick=${() => setSheet(true)}>All ${sx.scores.length}</button>` : null}</div>
            <div class="card"><${Detectives} rows=${sx.scores} meId=${meId} limit=${5} /></div>
          </section>
        </div>`
      : html`<div key=${`wrapped${sx.index}`}>
          <h1 class="duel-title">Who <span class="hl">wrote it?</span></h1>
          <div class="secret-tag"><span class="tag-hole" aria-hidden="true" /><p class="secret-quote">“${sx.text}”</p></div>
          <p class="center small muted" style=${{ marginTop: '14px', fontWeight: 800 }}>
            ${sx.mine ? '🤫 Yours! Keep that poker face…' : guessed ? `You said ${guessed.id === meId ? 'you' : guessed.name} 🤔` : 'You didn’t guess this one'}
          </p>
          <section class="section">
            <div class="section-head"><h2>🤔 Everyone's guesses</h2></div>
            <div class="card guess-tally">
              ${sx.tally.length
                ? sx.tally.map(
                    (t) => html`<div class="tally-row" key=${t.id}>
                      <${Avatar} p=${t} size=${36} />
                      <span class="w">${you(t)}</span>
                      <span class="tally-bar"><i style=${{ width: `${(t.n / most) * 100}%` }} /></span>
                      <span class="tally-n">${t.n}</span>
                    </div>`,
                  )
                : html`<p class="small muted center">Nobody guessed this one!</p>`}
            </div>
          </section>
        </div>`}

    <div class="dock">
      ${view.me.host
        ? open
          ? html`<button class="btn ${last ? 'btn-gold' : 'btn-hot'} btn-block btn-xl" onClick=${next}>${last ? '🏆 See the winners' : '🎁 Next secret'}</button>`
          : html`<button class="btn btn-hot btn-block btn-xl" onClick=${unwrap}>🎁 Unwrap it!</button>`
        : html`<div class="card center" style=${{ padding: '14px' }}>
            <strong class="dots">${open ? `Waiting for ${host ? host.name : 'the host'}` : `Waiting for ${host ? host.name : 'the host'} to unwrap it`}</strong>
          </div>`}
    </div>

    <${Sheet} open=${sheet} onClose=${() => setSheet(false)} title="🔍 Detective standings">
      <${Detectives} rows=${sx.scores} meId=${meId} />
      <p class="small muted" style=${{ marginTop: '14px' }}>+1 for every right guess. Most points wins.</p>
    </${Sheet}>
  </div>`;
}

// ------------------------------------------------------------ ties

const CROWN = {
  detective: { title: '🔍 Top Detective', tied: (n) => `${n} right ${n === 1 ? 'guess' : 'guesses'} each` },
  best: { title: '⭐ Best Secret', tied: (n) => `${n} ${n === 1 ? 'vote' : 'votes'} each` },
  poker: { title: '🥸 Best Poker Face', tied: (n) => `fooled ${n} ${n === 1 ? 'person' : 'people'} each` },
};

// A tie for a crown: the tied players race their reindeer up to the North
// Pole, one tap at a time. First one there wins it.
export function SecretsTiebreak() {
  const { view, act, code, sess, offset } = useGame();
  const t = view.secrets;
  const now = useNow(offset, 100);
  const meId = view.me.id;
  const host = view.players.find((p) => p.host);
  const crown = CROWN[t.crown];
  const nameOf = (p) => (p.id === meId ? 'You' : p.name);

  // My taps count here straight away, and go to the server a few times a second.
  // (Starting from what the server has, for a phone that reloads mid-race.)
  const onServer = t.racers.find((r) => r.id === meId)?.taps || 0;
  const server = useRef(onServer);
  server.current = onServer;
  const taps = useRef(onServer);
  const sent = useRef({ n: 0, at: 0 });
  const [mine, setMine] = useState(onServer);
  const race = `${t.index}:${t.startsAt}`;
  useEffect(() => {
    taps.current = server.current;
    sent.current = { n: 0, at: 0 };
    setMine(server.current);
  }, [race]);
  const send = () => {
    const n = taps.current;
    if (n <= server.current || (n === sent.current.n && performance.now() - sent.current.at < 600)) return;
    sent.current = { n, at: performance.now() };
    sendAction(code, sess, { type: 'tap', index: t.index, count: n }).catch(() => {});
  };
  useEffect(() => {
    if (t.stage !== 'go' || !t.racing) return;
    const id = setInterval(send, 150);
    return () => clearInterval(id);
  }, [race, t.stage, t.racing]);

  const going = t.stage === 'go';
  const countdown = going && now < t.startsAt ? Math.ceil((t.startsAt - now) / 1000) : 0;
  const live = going && !countdown;
  const left = live ? Math.max(0, Math.ceil((t.endsAt - now) / 1000)) : 0;
  const shout = countdown || (live && now - t.startsAt < 900 ? 'GO!' : null);

  // 3, 2, 1, go! and a fanfare at the end.
  useEffect(() => {
    if (countdown) sfx.tick();
  }, [countdown]);
  useEffect(() => {
    if (live) sfx.jingle();
  }, [live]);
  useEffect(() => {
    if (t.stage === 'done') (t.how === 'shared' ? sfx.reveal : sfx.fanfare)();
  }, [t.stage, t.index]);

  const tap = (e) => {
    e.preventDefault();
    if (!live || taps.current >= t.goal) return;
    taps.current += 1;
    setMine(taps.current);
    sfx.tick();
    if (taps.current >= t.goal) send();
  };

  // The host's buttons wait a moment after each change, so a thumb still
  // tapping away at the race can't skip ahead (past the winner, or into the
  // next race) by accident.
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    setCalm(false);
    const id = setTimeout(() => setCalm(true), 1500);
    return () => clearTimeout(id);
  }, [t.index, t.stage]);

  const progress = (r) => (r.id === meId && going && t.racing ? Math.max(mine, r.taps) : r.taps);
  const done = t.stage === 'done';
  const winner = t.winner ? nameOf(t.winner) : '';
  const wins = t.winner?.id === meId ? 'win' : 'wins';
  const verdict = !done
    ? null
    : {
        finish: [`🏆 ${winner} ${wins}!`, 'First to the North Pole'],
        time: [`🏆 ${winner} ${wins}!`, '⏱ Time’s up: furthest along'],
        santa: [`🎅 Santa picked ${winner}!`, 'Nobody tapped in time'],
        shared: ['🤝 A shared crown!', `${listNames(t.racers.map(nameOf))} share it`],
      }[t.how];
  const small = t.racers.length > 4;

  return html`<div class="tiebreak">
    ${done ? html`<${Confetti} burst=${race} colors=${XMAS_COLORS} />` : null}
    <p class="eyebrow">🦌 Reindeer race${t.total > 1 ? ` · ${t.index + 1} of ${t.total}` : ''}</p>
    <div class="tie-head"><h1 class="screen-title">It’s a tie!</h1><span class="pill pill-gold">${crown.title}</span></div>
    <p class="screen-sub">${listNames(t.racers.map(nameOf))}: ${crown.tied(t.score)}. First reindeer to the North Pole wins!</p>

    <div class="card race" style=${{ '--n': t.racers.length }}>
      <div class="race-pole"><span>🎅 North Pole</span></div>
      <div class="race-lanes">
        ${t.racers.map((r) => {
          const n = progress(r);
          const won = done && (t.winner?.id === r.id || t.how === 'shared');
          return html`<div class="lane ${r.id === meId ? 'me' : ''} ${won ? 'won' : ''}" key=${r.id}>
            <div class="lane-track">
              <span class="lane-deer" style=${{ bottom: `calc(${Math.min(1, n / t.goal)} * (100% - 40px))` }}>🦌</span>
            </div>
            <div class="lane-who">
              <${Avatar} p=${r} size=${small ? 24 : 30} crown=${won} />
              <span class="lane-name">${nameOf(r)}${t.startsAt ? html`<small>${n}/${t.goal}</small>` : null}</span>
            </div>
          </div>`;
        })}
      </div>
      ${shout ? html`<div class="race-shout" key=${shout}>${shout}</div>` : null}
      ${verdict
        ? html`<div class="race-banner" key=${race}>
            <div class="qz-winners">
              ${(t.winner ? [t.winner] : t.racers).map((p) => html`<${Avatar} key=${p.id} p=${p} size=${t.winner ? 64 : 44} crown />`)}
            </div>
            <h2>${verdict[0]}</h2>
            <p>${verdict[1]}</p>
          </div>`
        : null}
    </div>

    ${t.secrets.length
      ? html`<section class="section">
          <div class="section-head"><h2>The tied secrets</h2></div>
          <div class="tie-secrets">
            ${t.secrets.map((x) => {
              const who = t.racers.find((r) => r.id === x.id);
              return html`<div class="tie-secret" key=${x.id}><${Avatar} p=${who} size=${26} /><span>“${x.text}”</span></div>`;
            })}
          </div>
        </section>`
      : null}

    <div class="dock">
      ${going && t.racing
        ? html`<button class="race-tap ${live ? 'on' : ''}" type="button" onPointerDown=${tap} onContextMenu=${(e) => e.preventDefault()} disabled=${!live}>
            ${live ? html`<span>🦌 TAP! TAP! TAP!</span><small>${Math.min(mine, t.goal)} / ${t.goal} · ⏱ ${left}s</small>` : html`<span>Get ready…</span>`}
          </button>`
        : going
          ? html`<div class="card center" style=${{ padding: '14px' }}><strong>📣 Cheer them on!${live ? ` · ⏱ ${left}s` : ''}</strong></div>`
          : view.me.host
            ? done
              ? html`<button class="btn btn-gold btn-block btn-xl" disabled=${!calm} onClick=${() => (sfx.pop(), act({ type: 'raceNext', index: t.index }))}>
                  ${t.index + 1 < t.total ? '🦌 Next race' : '🏆 See the winners'}
                </button>`
              : html`<div class="stack">
                  <button class="btn btn-hot btn-block btn-xl" disabled=${!calm} onClick=${() => (sfx.drumroll(), act({ type: 'raceGo', index: t.index }))}>🚦 Ready, set… GO!</button>
                  <button class="btn btn-quiet btn-block" disabled=${!calm} onClick=${() => (sfx.pop(), act({ type: 'share', index: t.index }))}>🤝 Share the crown instead</button>
                </div>`
            : html`<div class="card center" style=${{ padding: '14px' }}>
                <strong class="dots">${done ? `Waiting for ${host ? host.name : 'the host'}` : t.racing ? `Thumbs ready! ${host ? host.name : 'The host'} starts the race` : `Waiting for ${host ? host.name : 'the host'} to start the race`}</strong>
              </div>`}
    </div>
  </div>`;
}

// ------------------------------------------------------------ the winners

export function secretsSnapshot(view) {
  return {
    id: `${view.code}-${view.final.at}`,
    game: 'secrets',
    code: view.code,
    at: view.final.at,
    meId: view.me.id,
    players: view.players.length,
    settings: view.settings,
    secrets: view.secrets,
  };
}

// One crown: the winners (ties share it), their names and what they did.
function Award({ title, className = '', people, nameOf, meta, children }) {
  return html`<div class="card award ${className}">
    <span class="award-title">${title}</span>
    ${people?.length
      ? html`<div class="qz-winners">${people.map((p) => html`<${Avatar} key=${p.id} p=${p} size=${people.length > 1 ? 76 : 96} crown />`)}</div>
          <h2 class="award-name">${listNames(people.map(nameOf))}</h2>`
      : null}
    ${meta ? html`<p class="muted award-meta">${meta}</p>` : null}
    ${children}
  </div>`;
}

export function SecretsRecap({ data, live }) {
  const f = data.secrets;
  const top = f.detectives[0];
  const raced = f.raced || {};
  const sleuths = top && top.points > 0
    ? f.detectives.filter((d) => (raced.detective ? d.id === raced.detective : d.points === top.points))
    : [];
  const race = (crown) => (raced[crown] ? ' · 🦌 won the reindeer race' : '');
  const nameOf = (p) => (p.id === data.meId ? 'You' : p.name);
  const poker = f.pokerFace || [];
  const fooled = poker[0]?.fooled || 0;
  return html`<div>
    ${live ? html`<${Confetti} burst=${data.at} colors=${XMAS_COLORS} />` : null}
    <div class="final-hero">
      <div class="rays-wrap" aria-hidden="true"><div class="rays" /></div>
      <${XmasArt} small />
      <p class="eyebrow">🎄 Santa's Secrets</p>
      <h1 class="screen-title">And the winners are…</h1>
    </div>

    <div class="stack section awards">
      <${Award} title="🔍 Top Detective" className="detective" people=${sleuths} nameOf=${nameOf}
        meta=${sleuths.length
          ? `${top.points} right ${top.points === 1 ? 'guess' : 'guesses'}${sleuths.length > 1 ? ' each' : ` out of ${sleuths[0].tried}`}${race('detective')}`
          : 'Nobody cracked a single secret! 🥸'} />
      ${f.best.length
        ? html`<${Award} title="⭐ Best Secret" className="best">
            ${f.best.map(
              (b) => html`<div class="award-secret" key=${b.id}>
                <p class="secret-quote">“${b.text}”</p>
                <p class="award-by"><${Avatar} p=${b.author} size=${34} crown /><strong>${nameOf(b.author)}</strong><span class="muted">· ${b.votes} ${b.votes === 1 ? 'vote' : 'votes'}${race('best')}</span></p>
              </div>`,
            )}
          </${Award}>`
        : null}
      ${poker.length
        ? html`<${Award} title="🥸 Best Poker Face" className="poker" people=${poker.map((x) => x.author)} nameOf=${nameOf}
            meta=${poker.length > 1
              ? `Fooled ${fooled} ${fooled === 1 ? 'person' : 'people'} each`
              : `Fooled ${fooled} of ${poker[0].guessed} ${poker[0].guessed === 1 ? 'person' : 'people'}${race('poker')}`} />`
        : null}
    </div>

    <${Podium} pickers=${f.detectives.map((d) => ({ ...d, champ: sleuths.includes(d) }))} meId=${data.meId}
      title="🔍 Detective standings" tag="a point per right guess" icon="🔍" />

    <section class="section">
      <div class="section-head"><h2>📜 All the secrets</h2><span class="tag">${f.recap.length}</span></div>
      <div class="stack">
        ${f.recap.map(
          (x) => html`<div class="card recap-secret" key=${x.id}>
            <p class="secret-quote">“${x.text}”</p>
            <p class="recap-by">
              <${Avatar} p=${x.author} size=${26} />
              <strong>${nameOf(x.author)}</strong>
              <span class="spacer" />
              <span class="muted small">🔍 ${x.right} of ${x.guessed}${data.settings.favorite ? ` · ⭐ ${x.votes}` : ''}</span>
            </p>
          </div>`,
        )}
      </div>
    </section>
  </div>`;
}

export function SecretsFinal() {
  const { view, act } = useGame();
  const data = useMemo(() => secretsSnapshot(view), [view.final.at]);
  // Keep a copy on this phone for "Past parties".
  useEffect(() => saveParty(data), [data.id]);
  useEffect(() => sfx.jingle(), []);
  return html`<div>
    <${SecretsRecap} data=${data} live />
    <div class="dock">
      ${view.me.host
        ? html`<div class="row">
            <button class="btn btn-ghost" style=${{ flex: 1 }} onClick=${() => (sfx.pop(), act({ type: 'again' }))}>⚙️ New game</button>
            <button class="btn btn-hot" style=${{ flex: 1.4 }} onClick=${() => (sfx.jingle(), act({ type: 'start' }))}>🎁 Play again</button>
          </div>`
        : html`<div class="card center" style=${{ padding: '14px' }}><strong>🎄 Merry Christmas!</strong></div>`}
    </div>
  </div>`;
}
