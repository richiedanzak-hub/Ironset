/* Planning and training as one screen: a calendar, the day under it, and the day
   either being trained or being written. */
import { open, toTrain, toEdit, openBlock } from './harness.mjs';
let F = 0;
const say = (b, m) => { if (!b) F++; console.log((b ? 'PASS ' : 'FAIL ') + m); };
const body = (p) => p.evaluate(() => document.body.innerText);
const store = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('lift-weight-suggester-v1')));
const tap = async (p, t) => { await p.evaluate((x) => { const el = [...document.querySelectorAll('button')]
  .filter((y) => y.textContent.trim() === x).pop(); if (el) el.click(); }, t); await p.waitForTimeout(900); };
/* A day a few off from today may be in next week, which the strip does not show.
   Open the month grid when the strip cannot reach it. */
const tapDay = async (p, off) => {
  const hit = (n) => p.evaluate((k) => { const d = new Date(); d.setDate(d.getDate()+k);
    const ds = d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
    const el = document.querySelector(`[data-date="${ds}"]`); if (el) { el.click(); return true; } return false; }, n);
  if (await hit(off)) { await p.waitForTimeout(800); return; }
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')]
    .find((x) => x.getAttribute('aria-label') === 'Show the month'); if (el) el.click(); });
  await p.waitForTimeout(600);
  await hit(off);
  await p.waitForTimeout(800);
};

const SEED = (prog) => new Function(`
  const now = Date.now(), DAY = 864e5;
  const is = (d) => { const x = new Date(); x.setDate(x.getDate()+d);
    return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0'); };
  const S=(w,r,rpe,d)=>({id:'x'+Math.random(),ts:now-d*DAY,weight:w,reps:r,rpe,backoff:false});
  localStorage.setItem('lift-weight-suggester-v1', JSON.stringify({
    exercises: { 'Low-Bar Squat': { name:'Low-Bar Squat', sets:[S(455,5,8,21),S(495,3,9,7)] } },
    bodyweight: [{ts:now-DAY,kg:125}], meet:{date:null,name:'',attempts:{}}, checkins:{}, clips:{}, ticks:{},
    program: ${prog ? `{ name:'Hypertrophy Block', startDate:is(-7), active:true, days: {
      [is(0)]: [{id:'t1',ex:'Low-Bar Squat',metric:'reps',role:'main',sets:3,reps:3,mode:'rpe',val:8.5,note:''}],
      [is(1)]: [{id:'f1',ex:'Low-Bar Squat',metric:'reps',role:'main',sets:3,reps:5,mode:'rpe',val:8,note:''}],
    } }` : 'null'},
    settings:{unit:'lb',round:5,bar:45,inputMode:'rpe',sex:'male',trainingMode:'rpe',maxMode:'dynamic',
      topPct:85,onboarded:true,tour:true,backoff:{sets:1,reps:5,rpe:8,level:'normal',pct:75,steps:[]}},
  }));`);

/* ---- 1. One tab, and it is where the app opens ---- */
{
  const { b, p, errs } = await open(SEED(true));
  await p.waitForTimeout(700);
  const t = await body(p);
  const navs = await p.evaluate(() => [...document.querySelectorAll('button')]
    .map((x) => x.textContent.trim()).filter((x) => ['Dashboard','Train','Plan','History'].indexOf(x) >= 0));
  say(navs.indexOf('Plan') < 0, 'there is no Plan tab any more: ' + navs.join(', '));
  say(navs.indexOf('Train') >= 0 && navs.indexOf('Dashboard') >= 0 && navs.indexOf('History') >= 0,
    'three tabs remain');
  // It opened straight onto the calendar.
  const strip = await p.evaluate(() => [...document.querySelectorAll('[data-date]')].length);
  say(strip === 7, 'the app opens on the week strip, 7 days: ' + strip);
  say(/Log set 1/.test(t), 'and the day under it is already loggable');
  say(/SET 1 OF 3/.test(t), 'with the planned session loaded: ' + (t.match(/SET \d OF \d/) || ['-'])[0]);

  /* ---- 2. The same day, written instead of done ---- */
  await toEdit(p);
  const e = await body(p);
  say(/3×3 @ RPE 8\.5/.test(e), 'Edit shows the day\'s prescription, not the logger');
  say(!/Log set/.test(e), 'and the logger is not on screen');
  say(/Add movement/.test(e), 'with a way to add to it');
  await tap(p, 'Done — train this day');
  say(/Log set 1/.test(await body(p)), 'and one tap goes back to training it');

  /* ---- 3. A day you cannot train yet is only ever planned ---- */
  await tapDay(p, 1);
  const f = await body(p);
  say(/3×5 @ RPE 8/.test(f), 'tomorrow shows its prescription');
  say(!/Log set/.test(f), 'and offers no logger');
  const toggle = await p.evaluate(() => [...document.querySelectorAll('button')]
    .filter((x) => ['Train','Edit'].indexOf(x.textContent.trim()) >= 0 && x.getAttribute('aria-pressed') != null).length);
  say(toggle === 0, 'and no Train/Edit choice, because there is no choice: ' + toggle);

  /* ---- 4. The block is behind one button, not above every screen ---- */
  say(!/Block starts/.test(await body(p)), 'the block header is not on the training screen');
  await openBlock(p);
  const bs = await body(p);
  say(/Block starts/.test(bs) && /Build me a block/.test(bs) && /programmes/i.test(bs) && /Reset/.test(bs),
    'and everything about the block is behind that one button');
  if (errs.length) { F++; console.log('  errors: ' + errs.join(' | ').slice(0, 300)); }
  await b.close();
}

/* ---- 5. No block at all is a normal way to use the app ---- */
{
  const { b, p, errs } = await open(SEED(false));
  await p.waitForTimeout(700);
  const t = await body(p);
  say(!/BUILD A PROGRAM/i.test(t), 'no wall telling you to build a programme first');
  say((await p.evaluate(() => [...document.querySelectorAll('[data-date]')].length)) === 7,
    'the calendar is there with no block');
  say(/Log set/.test(t), 'and you can train today without planning anything');
  // Writing one movement into a day is what creates the block.
  say(((await store(p)).program) == null, 'nothing has been created yet');
  await toEdit(p);
  await tap(p, 'Add movement');
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')]
    .find((x) => /Low-Bar Squat/.test(x.textContent)); if (el) el.click(); });
  await p.waitForTimeout(900);
  const st = await store(p);
  const dayCount = Object.keys(((st.program || {}).days) || {}).length;
  say(dayCount === 1, 'adding a movement creates the block around it: ' + dayCount + ' day');
  say(/Low-Bar Squat/.test(await body(p)), 'and the day now carries it');
  if (errs.length) { F++; console.log('  errors: ' + errs.join(' | ').slice(0, 300)); }
  await b.close();
}

console.log(F ? 'FAILS ' + F : 'ALL PASS');
