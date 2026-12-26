// Screens outside a party: home, joining from a link, and "party's over".
import { html, useState, useEffect } from './lib.js';
import { request, session, profile } from './api.js';
import { Avatar, ProfileForm, Sheet, Loading, toast, randomAvatar, themeEmoji, themeTitle, useXmas } from './ui.js';
import { pastParties } from './past.js';
import { sfx } from './sfx.js';

const savedProfile = () => {
  const p = profile.get();
  return { name: p.name || '', avatar: p.avatar || randomAvatar() };
};

function Wordmark() {
  return html`<div class="home-hero">
    <div class="logo-art" aria-hidden="true">
      <span class="ticket t1">🎬</span>
      <span class="ticket t2">🍿</span>
      <span class="ticket t3">🎵</span>
      <span class="hat">🎩</span>
    </div>
    <h1 class="wordmark">Party<span>Royale</span></h1>
    <p class="tagline">Battle your movies and songs head‑to‑head, race to name that song, or guess who wrote each Christmas secret. Everyone plays on their own phone.</p>
  </div>`;
}

// Parties this phone is still in, with a button straight back in (no code
// needed), for when the browser was closed or the phone restarted.
const PARTY_NAMES = { secrets: ['🎄', "Santa's Secrets"], quiz: ['🎤', 'Who sings it?'], movie: ['🎬', 'Movie night'], battle: ['🎧', 'Music battle'] };
function BackToParty({ go }) {
  const [live, setLive] = useState([]);
  useEffect(() => {
    let stop = false;
    const saved = session.all().slice(0, 4);
    Promise.all(saved.map((s) => request(`/api/rooms/${s.code}/me?p=${encodeURIComponent(s.playerId)}&s=${encodeURIComponent(s.secret)}`).catch((err) => {
      // Over, or not in it any more: forget it.
      if (err.status === 404 || err.status === 403) session.clear(s.code);
      return null;
    }))).then((list) => !stop && setLive(list.filter((p) => p?.ok)));
    return () => (stop = true);
  }, []);
  if (!live.length) return null;
  return html`<div class="stack back-list">
    ${live.map((p) => {
      const [emoji, title] = PARTY_NAMES[p.game === 'battle' && p.kind === 'movie' ? 'movie' : p.game] || PARTY_NAMES.battle;
      return html`<button class="card card-glow back-card" key=${p.code} onClick=${() => (sfx.pop(), go(`/j/${p.code}`))}>
        <span class="back-emoji" aria-hidden="true">${emoji}</span>
        <span class="grow">
          <span class="eyebrow">You're still in a party</span>
          <strong>${title} · ${p.code}</strong>
          <span>${p.host ? '👑 You’re the host · ' : ''}${p.players} ${p.players === 1 ? 'person' : 'people'}</span>
        </span>
        <span class="back-go">Back in →</span>
      </button>`;
    })}
  </div>`;
}

const MODES = {
  movie: { title: 'Host a movie night', button: '🎬 Movie night', sub: 'Pick what to watch together' },
  song: { title: 'Host a music battle', button: '🎧 Music battle', sub: 'Songs, albums or artists' },
  quiz: { title: 'Host a music quiz', button: '🎤 Who sings it?', sub: 'A song plays: be the first to name it. Bet it all at the end', game: 'quiz' },
  secrets: { title: "Host Santa's Secrets", button: "🎄 Santa's Secrets", sub: 'Everyone shares a secret nobody knows. Guess who wrote each one! 🎁', game: 'secrets' },
};

export function Home({ go }) {
  const [mode, setMode] = useState(null); // 'host' | 'join'
  const [kind, setKind] = useState('movie'); // what the hosted party starts as
  const [form, setForm] = useState(savedProfile);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const past = pastParties().length;

  const host = async () => {
    if (!form.name.trim()) return toast('Pop your name in first 👆', 'error');
    setBusy(true);
    try {
      const s = await request('/api/rooms', { ...form, kind: MODES[kind].game ? 'song' : kind, game: MODES[kind].game || 'battle' });
      profile.set(form);
      session.set(s.code, s);
      sfx.pop();
      go(`/j/${s.code}`);
    } catch (err) {
      toast(err.message, 'error');
      setBusy(false);
    }
  };

  const join = () => {
    const c = code.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(c)) return toast('Party codes are 4 letters', 'error');
    sfx.tap();
    go(`/j/${c}`);
  };

  return html`<main class="app no-dock">
    <${Wordmark} />
    <${BackToParty} go=${go} />
    <div class="stack" style=${{ marginTop: '26px' }}>
      <p class="share-label center">Host a party</p>
      <div class="mode-pick">
        ${Object.entries(MODES).map(
          ([k, m]) => html`<button class="mode-card ${k}" key=${k} onClick=${() => (sfx.tap(), setKind(k), setMode('host'))}>
            <strong>${m.button}</strong><span>${m.sub}</span>
          </button>`,
        )}
      </div>
      <button class="btn btn-ghost btn-xl btn-block" onClick=${() => (sfx.tap(), setMode('join'))}>🎟️ I have a party code</button>
      ${past
        ? html`<button class="btn btn-quiet btn-block" onClick=${() => (sfx.tap(), go('/past'))}>📜 Past parties (${past})</button>`
        : null}
    </div>

    <section class="section card">
      <div class="section-head"><h2>How it works</h2></div>
      <div class="how">
        <div class="how-step"><span class="how-num">🎩</span><div><strong>Fill the hat</strong><span>Everyone secretly adds movies or music.</span></div></div>
        <div class="how-step"><span class="how-num">⚔️</span><div><strong>Head-to-head</strong><span>Everyone votes. Winners move on.</span></div></div>
        <div class="how-step"><span class="how-num">👑</span><div><strong>Crown the champ</strong><span>The last one standing wins.</span></div></div>
        <div class="how-step"><span class="how-num">🎤</span><div><strong>Or play Who sings it?</strong><span>A song plays. Race to name it.</span></div></div>
        <div class="how-step"><span class="how-num">🎄</span><div><strong>Or, at Christmas, Santa's Secrets</strong><span>Guess who wrote each secret.</span></div></div>
      </div>
    </section>

    <${Sheet} open=${mode === 'host'} onClose=${() => setMode(null)} title=${MODES[kind].title}>
      <${ProfileForm} value=${form} onChange=${setForm} onSubmit=${host} festive=${kind === 'secrets'} />
      <button class="btn btn-hot btn-block btn-xl" style=${{ marginTop: '22px' }} disabled=${busy} onClick=${host}>
        ${busy ? 'Setting up…' : 'Create party 🎉'}
      </button>
    </${Sheet}>

    <${Sheet} open=${mode === 'join'} onClose=${() => setMode(null)} title="Join a party">
      <label class="field">
        <span class="label">Party code</span>
        <input
          class="input code-input"
          value=${code}
          maxlength="4"
          placeholder="ABCD"
          autocapitalize="characters"
          autocomplete="off"
          spellcheck="false"
          enterkeyhint="go"
          onInput=${(e) => setCode(e.target.value.replace(/[^a-z]/gi, '').toUpperCase())}
          onKeyDown=${(e) => e.key === 'Enter' && join()}
        />
      </label>
      <p class="small muted center" style=${{ marginTop: '10px' }}>Got a link instead? Just tap it, no code needed.</p>
      <button class="btn btn-hot btn-block btn-xl" style=${{ marginTop: '20px' }} disabled=${code.length !== 4} onClick=${join}>
        Find party →
      </button>
    </${Sheet}>
  </main>`;
}

export function JoinScreen({ code, go, onJoined }) {
  const [info, setInfo] = useState(null);
  const [missing, setMissing] = useState(false);
  const [form, setForm] = useState(savedProfile);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    request(`/api/rooms/${code}`)
      .then(setInfo)
      .catch((err) => (err.status === 404 ? setMissing(true) : toast(err.message, 'error')));
  }, [code]);

  const join = async () => {
    if (!form.name.trim()) return toast('Pop your name in first 👆', 'error');
    setBusy(true);
    try {
      const s = await request(`/api/rooms/${code}/join`, form);
      profile.set(form);
      sfx.pop();
      onJoined(s);
    } catch (err) {
      toast(err.message, 'error');
      setBusy(false);
    }
  };

  useXmas(info?.game === 'secrets');
  if (missing) return html`<${Gone} reason="missing" go=${go} />`;
  if (!info) return html`<main class="app no-dock"><${Loading} text="Finding the party" /></main>`;

  const hostName = info.host?.name;
  const xmas = info.game === 'secrets';
  return html`<main class="app">
    <div class="card card-glow invite-card">
      ${info.host ? html`<${Avatar} p=${{ ...info.host, color: '#fcd34d' }} size=${64} crown />` : null}
      <p class="eyebrow">You're invited!</p>
      <h1 class="invite-title">${[hostName ? `${hostName}'s` : '', xmas ? 'Christmas party' : info.game === 'quiz' ? 'music quiz' : info.kind === 'movie' ? 'movie night' : 'music battle'].filter(Boolean).join(' ').replace(/^./, (c) => c.toUpperCase())}</h1>
      ${info.game === 'quiz' ? html`<p class="small muted">🎤 Who sings it? Name the song before anyone else</p>` : null}
      ${xmas ? html`<p class="small muted">🎄 Santa's Secrets: share a secret, then guess who wrote each one</p>` : null}
      <div class="big-code" aria-label="Party code ${code}">${[...code].map((c) => html`<b>${c}</b>`)}</div>
      <p class="small muted" style=${{ marginTop: '10px' }}>
        ${info.players} ${info.players === 1 ? 'person' : 'people'} here ·
        ${{ lobby: xmas ? ' writing secrets' : ' getting ready', submit: ' filling the hat', battle: ' battling now', quiz: ' playing now', guess: ' guessing now', vote: ' voting for the best secret', reveal: ' revealing the secrets', tiebreak: ' racing reindeer for a crown' }[info.phase] || (info.game === 'battle' ? ' crowned a champ' : ' just finished')}
      </p>
      ${info.theme ? html`<p style=${{ marginTop: '12px' }}><span class="pill pill-gold">${themeEmoji(info.theme)} Theme: ${themeTitle(info.theme)}</span></p>` : null}
    </div>
    <div class="section">
      <${ProfileForm} value=${form} onChange=${setForm} onSubmit=${join} festive=${xmas} />
      <p class="small muted center" style=${{ marginTop: '14px' }}>Been in this party before (even as the host)? Use the same name to get your spot back.</p>
    </div>
    <div class="dock">
      <button class="btn btn-hot btn-block btn-xl" disabled=${busy} onClick=${join}>${busy ? 'Joining…' : 'Join the party 🎉'}</button>
    </div>
  </main>`;
}

const GONE = {
  missing: ['🤔', "Hmm, can't find that party", 'Double-check the code, or ask for a fresh link.'],
  ended: ['🎧', 'That party has wrapped', 'Everyone left, so the party closed. Start a new one any time!'],
  expired: ['😴', 'That party fell asleep', 'Parties close after a few quiet hours. Start a new one!'],
  kicked: ['👋', 'You were removed from the party', 'If that was a mistake, ask the host to send the link again.'],
  removed: ["🚪", "You're not in this party anymore", 'You can hop back in with the same link.'],
};

export function Gone({ reason, go, onRejoin }) {
  const [emoji, title, text] = GONE[reason] || GONE.ended;
  return html`<main class="app no-dock">
    <div class="loading">
      <div>
        <span class="hat" style=${{ animation: 'none' }}>${emoji}</span>
        <h1 class="screen-title">${title}</h1>
        <p class="screen-sub" style=${{ maxWidth: '300px', margin: '10px auto 26px' }}>${text}</p>
        <div class="stack">
          ${onRejoin ? html`<button class="btn btn-hot btn-block" onClick=${onRejoin}>Join again</button>` : null}
          <button class="btn btn-ghost btn-block" onClick=${() => go('/')}>Back to start</button>
        </div>
      </div>
    </div>
  </main>`;
}
