/* What you are working on, and whether the app actually leads with it. */
import { open } from './harness.mjs';
let F = 0;
const say = (b, m) => { if (!b) F++; console.log((b ? 'PASS ' : 'FAIL ') + m); };
const body = (p) => p.evaluate(() => document.body.innerText);
const store = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('lift-weight-suggester-v1')));
const go = async (p, t) => { await p.evaluate((x) => { const el = [...document.querySelectorAll('button')]
  .filter((y) => y.textContent.trim() === x).pop(); if (el) el.click(); }, t); await p.waitForTimeout(900); };
const tap = async (p, re) => { const hit = await p.evaluate((src) => { const rx = new RegExp(src);
  const el = [...document.querySelectorAll('button')]
    .filter((x) => rx.test(((x.getAttribute('aria-label') || '') + ' ' + x.textContent.trim()).trim())).pop();
  if (el) { el.click(); return true; } return false; }, re);
  await p.waitForTimeout(700); return hit; };

// Build seeds by hand so settings can vary.
const seedWith = (settings) => new Function(`
  const now = Date.now(), DAY = 864e5;
  const S=(w,r,rpe,d)=>({id:'x'+Math.random(),ts:now-d*DAY,weight:w,reps:r,rpe,backoff:false});
  localStorage.setItem('lift-weight-suggester-v1', JSON.stringify({
    exercises: {
      'Low-Bar Squat': { name:'Low-Bar Squat', sets:[S(455,5,8,40),S(475,4,8,20),S(495,3,8.5,5)] },
      'Competition Bench': { name:'Competition Bench', sets:[S(275,5,8,38),S(300,3,8,6)] },
      'Conventional Deadlift': { name:'Conventional Deadlift', sets:[S(545,3,8,35),S(585,2,8.5,8)] },
      'Overhead Press': { name:'Overhead Press', sets:[S(155,5,8,30),S(165,4,8,14),S(175,3,8.5,3)] },
    },
    bodyweight: [{ts:now-DAY,kg:125}], meet:{date:null,name:'',attempts:{}}, checkins:{}, clips:{}, ticks:{}, program:null,
    settings: ${JSON.stringify(settings)},
  }));`);
const BASE = {unit:'lb',round:5,bar:45,inputMode:'rpe',sex:'male',trainingMode:'rpe',maxMode:'dynamic',
  topPct:85,onboarded:true,tour:true,homeTab:'dash',
  backoff:{sets:1,reps:5,rpe:8,level:'normal',pct:75,steps:[]}};

/* ---- 1. Never answered: the app guesses the powerlifting total, as before ---- */
{
  const { b, p, errs } = await open(seedWith(BASE));
  await go(p, 'Dashboard');
  const t = await body(p);
  say(/Projected total/.test(t), 'unset: still a projected total');
  say(/Squat \+ Bench \+ Deadlift/.test(t), 'of the squat, bench and deadlift: '
    + (t.match(/Projected total · [^\n]*/) || ['-'])[0]);
  say(!/Overhead Press\n\s*19/.test(t) && /1[0-9,]{3}/.test(t), 'and the number is their sum');
  if (errs.length) { F++; console.log('  ' + errs[0].slice(0, 200)); }
  await b.close();
}

/* ---- 2. One lift: it is the star, and it is not called a total ---- */
{
  const { b, p, errs } = await open(seedWith({ ...BASE, focus: ['Overhead Press'] }));
  await go(p, 'Dashboard');
  const t = await body(p);
  say(/Estimated 1RM · Overhead Press/.test(t), 'one lift: the headline is that lift');
  say(!/Projected total/.test(t), 'and nothing calls one lift a total');
  // It leads the page.
  say(t.indexOf('Overhead Press') < t.indexOf('READINESS'), 'it is above everything else');
  // Readiness names it first.
  const order = (t.match(/LOW-BAR SQUAT|COMPETITION BENCH|CONVENTIONAL DEADLIFT|OVERHEAD PRESS/g) || []);
  say(order[0] === 'OVERHEAD PRESS', 'readiness names it first: ' + order.slice(0, 2).join(' then '));
  // The others are one tap away, not gone.
  say(/\+ 3 other lifts/.test(t), 'the other three are a tap away: '
    + (t.match(/\+ \d other lifts/) || ['-'])[0]);
  // Insights lead with it.
  const ins = t.slice(t.indexOf('WHAT CHANGED'));
  say(/Overhead Press/.test(ins.slice(0, 220)), 'the first read is about it');
  /* THE THING THAT MUST NOT HAPPEN: a DOTS score off a 195lb "total". */
  say(/699 kg|69[0-9] kg/.test(t), 'DOTS still reads the real squat+bench+deadlift: '
    + (t.match(/[\d.]+ kg/) || ['-'])[0]);
  say(/STRENGTH SCORE/i.test(t) && /ADVANCED|ELITE|INTERMEDIATE|NOVICE|BEGINNER/i.test(t),
    'and still produces a tier');
  if (errs.length) { F++; console.log('  ' + errs[0].slice(0, 200)); }
  await b.close();
}

/* ---- 3. Everything: equal billing, and it follows new lifts ---- */
{
  const { b, p, errs } = await open(seedWith({ ...BASE, focus: 'all' }));
  await go(p, 'Dashboard');
  const t = await body(p);
  say(/EVERYTHING/.test(t), 'all: the card says so');
  say(/Overhead Press/.test(t) && /Low-Bar Squat/.test(t), 'every main lift is in the number');
  say(!/other lift/.test(t), 'and there is nothing left over to reveal');
  if (errs.length) { F++; console.log('  ' + errs[0].slice(0, 200)); }
  await b.close();
}

/* ---- 4. The old pair of settings carries over into the new one ---- */
{
  const { b, p } = await open(seedWith({ ...BASE, totalLifts: ['Overhead Press'], dashLifts: ['Low-Bar Squat'] }));
  await p.waitForTimeout(600);
  const st = await store(p);
  say(JSON.stringify(st.settings.focus) === '["Overhead Press"]',
    'totalLifts becomes focus: ' + JSON.stringify(st.settings.focus));
  await go(p, 'Dashboard');
  say(/Estimated 1RM · Overhead Press/.test(await body(p)), 'and the dashboard honours it');
  await b.close();
}
{
  const { b, p } = await open(seedWith({ ...BASE, dashLifts: ['Competition Bench'] }));
  await p.waitForTimeout(600);
  const st = await store(p);
  say(JSON.stringify(st.settings.focus) === '["Competition Bench"]',
    'dashLifts becomes focus when there was no total: ' + JSON.stringify(st.settings.focus));
  await b.close();
}

/* ---- 5. Choosing it is one question, not two ---- */
{
  const { b, p, errs } = await open(seedWith(BASE));
  await go(p, 'Dashboard');
  await tap(p, 'Customize this screen');
  const c = await body(p);
  say(/What you.{0,3}re working on/i.test(c), 'Customize asks it once');
  say(!/Lifts on the dashboard/i.test(c) && !/Lifts in your total/i.test(c),
    'and no longer asks it twice');
  say(/All of them/.test(c), 'with a one-tap "all of them"');
  if (errs.length) { F++; console.log('  ' + errs[0].slice(0, 200)); }
  await b.close();
}

console.log(F ? 'FAILS ' + F : 'ALL PASS');

/* ---- 6. A new lifter is asked, rather than having it guessed and buried ---- */
{
  const { b, p, errs } = await open(null);          // cold install, real onboarding
  await p.waitForTimeout(700);
  /* The onboarding is an overlay, so the whole app sits behind it in the DOM
     with its own "Overhead Press" button. The modal's copy comes last. */
  const pick = async (re) => { const hit = await p.evaluate((src) => { const rx = new RegExp(src);
    const el = [...document.querySelectorAll('button')].filter((x) => rx.test(x.textContent.trim())).pop();
    if (el) { el.click(); return true; } return false; }, re); await p.waitForTimeout(500); return hit; };
  say(await pick('^RPE-based'), 'onboarding starts on how you train');
  say(await pick('^Skip|^Continue|^Looks good|^Done'), 'past the optional head start');
  const g = await body(p);
  say(/What are you trying to improve/i.test(g), 'and then it asks what you are working on');
  say(/The big three/.test(g) && /Everything I train/.test(g) && /Overhead Press/.test(g),
    'offering the three, everything, or one lift');
  say(await pick('^Overhead Press$'), 'picking one lift');
  await p.waitForTimeout(400);
  say(/Where do you want to start/i.test(await body(p)), 'and the flow carries on to the last screen');
  await pick('^Just log');
  await p.waitForTimeout(900);
  const st = await store(p);
  say(JSON.stringify(st.settings.focus) === '["Overhead Press"]',
    'the answer is saved: ' + JSON.stringify(st.settings.focus));
  // The scratch keys this flow carries between screens must not land in settings.
  say(!Object.keys(st.settings).some((k) => k[0] === '_'),
    'and no scratch keys leaked into settings: ' + Object.keys(st.settings).filter((k) => k[0] === '_').join(','));
  if (errs.length) { F++; console.log('  ' + errs[0].slice(0, 200)); }
  await b.close();
}
console.log(F ? 'TOTAL FAILS ' + F : 'ALL PASS (final)');
