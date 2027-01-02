// The bends ahead and the helping hand, from dist/ in real Chromium: demo/bends.html with a thumb on the gas, phone both ways, and W on a computer.
import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import { serve } from '../tools/fingers.mjs';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright'), root = new URL('../', import.meta.url).pathname;
const site = await serve(root), br = await chromium.launch({ args: ['--no-sandbox'] });
const shapes = { computer: { viewport: { width: 1200, height: 700 } }, upright: { viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true }, sideways: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true } };
try {
  for (const [name, shape] of Object.entries(shapes)) {
    const cx = await br.newContext(shape), p = await cx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto(site.url + 'demo/bends.html'); await p.waitForFunction(() => window.demo);
    if (shape.hasTouch) { const { x, y, width, height } = await p.locator('.my-gas').boundingBox(), cdp = await cx.newCDPSession(p); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + width / 2, y: y + height / 2 }] }); } else await p.keyboard.down('KeyW');
    await p.waitForFunction(() => demo.bike.speed > 1); await p.evaluate(() => demo.run(3));
    assert.ok(await p.isVisible('#sign'), name + ': the sign is up before the bend'); const at = await p.locator('#sign').boundingBox(); assert.ok(at.x >= 0 && at.x + at.width <= shape.viewport.width && at.y >= 0, name + ': on the screen');
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/bends-${name}.png` });
    await p.evaluate(() => demo.run(28)); const { aside, speed } = await p.evaluate(() => ({ aside: demo.seen.aside, speed: demo.bike.speed }));
    assert.ok(aside < 3.2, `${name}: on the road through all bends with the gas held, ${aside} m`); assert.ok(speed > 3); assert.deepEqual(errs, []);
    await p.evaluate(() => { document.querySelector('#help input').checked = false; Object.assign(demo.bike, { x: -1.1, z: 2, heading: 0, speed: 0 }); demo.seen.aside = 0; demo.run(9); }); assert.ok(await p.evaluate(() => demo.seen.aside) > 6, name + ': without help it runs wide');
    await cx.close(); console.log(name + ': ok');
  }
} finally { await br.close(); site.close(); }
console.log('bends: ok');
