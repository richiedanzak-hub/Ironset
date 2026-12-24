/* Training by the week: the work is fixed, the day is yours. */
import { open, toTrain } from './harness.mjs';
let F = 0;
const say = (b, m) => { if (!b) F++; console.log((b ? 'PASS ' : 'FAIL ') + m); };
const body = (p) => p.evaluate(() => document.body.innerText);
const store = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('lift-weight-suggester-v1')));
const tap = async (p, t) => { await p.evaluate((x) => { const el = [...document.querySelectorAll('button')]
  .filter((y) => y.textContent.trim() === x).pop(); if (el) el.click(); }, t); await p.waitForTimeout(900); };
const tapLabel = async (p, t) => { await p.evaluate((x) => { const el = [...document.querySelectorAll('button')]
  .find((y) => y.getAttribute('aria-label') === x); if (el) el.click(); }, t); await p.waitForTimeout(700); };
/* The "Add" of a named row: climb from the label to the row that owns it, so a
   card full of Add buttons cannot hand back the wrong one. */
const addRow = async (p, name) => { const hit = await p.evaluate((n) => {
  const span = [...document.querySelectorAll('span')].find((x) => x.textContent.trim() === n);
  if (!span) return false;
  let el = span;
  for (let i = 0; i < 6 && el; i++) {
    const b = [...el.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Add');
    if (b) { b.click(); return true; }
    el = el.parentElement;
  }
  return false; }, name);
  await p.waitForTimeout(1000); return hit; };

// A DUP block: heavy singles Mon/Tue/Wed, volume Thu, plus two accessories.
const SEED = (logged) => new Function(`
  const now = Date.now(), DAY = 864e5;
  const base = new Date(); base.setDate(base.getDate() - ((base.getDay()+6)%7));
  const mon = (k) => { const y = new Date(base); y.setDate(y.getDate()+k);
    return y.getFullYear()+'-'+String(y.getMonth()+1).padStart(2,'0')+'-'+String(y.getDate()).padStart(2,'0'); };
  const at = (k) => { const y = new Date(base); y.setDate(y.getDate()+k); y.setHours(12,0,0,0); return y.getTime(); };
  const S=(w,r,rpe,d)=>({id:'x'+Math.random(),ts:now-d*DAY,weight:w,reps:r,rpe,backoff:false});
  const sl=(ex,role,sets,reps,mode,val)=>({id:'i'+Math.random(),ex,metric:'reps',role,sets,reps,mode,val,bo:null,note:''});
  const ex = {
    'Low-Bar Squat': { name:'Low-Bar Squat', sets:[S(495,3,8.5,30)] },
    'Competition Bench': { name:'Competition Bench', sets:[S(315,3,8,30)] },
    'Conventional Deadlift': { name:'Conventional Deadlift', sets:[S(585,2,8.5,30)] },
    'Barbell Row': { name:'Barbell Row', accessory:true, sets:[S(225,8,8,30)] },
  };
  ${'' /* a heavy squat logged on Monday of this week */}
  if (${!!logged}) ex['Low-Bar Squat'].sets.push({id:'mon',ts:at(0),weight:500,reps:3,rpe:8.5,backoff:false});
  localStorage.setItem('lift-weight-suggester-v1', JSON.stringify({
    exercises: ex,
    bodyweight: [{ts:now-DAY,kg:125}], meet:{date:null,name:'',attempts:{}}, checkins:{}, clips:{}, ticks:{},
    program: { name:'DUP Block', startDate: mon(0), active:true, days: {
      [mon(0)]: [sl('Low-Bar Squat','main',1,3,'rpe',8.5)],
      [mon(1)]: [sl('Competition Bench','main',1,3,'rpe',8.5)],
      [mon(2)]: [sl('Conventional Deadlift','main',1,3,'rpe',8.5)],
      [mon(3)]: [sl('Low-Bar Squat','main',4,6,'rpe',7.5), sl('Barbell Row','accessory',4,8,'rir',2)],
    } },
    settings:{unit:'lb',round:5,bar:45,inputMode:'rpe',sex:'male',trainingMode:'rpe',maxMode:'dynamic',
      topPct:85,onboarded:true,tour:true,backoff:{sets:1,reps:5,rpe:8,level:'normal',pct:75,steps:[]}},
  }));`);

/* ---- 1. A block becomes a week ---- */
{
  const { b, p, errs } = await open(SEED(false));
  await toTrain(p);
  say(!/THIS WEEK/.test(await body(p)), 'nothing changes until you ask for it');
  await tapLabel(p, 'Block options');
  say(/Train by the week/.test(await body(p)), 'the door is in the block sheet');
  await tap(p, 'Train by the week…');
  await tap(p, 'Build it from this block');
  const w = await body(p);
  for (const n of ['Heavy squat', 'Heavy bench', 'Heavy deadlift', 'Volume squat', 'Barbell Row'])
    say(new RegExp(n).test(w), `the week reads "${n}" off the block`);
  say(/3 @ RPE 8\.5/.test(w) && /4×6 @ RPE 7\.5/.test(w), 'and keeps the numbers each was written with');
  const st = await store(p);
  const pool = st.program.week.pool;
  say(pool.length === 5, 'five distinct pieces of work: ' + pool.length);
  say(pool.filter((e) => e.tag === 'heavy').length === 3, 'three of them tagged heavy');
  // Nothing about the block itself was touched.
  say(Object.keys(st.program.days).length === 4, 'the block is left exactly as it was');
  if (errs.length) { F++; console.log('  ' + errs[0].slice(0, 200)); }
  await b.close();
}

/* ---- 2. The board says what is owed, and work already done counts ---- */
{
  const { b, p, errs } = await open(SEED(true));     // a heavy squat logged Monday
  await toTrain(p);
  await tapLabel(p, 'Block options');
  await tap(p, 'Train by the week…');
  await tap(p, 'Build it from this block');
  await tapLabel(p, 'Close');
  await p.waitForTimeout(600);
  const t = await body(p);
  say(/THIS WEEK/.test(t), 'the board is on the training screen');
  /* The block wrote that squat on Monday and it was logged there. It must count
     without anything being migrated. */
  say(/1\/5/.test(t), 'a session the block wrote already counts: ' + (t.match(/\d\/\d · \d+d left/) || ['-'])[0]);
  const board = t.slice(t.indexOf('THIS WEEK'));
  say(/Heavy squat/.test(board.slice(board.indexOf('·'))), 'the done lift is named');
  say(!/Heavy squat[\s\S]{0,40}Add/.test(board), 'and is no longer offered');
  say(/Heavy deadlift[\s\S]{0,30}Add/.test(board), 'what is left still carries a button');
  if (errs.length) { F++; console.log('  ' + errs[0].slice(0, 200)); }
  await b.close();
}

/* ---- 3. Pulling work onto today ---- */
{
  const { b, p, errs } = await open(SEED(false));
  await toTrain(p);
  await tapLabel(p, 'Block options');
  await tap(p, 'Train by the week…');
  await tap(p, 'Build it from this block');
  await tapLabel(p, 'Close');
  await p.waitForTimeout(600);
  const before = (await store(p)).program.days;
  const today = new Date();
  const ds = today.getFullYear()+'-'+String(today.getMonth()+1).padStart(2,'0')+'-'+String(today.getDate()).padStart(2,'0');
  say(await addRow(p, 'Heavy deadlift'), 'tapped Add on the heavy deadlift');
  const after = (await store(p)).program.days;
  const added = (after[ds] || []).filter((x) => x.ex === 'Conventional Deadlift');
  say(added.length === 1, 'it lands on today as an ordinary slot: ' + added.length);
  say(added[0] && added[0].sets === 1 && added[0].reps === 3 && added[0].val === 8.5,
    'with the prescription the week holds: ' + JSON.stringify(added[0] && { s: added[0].sets, r: added[0].reps, v: added[0].val }));
  say(!!(added[0] && added[0].from), 'and remembers which piece of the week it is');
  say(/ON TODAY/.test(await body(p)), 'the board says it is on today');
  // It is now trainable like anything else.
  say(/Conventional Deadlift/.test(await body(p)), 'and the session below carries it');
  if (errs.length) { F++; console.log('  ' + errs[0].slice(0, 200)); }
  await b.close();
}

/* ---- 4. The rules that do not bend ---- */
{
  const { b, p, errs } = await open(SEED(false));
  await toTrain(p);
  await tapLabel(p, 'Block options');
  await tap(p, 'Train by the week…');
  await tap(p, 'Build it from this block');
  await tapLabel(p, 'Close');
  await p.waitForTimeout(600);
  /* Today already carries the block's volume squat, so a bench is the wrong
     choice for it before any heavy work is on the day at all. */
  const t0 = await body(p);
  say(/Squat and bench do not share a day/.test(t0), 'squat and bench are kept apart: '
    + (t0.match(/Squat and bench[^\n]*/) || ['-'])[0]);
  await addRow(p, 'Heavy squat');
  const t = await body(p);
  say(/One heavy lift a day/.test(t), 'and a second heavy lift is called out: '
    + (t.match(/One heavy lift a day[^\n]*/) || ['-'])[0]);
  // One row says one thing: the nearer rule wins rather than stacking.
  say((t.match(/One heavy lift a day/g) || []).length <= 2, 'one reason a row, not a pile');
  // It warns, it does not block: the lifter is in the gym and the app is not.
  say(await addRow(p, 'Heavy bench'), 'the button still works — it advises, it does not refuse');
  if (errs.length) { F++; console.log('  ' + errs[0].slice(0, 200)); }
  await b.close();
}

console.log(F ? 'FAILS ' + F : 'ALL PASS');
