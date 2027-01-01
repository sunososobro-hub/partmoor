// The menu over a game under real fingers, upright and sideways, then on a computer with a mouse and keys.
import assert from 'node:assert/strict'; import { fingers, serve } from '../tools/fingers.mjs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.SHOTS;
const bad = await fingers({ root, page: 'demo/menu.html', ready: '#gear', exit: false, out, phones: { up: [390, 760], side: [844, 390], 'small up': [320, 480], 'small side': [667, 320] }, async play(f) {
  const state = () => f.get(() => ({ open: demo.menu.isOpen, paused: demo.seen.paused, on: demo.input.enabled, done: demo.seen.done, level: demo.quality.level, auto: demo.quality.auto }));
  // every shown button can be brought under the thumb and pressed: nothing over it, nothing off the sides
  const reach = async what => {
    const lost = await f.get(() => [...demo.menu.element.querySelectorAll('button,a,input')].filter(e => e.getClientRects().length).filter(e => {
      e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return r.left < -1 || r.right > innerWidth + 1 || r.height < 39 || !(hit === e || e.contains(hit));
    }).map(e => e.textContent));
    f.check(!lost.length, `${what}: every button can be pressed ${lost}`);
    await f.get(() => { demo.menu.element.scrollTop = 0; });
  };
  const press = async (label) => { const at = await f.get(label => { const e = [...demo.menu.element.querySelectorAll('button')].find(e => e.textContent === label && e.getClientRects().length); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, label); await f.tap(...at); };
  await f.tapOn('#gear'); let s = await state(); f.check(s.open && s.paused && !s.on, 'opens, pauses, takes the controls');
  f.check(!(await f.page.locator('.pm-keys').isVisible()), 'no keys for fingers');
  f.check(await f.page.locator('.pm-link').count() === 1, 'a link without an address is left out');
  f.check(!(await f.page.getByRole('button', { name: '全螢幕' }).isVisible()), 'the rest waits behind 更多');
  f.check(await f.get(() => demo.menu.element.classList.contains('pm-wide')) === (f.W > f.H), 'two columns sideways, one upright');
  await reach('folded'); await f.shot('1');
  await press('低'); s = await state(); f.check(s.level === 2 && !s.auto && s.open, 'picks a picture quality and stays');
  await press('自動'); f.check((await state()).auto, 'and back to auto');
  await press('靜音'); f.check(await f.page.getByRole('button', { name: '開聲音' }).count() === 1 && (await state()).open, 'a kept button is drawn anew');
  await press('更多'); await reach('unfolded');
  f.check(await f.get(() => [...demo.menu.element.querySelectorAll('.pm-grid button')].filter(e => e.getClientRects().length).map(e => e.textContent).slice(-2).join()) === '顯示幀率,複製效能紀錄', 'frame rate and timing lie at the very bottom');
  await f.shot('2');
  await press('全螢幕'); s = await state(); f.check(!s.open && !s.paused && s.on && s.done.includes('全螢幕'), 'a button closes, unpauses, gives the controls back');
  await f.tapOn('#gear'); f.check(!(await f.page.getByRole('button', { name: '全螢幕' }).isVisible()), 'folded again next time');
  await press('繼續'); s = await state(); f.check(!s.open && !s.paused, '繼續 goes back to the game');
  await f.tapOn('#gear'); const turned = await f.turn(); await f.page.waitForTimeout(200); f.check(await f.get(() => demo.menu.element.classList.contains('pm-wide') === (innerWidth > innerHeight)), 'laid out anew after a turn');
  await reach('turned'); await f.shot('3');
} });
assert.equal(bad, 0);

const site = await serve(root), br = await chromium.launch({ args: ['--no-sandbox'] });
try {
  const p = await (await br.newContext({ viewport: { width: 1200, height: 800 } })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto(site.url + 'demo/menu.html');
  const state = () => p.evaluate(() => [demo.menu.isOpen, demo.seen.paused, demo.seen.keys]);
  await p.click('#gear'); assert.deepEqual(await state(), [true, true, 0]);
  assert.ok(await p.locator('.pm-keys').isVisible(), 'keys for a computer'); if (out) await p.screenshot({ path: `${out}/desk.png` });
  assert.equal(await p.evaluate(() => document.activeElement.textContent), '繼續Esc');
  // a wide screen with a mouse: three columns, everything in sight without 「更多」
  const desk = () => p.evaluate(() => {
    const m = demo.menu.element, shown = e => !!e?.getClientRects().length, cols = [...m.querySelectorAll('.pm-panel')].filter(shown).map(e => e.getBoundingClientRect());
    return { desk: m.classList.contains('pm-desk'), cols: cols.length, row: cols.every((r, i) => !i || (r.top === cols[0].top && r.left >= cols[i - 1].right)),
      fits: m.scrollHeight <= m.clientHeight && m.scrollWidth <= m.clientWidth, full: [...m.querySelectorAll('button')].some(e => e.textContent === '全螢幕' && shown(e)),
      compass: shown(m.querySelector('.pm-dial')), places: m.querySelectorAll('.pm-places button').length, mice: m.querySelectorAll('.pm-keys svg').length,
      now: m.querySelector('.pm-now')?.textContent || '', goto: m.querySelectorAll('input').length };
  });
  for (const [width, height] of [[1366, 768], [1920, 1080], [1200, 800]]) {
    await p.setViewportSize({ width, height }); await p.waitForTimeout(100);
    assert.deepEqual(await desk(), { desk: true, cols: 3, row: true, fits: true, full: true, compass: true, places: 4, mice: 2, now: '目前套用：高', goto: 1 }, `${width}x${height}`);
    if (out) await p.screenshot({ path: `${out}/desk-${width}.png` });
  }
  await p.getByRole('radio', { name: '低' }).click(); assert.equal((await desk()).now, '目前套用：低');
  await p.getByRole('radio', { name: '自動' }).click();
  await p.getByRole('button', { name: '收起' }).click(); assert.equal((await desk()).full, false, '收起 folds');
  await p.getByRole('button', { name: '更多' }).click(); assert.equal((await desk()).full, true);
  await p.setViewportSize({ width: 700, height: 800 }); await p.waitForTimeout(100);
  assert.deepEqual(await desk(), { desk: false, cols: 0, row: true, fits: true, full: false, compass: false, places: 0, mice: 0, now: '', goto: 1 }, 'a narrow window is the plain menu');
  await p.setViewportSize({ width: 1200, height: 800 }); await p.waitForTimeout(100); assert.equal((await desk()).cols, 3);
  await p.getByLabel('去哪裡').click(); await p.keyboard.type('abc def'); await p.keyboard.press('Enter');
  assert.deepEqual(await p.evaluate(() => [demo.seen.done, demo.seen.keys, demo.menu.isOpen]), [['goto:abc def'], 0, true], 'typed in the menu, unheard by the game');
  await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('KeyV'); assert.equal((await state())[2], 0, 'a key of the game does nothing under the menu');
  await p.keyboard.press('Escape'); assert.deepEqual((await state()).slice(0, 2), [false, false], 'Esc closes');
  await p.keyboard.press('KeyV'); assert.equal((await state())[2], 1, 'and the keys are the game’s again');
  await p.evaluate(() => { demo.menu.open(); demo.menu.update({ title: '另一座島', colors: { accent: '#ff0000' } }); });
  assert.deepEqual(await p.evaluate(() => [demo.menu.element.querySelector('h2').textContent, getComputedStyle(demo.menu.element.querySelector('.pm-resume')).backgroundColor]), ['另一座島', 'rgb(255, 0, 0)']);
  // a game without `panels` keeps the plain menu on the widest screen
  await p.evaluate(() => demo.menu.update({ panels: null }));
  assert.deepEqual(await p.evaluate(() => [demo.menu.element.classList.contains('pm-desk'), demo.menu.element.querySelector('.pm-resume').textContent]), [false, '繼續']);
  await p.evaluate(() => demo.menu.destroy()); assert.deepEqual(await p.evaluate(() => [demo.seen.paused, demo.input.enabled, document.querySelectorAll('.pm-menu').length]), [false, true, 0]);
  assert.deepEqual(errs, []);
  const tablet = await (await br.newContext({ viewport: { width: 1366, height: 1024 }, hasTouch: true, isMobile: true })).newPage(); await tablet.goto(site.url + 'demo/menu.html'); await tablet.tap('#gear');
  assert.equal(await tablet.evaluate(() => demo.menu.element.classList.contains('pm-desk')), false, 'fingers get no columns');
} finally { await br.close(); site.close(); }
console.log('menu: ok');
