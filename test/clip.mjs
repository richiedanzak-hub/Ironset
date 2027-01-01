/* Saving a clip must not wait on re-encoding it. The shrink is real time, so a
   long clip used to cost its own length before anything was kept. */
import { open, toTrain } from './harness.mjs';
let F = 0;
const say = (b, m) => { if (!b) F++; console.log((b ? 'PASS ' : 'FAIL ') + m); };
const store = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('lift-weight-suggester-v1')));

const SEED = new Function(`
  const now = Date.now();
  localStorage.setItem('lift-weight-suggester-v1', JSON.stringify({
    exercises: { 'Low-Bar Squat': { name:'Low-Bar Squat', sets:[
      { id:'set-under-test', ts: now - 3600e3, weight:495, reps:3, rpe:8.5, backoff:false } ] } },
    bodyweight: [{ts:now-864e5,kg:125}], meet:{date:null,name:'',attempts:{}}, checkins:{}, clips:{}, ticks:{},
    program: null,
    settings:{unit:'lb',round:5,bar:45,inputMode:'rpe',sex:'male',trainingMode:'rpe',maxMode:'dynamic',
      topPct:85,onboarded:true,tour:true,backoff:{sets:1,reps:5,rpe:8,level:'normal',pct:75,steps:[]}},
  }));`);

/* A real, decodable webm big enough to trip the shrink threshold (10MB): noisy
   frames at a high bitrate, so it cannot compress away to nothing. */
const RECORD = `(secs, rate) => new Promise((res, rej) => {
  const c = document.createElement('canvas'); c.width = 640; c.height = 480;
  const x = c.getContext('2d');
  let stream, rec;
  try {
    stream = c.captureStream(30);
    rec = new MediaRecorder(stream, { mimeType: 'video/webm', videoBitsPerSecond: rate });
  } catch (e) { return rej(new Error('no MediaRecorder: ' + e.message)); }
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  rec.onstop = () => res(new Blob(chunks, { type: 'video/webm' }));
  rec.start(200);
  const t = setInterval(() => {
    for (let i = 0; i < 300; i++) {
      x.fillStyle = 'rgb(' + ((Math.random()*255)|0) + ',' + ((Math.random()*255)|0) + ',' + ((Math.random()*255)|0) + ')';
      x.fillRect(Math.random()*640, Math.random()*480, 40, 40);
    }
  }, 33);
  setTimeout(() => { clearInterval(t); try { rec.stop(); } catch (e) {}
    try { stream.getTracks().forEach((k) => k.stop()); } catch (e) {} }, secs * 1000);
})`;

const { b, p, errs } = await open(SEED);
await toTrain(p);
await p.waitForTimeout(500);

// Make the video once and keep it on the page.
const size = await p.evaluate(async (src) => {
  window.__clip = await eval(src)(7, 60e6);
  return window.__clip.size;
}, RECORD);
say(size > 10 * 1024 * 1024, `made a ${(size / 1048576).toFixed(1)}MB clip — over the 10MB shrink threshold`);
say(size > 0, 'and it is a real webm the browser produced');

// Open the clip sheet for the logged set.
const opened = await p.evaluate(() => { const el = [...document.querySelectorAll('button')]
  .find((x) => /Film this set/i.test(x.getAttribute('aria-label') || '')); if (el) { el.click(); return true; } return false; });
await p.waitForTimeout(700);
say(opened, 'the set offers to film');

// Hand it the file the way the file picker would.
const fed = await p.evaluate(() => {
  const inp = [...document.querySelectorAll('input[type=file]')].pop();
  if (!inp) return false;
  const dt = new DataTransfer();
  dt.items.add(new File([window.__clip], 'set.webm', { type: 'video/webm' }));
  inp.files = dt.files;
  inp.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
});
await p.waitForTimeout(900);
say(fed, 'the file reaches the sheet');

/* THE MEASUREMENT. Click save, and time how long until the clip is actually
   kept. The old path played the whole 4 seconds through first. */
const t0 = Date.now();
await p.evaluate(() => { const el = [...document.querySelectorAll('button')]
  .find((x) => /Keep this/.test(x.textContent.trim())); if (el) el.click(); });
await p.waitForFunction(() => {
  const s = JSON.parse(localStorage.getItem('lift-weight-suggester-v1') || '{}');
  return !!(s.clips && s.clips['set-under-test']);
}, { timeout: 15000 }).catch(() => {});
const took = Date.now() - t0;
const kept = (await store(p)).clips['set-under-test'];
say(!!kept, 'the clip is kept');
say(took < 3000, `and kept in ${took}ms — not the 7s the clip runs for`);
say(kept && kept.bytes === size, 'at full size, exactly as filmed: '
  + (kept ? (kept.bytes / 1048576).toFixed(1) + 'MB' : '-'));

/* Then it shrinks, on its own, with nothing waiting on it. */
const shrank = await p.waitForFunction(() => {
  const s = JSON.parse(localStorage.getItem('lift-weight-suggester-v1') || '{}');
  const c = s.clips && s.clips['set-under-test'];
  return c && c.bytes < 10 * 1024 * 1024;
}, { timeout: 30000 }).then(() => true).catch(() => false);
const after = (await store(p)).clips['set-under-test'];
say(shrank, 'and afterwards it is made smaller in the background: '
  + (after ? (after.bytes / 1048576).toFixed(2) + 'MB' : '-'));
say(after && after.bytes < kept.bytes, 'which is smaller than what was first kept');

console.log('errors: ' + (errs.length ? errs.slice(0, 1).join('').slice(0, 200) : 'none'));
if (errs.length) F++;
console.log(F ? 'FAILS ' + F : 'ALL PASS');
await b.close();
