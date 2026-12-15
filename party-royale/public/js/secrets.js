// Santa's Secrets, the Christmas game: everyone writes a secret nobody knows,
// then guesses who wrote each one, and at the end votes for the best secret.
import { html, useState, useEffect, useMemo, useRef } from './lib.js';
import { Avatar, Confetti, Countdown, Seg, Sheet, XMAS_COLORS, places, useGame } from './ui.js';
import { ShareBody, WhosHere } from './lobby.js';
import { Podium } from './final.js';
import { saveParty } from './past.js';
import { GuideSheet, useGuide } from './howto.js';
import { sfx } from './sfx.js';

const listNames = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} & ${names.at(-1)}` : names[0] || '');

// A nudge for anyone stuck on what to write.
const PROMPTS = [
  'The weirdest job I ever had was',
  'A famous person I once met is',
  'My most useless talent is',
  'As a kid, I once got away with',
  'Something I believed way too long as a kid:',
  'The most embarrassing thing that happened to me at Christmas:',
  'The strangest place I ever fell asleep was',
  'A food everyone loves that I secretly can’t stand:',
  'The worst present I ever gave (or got) was',
  'I have a totally irrational fear of',
  'The closest I came to being famous was',
  'Something I’ve never told anyone in this room:',
];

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
    s.guessSeconds ? `⏱ ${s.guessSeconds}s to guess each one` : '⏱ No time limit to guess',
    '🔍 A point for every right guess',
    s.favorite ? '⭐ Vote for the best secret at the end' : null,
  ].filter(Boolean);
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
  return html`<div class="card">
    <div class="rule rule-col">
      <div class="rule-text"><strong>Time to guess each secret</strong><span>${s.guessSeconds ? 'Then the writer is revealed, ready or not' : 'No rush: it’s revealed once everyone has guessed (or when you say so)'}</span></div>
      <${Seg} label="Time to guess" value=${s.guessSeconds}
        options=${[[0, 'No timer'], [30, '30s'], [60, '60s'], [90, '90s']]}
        onChange=${(v) => set({ guessSeconds: v })} />
    </div>
    <div class="rule rule-col">
      <div class="rule-text"><strong>Best secret vote</strong><span>${s.favorite ? 'At the end, everyone votes for their favorite secret ⭐' : 'Off: just the Top Detective'}</span></div>
      <${Seg} label="Best secret vote" value=${s.favorite ? 'on' : 'off'}
        options=${[['on', '⭐ On'], ['off', 'Off']]}
        onChange=${(v) => set({ favorite: v === 'on' })} />
    </div>
  </div>`;
}

export function SecretsLobby() {
  const { view, act, code } = useGame();
  const host = view.players.find((p) => p.host);
  const start = () => {
    sfx.jingle();
    act({ type: 'start' });
  };
  return html`<div>
    <p class="eyebrow">🎄 Santa's Secrets</p>
    <h1 class="screen-title">Get the crew in here</h1>
    <p class="screen-sub">Everyone writes one secret nobody knows about them. Then we guess who wrote each one!</p>

    <div class="card card-glow share-card section"><${ShareBody} code=${code} /></div>
    <${WhosHere} />

    <section class="section">
      <div class="section-head"><h2>How it works</h2></div>
      <div class="card">
        <div class="how">
          <div class="how-step"><span class="how-num">✍️</span><div><strong>Write a secret</strong><span>Something nobody here knows about you: silly, funny or totally out there. Nobody sees who wrote what.</span></div></div>
          <div class="how-step"><span class="how-num">🕵️</span><div><strong>Guess who wrote it</strong><span>The secrets come out one at a time. A point for every right guess.</span></div></div>
          <div class="how-step"><span class="how-num">🏆</span><div><strong>Two champions</strong><span>🔍 Top Detective for the most right guesses${view.settings.favorite ? ', and ⭐ Best Secret by vote' : ''}.</span></div></div>
        </div>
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
            <p class="dock-note">${view.players.length < 3 ? 'You’ll need at least 3 people. Late arrivals can still join.' : 'People who join later can still write one.'}</p>
          </div>`
        : html`<div class="card center" style=${{ padding: '16px' }}>
            <strong class="dots">Waiting for ${host ? host.name : 'the host'} to start</strong>
          </div>`}
    </div>
  </div>`;
}

// ------------------------------------------------------------ writing

export function SecretsWrite() {
  const { view, act } = useGame();
  const sx = view.secrets;
  const [text, setText] = useState(sx.mine || '');
  const [editing, setEditing] = useState(!sx.mine);
  const [busy, setBusy] = useState(false);
  const [guide, setGuide] = useGuide('secrets-write', { delay: 400 });
  const box = useRef(null);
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
  const usePrompt = (p) => {
    sfx.tap();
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
    <p class="screen-sub">One thing nobody here knows about you: silly, funny, or totally out there. Nobody will find out it's yours 🤫</p>
    <button class="chip soft howto-chip" onClick=${() => (sfx.tap(), setGuide(true))}>❓ How to play</button>

    ${open
      ? html`<div class="card section xmas-letter">
            <span class="letter-head">📜 Dear Santa, here's my secret…</span>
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
          <section class="section">
            <div class="section-head"><h2>Need ideas?</h2><span class="tag">tap one to start</span></div>
            <div class="wrap-chips">${PROMPTS.map((p) => html`<button class="chip" key=${p} onClick=${() => usePrompt(p)}>${p}…</button>`)}</div>
          </section>`
      : html`<div class="card section gift-card">
          <span class="gift-bow" aria-hidden="true">🎁</span>
          <strong>Your secret is wrapped!</strong>
          <p class="secret-quote">“${sx.mine}”</p>
          <p class="small muted">Only you can see this. Shh! 🤫</p>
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
              ? `It takes at least ${sx.min} secrets (${sx.count} so far)`
              : waiting.length ? `Still writing: ${listNames(waiting.map((p) => p.name))}` : "Everyone's in! 🎄"}</p>
          </div>`
        : sx.mine && !editing
          ? html`<div class="card center" style=${{ padding: '14px' }}>
              <strong class="dots">${waiting.length ? `Waiting on ${listNames(waiting.map((p) => p.name).slice(0, 3))}` : `Waiting for ${host ? host.name : 'the host'} to start the guessing`}</strong>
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

  // A drumroll for each new secret, sleigh bells for the reveal.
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
                <span>Keep a straight face, and pick someone anyway so nobody can tell. Your pick won't count.</span>
              </div>`
            : html`<p class="center small muted" style=${{ marginTop: '14px', fontWeight: 800 }}>Read it out loud, then tap who you think wrote it. You can change your mind until it's revealed.</p>`}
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
          <div class="reveal-who">
            <span class="banner-sub">It was…</span>
            <${Avatar} p=${r.author} size=${104} crown=${false} />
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
      <p class="small muted" style=${{ marginTop: '14px' }}>A point for every right guess of who wrote a secret. The most points is the Top Detective.</p>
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
    <h1 class="screen-title">Vote for the best secret ⭐</h1>
    <p class="screen-sub">Which was the story of the night? Tap your favorite (not your own!). You can change your vote until everyone's in.</p>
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

export function SecretsRecap({ data, live }) {
  const f = data.secrets;
  const top = f.detectives[0];
  const sleuths = top && top.points > 0 ? f.detectives.filter((d) => d.points === top.points) : [];
  const nameOf = (p) => (p.id === data.meId ? 'You' : p.name);
  const faces = (list, size) => html`<div class="qz-winners">${list.map((p) => html`<${Avatar} key=${p.id} p=${p} size=${size} crown />`)}</div>`;
  return html`<div>
    ${live ? html`<${Confetti} burst=${data.at} colors=${XMAS_COLORS} />` : null}
    <div class="final-hero">
      <div class="rays-wrap" aria-hidden="true"><div class="rays" /></div>
      <p class="eyebrow">🎄 Santa's Secrets · And the winners are…</p>
    </div>

    <div class="stack section awards">
      <div class="card award">
        <span class="award-title">🔍 Top Detective</span>
        ${sleuths.length
          ? html`${faces(sleuths, sleuths.length > 1 ? 76 : 96)}
              <h2 class="award-name">${listNames(sleuths.map(nameOf))}</h2>
              <p class="muted award-meta">${top.points} right ${top.points === 1 ? 'guess' : 'guesses'}${sleuths.length > 1 ? ' each' : ` out of ${top.tried}`}</p>`
          : html`<p class="award-meta">Nobody cracked a single secret! 🥸</p>`}
      </div>
      ${f.best.length
        ? html`<div class="card award best">
            <span class="award-title">⭐ Best Secret</span>
            ${f.best.map(
              (b) => html`<div class="award-secret" key=${b.id}>
                <p class="secret-quote">“${b.text}”</p>
                <p class="award-by"><${Avatar} p=${b.author} size=${34} crown /><strong>${nameOf(b.author)}</strong><span class="muted">· ${b.votes} ${b.votes === 1 ? 'vote' : 'votes'}</span></p>
              </div>`,
            )}
          </div>`
        : null}
      ${f.pokerFace.length
        ? html`<div class="card award small-award">
            <span class="award-title">🥸 Best Poker Face</span>
            <p class="award-meta"><strong>${listNames(f.pokerFace.map((x) => nameOf(x.author)))}</strong> fooled ${f.pokerFace[0].fooled} ${f.pokerFace[0].fooled === 1 ? 'person' : 'people'}${f.pokerFace.length > 1 ? ' each' : ''}</p>
          </div>`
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
