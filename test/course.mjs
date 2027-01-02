// From the start to the finish with marks off, from dist/ in real Chromium: demo/course.html with a thumb on the gas, phone both ways, and W on a computer.
import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import { serve } from '../tools/fingers.mjs';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright'), root = new URL('../', import.meta.url).pathname;
const site = await serve(root), br = await chromium.launch({ args: ['--no-sandbox'] });
const shapes = { computer: { viewport: { width: 1200, height: 700 } }, upright: { viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true }, sideways: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true } };
try {
  for (const [name, shape] of Object.entries(shapes)) {
    const cx = await br.newContext(shape), p = await cx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto(site.url + 'demo/course.html'); await p.waitForFunction(() => window.demo);
    if (shape.hasTouch) { const { x, y, width, height } = await p.locator('.my-gas').boundingBox(), cdp = await cx.newCDPSession(p); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + width / 2, y: y + height / 2 }] }); } else await p.keyboard.down('KeyW');
    await p.waitForFunction(() => demo.run.at > 12); const at = await p.locator('#now').boundingBox(); assert.ok(at.x >= 0 && at.x + at.width <= shape.viewport.width && at.y >= 0, name + ': on the screen');
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/course-${name}.png` });
    // the rest by places: over the line and back once, round the corner through the gap, to the end
    const result = await p.evaluate(() => { demo.held = true; const { bike } = demo, go = (x, z) => { const [ax, az] = [bike.x, bike.z], count = Math.ceil(Math.hypot(x - ax, z - az) / .25); for (let i = 1; i <= count; i++) { Object.assign(bike, { x: ax + (x - ax) * i / count, z: az + (z - az) * i / count, heading: Math.atan2(x - ax, z - az), speed: 0 }); demo.step(.02, { throttle: 0, steer: 0, handbrake: false }); } };
      bike.heading = 0; for (const place of [[-1.5, 60], [1.5, 70], [-1.5, 80], [-1.5, 158.5], [-88.5, 158.5], [-91.5, 166], [-91.5, 399]]) go(...place); demo.draw(); return demo.result; });
    assert.equal(result.isDone, true); assert.equal(result.faults.find(one => one.name === 'line').times, 1); assert.equal(result.score, 100 - result.faults.reduce((sum, one) => sum + one.points, 0)); assert.equal(result.score, 95); assert.deepEqual(errs, []);
    await cx.close(); console.log(name + ': ok');
  }
} finally { await br.close(); site.close(); }
console.log('course: ok');
