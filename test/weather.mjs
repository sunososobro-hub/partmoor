// dist/weather.js in real Chromium over the real server/weather.js, on a computer and a phone held both ways: demo/weather.html. Outside is made up (test/openmeteo.js).
import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import { serve } from '../tools/fingers.mjs';
import { weather } from '../server/weather.js'; import { fakeD1 } from './d1.js'; import { fakeOpenMeteo } from './openmeteo.js';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright'), root = new URL('../', import.meta.url).pathname;
const site = await serve(root), om = await fakeOpenMeteo(), br = await chromium.launch({ args: ['--no-sandbox'] });
const shapes = { computer: { viewport: { width: 1200, height: 700 } }, upright: { viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true }, sideways: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true } };
try {
  for (const [name, shape] of Object.entries(shapes)) for (const up of [true, false]) {
    const cx = await br.newContext(shape), p = await cx.newPage(), errs = [], db = fakeD1(); let asked = 0; p.on('pageerror', e => errs.push(e.message));
    await p.route('**/api/weather?*', async route => { asked++; if (!up) return route.fulfill({ status: 503, body: 'down' }); const r = await weather(new Request(route.request().url()), db, { game: 'demo', seaUrl: om.seaUrl, landUrl: om.landUrl }); await route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: await r.text() }); });
    await p.goto(site.url + 'demo/weather.html'); const read = () => p.evaluate(() => demo.shown.map(s => ({ ...s.w.values, live: s.w.live })));
    if (up) {
      await p.waitForFunction(() => demo.shown.every(s => s.w.live)); const before = await read(); assert.ok(before[0].windSpeed < 8.4, name + ': glides'); await p.waitForFunction(was => demo.shown[0].w.values.windSpeed > was + 1, before[0].windSpeed); await p.evaluate(() => { for (const s of demo.shown) s.w.jump(); });
      const [sea, land] = await read(); assert.equal(sea.windSpeed, 8.5); assert.equal(sea.swellFrom, 95); assert.equal(land.temperature, -3.5); assert.equal(await p.locator('a:visible', { hasText: 'Weather data by Open-Meteo.com' }).count(), 2, name + ': the source is shown');
    } else {
      await p.waitForTimeout(700); const [sea, land] = await read(); assert.deepEqual([sea.live, sea.windSpeed, land.live, land.temperature], [false, 5, false, 2]); assert.equal(await p.locator('a:visible').count(), 0); assert.ok((await p.textContent('#all')).includes('不是即時'));
    }
    assert.ok(asked <= 2, `${name}: asked ${asked} times`); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': fits the width');
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/weather-${name}-${up ? 'live' : 'own'}.png` });
    assert.deepEqual(errs, []); await cx.close(); console.log(`${name}, ${up ? 'live' : 'no server'}: ok`);
  }
} finally { await br.close(); site.close(); om.close(); }
console.log('weather: ok');
