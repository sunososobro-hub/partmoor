// A map looked around in with real fingers, upright and sideways, then with a mouse; a tap asks for the way (demo/mapview.html, dist/mapview.js, dist/route.js).
import assert from 'node:assert/strict'; import { fingers, serve } from '../tools/fingers.mjs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.SHOTS, near = (a, b, by) => Math.abs(a - b) <= by;
const bad = await fingers({ root, page: 'demo/mapview.html', ready: 'canvas', exit: false, out, async play(f) {
  const now = () => f.get(() => ({ x: demo.view.x, y: demo.view.y, size: demo.view.size, long: demo.route && demo.route.length })), [cx, cy] = [f.W / 2, f.H / 2];
  const first = await now(); await f.swipe(cx, cy, -100, 60); const moved = await now();
  f.check(near(moved.x - first.x, 100 / first.size, 3) && near(moved.y - first.y, -60 / first.size, 3), `it goes along with the finger ${JSON.stringify([first, moved])}`); f.check(moved.long === null, 'moving is no tap');
  await f.get(() => demo.view.go(300, 300, .8)); await f.page.waitForTimeout(60);
  const spot = await f.get(() => demo.view.place(400, 300)); await f.tap(...spot); f.check(near((await now()).long, 460, 3), `a tap asks for the way ${(await now()).long}`); await f.shot('1');
  await f.tapOn('#in'); f.check(near((await now()).size, 1.2, .01), 'nearer'); await f.tapOn('#me'); const home = await now(); f.check(home.x === 130 && home.y === 140, 'back to me');
  f.check(await f.get(() => { const c = document.querySelector('canvas'); return c.width === Math.round(innerWidth * Math.min(2, devicePixelRatio)) && c.height === Math.round(innerHeight * Math.min(2, devicePixelRatio)); }), 'as sharp as the screen');
  // two fingers: what lies between them stays there
  const pinch = await f.get(([x, y]) => { const c = document.querySelector('canvas'), { view } = demo, was = view.find(x, y), { size } = view, go = (type, id, px) => c.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: px, clientY: y, bubbles: true }));
    c.setPointerCapture = undefined; go('pointerdown', 5, x - 50); go('pointerdown', 6, x + 50); for (let d = 52; d <= 100; d += 2) { go('pointermove', 5, x - d); go('pointermove', 6, x + d); } go('pointerup', 5, x - 100); go('pointerup', 6, x + 100); const is = view.find(x, y); delete c.setPointerCapture; return { times: view.size / size, off: Math.hypot(is.x - was.x, is.y - was.y) * view.size }; }, [cx, cy]);
  f.check(near(pinch.times, 2, .1) && pinch.off < 6, `two fingers bring it nearer ${JSON.stringify(pinch)}`);
  await f.turn(); await f.page.waitForTimeout(200); f.check(await f.get(() => demo.view.width === innerWidth && demo.view.height === innerHeight), 'as big as the page after a turn'); await f.shot('2');
} });
assert.equal(bad, 0);

const site = await serve(root), br = await chromium.launch({ args: ['--no-sandbox'] });
try {
  const p = await (await br.newContext({ viewport: { width: 1366, height: 768 } })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto(site.url + 'demo/mapview.html');
  const now = () => p.evaluate(() => ({ x: demo.view.x, y: demo.view.y, size: demo.view.size, long: demo.route && demo.route.length })), under = (x, y) => p.evaluate(([x, y]) => demo.view.find(x, y), [x, y]);
  const was = await under(900, 200); await p.mouse.move(900, 200); await p.mouse.wheel(0, -400); await p.waitForTimeout(60); const is = await under(900, 200);
  assert.ok((await now()).size > 1 && near(is.x, was.x, .01) && near(is.y, was.y, .01), 'the wheel brings nearer what is under the mouse');
  await p.mouse.wheel(0, 99999); await p.waitForTimeout(60); assert.ok(near((await now()).size, 1366 / 3000, 1e-6), 'no smaller than asked'); await p.mouse.wheel(0, -99999); await p.waitForTimeout(60); assert.ok(near((await now()).size, 1366 / 200, 1e-6), 'nor bigger');
  // over the river only by one of the bridges
  await p.evaluate(() => demo.view.go(600, 300, .8)); const [x, y] = await p.evaluate(() => demo.view.place(900, 500)); await p.mouse.click(x, y); assert.ok(near((await now()).long, 30 + 10 + 160 + 770 + 200, 30), `${(await now()).long}`);
  await p.mouse.move(700, 400); await p.mouse.down(); await p.mouse.move(600, 400, { steps: 4 }); const { long } = await now(); await p.mouse.up(); assert.equal((await now()).long, long, 'letting go after moving is no click');
  await p.evaluate(() => demo.view.fit([{ x: 0, y: 0 }, { x: 1200, y: 1200 }])); await p.waitForTimeout(60); const corners = await p.evaluate(() => [demo.view.place(0, 0), demo.view.place(1200, 1200)]); assert.ok(corners[0][1] >= 39 && corners[1][1] <= 768 - 39, `all of it is in the picture ${corners}`);
  if (out) await p.screenshot({ path: `${out}/mapview-desk.png` });
  assert.ok(await p.evaluate(async () => { demo.view.stop(); const { x } = demo.view, c = document.querySelector('canvas'); c.dispatchEvent(new WheelEvent('wheel', { deltaY: -100 })); demo.view.ask(); await new Promise(requestAnimationFrame); return demo.view.x === x; }), 'after stop nothing moves it'); assert.deepEqual(errs, []);
} finally { await br.close(); site.close(); }
console.log('mapview: all good');
