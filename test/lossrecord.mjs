// scrub and lossrecord from dist/ in real Chromium, on a computer and a phone held both ways: demo/lossrecord.html.
import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import { serve } from '../tools/fingers.mjs';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright'), root = new URL('../', import.meta.url).pathname;
const site = await serve(root), br = await chromium.launch({ args: ['--no-sandbox'] });
const shapes = { computer: { viewport: { width: 1200, height: 700 } }, upright: { viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true }, sideways: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true } };
try {
  for (const [name, shape] of Object.entries(shapes)) {
    const cx = await br.newContext(shape), p = await cx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto(site.url + 'demo/lossrecord.html');
    await (shape.hasTouch ? p.tap('#lose') : p.click('#lose'));
    await p.reload(); const text = await p.textContent('#t');
    assert.ok(text.includes('畫面斷掉的紀錄') && text.includes('textureMB 128'), name + ': kept over a reload');
    for (const s of ['zzfake', 'example.com', '25.03', '121.56', '0900000000']) assert.ok(!text.includes(s), `${name}: ${s}`);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': fits the width');
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/lossrecord-${name}.png` });
    assert.deepEqual(errs, []); await cx.close(); console.log(name + ': ok');
  }
} finally { await br.close(); site.close(); }
console.log('lossrecord: ok');
