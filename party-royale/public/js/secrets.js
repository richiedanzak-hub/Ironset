// Santa's Secrets, the Christmas game: everyone writes a secret nobody knows,
// then guesses who wrote each one. Crowns at the end for the Top Detective,
// the Best Secret (by vote) and the Best Poker Face (fooled the most people).
import { html, useState, useEffect, useMemo, useRef } from './lib.js';
import { Avatar, Confetti, Countdown, Seg, Sheet, XMAS_COLORS, places, useGame } from './ui.js';
import { ShareBody, WhosHere } from './lobby.js';
import { Podium } from './final.js';
import { saveParty } from './past.js';
import { GuideSheet, useGuide } from './howto.js';
import { sfx } from './sfx.js';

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
      <div class="rule-text"><strong>⏱ Time to guess</strong><span>${s.guessSeconds ? 'Then it’s revealed, ready or not' : 'Revealed once everyone’s guessed'}</span></div>
      <${Seg} label="Time to guess" value=${s.guessSeconds}
        options=${[[0, 'No timer'], [30, '30s'], [60, '60s'], [90, '90s']]}
        onChange=${(v) => set({ guessSeconds: v })} />
    </div>
    <div class="rule rule-col">
      <div class="rule-text"><strong>⭐ Best Secret</strong><span>${s.favorite ? 'Everyone votes for a favorite at the end' : 'Off: no vote at the end'}</span></div>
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
  </div>`;
}

export function SecretsLobby() {
  const { view, act, code } = useGame();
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

function Verdict({ sx, meId, players }) {
  const r = sx.result;
  const guessed = Object.keys(r.guesses).length;
  if (r.author.id === meId) {
    const fooled = guessed - r.right.length;
    return html`<div class="qz-verdict good">🤫 Yours! You fooled ${fooled} of ${guessed}</div>`;
  }
  if (r.right.includes(meId)) return html`<div class="qz-verdict good">✓ You got it! +1 🔍</div>`;
  const mine = r.guesses[meId];
  const who = players.find((p) => p.id === mine) || (mine && sx.candidates.find((c) => c.id === mine));
  return html`<div class="qz-verdict bad">${mine ? `✗ Nope! You guessed ${who?.name || 'someone else'}` : '⏱ No guess this time'}</div>`;
}

export function SecretsGuess() {
  const { view, act, offset } = useGame();
  const sx = view.secrets;
  const meId = view.me.id;
  const [pending, setPending] = useState(null);
  const [sheet, setSheet] = useState(false);
  const [guide, setGuide] = useGuide('secrets-guess', { delay: 300 });
  useEffect(() => setPending(null), [sx.index, sx.stage]);

  // A whoosh for each new secret, sleigh bells for the reveal.
  const heard = useRef({});
  useEffect(() => {
    const key = `${sx.index}:${sx.stage}`;
    if (heard.current[key]) return;
    heard.current[key] = true;
    if (sx.stage === 'reveal') sfx.jingle();
    else sfx.whoosh();
  }, [sx.index, sx.stage]);

  const here = view.players.filter((p) => p.online);
  const waitingOn = here.filter((p) => !p.voted);
  const host = view.players.find((p) => p.host);
  const myGuess = pending || sx.myGuess;
  const me = sx.scores.find((r) => r.id === meId);
  const r = sx.result;
  const last = sx.index + 1 === sx.total;
  const nextLabel = !last ? '🎁 Next secret' : view.settings.favorite ? '⭐ Vote for the best secret' : '🏆 See the winners';
  const everyone = [...view.players, ...sx.candidates];
  const nameOf = (pid) => (pid === meId ? 'You' : everyone.find((p) => p.id === pid)?.name || '?');

  const pick = async (pid) => {
    sfx.tap();
    setPending(pid);
    if (!(await act({ type: 'guess', index: sx.index, playerId: pid }))) setPending(null);
  };
  const reveal = () => {
    sfx.drumroll();
    act({ type: 'reveal', index: sx.index });
  };
  const next = () => {
    sfx.tap();
    act({ type: 'next', index: sx.index });
  };

  return html`<div>
    <div class="round-row">
      <span class="pill pill-hot">🎁 Secret ${sx.index + 1} of ${sx.total}</span>
      ${sx.stage === 'guess' && sx.endsAt ? html`<${Countdown} endsAt=${sx.endsAt} offset=${offset} />` : null}
      <button class="pill qz-me" onClick=${() => (sfx.tap(), setSheet(true))} aria-label="Detective standings">🔍 ${me?.points || 0}</button>
    </div>
    <div class="progress"><i style=${{ width: `${Math.max(4, ((sx.index + (r ? 1 : 0)) / sx.total) * 100)}%` }} /></div>

    ${sx.stage === 'guess'
      ? html`<div key=${`guess${sx.index}`}>
          <h1 class="duel-title">Who <span class="hl">wrote it?</span></h1>
          <div class="secret-tag"><span class="tag-hole" aria-hidden="true" /><p class="secret-quote">“${sx.text}”</p></div>
          ${sx.mine
            ? html`<div class="card center mine-note">
                <strong>🤫 This one's yours!</strong>
                <span>Straight face! Pick someone anyway.</span>
              </div>`
            : html`<p class="center small muted" style=${{ marginTop: '14px', fontWeight: 800 }}>Read it out loud, then tap who wrote it</p>`}
          <div class="suspects">
            ${sx.candidates.map(
              (c) => html`<button class="suspect ${myGuess === c.id ? 'on' : ''}" key=${c.id} onClick=${() => pick(c.id)} aria-pressed=${myGuess === c.id}>
                <${Avatar} p=${c} size=${54} />
                <span class="suspect-name">${c.name}</span>
                ${myGuess === c.id ? html`<b class="suspect-check">✓</b>` : null}
              </button>`,
            )}
          </div>
          <div class="voters">
            <p class="small muted" style=${{ fontWeight: 800 }}>${sx.done} of ${here.length} guessed</p>
            <${Faces} people=${here} />
            ${view.me.host && sx.done > 0 && waitingOn.length
              ? html`<button class="btn btn-quiet btn-sm" style=${{ marginTop: '12px' }} onClick=${reveal}>🔔 Reveal it now</button>`
              : null}
          </div>
        </div>`
      : html`<div key=${`reveal${sx.index}`}>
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
          <${Verdict} sx=${sx} meId=${meId} players=${view.players} />
          <section class="section">
            <div class="section-head"><h2>🕵️ The guesses</h2><span class="tag">${r.right.length} of ${Object.keys(r.guesses).length} got it</span></div>
            <div class="card qz-answers">
              ${Object.entries(r.guesses).length
                ? Object.entries(r.guesses)
                    .sort((x, y) => Number(y[1] === r.author.id) - Number(x[1] === r.author.id))
                    .map(
                      ([pid, picked]) => html`<div class="qz-answer-row ${picked === r.author.id ? 'good' : 'bad'}" key=${pid}>
                        <${Avatar} p=${everyone.find((p) => p.id === pid)} size=${30} />
                        <span class="grow"><span class="w">${nameOf(pid)}</span><span class="qz-said">guessed ${nameOf(picked)}</span></span>
                        <span class="qz-mark">${picked === r.author.id ? '+1' : '✗'}</span>
                      </div>`,
                    )
                : html`<p class="small muted center">Nobody guessed this one!</p>`}
            </div>
          </section>
          <section class="section">
            <div class="section-head"><h2>🔍 Detectives</h2>${sx.scores.length > 5 ? html`<button class="chip soft" onClick=${() => setSheet(true)}>All ${sx.scores.length}</button>` : null}</div>
            <div class="card"><${Detectives} rows=${sx.scores} meId=${meId} limit=${5} /></div>
          </section>
        </div>`}

    <div class="dock">
      ${sx.stage === 'reveal'
        ? view.me.host
          ? html`<button class="btn ${last ? 'btn-gold' : 'btn-hot'} btn-block btn-xl" onClick=${next}>${nextLabel}</button>`
          : html`<div class="card center" style=${{ padding: '14px' }}><strong class="dots">Waiting for ${host ? host.name : 'the host'}</strong></div>`
        : null}
    </div>

    <${Sheet} open=${sheet} onClose=${() => setSheet(false)} title="🔍 Detective standings">
      <${Detectives} rows=${sx.scores} meId=${meId} />
      <p class="small muted" style=${{ marginTop: '14px' }}>+1 for every right guess. Most points wins.</p>
    </${Sheet}>
    <${GuideSheet} part="secrets-guess" open=${guide} onClose=${() => setGuide(false)} />
  </div>`;
}

// ------------------------------------------------------------ the best secret

export function SecretsVote() {
  const { view, act } = useGame();
  const sx = view.secrets;
  const [pending, setPending] = useState(null);
  const here = view.players.filter((p) => p.online);
  const waitingOn = here.filter((p) => !p.voted);
  const fav = pending || sx.myFavorite;
  const vote = async (id) => {
    sfx.tap();
    setPending(id);
    if (!(await act({ type: 'favorite', author: id }))) setPending(null);
  };
  const close = () => {
    sfx.whoosh();
    act({ type: 'finish' });
  };
  return html`<div>
    <p class="eyebrow">🎄 Santa's Secrets</p>
    <h1 class="screen-title">Best secret? ⭐</h1>
    <p class="screen-sub">Tap your favorite (not your own)</p>
    <div class="stack section">
      ${sx.secrets.map(
        (x) => html`<button class="vote-secret ${fav === x.id ? 'on' : ''} ${x.mine ? 'mine' : ''}" key=${x.id} disabled=${x.mine} onClick=${() => vote(x.id)}>
          <p class="secret-quote">“${x.text}”</p>
          <span class="vote-by"><${Avatar} p=${x.author} size=${24} />${x.mine ? 'Yours' : x.author.name}</span>
          ${fav === x.id ? html`<b class="vote-star">⭐</b>` : null}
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
            <div style=${{ marginTop: '8px' }}><button class="btn btn-quiet btn-sm" onClick=${close}>🏆 Close the vote now</button></div>
          </div>`
        : null}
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
  const sleuths = top && top.points > 0 ? f.detectives.filter((d) => d.points === top.points) : [];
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
          ? `${top.points} right ${top.points === 1 ? 'guess' : 'guesses'}${sleuths.length > 1 ? ' each' : ` out of ${top.tried}`}`
          : 'Nobody cracked a single secret! 🥸'} />
      ${f.best.length
        ? html`<${Award} title="⭐ Best Secret" className="best">
            ${f.best.map(
              (b) => html`<div class="award-secret" key=${b.id}>
                <p class="secret-quote">“${b.text}”</p>
                <p class="award-by"><${Avatar} p=${b.author} size=${34} crown /><strong>${nameOf(b.author)}</strong><span class="muted">· ${b.votes} ${b.votes === 1 ? 'vote' : 'votes'}</span></p>
              </div>`,
            )}
          </${Award}>`
        : null}
      ${poker.length
        ? html`<${Award} title="🥸 Best Poker Face" className="poker" people=${poker.map((x) => x.author)} nameOf=${nameOf}
            meta=${poker.length > 1
              ? `Fooled ${fooled} ${fooled === 1 ? 'person' : 'people'} each`
              : `Fooled ${fooled} of ${poker[0].guessed} ${poker[0].guessed === 1 ? 'person' : 'people'}`} />`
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
