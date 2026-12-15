// How to play, in a few short lines: about a 10-second read. Each guide pops
// up by itself when its part of the game begins (once per phone), and any
// time after from "❓ How to play".
//   fill    battle games, while everyone adds picks to the hat
//   battle  battle games, when the matchups start
//   quiz    Who sings it?, just before the first song
//   secrets-write  Santa's Secrets, when everyone starts writing
//   secrets-guess  Santa's Secrets, when the guessing starts
import { html, useState, useEffect } from './lib.js';
import { store } from './api.js';
import { Sheet, noun, themeEmoji, themeTitle, useGame } from './ui.js';
import { sfx } from './sfx.js';

export const GUIDE_TITLE = {
  fill: '🎩 Fill the hat',
  battle: '⚔️ The battle',
  quiz: '🎤 Who sings it?',
  'secrets-write': "🎄 Santa's Secrets",
  'secrets-guess': '🕵️ Who wrote it?',
};

// Which guide fits where the party is now.
export const guideFor = (view) =>
  view.game === 'quiz' ? 'quiz'
  : view.game === 'secrets' ? (view.phase === 'lobby' || view.phase === 'write' ? 'secrets-write' : 'secrets-guess')
  : view.phase === 'battle' || view.phase === 'final' ? 'battle' : 'fill';

// One line each: an emoji and a few words.
function Lines({ lines }) {
  return html`<ul class="howto">
    ${lines.filter(Boolean).map(
      ([icon, text]) => html`<li key=${text}><span class="howto-ic" aria-hidden="true">${icon}</span><span>${text}</span></li>`,
    )}
  </ul>`;
}

// Points come from how far the picks you put in the hat get. With pickers
// kept secret, there's nothing to score.
const points = (s) => (s.reveal !== 'hidden' ? ['🏅', '+1 per matchup yours wins, +3 for the champ'] : ['🏅', 'No points: just vote for favorites']);

function howMany(s) {
  const { minPerPlayer: min, maxPerPlayer: max } = s;
  if (max) return min === max ? `Add ${max} ${noun(s.kind, max)} each` : `Add ${min ? `${min} to ` : 'up to '}${max} ${noun(s.kind, 2)}`;
  return min ? `Add at least ${min} ${noun(s.kind, min)}` : `Add as many ${noun(s.kind, 2)} as you like`;
}

const FillGuide = ({ s }) => html`<${Lines} lines=${[
  s.theme ? [themeEmoji(s.theme), `Theme: ${themeTitle(s.theme)}`] : null,
  ['🔍', howMany(s)],
  ['✅', 'Tap “I’m done” when you are'],
  ['⚔️', 'Then they battle, two at a time'],
  points(s),
]} />`;

const BattleGuide = ({ s }) => html`<${Lines} lines=${[
  ['👆', 'Tap the one you like best'],
  s.format !== 'classic' ? ['🗂️', 'Winners move on till one is left'] : ['👑', 'The winner stays on for the next one'],
  s.voteSeconds ? ['⏱', `${s.voteSeconds} seconds a matchup`] : null,
  ['🏆', s.kind === 'movie' ? 'Last one standing is tonight’s movie' : 'Last one standing is the champ'],
  points(s),
]} />`;

function QuizGuide({ s, host }) {
  const what = { artist: 'who sings it', song: 'the song', mix: 'the singer or the song' }[s.ask];
  const typing = s.answers !== 'choice';
  return html`<${Lines} lines=${[
    ['🔊', s.sound === 'host' ? `A song plays on ${host ? `${host}’s` : 'the host’s'} phone` : 'A song plays on every phone'],
    typing ? ['⌨️', `Type ${what}`] : ['👆', `Pick ${what} from four`],
    typing ? ['💡', 'Stuck? A hint costs half the points'] : null,
    ['⚡', 'Faster right answers score more'],
    s.wager ? ['💰', 'Last song: bet your points'] : null,
    ['🏆', 'Most points wins'],
  ]} />`;
}

const crowns = (s) => ['🔍 Top Detective', s.favorite && '⭐ Best Secret', s.pokerFace && '🥸 Best Poker Face'].filter(Boolean).join(' · ');

const SecretsWriteGuide = ({ s }) => html`<${Lines} lines=${[
  ['✍️', 'Write a secret nobody here knows'],
  ['🤫', 'Nobody will know it’s yours'],
  ['🕵️', 'Then guess who wrote each one'],
  ['🎁', 'The big reveal comes at the end'],
  ['👑', crowns(s)],
]} />`;

const SecretsGuessGuide = ({ s }) => html`<${Lines} lines=${[
  ['🗣️', 'Read the secret out loud'],
  ['👆', 'Tap who you think wrote it'],
  s.guessSeconds ? ['⏱', `${s.guessSeconds} seconds a secret`] : null,
  ['🎁', 'Who wrote what: revealed at the end'],
  ['🔍', '+1 for every right guess'],
  s.pokerFace ? ['🥸', 'Fool the most: Best Poker Face'] : null,
]} />`;

export function Guide({ part }) {
  const { view } = useGame();
  const s = view.settings;
  if (part === 'secrets-write') return html`<${SecretsWriteGuide} s=${s} />`;
  if (part === 'secrets-guess') return html`<${SecretsGuessGuide} s=${s} />`;
  if (part === 'quiz') return html`<${QuizGuide} s=${s} host=${view.players.find((p) => p.host)?.name} />`;
  if (part === 'battle') return html`<${BattleGuide} s=${s} />`;
  return html`<${FillGuide} s=${s} />`;
}

export function GuideSheet({ part, open, onClose }) {
  return html`<${Sheet} open=${open} onClose=${onClose} title=${GUIDE_TITLE[part]} className="howto-sheet">
    <${Guide} part=${part} />
    <button class="btn btn-hot btn-block btn-xl" style=${{ marginTop: '20px' }} onClick=${() => (sfx.tap(), onClose())}>Got it! 🎉</button>
  </${Sheet}>`;
}

// Opens a guide by itself the first time this phone reaches that part of the
// party (after `delay`, e.g. once an intro animation is done).
const seenKey = (code, part) => `rr:howto:${code}:${part}:${new Date().toDateString()}`;
export const markSeen = (code, part) => store.set(seenKey(code, part), true);

export function useGuide(part, { delay = 0, auto = true } = {}) {
  const { code } = useGame();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!auto || store.get(seenKey(code, part))) return;
    const t = setTimeout(() => {
      markSeen(code, part);
      setOpen(true);
    }, delay);
    return () => clearTimeout(t);
  }, [part, auto]);
  return [open, setOpen];
}
