// The button table and the run lock under real fingers, upright and sideways, then on a computer.
import assert from 'node:assert/strict'; import { fingers, serve } from '../tools/fingers.mjs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
// the stick is read from run.move itself: demo.seen.move is a copy the page makes once a frame, and a busy machine draws slower than any fixed wait
const read = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done({ ...demo.seen, move: demo.run.move, locked: demo.run.locked }))));
const root = new URL('../', import.meta.url).pathname, out = process.env.SHOTS;
const bad = await fingers({ root, page: 'demo/spots.html', ready: '#fire', exit: false, out, phones: { up: [390, 760], side: [844, 390], 'small up': [320, 480], 'small side': [667, 320] }, async play(f) {
  const now = () => f.get(read);
  const fits = async what => { const s = await now(); f.check(!s.overlaps.length && !s.outside.length, `${what}: on the screen, not over one another ${s.overlaps} ${s.outside}`); };
  const { W, H } = f, x = W * .2, y = H * .8;
  const push = async () => { await f.down(x, y, 1); await f.move(x, y - 60, 1); await f.move(x + 5, y - 140, 1); };
  await fits('as held'); await f.shot('1');
  // slow frames, as on a loaded machine: what is read must still be what the fingers did last
  await f.get(() => { const draw = window.requestAnimationFrame; window.requestAnimationFrame = g => setTimeout(() => draw(g), 150); window.drawFast = () => { window.requestAnimationFrame = draw; }; });
  await f.down(x, y, 1); await f.move(x, y - 60, 1); let slow = await now(); f.check(slow.move.y > .9, 'slow frames: walking'); await f.up(1); slow = await now(); f.check(slow.move.amount === 0, 'slow frames: let go: stops'); await f.get(() => drawFast());
  await f.down(x, y, 1); await f.move(x, y - 60, 1); let s = await now(); f.check(!s.armed && s.move.y > .9, 'walking'); await f.up(1); s = await now(); f.check(!s.locked && s.move.amount === 0, 'let go near: stops');
  await push(); s = await now(); f.check(s.armed && !s.locked, 'far ahead: armed'); await f.up(1); s = await now(); f.check(s.locked && s.move.y === 1 && s.move.x === 0, 'let go there: runs on'); await f.shot('2');
  const yaw = s.yaw; await f.swipe(W * .9, H * .35, -80); s = await now(); f.check(s.locked && s.yaw < yaw, 'the other thumb still turns the view');
  await f.tapOn('#fire'); s = await now(); f.check(s.locked && s.fired === 1, 'and shoots while running');
  await f.down(x, y, 1); s = await now(); f.check(!s.locked && s.move.amount === 0, 'the thumb back on the stick ends it'); await f.up(1);
  await push(); await f.down(x + 40, y, 2); s = await now(); f.check(s.armed && s.move.y > .9, 'a second finger on the stick side changes nothing'); await f.up(2); await f.up(1); s = await now(); f.check(s.locked, 'still locks');
  await f.get(() => { demo.input.enabled = false; }); s = await now(); f.check(!s.locked && s.move.amount === 0, 'a menu ends it'); await f.get(() => { demo.input.enabled = true; }); s = await now(); f.check(!s.locked, 'and it does not come back');
  await push(); await f.up(1); await f.get(() => dispatchEvent(new Event('blur'))); s = await now(); f.check(!s.locked && s.move.amount === 0, 'the page losing focus ends it');
  await f.turn(); await f.page.waitForTimeout(200); await fits('turned'); await f.shot('3');
} });
assert.equal(bad, 0);

const site = await serve(root), br = await chromium.launch({ args: ['--no-sandbox'] });
try {
  const p = await (await br.newContext({ viewport: { width: 1200, height: 700 } })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto(site.url + 'demo/spots.html');
  const seen = () => p.evaluate(read);
  let s = await seen(); assert.deepEqual([s.overlaps, s.outside], [[], []]);
  await p.click('#fire'); assert.equal((await seen()).fired, 1);   // before the mouse is taken for looking
  await p.mouse.move(200, 500); await p.mouse.down(); await p.mouse.move(200, 200, { steps: 5 }); await p.mouse.up(); assert.equal((await seen()).locked, false, 'a mouse does not lock');
  await p.keyboard.down('KeyW'); s = await seen(); assert.equal(s.move.y, 1); await p.keyboard.up('KeyW'); assert.equal((await seen()).move.amount, 0);
  if (out) await p.screenshot({ path: `${out}/desk.png` });
  await p.evaluate(() => demo.run.destroy()); assert.deepEqual(errs, []);
} finally { await br.close(); site.close(); }
console.log('spots: ok');
