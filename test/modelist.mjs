// The mode list of a home page under real fingers, upright and sideways, then on a computer with a mouse and keys (demo/modelist.html, dist/modelist.js).
import assert from 'node:assert/strict'; import { fingers, serve } from '../tools/fingers.mjs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.SHOTS;
// whether the row is wholly inside the list, and what it is
const inside = id => { const list = demo.modes.element.querySelector('.pm-modes-list').getBoundingClientRect(), r = demo.modes.element.querySelector(`[data-stat=home-${id}]`).getBoundingClientRect(); return r.top >= list.top - 1 && r.bottom <= list.bottom + 1 && r.height >= 43; };
const bad = await fingers({ root, page: 'demo/modelist.html?more=8', ready: '.pm-mode', exit: false, out, phones: { up: [390, 760], side: [844, 390], 'small up': [320, 480], 'small side': [667, 320] }, async play(f) {
  const picked = () => f.get(() => demo.picked.join());
  f.check(await f.get(() => demo.modes.selected) === 'play', 'the wanted one is chosen');
  f.check(!(await f.page.locator('.pm-modes-keys').isVisible()), 'no keys for fingers');
  f.check(!(await f.page.getByRole('button', { name: '繼續' }).isVisible()), 'a hidden mode is not shown');
  f.check(await f.get(() => { const r = demo.modes.footer.getBoundingClientRect(); return r.height > 0 && r.bottom <= innerHeight && r.left >= 0; }), 'the footer is on the screen');
  await f.shot('1');
  await f.tapOn('[data-stat=home-hard]'); f.check(await picked() === 'hard', 'one tap goes in');
  await f.get(() => demo.modes.select('m7')); f.check(await f.get(inside, 'm7'), 'the chosen one is scrolled into sight');
  await f.tapOn('[data-stat=home-m7]'); f.check(await picked() === 'hard,m7', 'and can be tapped there');
  f.check(await f.get(() => document.scrollingElement.scrollTop) === 0, 'the page itself stays');
  await f.turn(); await f.page.waitForTimeout(200); f.check(await f.get(inside, 'm7'), 'still in sight after a turn'); await f.shot('2');
} });
assert.equal(bad, 0);

const site = await serve(root), br = await chromium.launch({ args: ['--no-sandbox'] });
try {
  const p = await (await br.newContext({ viewport: { width: 1366, height: 768 } })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto(site.url + 'demo/modelist.html?more=12');
  const now = () => p.evaluate(() => [demo.modes.selected, demo.picked.join()]);
  assert.ok(await p.locator('.pm-modes-keys').isVisible(), 'keys for a computer');
  await p.keyboard.press('Enter'); assert.deepEqual(await now(), ['play', 'play'], 'Enter with nothing focused, once');
  await p.keyboard.press('ArrowDown'); assert.deepEqual(await now(), ['hard', 'play'], 'down skips the hidden one');
  await p.keyboard.press('Enter'); assert.deepEqual(await now(), ['hard', 'play,hard'], 'Enter on the focused row, once');
  await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp');
  assert.deepEqual(await now(), ['m11', 'play,hard'], 'up goes round to the last'); assert.ok(await p.evaluate(inside, 'm11'), 'kept in sight');
  await p.locator('[data-stat=home-two]').hover(); assert.equal((await now())[0], 'two', 'the mouse chooses');
  await p.locator('[data-stat=home-two]').click(); assert.equal((await now())[1], 'play,hard,two', 'a click goes in');
  // new data: the buttons stay the same ones, the words change, a mode shows up
  assert.ok(await p.evaluate(() => { const b = demo.modes.element.querySelector('[data-stat=home-view]'); demo.items[1].hidden = false; demo.items[3].sub = '下雨'; demo.modes.update({ items: demo.items }); return demo.modes.element.querySelector('[data-stat=home-view]') === b && b.textContent === '風景下雨'; }));
  assert.ok(await p.getByRole('button', { name: '繼續' }).isVisible());
  if (out) await p.screenshot({ path: `${out}/modelist-desk.png` });
  // who is told what: another row chosen, another group open
  assert.deepEqual(await p.evaluate(() => { const told = [], go = () => {}; demo.modes.update({ items: [{ id: 'g', label: '甲', items: [{ id: 'g1', label: '一', onPick: go }] }, { id: 'h', label: '乙', items: [{ id: 'h1', label: '二', onPick: go }] }], onSelect: id => told.push(id), onOpen: id => told.push('open ' + id) });
    for (const does of [m => m.select('h1'), m => m.toggle('g'), m => m.toggle('g')]) { does(demo.modes); told.push('/'); } return told.join(' '); }), 'open h h1 / h open g / open null /');
  await p.evaluate(() => demo.modes.destroy()); await p.keyboard.press('Enter'); assert.equal(await p.locator('.pm-modes').count(), 0);
  assert.deepEqual(errs, []);
} finally { await br.close(); site.close(); }
console.log('modelist ok');
