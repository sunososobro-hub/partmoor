// Under-water sound in real Chromium: the peak it reaches (rendered off line, no clicks), then the demo page under real fingers
// on phones held both ways, and on a computer.
import assert from 'node:assert/strict'; import { fingers, serve } from '../tools/fingers.mjs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright'), root = new URL('../', import.meta.url).pathname;

const site = await serve(root), br = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
try {
  const p = await br.newPage({ viewport: { width: 1200, height: 700 } }), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto(site.url + 'demo/underwater.html');
  // twenty seconds off line: under at 0.5 s, up at 14 s. The clock of an OfflineAudioContext is stopped every 0.1 s to run what the part does by timer.
  const render = opts => p.evaluate(async ({ opts, seconds }) => {
    const rate = 44100, ticks = [], waits = [], real = { setInterval, clearInterval, setTimeout, clearTimeout };
    window.setInterval = f => { ticks.push(f); return f; }; window.clearInterval = f => { const i = ticks.indexOf(f); if (i >= 0) ticks.splice(i, 1); }; window.setTimeout = (f, ms) => { const w = { f, left: ms }; waits.push(w); return w; }; window.clearTimeout = w => { const i = waits.indexOf(w); if (i >= 0) waits.splice(i, 1); };
    try {
      let running = false; class Off extends OfflineAudioContext { constructor() { super(2, rate * seconds, rate); } get state() { return running ? 'running' : 'suspended'; } resume() { return Promise.resolve(); } }
      const sound = Partmoor.createSound({ Context: Off, volume: 1 }); sound.start(); const c = sound.context;
      let n = 7; const random = () => (n = n * 16807 % 2147483647) / 2147483647;
      const water = Partmoor.createUnderwater({ sound, random, ...opts }), steps = [];
      for (let i = 1; i < seconds * 10; i++) steps.push(c.suspend(i / 10).then(() => {
        running = true; const t = i / 10; water.update({ under: t >= .5 && t < 14, depth: t < 5.5 ? .5 : 20, speed: t < 9 ? 0 : 4 });
        for (const f of [...ticks]) f(); for (const w of [...waits]) if ((w.left -= 100) <= 0) { waits.splice(waits.indexOf(w), 1); w.f(); }
        return OfflineAudioContext.prototype.resume.call(c);
      }));
      const r = await c.startRendering(); await Promise.all(steps);
      const part = (from, to) => { let peak = 0, sum = 0, jump = 0; for (let ch = 0; ch < 2; ch++) { const d = r.getChannelData(ch); for (let i = from * rate | 0; i < (to * rate | 0); i++) { peak = Math.max(peak, Math.abs(d[i])); sum += d[i] ** 2; if (i) jump = Math.max(jump, Math.abs(d[i] - d[i - 1])); } } return { peak, rms: Math.sqrt(sum / (2 * (to - from) * rate)), jump }; };
      // loudness around 500 Hz, where the surface and the swimming are: the middle of the tenths of a second, so a bubble does not count
      const band = async (from, to) => { const o = new OfflineAudioContext(1, r.length, rate), s = o.createBufferSource(), f = o.createBiquadFilter(); s.buffer = r; f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 1.4; s.connect(f).connect(o.destination); s.start(); const d = (await o.startRendering()).getChannelData(0), n = rate / 10, out = []; for (let a = from * rate; a + n <= to * rate; a += n) out.push(Math.sqrt(d.slice(a, a + n).reduce((x, v) => x + v * v, 0) / n)); return out.sort((x, y) => x - y)[out.length >> 1]; };
      return { all: part(0, seconds), before: part(0, .5), start: part(.5, .52), after: part(15, seconds), near: await band(2, 5), deep: await band(6, 9), swim: await band(10, 13), on: water.on, timers: ticks.length + waits.length };
    } finally { Object.assign(window, real); }
  }, { opts, seconds: 16 });
  const db = v => (20 * Math.log10(v || 1e-9)).toFixed(1) + ' dBFS';
  for (const [name, opts] of [['預設', {}], ['鐘聲＋長音＋鯨魚', { bells: true, drone: true, whales: true }], ['全開、音量填 9（只算 1）', { bells: true, drone: true, whales: true, volume: 9 }]]) {
    const r = await render(opts); console.log(`underwater ${name}: peak ${db(r.all.peak)}, around 500 Hz near the surface ${db(r.near)}, deep ${db(r.deep)}, deep and swimming ${db(r.swim)}, largest step ${r.all.jump.toFixed(3)}`);
    assert.ok(r.all.peak < .9 && r.all.jump < .25, 'no clipping and no click: ' + JSON.stringify(r.all));
    if (name === '預設') assert.ok(r.near > r.deep * 1.3 && r.swim > r.deep * 1.5, 'louder near the surface and when swimming: ' + JSON.stringify([r.near, r.deep, r.swim]));
    assert.ok(r.before.peak === 0 && r.start.peak < r.all.peak * .25 && r.after.peak < 1e-3 && !r.on && r.timers === 0, 'fades in from nothing, silent and empty after: ' + JSON.stringify(r));
  }
  // a computer: a real click starts the sound, pause holds it, leaving the water ends it
  await p.click('#under'); await p.waitForFunction(() => demo.water.on && demo.sound.context.state === 'running'); await p.click('#hold'); await p.waitForFunction(() => demo.sound.context.state === 'suspended');
  await p.click('#hold'); await p.waitForFunction(() => demo.sound.context.state === 'running'); await p.click('#under'); await p.waitForFunction(() => !demo.water.on); assert.deepEqual(errs, []);
} finally { await br.close(); site.close(); }

const bad = await fingers({ root, page: 'demo/underwater.html', ready: '#under', exit: false, out: process.env.SHOTS, phones: { up: [390, 760], side: [844, 390], 'small up': [320, 480], 'small side': [667, 320] }, async play(f) {
  const seen = () => f.get(() => ({ ...demo.state, on: demo.water.on, sound: demo.sound.context?.state, fit: document.documentElement.scrollWidth <= innerWidth && ['depth', 'speed', 'under', 'hold', 'bells', 'drone', 'whales'].every(i => { const r = document.getElementById(i).getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; }) }));
  let s = await seen(); f.check(s.fit, 'every control is on the screen'); f.check(!s.sound && !s.on, 'silent before the first tap');
  await f.tapOn('#under'); await f.page.waitForTimeout(200); s = await seen(); f.check(s.under && s.on && s.sound === 'running', 'the tap starts it: ' + JSON.stringify(s));
  for (const id of ['depth', 'speed']) { const b = await f.box('#' + id), was = s[id]; await f.swipe(b.x, b.y, (b.right - b.left) * .3); s = await seen(); f.check(s[id] > was, `a finger drags ${id}: ${was} -> ${s[id]}`); }
  await f.tapOn('#bells'); await f.tapOn('#drone'); await f.tapOn('#whales'); s = await seen(); f.check(s.bells && s.drone && s.whales, 'the three switches');
  await f.shot('under'); await f.turn(); s = await seen(); f.check(s.on && s.fit, 'still playing and on the screen after turning the phone');
  await f.tapOn('#under'); await f.page.waitForTimeout(900); s = await seen(); f.check(!s.under && !s.on, 'up again: nothing plays');
} });
assert.equal(bad, 0);
console.log('underwater: ok');
