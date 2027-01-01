// One weather state (dist/weatherstate.js) moving the rain, dust, clouds and wet ground of demo/weatherstate.html in real Chromium: fine, raining, and after the rain,
// on a computer and a phone held both ways. Needs playwright and three.js r128 (THREE_MIN). SHOTS=<folder> keeps the pictures.
import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import { readFile } from 'node:fs/promises'; import { serve } from '../tools/fingers.mjs';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright'), site = await serve(new URL('../', import.meta.url).pathname);
const three = await readFile(process.env.THREE_MIN || createRequire(import.meta.url).resolve('three/build/three.min.js'));
const br = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), phone = { hasTouch: true, isMobile: true };
const shapes = { computer: { viewport: { width: 960, height: 540 } }, upright: { viewport: { width: 390, height: 760 }, ...phone }, sideways: { viewport: { width: 844, height: 390 }, ...phone } };
try {
  for (const [name, shape] of Object.entries(shapes)) {
    const p = await (await br.newContext(shape)).newPage(), bad = []; p.setDefaultTimeout(90000); p.on('pageerror', e => bad.push(e.message)); p.on('console', m => { if (m.type() === 'error' || /THREE|shader/i.test(m.text())) bad.push(m.text().slice(0, 500)); });
    await p.route('**/three.min.js', r => r.fulfill({ body: three, contentType: 'text/javascript' })); await p.goto(site.url + 'demo/weatherstate.html?still=1');
    const press = w => shape.hasTouch ? p.locator(`[data-w=${w}]`).tap() : p.locator(`[data-w=${w}]`).click();
    // what the weather says, what the parts do with it, and how bright the ground in front and the sky above are
    const look = async (shot, seconds) => { const calls = await p.evaluate(t => demo.run(t), seconds); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/weatherstate-${name}-${shot}.png` });
      return { calls, ...await p.evaluate(() => { const g = demo.R.getContext(), w = g.drawingBufferWidth, h = g.drawingBufferHeight, mean = (y, n) => { const d = new Uint8Array(w * n * 4); g.readPixels(0, y, w, n, g.RGBA, g.UNSIGNED_BYTE, d); let s = [0, 0, 0]; for (let i = 0; i < d.length; i++) if (i % 4 < 3) s[i % 4] += d[i]; return s.map(x => x / w / n); };
        const u = demo.rain.object.material.uniforms; return { ...demo.s, wind: [...demo.s.wind], drops: demo.rain.object.visible, amount: u.uAmount.value, lean: u.uLean.value.x, windOfDust: demo.air.wind === demo.s.wind, ground: mean(Math.round(h * .24), 20), sky: mean(Math.round(h * .9), 20) }; }) }; };
    const fine = await look('1-fine', 4); await press('storm'); const wet = await look('2-rain', 24); await press('cloudy'); const after = await look('3-after', 23), dry = await look('4-dry', 400);
    assert.equal(fine.drops, false); assert.equal(fine.wetness, 0); assert.ok(wet.drops && wet.rain > .95 && wet.amount === wet.rain, `${name}: rains ${wet.rain}`); assert.ok(wet.wetness > .8);
    assert.ok(wet.wind[0] > 3 && wet.lean < 0, 'wind out of the west blows east, and the streaks lean against it'); assert.ok(wet.windOfDust, 'the dust blows with the very same wind');
    assert.equal(after.drops, false, 'the rain has stopped'); assert.ok(after.wetness > .15 && after.wetness < wet.wetness, `${name}: still wet ${after.wetness}`); assert.equal(dry.wetness, 0);
    assert.deepEqual(bad, []); const sum = c => c[0] + c[1] + c[2]; assert.ok(sum(wet.ground) < sum(fine.ground) * .9, `${name}: wet ground is darker: ${wet.ground} / ${fine.ground}`); assert.ok(fine.sky[2] - fine.sky[0] > wet.sky[2] - wet.sky[0] + 15, `${name}: less blue: ${fine.sky} / ${wet.sky}`);
    assert.equal(wet.calls, fine.calls + 1, 'the rain is one drawing call'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('button')].every(b => { const r = b.getBoundingClientRect(); return r.height >= 44 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })), name + ': the buttons fit');
    assert.deepEqual(bad, []); await p.context().close(); console.log(`${name}: ok (${fine.calls} and ${wet.calls} draw calls)`);
  }
} finally { await br.close(); site.close(); }
console.log('weatherstate: ok');
