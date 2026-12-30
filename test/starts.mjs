// pace, startlog and device in real Chromium: a computer and a phone held both ways; a page that is really cut off (its process killed) is told from one the player left.
import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import { serve } from '../tools/fingers.mjs';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright'), root = new URL('../', import.meta.url).pathname;
const site = await serve(root), url = site.url + 'demo/starts.html', br = await chromium.launch({ args: ['--no-sandbox'] });
const shapes = { computer: { viewport: { width: 1200, height: 700 } }, upright: { viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true }, sideways: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true } };
try {
  for (const [name, shape] of Object.entries(shapes)) {
    const cx = await br.newContext(shape), phone = !!shape.hasTouch, errs = []; let p = await cx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(url);
    const press = s => phone ? p.tap(s) : p.click(s), log = () => p.evaluate(() => ({ last: demo.log.last, fails: demo.log.fails, safe: demo.log.safe }));
    // steady: the time between frames, not how many a slow test machine manages
    const middle = async list => { await p.evaluate(l => { demo[l].length = 0; }, list); await p.waitForFunction(l => demo[l].length > 6, list, { timeout: 15000 }); return p.evaluate(l => { const t = demo[l], g = t.slice(1).map((v, i) => v - t[i]).sort((a, b) => a - b); return g[g.length >> 1]; }, list); };
    const d = await p.evaluate(() => demo.device);
    assert.equal(d.isPhone, phone, name + ': phone or not'); assert.ok(phone ? ['weak', 'medium'].includes(d.tier) : d.tier === 'computer', `${name}: ${d.tier}`); assert.equal(d.level, { weak: 2, medium: 1, computer: 0 }[d.tier], name);
    assert.equal(await p.evaluate(() => demo.rate), phone ? 30 : 0, name); assert.deepEqual(await log(), { last: null, fails: 0, safe: false });
    await press('[data-rate="30"]'); const at30 = await middle('ran'); assert.ok(at30 > 29, `${name}: ${at30} ms at 30`);
    await press('#panel'); const under = await middle('drawn'); assert.ok(under > 85, `${name}: ${under} ms under a panel`); await press('#panel');
    await press('[data-rate="10"]'); const at10 = await middle('ran'); assert.ok(at10 > 90, `${name}: ${at10} ms at 10`);
    for (const b of await p.$$('button')) { const r = await b.boundingBox(); assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= shape.viewport.width && r.y + r.height <= shape.viewport.height && r.height >= 44, name + ': buttons on the screen'); }
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/starts-${name}.png` });
    await p.reload(); let l = await log(); assert.equal(l.last.open, false, name + ': a reload is the player leaving'); assert.equal(l.last.step, '遊戲中'); assert.equal(l.fails, 0);
    for (const n of [1, 2]) {
      await p.waitForFunction(() => demo.ran.length > 2); await p.waitForTimeout(300);
      const gone = new Promise(ok => p.once('crash', ok)); p.goto('chrome://crash').catch(() => {}); await gone; await p.close().catch(() => {});
      p = await cx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(url); l = await log(); assert.equal(l.last.open, true, name + ': cut off'); assert.equal(l.fails, n); assert.equal(l.safe, n >= 2);
    }
    await press('#forget'); await p.waitForFunction(() => window.demo?.log.last && !demo.log.safe); assert.equal((await log()).fails, 0);
    assert.deepEqual(errs, []); await cx.close(); console.log(`${name}: ok (30: ${at30.toFixed(1)} ms, panel: ${under.toFixed(1)} ms, 10: ${at10.toFixed(1)} ms)`);
  }
} finally { await br.close(); site.close(); }
console.log('starts: ok');
