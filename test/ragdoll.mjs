// demo/ragdoll.html under real fingers, upright and sideways, and with keys on a computer: four people knocked down, at rest, up again. Also what four cost on a slow phone.
import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises'; import { fingers, serve } from '../tools/fingers.mjs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright'), root = new URL('../', import.meta.url).pathname, out = process.env.SHOTS;
const three = await readFile(process.env.THREE_MIN || createRequire(import.meta.url).resolve('three/build/three.min.js'), 'utf8'), body = { body: three, contentType: 'text/javascript' };
// ?still: the page moves only when told to, so a slow machine sees the same fall as a fast one. The controls are the real ones
const go = seconds => { for (let i = 0; i < seconds * 60; i++) demo.move(1 / 60); demo.draw(); return demo.dolls.all.map(d => d.state); };
/** the lowest of the drawn bones against the ground under it */
const deepest = () => Math.min(...demo.men.flatMap(m => m.body.bones.slice(1).map((b, i) => { const o = (i + 1) * 12, M = m.bones, p = [0, 4, 8].map((r, k) => M[o + r] * b.at[0] + M[o + r + 1] * b.at[1] + M[o + r + 2] * b.at[2] + M[o + r + 3] + [m.x, m.y, m.z][k]); return p[1] - demo.ground(p[0], p[2], p[1]); })));

const site = await serve(root), url = site.url + 'demo/ragdoll.html';
const bad = await fingers({ url: 'about:blank', exit: false, out, phones: { up: [390, 760], side: [844, 390], 'small up': [320, 480], 'small side': [667, 320] }, async play(f) {
  const { W, H, page } = f; await page.route('**/three.min.js', r => r.fulfill(body)); await page.goto(url + '?still'); await page.waitForSelector('#many'); await f.get(() => { window.ups = 0; document.querySelector('#up').addEventListener('pointerdown', () => { ups++; }); });
  const felt = want => page.waitForFunction(want, null, { timeout: 30000, polling: 30 });
  await f.clear('#hit', ['#t', '#top']); await f.shot('ragdoll-1');
  await f.tapOn('#hit'); await felt(() => demo.dolls.all.length === 4); f.check((await f.get(go, .5)).every(s => s === 'falling'), 'the button knocks all four down'); await f.shot('ragdoll-2');
  await f.tapOn('#up'); await felt(() => ups === 1); f.check((await f.get(go, 7)).every(s => s === 'lying'), 'they come to rest, and cannot get up while they fall'); f.check(await f.get(deepest) > -.01, 'nobody is under the ground'); await f.shot('ragdoll-3');
  const before = await f.get(() => camera.position.x); await f.swipe(W * .5, H * .55, -W * .3, 0); await f.get(go, .02); f.check(Math.abs(await f.get(() => camera.position.x) - before) > .3, 'a drag looks around');
  await f.tapOn('#up'); await felt(() => ups === 2); f.check((await f.get(go, 1)).every(s => s === 'rising'), 'getting up'); await f.shot('ragdoll-4'); f.check((await f.get(go, 1.2)).every(s => s === 'up'), 'and standing');
  await f.tapOn('#place'); await felt(() => demo.place === 1); await f.tapOn('#force'); await felt(() => demo.force === 2); await f.tapOn('#hit'); await felt(() => demo.dolls.all.length === 4); await f.get(go, 9); f.check(await f.get(() => demo.dolls.moving) === 0, 'also on the slope'); f.check(await f.get(deepest) > -.03, 'nobody is in the slope'); await f.shot('ragdoll-5');
  await f.turn(); await f.get(go, .1); await f.clear('#hit', ['#t', '#top']);
} });

const br = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), errs = [];
try {
  assert.equal(bad, 0);
  const page_ = await br.newContext({ viewport: { width: 1200, height: 700 } }), p = await page_.newPage(), shot = n => out && p.screenshot({ path: `${out}/computer-ragdoll-${n}.jpg`, type: 'jpeg', quality: 86 }); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); await p.route('**/three.min.js', r => r.fulfill(body)); await p.route('**/favicon.ico', r => r.fulfill({ status: 204 })); await p.goto(url + '?still');
  for (const [i, name] of [[0, 'flat'], [1, 'slope'], [2, 'grass']]) { await p.keyboard.press('Space'); await p.evaluate(go, .55); await shot(name + '-1'); const s = await p.evaluate(go, 9); assert.ok(s.length === 4 && s.every(v => v === 'lying'), `${name}: ${s}`); assert.ok(await p.evaluate(deepest) > -.04, name); await shot(name + '-2'); await p.keyboard.press('KeyE'); await p.evaluate(go, .9); await shot(name + '-3'); await p.evaluate(go, 1.3); assert.ok((await p.evaluate(go, 0)).every(v => v === 'up')); assert.equal(await p.evaluate(() => demo.place), i); await p.click('#place'); }
  // what four cost, without the drawing, on this machine and on one six times as slow. The limit is loose: the machine that runs this is shared
  const cost = () => { const all = []; for (let r = 0; r < 12; r++) { demo.home(); demo.hit(); for (let i = 0; i < 90; i++) { const t = performance.now(); demo.dolls.update(1 / 60); if (r > 3) all.push(performance.now() - t); } } all.sort((a, b) => a - b); return { mean: all.reduce((a, b) => a + b) / all.length, worst: all[Math.floor(all.length * .99)] }; };
  const say = c => `mean ${c.mean.toFixed(2)} ms, 99 of 100 under ${c.worst.toFixed(2)} ms`, fast = await p.evaluate(cost), cdp = await page_.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 }); const slow = await p.evaluate(cost); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); console.log(`four bodies falling: ${say(fast)}; six times slower: ${say(slow)}`); assert.ok(slow.mean < 8, 'too slow for a phone');
  // and by itself, as a player opens it
  await p.goto(url); await p.keyboard.press('Space'); await p.waitForFunction(() => demo.dolls.all.some(d => d.time > .3), null, { timeout: 60000 }); assert.deepEqual(errs, []);
} finally { await br.close(); site.close(); }
console.log('ragdoll: ok');
