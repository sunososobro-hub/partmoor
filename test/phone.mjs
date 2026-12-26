// The phone parts under real fingers, upright and sideways, played with the same tool the games use; then once on a computer.
import assert from 'node:assert/strict'; import { fingers, serve } from '../tools/fingers.mjs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.SHOTS, SMALL = { 'small up': [320, 480], 'small side': [667, 320] };
const bad = await fingers({ root, page: 'demo/phone.html', ready: '#act', exit: false, out, phones: { up: [390, 760], side: [844, 390], ...SMALL }, async play(f) {
  const seen = () => f.get(() => ({ taps: demo.seen.taps.length, yaw: demo.seen.yaw, held: demo.seen.held, move: demo.input.move, kind: demo.screen.kind, lift: demo.action.lift, turns: demo.seen.turns })), { W, H } = f, up = H > W; let s = await seen();
  f.check(s.kind === (up ? 'upright' : 'sideways'), 'knows how it is held');
  await f.tap(W * .8, H * .4); f.check((await seen()).taps === 1, 'tap on the right half'); await f.tap(W * .25, H * .5); f.check((await seen()).taps === 2, 'tap on the half with the stick');
  await f.swipe(W * .9, H * .3, -90); s = await seen(); f.check(s.taps === 2 && s.yaw < -.3, 'a swipe turns the view and is not a tap'); await f.swipe(W * .25, H * .5, 0, -60); f.check((await seen()).taps === 2, 'a push on the stick is not a tap');
  await f.down(W * .8, H * .4); await f.page.waitForTimeout(450); await f.up(); f.check((await seen()).taps === 2, 'a long press is not a tap');
  // drive: the same thumb that walks also drives
  const car = () => f.page.evaluate(async () => { const d = await import('../src/drive.js'), m = demo.input.move, i = d.getDriveInput(new Set(), m.x, m.y), s = d.createDriveState({ x: 0, z: 0, heading: 0 }), spec = { length: 4, width: 2, maxSpeed: 16, reverseSpeed: 4, acceleration: 4, braking: 10, drag: 1.5, turnRadius: 5, grip: 6, lean: 0 }; for (let n = 0; n < 60; n++) d.stepDrive(s, i, spec, 1 / 60, 1, () => 0); return { speed: s.speed, x: s.x }; });
  await f.down(W * .25, H * .6, 1); await f.move(W * .25, H * .6 - 60, 1); await f.page.waitForTimeout(60); let c = await car(); f.check(c.speed > 3, 'thumb up drives forward'); await f.move(W * .25 + 60, H * .6 - 30, 1); await f.page.waitForTimeout(60); c = await car(); f.check(c.x < 0, 'thumb right turns right'); await f.up(); await f.page.waitForTimeout(60); f.check((await car()).speed === 0, 'no thumb, no pedal');
  await f.down(W * .25, H * .5, 1); await f.move(W * .25, H * .5 - 60, 1); await f.tap(W * .8, H * .4, 2); await f.page.waitForTimeout(60); s = await seen(); f.check(s.taps === 3 && s.move.y > .99, 'tap while the other thumb keeps walking'); await f.up(); await f.page.waitForTimeout(60); f.check((await seen()).move.amount === 0, 'and stops');
  await f.down(W * .7, H * .4, 1); await f.down(W * .8, H * .4, 2); await f.up(1); await f.up(2); f.check((await seen()).taps === 5, 'two thumbs tapping over each other both count');
  await f.tapOn('#act'); s = await seen(); f.check(s.held === 1 && s.taps === 5, 'a button press is not a tap on the picture');
  await f.get(() => { demo.input.enabled = false; }); await f.tap(W * .8, H * .4); await f.get(() => { demo.input.enabled = true; }); f.check((await seen()).taps === 5, 'no taps while a menu has the controls switched off');
  await f.clear('#act', ['#cap', '#gauge']); if (W >= 390) f.check((await seen()).lift === 0, 'the button stays at its own height when nothing is in the way'); await f.shot('1');
  await f.get(() => { document.querySelector('#cap').textContent = '很長的字幕'.repeat(innerWidth > 600 ? 30 : 14); }); await f.page.waitForTimeout(80); await f.clear('#act', ['#cap', '#gauge']); f.check((await seen()).lift > 0, 'it moves up for a long caption'); await f.shot('2');
  await f.get(() => { document.querySelector('#cap').textContent = '短'; document.querySelector('#gauge').hidden = false; }); await f.page.waitForTimeout(80); await f.clear('#act', ['#cap', '#gauge']); await f.shot('3');
  const turns = s.turns.length; await f.turn(); s = await seen(); f.check(s.turns.length === turns + 1 && s.kind === (up ? 'sideways' : 'upright'), 'told once that the phone was turned'); await f.clear('#act', ['#cap', '#gauge']); await f.shot('4');
  await f.get(() => { document.querySelector('#gauge').hidden = true; }); await f.page.waitForTimeout(80); f.check((await seen()).lift === 0, 'and comes back down');
  // the on-screen keyboard makes an upright phone's page wider than it is high: that is not a turn
  if (f.name === 'up') { await f.turn(); await f.get(() => { const i = document.createElement('input'); i.style.position = 'fixed'; document.body.append(i); i.focus(); }); await f.page.setViewportSize({ width: W, height: 330 }); await f.page.waitForTimeout(200); f.check((await seen()).kind === 'upright', 'the keyboard is not a turn'); }
} });
assert.equal(bad, 0);

const site = await serve(root), br = await chromium.launch({ args: ['--no-sandbox'] });
try {
  const p = await (await br.newContext({ viewport: { width: 1200, height: 700 } })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto(site.url + 'demo/phone.html'); const mid = () => p.evaluate(() => { const r = document.querySelector('#act').getBoundingClientRect(); return Math.round(r.x + r.width / 2); });
  assert.equal(await p.evaluate(() => demo.screen.kind), 'computer'); assert.equal(await mid(), 600, 'with a mouse the button is in the middle');
  await p.mouse.click(900, 200); assert.equal(await p.evaluate(() => demo.seen.taps.length), 0, 'a mouse click is not a tap');
  await p.setViewportSize({ width: 600, height: 900 }); await p.waitForTimeout(200); assert.deepEqual(await p.evaluate(() => [demo.screen.kind, demo.screen.upright]), ['computer', true], 'a tall window is still a computer');
  await p.evaluate(() => dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch' }))); assert.equal(await p.evaluate(() => demo.screen.kind), 'upright', 'the first finger on a laptop with a touch screen'); assert.ok(await mid() > 400);
  assert.deepEqual(await p.evaluate(async () => (await import('../src/drive.js')).getDriveInput(new Set(['KeyW', 'KeyD']))), { throttle: 1, steer: 1, handbrake: false }, 'keys drive on a computer');
  await p.evaluate(() => { demo.action.destroy(); demo.screen.destroy(); demo.input.destroy(); }); assert.equal(await p.evaluate(() => document.querySelector('#act').style.position), ''); assert.deepEqual(errs, []);
} finally { await br.close(); site.close(); }
console.log('phone: ok');
