// The slider and the pedals under real fingers, upright and sideways, then on a computer with a mouse.
import assert from 'node:assert/strict'; import { fingers, serve } from '../tools/fingers.mjs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.SHOTS;
const bad = await fingers({ root, page: 'demo/drivepad.html', ready: '.pm-pad-gas', exit: false, out, phones: { up: [390, 760], side: [844, 390], 'small up': [320, 480], 'small side': [667, 320] }, async play(f) {
  const now = async () => { await f.page.waitForTimeout(80); return f.get(() => ({ ...demo.seen.input, speed: demo.car.speed, gas: demo.pad.held('gas'), brake: demo.pad.held('brake'), lit: [...document.querySelectorAll('.pm-pad-pressed.lit')].map(e => e.dataset.phone).join(), knob: demo.pad.knob.getBoundingClientRect().x + demo.pad.knob.getBoundingClientRect().width / 2 })); };
  const fits = async what => { const lost = await f.get(() => { const all = [demo.pad.wheel, demo.pad.gas, demo.pad.brake].map(e => [e.dataset.phone, e.getBoundingClientRect()]);
    return all.filter(([n, r]) => r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight || r.width < 44 || r.height < 44 || all.some(([m, q]) => m !== n && r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top)).map(([n]) => n); });
    f.check(!lost.length, `${what}: on the screen, big enough, not over one another ${lost}`); };
  await fits('as held'); await f.shot('1');
  const w = await f.box('.pm-pad-wheel'), g = await f.middle('.pm-pad-gas'), b = await f.middle('.pm-pad-brake');
  await f.down(w.x, w.y, 1); let s = await now(); f.check(s.steer === 0, 'middle of the slider is straight');
  await f.move(w.right + 30, w.y, 1); s = await now(); f.check(s.steer === 1 && s.knob > w.x + 20 && s.knob < w.right, 'slid past the end: full right, the knob stays inside');
  await f.down(...g, 2); await f.page.waitForTimeout(900); s = await now(); f.check(s.throttle === 1 && s.steer === 1 && s.speed > 2 && s.lit === 'gas', 'two thumbs: gas while steering');
  await f.move(w.left, w.y, 1); s = await now(); f.check(s.steer === -1 && s.throttle === 1, 'steers left without letting go of the gas');
  await f.move(...b, 2); s = await now(); f.check(s.brake && !s.gas && s.throttle === -1 && s.handbrake && s.lit === 'brake', 'the same thumb slides to the brake; braking in a bend slides');
  await f.move(...g, 2); s = await now(); f.check(s.gas && !s.brake && s.throttle === 1, 'and back to the gas'); await f.shot('2');
  await f.up(1); s = await now(); f.check(s.steer === 0 && s.throttle === 1, 'thumb off the slider: straight, still driving'); await f.up(2); s = await now(); f.check(s.throttle === 0 && s.lit === '', 'let go of the gas');
  await f.tap(...b); await f.page.waitForFunction(() => demo.car.speed === 0, null, { timeout: 8000 }); await f.page.waitForTimeout(400); s = await now(); f.check(s.speed === 0 && s.throttle === 0, 'one tap on the brake stops and stays stopped');
  await f.down(...b); await f.page.waitForTimeout(700); s = await now(); f.check(s.speed < -0.5, 'pressed again: backwards'); await f.up(); s = await now(); f.check(s.throttle === 0, 'and let go');
  await f.down(w.x, w.y, 1); await f.move(w.right, w.y, 1); await f.down(...g, 2); await f.get(() => demo.pad.release()); await f.move(w.right - 5, w.y, 1); s = await now(); f.check(s.throttle === 0 && s.steer === 0, 'release: fingers still down are not heard'); await f.up();
  await f.down(...g); s = await now(); f.check(s.throttle === 1, 'heard again when they come down again'); await f.get(() => dispatchEvent(new Event('blur'))); s = await now(); f.check(s.throttle === 0, 'the page losing focus lets go'); await f.up();
  await f.get(() => { demo.pad.hidden = true; }); f.check(!(await f.box('.pm-pad-gas')) && !(await f.box('.pm-pad-wheel')), 'hidden'); await f.get(() => { demo.pad.hidden = false; });
  await f.turn(); await fits('turned');
  const w2 = await f.box('.pm-pad-wheel'); await f.down(w2.x, w2.y, 1); await f.move(w2.left, w2.y, 1); await f.down(...await f.middle('.pm-pad-gas'), 2); s = await now(); f.check(s.steer === -1 && s.throttle === 1, 'works after the turn'); await f.shot('3'); await f.up();
} });
assert.equal(bad, 0);

const site = await serve(root), br = await chromium.launch({ args: ['--no-sandbox'] });
try {
  const p = await (await br.newContext({ viewport: { width: 1200, height: 700 } })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto(site.url + 'demo/drivepad.html');
  const input = async () => { await p.waitForTimeout(80); return p.evaluate(() => demo.seen.input); };
  const box = s => p.locator(s).boundingBox(), w = await box('.pm-pad-wheel'), g = await box('.pm-pad-gas');
  await p.mouse.move(w.x + w.width / 2, w.y + w.height / 2); await p.mouse.down(); await p.mouse.move(w.x + w.width + 40, w.y); assert.equal((await input()).steer, 1); await p.mouse.up(); assert.equal((await input()).steer, 0);
  await p.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await p.mouse.down(); assert.equal((await input()).throttle, 1); if (out) await p.screenshot({ path: `${out}/desk.png` }); await p.mouse.up(); assert.equal((await input()).throttle, 0);
  assert.equal(await p.evaluate(() => getComputedStyle(demo.pad.wheel).position), 'fixed', 'one class of the game’s beats the part’s own look');
  await p.evaluate(() => demo.pad.destroy()); assert.equal(await p.evaluate(() => document.querySelectorAll('[class*=pm-pad]').length), 0);
  assert.deepEqual(errs, []);
} finally { await br.close(); site.close(); }
console.log('drivepad: ok');
