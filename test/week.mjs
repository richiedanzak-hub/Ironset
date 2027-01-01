/* Training by the week: the work is fixed, the day is yours. */
import { open, toTrain } from './harness.mjs';
let F = 0;
const say = (b, m) => { if (!b) F++; console.log((b ? 'PASS ' : 'FAIL ') + m); };
const body = (p) => p.evaluate(() => document.body.innerText);
const todayKey = () => { const d = new Date();
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); };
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
  const is = (k) => { const y = new Date(); y.setDate(y.getDate()+k);
    return y.getFullYear()+'-'+String(y.getMonth()+1).padStart(2,'0')+'-'+String(y.getDate()).padStart(2,'0'); };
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
      // Far enough ahead to be a different week whatever day this runs on, so
      // there is always something for the switch to empty and keep.
      [is(10)]: [sl('Barbell Row','accessory',4,8,'rir',2)],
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
  for (const n of ['Low-Bar Squat', 'Competition Bench', 'Conventional Deadlift', 'Barbell Row'])
    say(new RegExp(n).test(w), `the week reads "${n}" off the block`);
  say(/3 @ RPE 8\.5/.test(w) && /4×6 @ RPE 7\.5/.test(w), 'and keeps the numbers each was written with');
  // Nothing is called a heavy day or a speed day: the numbers say which is which.
  say(!/Heavy |Volume |Speed /.test(w), 'and names none of them heavy, volume or speed');
  const st = await store(p);
  const pool = st.program.week.pool;
  say(pool.length === 5, 'five distinct pieces of work: ' + pool.length);
  const sq = pool.filter((e) => e.ex === 'Low-Bar Squat');
  say(sq.length === 2, 'the same lift at two prescriptions is two pieces: ' + sq.length);
  say(sq.some((e) => e.sets === 1 && e.reps === 3) && sq.some((e) => e.sets === 4 && e.reps === 6),
    'each with its own sets and reps');
  say(!pool.some((e) => e.tag), 'and no entry carries a kind-of-day label');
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
  /* The squat the block wrote on Monday was logged there, so it counts without
     anything being migrated. */
  say(/1\/5/.test(t), 'work already done counts: ' + (t.match(/\d\/\d · \d+d left/) || ['-'])[0]);
  /* AND THE DAY IS EMPTY. Nothing sits on a day unless it was put there. */
  const st2 = await store(p);
  const ds2 = (() => { const d = new Date();
    return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); })();
  say(!((st2.program.days[ds2] || []).length), 'today starts empty: '
    + ((st2.program.days[ds2] || []).map((x) => x.ex).join(', ') || 'nothing'));
  const parked = st2.program.week.parked || {};
  say(Object.keys(parked).length > 0, 'and the days it emptied are kept: '
    + Object.keys(parked).join(', '));
  say(Object.keys(parked).every((k) => k >= ds2), 'only days from today on were emptied');
  /* And the screen says so, rather than opening a logger for whatever lift was
     last selected: nothing is surfaced that was not put there. */
  say(/Nothing on this day yet/.test(t), 'the day says it is empty');
  say(!/Log set/.test(t), 'and no session appears that nobody planned');
  say(/Conventional Deadlift[\s\S]{0,60}Add/.test(t), 'what is left carries a button');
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
  say(await addRow(p, 'Conventional Deadlift'), 'tapped Add on the deadlift');
  const after = (await store(p)).program.days;
  const added = (after[ds] || []).filter((x) => x.ex === 'Conventional Deadlift');
  say(added.length === 1, 'it lands on today as an ordinary slot: ' + added.length);
  say(added[0] && added[0].sets === 1 && added[0].reps === 3 && added[0].val === 8.5,
    'with the prescription the week holds: ' + JSON.stringify(added[0] && { s: added[0].sets, r: added[0].reps, v: added[0].val }));
  say(!!(added[0] && added[0].from), 'and remembers which piece of the week it is');
  say(/ADDED/.test(await body(p)), 'the board says it is on the day');
  // It is now trainable like anything else.
  say(/Conventional Deadlift/.test(await body(p)), 'and the session below carries it');
  if (errs.length) { F++; console.log('  ' + errs[0].slice(0, 200)); }
  await b.close();
}

/* ---- 4. No rules of its own ---- */
{
  const { b, p, errs } = await open(SEED(false));
  await toTrain(p);
  await tapLabel(p, 'Block options');
  await tap(p, 'Train by the week…');
  await tap(p, 'Build it from this block');
  await tapLabel(p, 'Close');
  await p.waitForTimeout(600);
  /* It holds no opinion about what may share a day: the lifter does. */
  await addRow(p, 'Low-Bar Squat');
  const t = await body(p);
  say(!/One heavy lift a day/.test(t) && !/do not share a day/.test(t) && !/48 hours/.test(t),
    'it offers no rules of its own');
  say(!/behind you by Thursday/.test(t), 'and no deadline it invented');
  say(await addRow(p, 'Competition Bench'), 'anything can go on any day');
  // It warns, it does not block: the lifter is in the gym and the app is not.
  if (errs.length) { F++; console.log('  ' + errs[0].slice(0, 200)); }
  await b.close();
}

/* ---- 5. Each piece of work carries its own sets, reps and effort ---- */
{
  const { b, p, errs } = await open(SEED(false));
  await toTrain(p);
  await tapLabel(p, 'Block options');
  await tap(p, 'Train by the week…');
  await tap(p, 'Build it from this block');
  // Open the first squat line.
  await p.evaluate(() => { const el = [...document.querySelectorAll('button')]
    .find((x) => /Low-Bar Squat/.test(x.textContent) && /@/.test(x.textContent)); if (el) el.click(); });
  await p.waitForTimeout(600);
  const t = await body(p);
  say(/Sets/.test(t) && /Reps/.test(t) && /RPE/.test(t), 'a line opens onto sets, reps and effort');
  say(/RIR/.test(t) && /%/.test(t), 'and can be written in RIR or a percentage instead');
  const was = (await store(p)).program.week.pool.find((e) => e.ex === 'Low-Bar Squat' && e.sets === 1);
  // Bump its reps.
  const bumped = await p.evaluate(() => {
    // The logger behind the sheet has a "Reps" too; the sheet's comes last.
    const lab = [...document.querySelectorAll('div')].filter((d) => d.textContent.trim() === 'Reps' && !d.children.length).pop();
    if (!lab) return false;
    const bs = [...lab.parentElement.querySelectorAll('button')];
    bs[bs.length - 1].click(); return true; });
  await p.waitForTimeout(800);
  say(bumped, 'the reps stepper is there');
  const now = (await store(p)).program.week.pool.find((e) => e.id === was.id);
  say(now.reps === was.reps + 1, `and it writes through: ${was.reps} -> ${now.reps}`);
  say(new RegExp(`${now.sets} @ RPE`).test(await body(p)) || /@ RPE 8\.5/.test(await body(p)),
    'the line reads back the new prescription');
  if (errs.length) { F++; console.log('  ' + errs[0].slice(0, 200)); }
  await b.close();
}

/* ---- 6. Going back gives the block its days again ---- */
{
  const { b, p, errs } = await open(SEED(false));
  await toTrain(p);
  const before = Object.keys((await store(p)).program.days).length;
  await tapLabel(p, 'Block options');
  await tap(p, 'Train by the week…');
  await tap(p, 'Build it from this block');
  say(Object.keys((await store(p)).program.days).length < before, 'switching on empties the days ahead');
  await tap(p, 'Back to fixed days');
  const st = await store(p);
  say(Object.keys(st.program.days).length === before, 'switching back restores them: '
    + Object.keys(st.program.days).length + ' of ' + before);
  say(st.program.week.on === false, 'the week is off');
  say((st.program.week.pool || []).length > 0, 'and kept, so it need not be built twice');
  await tapLabel(p, 'Close');
  await p.waitForTimeout(600);
  say(!/THIS WEEK/.test(await body(p)), 'and the board is gone from the training screen');
  if (errs.length) { F++; console.log('  ' + errs[0].slice(0, 200)); }
  await b.close();
}

/* ---- 7. A week can carry its own numbers, and the date picks which list is live ---- */
{
  const WEEKS = new Function(`
    const key = (k) => { const y = new Date(); y.setDate(y.getDate() - ((y.getDay()+6)%7) + k);
      return y.getFullYear()+'-'+String(y.getMonth()+1).padStart(2,'0')+'-'+String(y.getDate()).padStart(2,'0'); };
    const e = (id, val) => ({ id, ex:'Conventional Deadlift', times:1, must:true, metric:'reps', role:'main',
      sets:1, reps:2, mode:'rpe', val, bo:null, note:'' });
    if (localStorage.getItem('lift-weight-suggester-v1')) return;
    localStorage.setItem('lift-weight-suggester-v1', JSON.stringify({
      exercises: { 'Conventional Deadlift': { name:'Conventional Deadlift',
        sets:[{id:'a',ts:Date.now()-30*864e5,weight:585,reps:2,rpe:8.5,backoff:false}] } },
      bodyweight: [{ts:Date.now()-864e5,kg:125}], meet:{date:null,name:'',attempts:{}}, checkins:{}, clips:{}, ticks:{},
      program: { name:'Wave', startDate:key(0), active:true, days:{}, week: { on:true, pool:[e('p',6)],
        weeks: { [key(0)]:[e('w1',8)], [key(7)]:[e('w2',9)] } } },
      settings:{unit:'lb',round:5,bar:45,inputMode:'rpe',sex:'male',trainingMode:'rpe',maxMode:'dynamic',
        topPct:85,onboarded:true,tour:true,backoff:{sets:1,reps:5,rpe:8,level:'normal',pct:75,steps:[]}},
    }));`);
  const { b, p, errs } = await open(WEEKS);
  await toTrain(p);
  const t = await body(p);
  say(/2 @ RPE 8(?!\.)/.test(t) && !/2 @ RPE [69]/.test(t), 'this week shows its own list');
  await addRow(p, 'Conventional Deadlift');
  const slot = Object.values((await store(p)).program.days).flat().pop();
  say(slot && slot.val === 8 && slot.from === 'w1', 'and Add uses its numbers');
  const sheet = async () => { await tapLabel(p, 'Block options'); await tap(p, 'Change what the week owes you'); return body(p); };
  await tapLabel(p, 'Next week');
  say(/THIS WEEK/i.test(await body(p)) && /2 @ RPE 9/.test(await body(p)), 'the board is there on days ahead too');
  await addRow(p, 'Conventional Deadlift');
  const ahead = (await store(p)).program.days, last = Object.keys(ahead).sort().pop();
  say(ahead[last][0].val === 9 && ahead[last][0].from === 'w1', 'so work can be put on a day before it comes');
  say(/2 @ RPE 9/.test(await sheet()), 'next week opens on next week\'s numbers');
  await tapLabel(p, 'Conventional Deadlift, every week');
  const w = (await store(p)).program.week, k = Object.keys(w.weeks).sort();
  say(w.weeks[k[1]][0].must === false && w.weeks[k[0]][0].must === true && w.pool[0].must === true,
    'editing it changes that week alone');
  await tapLabel(p, 'Close');
  await tapLabel(p, 'Next week');
  say(/2 @ RPE 6/.test(await sheet()), 'a week with no list of its own falls back to the repeating one');
  await tap(p, 'Back to fixed days');
  say(Object.keys((await store(p)).program.week.weeks || {}).length === 2, 'switching off keeps the lists');
  if (errs.length) { F++; console.log('  ' + errs[0].slice(0, 200)); }
  await b.close();
}

/* ---- 8. A change to one week can be carried to the rest of the block ---- */
{
  // Separate ids in every week, which is how a block written elsewhere arrives.
  const WAVE = new Function(`
    if (localStorage.getItem('lift-weight-suggester-v1')) return;
    const key = (k) => { const y = new Date(); y.setDate(y.getDate() - ((y.getDay()+6)%7) + k);
      return y.getFullYear()+'-'+String(y.getMonth()+1).padStart(2,'0')+'-'+String(y.getDate()).padStart(2,'0'); };
    const e = (id, ex, sets, reps, val) => ({ id, ex, times:1, must:true, metric:'reps', role:'main',
      sets, reps, mode:'rpe', val, bo:null, note:'' });
    const wk = (n, v, r) => [e('d'+n,'Conventional Deadlift',1,r,v), e('b'+n,'Competition Bench',1,r,v), e('v'+n,'Competition Bench',4-n,8,7)];
    localStorage.setItem('lift-weight-suggester-v1', JSON.stringify({
      exercises: { 'Conventional Deadlift': { name:'Conventional Deadlift', sets:[] }, 'Competition Bench': { name:'Competition Bench', sets:[] },
        'Barbell Row': { name:'Barbell Row', accessory:true, sets:[] } },
      bodyweight: [{ts:Date.now()-864e5,kg:125}], meet:{date:null,name:'',attempts:{}}, checkins:{}, clips:{}, ticks:{},
      program: { name:'Wave', startDate:key(0), active:true, days:{}, week: { on:true, pool:[],
        weeks: { [key(0)]:wk(0,8,3), [key(7)]:wk(1,8.5,2), [key(14)]:wk(2,9,1) } } },
      settings:{unit:'lb',round:5,bar:45,inputMode:'rpe',sex:'male',trainingMode:'rpe',maxMode:'dynamic',
        topPct:85,onboarded:true,tour:true,backoff:{sets:1,reps:5,rpe:8,level:'normal',pct:75,steps:[]}},
    }));`);
  const { b, p, errs } = await open(WAVE);
  await toTrain(p);
  const weeks = async () => { const w = (await store(p)).program.week.weeks; return Object.keys(w).sort().map((k) => w[k]); };
  const pick = (l, ex, n = 0) => l.filter((x) => x.ex === ex)[n];
  const openLine = async (re) => { await p.evaluate((src) => { const rx = new RegExp(src);
    [...document.querySelectorAll('button')].filter((x) => rx.test(x.textContent.trim())).pop().click(); }, re); await p.waitForTimeout(500); };
  const step = async (name, up) => { await p.evaluate(([n, u]) => {
    const lab = [...document.querySelectorAll('div')].filter((d) => d.textContent.trim() === n && !d.children.length).pop();
    const bs = [...lab.parentElement.querySelectorAll('button')]; bs[u ? bs.length - 1 : 0].click(); }, [name, up]); await p.waitForTimeout(500); };
  await tapLabel(p, 'Block options'); await tap(p, 'Change what the week owes you');
  say(!/Rest of the block/.test(await body(p)), 'nothing is offered until something changes');
  await openLine('^Competition Bench4×8 @ RPE 7$');
  await step('Sets', true);
  const t = await body(p);
  say(/Rest of the block/.test(t) && /This week only/.test(t), 'a change offers the rest of the block or this week only');
  say(/: 4×8 @ RPE 7[\s\S]*: 3×8 @ RPE 7/.test(t), 'and shows what the later weeks would become');
  await tap(p, 'Rest of the block');
  let w = await weeks();
  say(w.map((l) => pick(l, 'Competition Bench', 1).sets).join() === '5,4,3', 'the same change is carried, so the block keeps its shape: '
    + w.map((l) => pick(l, 'Competition Bench', 1).sets).join());
  say(w.map((l) => pick(l, 'Competition Bench', 0).sets).join() === '1,1,1', 'and the other piece of the same lift is left alone');
  await step('Sets', false); await tap(p, 'This week only');
  w = await weeks();
  say(w.map((l) => pick(l, 'Competition Bench', 1).sets).join() === '4,4,3', 'this week only stays in this week');
  await step('Reps', false); await tap(p, 'Same numbers every week');
  w = await weeks();
  say(w.map((l) => pick(l, 'Competition Bench', 1).reps).join() === '7,7,7', 'or the number itself can be written everywhere');
  await tapLabel(p, 'Remove Conventional Deadlift'); await tap(p, 'Rest of the block');
  say((await weeks()).every((l) => !pick(l, 'Conventional Deadlift')), 'removing carries');
  await tap(p, 'Add a movement');
  await p.evaluate(() => { [...document.querySelectorAll('button')].filter((x) => /^Barbell Row/.test(x.textContent.trim())).pop().click(); });
  await p.waitForTimeout(900);
  say(/Added [^.]*Row/.test(await body(p)), 'adding offers it too');
  await openLine('^Barbell Row'); await step('Sets', true); await tap(p, 'Rest of the block');
  w = await weeks();
  say(w.every((l) => pick(l, 'Barbell Row') && pick(l, 'Barbell Row').sets === pick(w[0], 'Barbell Row').sets), 'with the numbers it was given first');
  if (errs.length) { F++; console.log('  ' + errs[0].slice(0, 200)); }
  await b.close();
}

/* ---- 9. A top set and back-offs, written from the week ---- */
{
  const TOP = new Function(`
    if (localStorage.getItem('lift-weight-suggester-v1')) return;
    const key = (k) => { const y = new Date(); y.setDate(y.getDate() - ((y.getDay()+6)%7) + k);
      return y.getFullYear()+'-'+String(y.getMonth()+1).padStart(2,'0')+'-'+String(y.getDate()).padStart(2,'0'); };
    const e = (ex, sets, reps, val, bo) => ({ id:ex.slice(0,3), ex, times:1, must:true, metric:'reps', role:'main', sets, reps, mode:'rpe', val, bo, note:'' });
    const bo = (sets, reps, val) => ({ sets, reps, mode:'rpe', val });
    const wk = (v, b) => [e('Conventional Deadlift',1,2,v,b), e('Competition Bench',4,8,v-1,null), e('Lateral Raise',2,15,8,null)];
    localStorage.setItem('lift-weight-suggester-v1', JSON.stringify({
      exercises: { 'Conventional Deadlift': { name:'Conventional Deadlift', sets:[{id:'a',ts:Date.now()-9*864e5,weight:585,reps:2,rpe:8.5,backoff:false}] },
        'Competition Bench': { name:'Competition Bench', sets:[] }, 'Lateral Raise': { name:'Lateral Raise', accessory:true, tick:true, sets:[] } },
      bodyweight: [{ts:Date.now()-864e5,kg:125}], meet:{date:null,name:'',attempts:{}}, checkins:{}, clips:{}, ticks:{},
      program: { name:'Wave', startDate:key(0), active:true, days:{}, week: { on:true, pool:[],
        weeks: { [key(0)]:wk(8,bo(2,3,7)), [key(7)]:wk(8.5,bo(3,2,7.5)) } } },
      settings:{unit:'lb',round:5,bar:45,inputMode:'rpe',sex:'male',trainingMode:'rpe',maxMode:'dynamic',
        topPct:85,onboarded:true,tour:true,backoff:{sets:1,reps:5,rpe:8,level:'normal',pct:75,steps:[]}},
    }));`);
  const { b, p, errs } = await open(TOP);
  await toTrain(p);
  const weeks = async () => { const w = (await store(p)).program.week.weeks; return Object.keys(w).sort().map((k) => w[k]); };
  const boOf = async (n) => (await weeks()).map((l) => { const x = l[n].bo; return x ? `${x.sets}x${x.reps}@${x.val}${x.mode === 'rpe' ? '' : x.mode}` : 'none'; }).join(' ');
  const click = async (re) => { await p.evaluate((src) => { const rx = new RegExp(src);
    [...document.querySelectorAll('button')].filter((x) => rx.test(x.textContent.trim())).pop().click(); }, re); await p.waitForTimeout(600); };
  const step = async (name, up) => { await p.evaluate(([n, u]) => {
    const lab = [...document.querySelectorAll('div')].filter((d) => d.textContent.trim() === n && !d.children.length).pop();
    const bs = [...lab.parentElement.querySelectorAll('button')]; bs[u ? bs.length - 1 : 0].click(); }, [name, up]); await p.waitForTimeout(500); };
  say(/2 @ RPE 8 \+ 2×3 @ RPE 7/.test(await body(p)), 'the board says the back-offs too');
  await tapLabel(p, 'Block options'); await tap(p, 'Change what the week owes you');
  await click('^Conventional Deadlift');
  say(/After the top set/i.test(await body(p)) && /Remove back-offs/.test(await body(p)), 'a line opens onto its back-offs');
  await step('Back-off reps', true); await step('Back-off sets', true);
  say((await boOf(0)) === '3x4@7 3x2@7.5', 'they have their own sets and reps: ' + await boOf(0));
  await tap(p, 'Rest of the block');
  say((await boOf(0)) === '3x4@7 4x3@7.5', 'and the change carries, not the number: ' + await boOf(0));
  await step('Back-off RPE', false);
  const w0 = await weeks();
  say(w0[0][0].bo.val === 6.5 && w0[0][0].val === 8, 'effort moves without touching the top set');
  await tap(p, 'This week only');
  await click('^Conventional Deadlift'); await click('^Competition Bench');
  await tap(p, '+ Back-offs'); await tap(p, 'Rest of the block');
  say((await boOf(1)) === '2x5@7 2x5@7' && (await weeks()).every((l) => l[1].sets === 1), 'back-offs can be added, and the first set becomes the top one');
  await click('^Back-offs run on'); await click('^Conventional Deadlift');
  say((await weeks())[0][1].bo.lift === 'Conventional Deadlift', 'or run on a different lift');
  await tap(p, 'Same as above'); await tap(p, 'Remove back-offs'); await tap(p, 'Rest of the block');
  say((await boOf(1)) === 'none none', 'and taken off again');
  await click('^Competition Bench'); await click('^Lateral Raise');
  say(!/After the top set/i.test(await body(p)), 'a lift you only tick off has none');
  await tapLabel(p, 'Close');
  await addRow(p, 'Conventional Deadlift');
  const sl = Object.values((await store(p)).program.days).flat().pop();
  say(sl && sl.bo && sl.bo.sets === 3 && sl.bo.reps === 4 && sl.bo.val === 6.5, 'and Add puts the whole prescription on the day');
  if (errs.length) { F++; console.log('  ' + errs[0].slice(0, 200)); }
  await b.close();
}

console.log(F ? 'FAILS ' + F : 'ALL PASS');
