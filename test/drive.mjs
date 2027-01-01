// demo/drive.html under real fingers, upright and sideways, and with keys on a computer: car and motorbike, new feel and old.
import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises'; import { fingers, serve } from '../tools/fingers.mjs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright'), root = new URL('../', import.meta.url).pathname, out = process.env.SHOTS;
const three = await readFile(process.env.THREE_MIN || createRequire(import.meta.url).resolve('three/build/three.min.js'), 'utf8'), body = { body: three, contentType: 'text/javascript' };
// ?still: the page moves only when told to, so a slow machine sees the same drive as a fast one. The controls are the real ones
const go = seconds => { for (let i = 0; i < seconds * 60; i++) demo.drive(1 / 60); demo.draw(); const { x, z, speed, heading, lean, slide = 0, roll = 0 } = demo.state; return { x, z, speed, heading, lean, slide, roll, wide: demo.cam.wide, last: demo.last?.hit }; };

const site = await serve(root), url = site.url + 'demo/drive.html';
const bad = await fingers({ url: 'about:blank', exit: false, out, phones: { up: [390, 760], side: [844, 390], 'small up': [320, 480], 'small side': [667, 320] }, async play(f) {
  const { W, H, page } = f; await page.route('**/three.min.js', r => r.fulfill(body)); await page.goto(url + '?still'); await page.waitForSelector('#ride');
  // until the page has felt the fingers: the browser hands over a moving finger only with its next picture, and on a slow machine that takes longer than any fixed wait
  const felt = want => page.waitForFunction(want, null, { timeout: 30000, polling: 30 });
  const stickX = W * .22, stickY = H * .7;
  await f.clear('#brake', ['#t', '#top']); await f.shot('drive-1');
  await f.down(stickX, stickY, 1); await f.move(stickX, stickY - 60, 1); await felt(() => demo.control().throttle > .9); let s = await f.get(go, 1.5); f.check(s.speed > 6 && Math.abs(s.x) < .01, 'thumb up drives straight on');
  await f.move(stickX + 45, stickY - 45, 1); await felt(() => demo.control().steer > .5); s = await f.get(go, .7); f.check(s.x < -.2 && s.roll < -.01, 'thumb right turns right and the body leans out'); await f.shot('drive-2');
  await f.down(...await f.middle('#brake'), 2); await felt(() => demo.control().handbrake); s = await f.get(go, .5); f.check(s.slide > .8, `the other thumb pulls the handbrake: it slides ${s.slide.toFixed(1)}`); await f.shot('drive-3'); await f.up(); await felt(() => !demo.control().handbrake && demo.control().throttle === 0);
  f.check(!(await f.get(() => demo.control().handbrake)) && (await f.get(() => demo.control().throttle)) === 0, 'and lets go of both');
  await f.tapOn('#home'); await f.tapOn('#ride'); await f.down(stickX, stickY, 1); await f.move(stickX + 40, stickY - 48, 1); await felt(() => demo.control().steer > .5); s = await f.get(go, 2); f.check(await f.get(() => demo.kind) === 'bike' && s.lean > .2, 'the motorbike leans into the bend'); await f.shot('drive-4'); await f.up();
  // the third one leans before it turns. A fast machine is here within 300 ms of the last tap on this button: that is a double tap, and no click
  await felt(() => demo.control().throttle === 0 && demo.control().steer === 0); await page.waitForTimeout(450);
  await f.tapOn('#ride'); await felt(() => demo.kind === 'moto'); await f.down(stickX, stickY, 1); await f.move(stickX, stickY - 60, 1); await felt(() => demo.control().throttle > .9 && Math.abs(demo.control().steer) < .05); await f.get(go, 1.5); await f.move(stickX + 52, stickY - 30, 1); await felt(() => demo.control().steer > .6);
  const first = await f.get(go, .1), then = await f.get(go, .9); f.check(await f.get(() => demo.kind) === 'moto' && first.lean > .01 && Math.abs(first.heading) < .01 && then.lean > .25 && then.heading < -.15, `the motorcycle leans, then turns: ${first.lean.toFixed(2)} ${first.heading.toFixed(3)}, ${then.lean.toFixed(2)} ${then.heading.toFixed(2)}`); await f.shot('drive-6');
  await f.turn(); await f.get(go, .1); await f.clear('#brake', ['#t', '#top']); await f.shot('drive-5');
} });

const br = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), errs = [];
try {
  assert.equal(bad, 0);
  const p = await (await br.newContext({ viewport: { width: 1200, height: 700 } })).newPage(), shot = n => out && p.screenshot({ path: `${out}/computer-drive-${n}.jpg`, type: 'jpeg', quality: 86 }); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); await p.route('**/three.min.js', r => r.fulfill(body)); await p.route('**/favicon.ico', r => r.fulfill({ status: 204 })); await p.goto(url + '?still');
  assert.equal(await p.isVisible('#brake'), false, 'no thumb button with a mouse');
  await p.keyboard.down('KeyW'); let s = await p.evaluate(go, 2.4); assert.ok(s.speed > 10 && s.wide > 1.5, JSON.stringify(s)); await p.keyboard.down('KeyD'); s = await p.evaluate(go, .8); assert.ok(s.x < -.2); await shot(1); await p.keyboard.down('Space'); s = await p.evaluate(go, .7); assert.ok(s.slide > 1.2, `${s.slide}`); await shot(2); await p.keyboard.up('Space'); await p.keyboard.up('KeyD'); await p.keyboard.up('KeyW');
  // straight at the first pole: thrown back with the new feel, stopped dead with the old one
  const crash = () => p.evaluate(() => { demo.home(); demo.state.speed = 15; let back = 0, shook = 0; for (let i = 0; i < 260; i++) { demo.drive(1 / 60); back = Math.min(back, demo.state.speed); shook = Math.max(shook, Math.hypot(demo.cam.x, demo.cam.y)); if (demo.last && demo.last.hit > 1) window.when ??= i; if (i === window.when + 4) demo.draw(); } return { back, shook, hit: demo.last?.hit }; });
  let c = await crash(); assert.ok(c.hit > 8 && c.back < -2 && c.shook > .05, JSON.stringify(c)); await p.click('#feel'); c = await crash(); assert.ok(c.hit > 8 && c.back === 0 && c.shook === 0, JSON.stringify(c)); await p.click('#feel');
  await p.click('#ride'); await p.keyboard.down('KeyW'); await p.keyboard.down('KeyA'); s = await p.evaluate(go, 1.6); assert.ok(s.lean < -.3); await shot(3); await p.keyboard.up('KeyA'); await p.keyboard.up('KeyW');
  await p.evaluate(() => { Object.assign(demo.state, { x: -46, z: -30, heading: 0, speed: 12 }); }); await p.keyboard.down('KeyW'); s = await p.evaluate(go, 1.6); await shot(4); await p.keyboard.up('KeyW'); assert.ok(await p.evaluate(() => demo.state.grade) > .1, 'uphill');
  await p.click('#ride'); await p.evaluate(() => demo.home()); await p.keyboard.down('KeyW'); await p.evaluate(go, 1.5); await p.keyboard.up('KeyW'); await p.keyboard.down('KeyD'); const a = await p.evaluate(go, .1); s = await p.evaluate(go, .9); assert.ok(a.lean > 0 && Math.abs(a.heading) < .01 && s.lean > .5 && s.heading < -.3, JSON.stringify([a, s])); await shot(5); await p.keyboard.up('KeyD');
  // and by itself, as a player opens it
  await p.goto(url); await p.keyboard.down('KeyW'); await p.waitForFunction(() => demo.state.speed > 3, null, { timeout: 60000 }); await p.keyboard.up('KeyW'); assert.deepEqual(errs, []);
} finally { await br.close(); site.close(); }
console.log('drive: ok');
