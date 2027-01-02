// From the home page into the game, under real fingers upright and sideways, then on a computer (demo/enter.html, dist/enter.js, dist/loading.js).
import assert from 'node:assert/strict'; import { fingers, serve } from '../tools/fingers.mjs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.SHOTS, page = 'demo/enter.html', wait = ms => new Promise(y => setTimeout(y, ms));
/** What the game heard since the last time it was asked */
const heard = () => demo.heard.splice(0).join(), all = () => { for (const n of ['pictures', 'engine', 'people']) demo.progress.report(n); demo.build(5); };
const covered = () => demo.seen.cover.covered, why = () => demo.seen.lifted?.why;
const taps = (list, type) => list.split(',').filter(t => t === type).length;

const bad = await fingers({ root, page, query: '?by=hand', ready: '#go', exit: false, out, async play(f) {
  const seen = async () => f.get(heard), lifted = () => f.page.waitForFunction(() => demo.seen.lifted, null, { timeout: 8000 });
  await f.shot('home'); await f.tapOn('#go'); await seen();
  f.check(await f.get(covered), 'the cover is up as soon as the game is chosen');
  await f.tapOn('#again'); await f.swipe(f.W * .3, f.H * .6, 90); f.check(await seen() === '', 'fingers do not go through'); f.check(await f.get(covered), 'nor does a button behind');
  await f.get(() => { demo.progress.report('pictures'); demo.progress.report('engine', .5); demo.build(2); }); await wait(out ? 1500 : 300); await f.shot('cover');
  f.check(Math.abs(await f.get(() => demo.seen.cover.share) - .425) < 1e-9, 'parts of different weight make one number'); f.check(await f.get(covered), 'not all is there: it stays');
  // one finger stays on the glass while the cover goes: not one bit of it reaches the game
  const [x, y] = [f.W * .5, f.H * .3]; await f.down(x, y); await f.get(all);
  f.check(await f.get(() => new Promise(y => setTimeout(() => y(demo.seen.cover.covered), 200))), 'ready, but not for long enough yet');
  await lifted(); f.check(await f.get(why) === 'ready', 'then it goes'); await f.move(x + 20, y); await f.up(); await wait(100); f.check(await seen() === '', 'a finger put on the cover stays the cover\'s until it is lifted');
  await wait(400); await f.shot('game'); f.check(await f.page.locator('.pm-load').count() === 0, 'the picture of the cover is gone');
  await f.tap(x, y); await wait(100); const tap = await seen(); f.check(taps(tap, 'pointerdown') === 1 && taps(tap, 'pointerup') === 1 && taps(tap, 'click') === 1, 'the next tap is the game\'s: ' + tap);
  // a finger already on the glass when the cover comes is heard to let go, so no stick is left pushed.
  // It rests before it is lifted: after a flick Chrome takes the next tap for stopping the slide, cover or not
  await f.down(x, y); await seen(); await f.get(() => demo.start()); await f.move(x + 20, y); await wait(200); await f.up(); await wait(100); const go = await seen();
  f.check(go.includes('pointerup') && go.includes('touchend') && !/move|down|click/.test(go), 'of a finger from before only the letting go is heard: ' + go);
  await f.get(() => demo.seen.cover.lift('left')); f.check(await f.get(why) === 'left', 'the game can take it away itself');
  await wait(500); await f.tapOn('#again'); await f.page.waitForFunction(() => window.demo?.asked?.start && demo.seen.cover); f.check(await f.get(covered) && !await f.page.locator('#home').isVisible(), 'started anew it goes straight into the game');
  await f.page.reload(); f.check(await f.page.locator('#home').isVisible(), 'only once: the next load shows the home page');
} });
assert.equal(bad, 0);

const site = await serve(root), br = await chromium.launch({ args: ['--no-sandbox'] });
try {
  const open = async (query = '', before) => { const p = await (await br.newContext({ viewport: { width: 1366, height: 768 } })).newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); if (before) await p.addInitScript(before); await p.goto(site.url + page + query); return p; };
  const p = await open('?by=hand'), now = () => p.evaluate(heard), down = () => p.keyboard.down('w');
  await p.locator('#go').focus(); await down(); await now(); await p.evaluate(() => demo.start());
  await p.keyboard.up('w'); assert.equal(await now(), 'keyup', 'a key from before is heard to come up, or the player would walk on for ever');
  await p.evaluate(() => { demo.seen.first = demo.seen.cover; });
  for (const k of ['w', 'Enter', 'Space', 'Escape']) await p.keyboard.press(k); await p.mouse.move(300, 300); await p.mouse.click(400, 300); await p.mouse.wheel(0, 50);
  assert.match(await now(), /^(keyup,?)+$/, 'nothing but letting go'); assert.ok(await p.evaluate(() => demo.seen.cover === demo.seen.first), 'Enter does not press the focused button behind the cover again');
  // a button on the cover itself still works, and the game does not hear of it
  await p.evaluate(() => { const b = document.createElement('button'); b.id = 'own'; b.textContent = '取消'; b.onclick = () => { demo.own = true; }; demo.seen.load.element.append(b); b.style.display = 'block'; });
  await p.click('#own'); assert.equal(await p.evaluate(() => demo.own), true); assert.equal(await now(), '');
  if (out) await p.screenshot({ path: `${out}/desk-cover.png` });
  // the mouse goes down on the cover and comes up over the game
  await p.mouse.move(600, 200); await p.mouse.down(); await p.evaluate(all); await p.waitForFunction(why); await wait(400); await p.mouse.up(); await wait(100); assert.equal(await now(), '');
  if (out) await p.screenshot({ path: `${out}/desk-game.png` });
  await p.mouse.click(600, 200); await p.keyboard.press('e'); await p.mouse.wheel(0, 50); await wait(100); assert.equal((await now()).replace(/pointermove,/g, ''), 'pointerdown,mousedown,pointerup,mouseup,click,keydown,keyup,wheel'); assert.deepEqual(p.errs, []);

  // by itself: one house never comes, so it lets go without it
  const q = await open(); await q.click('#lost'); await q.waitForFunction(why, null, { timeout: 15000 }); const how = await q.evaluate(() => demo.seen.lifted);
  assert.equal(how.why, 'stuck'); assert.ok(how.share > .85 && how.share < 1 && how.seconds > 4); if (out) { await wait(400); await q.screenshot({ path: `${out}/desk-stuck.png` }); } assert.deepEqual(q.errs, []);

  // a browser that keeps nothing: started anew it shows the home page
  const r = await open('?by=hand', () => Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('no', 'SecurityError'); } }));
  await r.evaluate(() => { demo.start(); demo.seen.cover.lift(); demo.old = true; }); await wait(400); await r.click('#again'); await r.waitForFunction(() => window.demo && !demo.old);
  assert.equal(await r.evaluate(() => demo.asked), null); assert.ok(await r.locator('#home').isVisible()); assert.deepEqual(r.errs, []);
} finally { await br.close(); site.close(); }
console.log('enter ok');
