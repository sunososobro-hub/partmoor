// The list of sounds under real fingers, upright and sideways, then on a computer. The library is answered from here:
// every file of it is a short beep, so nothing is asked of the network.
import assert from 'node:assert/strict'; import { fingers, serve } from '../tools/fingers.mjs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.SHOTS;
// demo/soundlist.html, dist/sound.js, dist/assets.js, dist/soundlist.js
const beep = (() => { const n = 2205, b = Buffer.alloc(44 + n * 2); b.write('RIFF'); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(22050, 24); b.writeUInt32LE(44100, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 4) * 2e4), 44 + i * 2); return b; })();
const names = ['steps/step_road_1', 'steps/step_road_2', 'steps/step_road_3', 'steps/step_road_4', 'zombie/groan_1', 'zombie/groan_1_low', 'zombie/groan_1_high', 'doors/door_slam'];
const files = Object.fromEntries(names.map((n, i) => [`base/sfx/${n}.wav`, `${i}.wav`]));
const library = page => page.route('https://models.jovenven.com/**', route => route.fulfill(route.request().url().endsWith('.json')
  ? { json: { ref: 'test', files }, headers: { 'access-control-allow-origin': '*' } } : { body: beep, contentType: 'audio/wav', headers: { 'access-control-allow-origin': '*' } }));
const site = await serve(root);
const ready = () => window.demo?.seen.ready.length === 3;

const bad = await fingers({ url: site.url + 'demo/soundlist.html', exit: false, out, phones: { up: [390, 760], side: [844, 390], 'small up': [320, 480], 'small side': [667, 320] }, async play(f) {
  await library(f.page); await f.page.reload();
  await f.tapOn('#step_road'); await f.page.waitForFunction(ready, null, { timeout: 15000 });
  f.check(true, 'a tap wakes the sound and every name of the list arrives'); await f.shot('1');
  for (const id of ['step_road', 'groan', 'door_slam']) { await f.tapOn('#' + id); await f.page.waitForTimeout(60); }
  f.check(await f.get(() => demo.seen.played.slice(-3).every(([, heard]) => heard)), 'each is heard close by');
  await f.get(() => { document.getElementById('far').value = 60; });
  await f.tapOn('#groan'); f.check(await f.get(() => demo.seen.played.at(-1)[1] === false), 'past its range the groan is not played');
  await f.tapOn('#door_slam'); f.check(await f.get(() => demo.seen.played.at(-1)[1] === true), 'one with no range of its own still is');
} });
const br = await chromium.launch({ args: ['--no-sandbox'] });
try {
  const p = await (await br.newContext({ viewport: { width: 1200, height: 700 } })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await library(p); await p.goto(site.url + 'demo/soundlist.html');
  await p.click('#door_slam'); await p.waitForFunction(ready, null, { timeout: 15000 }); await p.click('#door_slam');
  assert.equal(await p.evaluate(() => demo.seen.played.at(-1)[1]), true); assert.deepEqual(await p.evaluate(() => demo.list.missing), []);
  if (out) await p.screenshot({ path: `${out}/desk.png` }); assert.deepEqual(errs, []);
} finally { await br.close(); site.close(); }
assert.equal(bad, 0);
console.log('soundlist: ok');
