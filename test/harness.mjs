import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import fs from 'fs';
const SP = process.env.SP;
if (!SP) { console.error('set SP to a directory holding vendor/node_modules — see test/run.sh'); process.exit(1); }
const NM = SP + '/vendor/node_modules';
const MAP = {
  'react/18.2.0/umd/react.production.min.js': NM + '/react/umd/react.production.min.js',
  'react-dom/18.2.0/umd/react-dom.production.min.js': NM + '/react-dom/umd/react-dom.production.min.js',
  'babel-standalone/7.23.2/babel.min.js': NM + '/@babel/standalone/babel.min.js',
};
export async function open(seed) {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 402, height: 880 }, deviceScaleFactor: 2 });
  const errs = [];
  p.on('pageerror', (e) => errs.push('PAGEERROR: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });
  await p.route('**://cdnjs.cloudflare.com/**', (route) => {
    const u = route.request().url();
    const hit = Object.keys(MAP).find((k) => u.includes(k));
    if (!hit) return route.abort();
    route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(MAP[hit], 'utf8') });
  });
  await p.route('**://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  if (seed) await p.addInitScript(seed);
  await p.goto('file://' + process.cwd() + '/ironset.html');
  await p.waitForSelector('text=Dashboard', { timeout: 20000 });
  for (let i = 0; i < 6; i++) {
    // Anchored: the calendar's own "Next week" button also matches a loose /Next/,
    // and six taps of it is six weeks into the future before a test even starts.
    const next = p.getByRole('button', { name: /^Next$|Let's lift/ });
    if (await next.count() === 0) break;
    await next.first().click(); await p.waitForTimeout(150);
  }
  return { b, p, errs };
}
export const plan = (p) => p.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('lift-weight-suggester-v1') || '{}');
  const d = (s.program && s.program.days) || {};
  return Object.keys(d).sort().map((k) => k + ':' + d[k].map((x) => x.ex).join('+'));
});

/* Planning and training are one tab now. These are the three places the old
   Plan tab's screens moved to. */
const tapExact = async (p, t) => { await p.evaluate((x) => { const el = [...document.querySelectorAll('button')]
  .filter((y) => y.textContent.trim() === x).pop(); if (el) el.click(); }, t); await p.waitForTimeout(900); };
const tapLabel = async (p, t) => { await p.evaluate((x) => { const el = [...document.querySelectorAll('button')]
  .find((y) => y.getAttribute('aria-label') === x); if (el) el.click(); }, t); await p.waitForTimeout(700); };
export const toTrain = (p) => tapExact(p, 'Train');
// The day, in the mode where you write it rather than do it.
export const toEdit = async (p) => { await toTrain(p); await tapExact(p, 'Edit'); };
export const openMonth = async (p) => { await toTrain(p); await tapLabel(p, 'Show the month'); };
export const openBlock = async (p) => { await toTrain(p); await tapLabel(p, 'Block options'); };
