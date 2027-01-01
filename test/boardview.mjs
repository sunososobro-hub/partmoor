// The name box and the list of a high score under real fingers, upright and sideways, then on a computer and with a phone keyboard out
// (demo/boardview.html, dist/boardview.js).
import assert from 'node:assert/strict'; import { fingers, serve } from '../tools/fingers.mjs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.SHOTS;
// whether all of it is on the screen and nothing lies on top
const reach = sel => { const e = document.querySelector(sel), r = e.getBoundingClientRect(), v = visualViewport; return r.height >= 43 && r.top >= v.offsetTop && r.bottom <= v.offsetTop + v.height + 1 && e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); };
// the box follows the keyboard with the browser's next picture, late on a slow machine: a finger put down before that lands where things were
const settled = f => f.page.waitForFunction(() => Math.abs(document.querySelector('.pm-board').getBoundingClientRect().height - visualViewport.height) < 1);
const bad = await fingers({ root, page: 'demo/boardview.html', ready: '#show', exit: false, out, phones: { up: [390, 760], side: [844, 390], 'small up': [320, 480], 'small side': [667, 320] }, async play(f) {
  const closed = () => f.get(() => JSON.stringify(demo.closed));
  await f.tapOn('#show'); await f.page.waitForSelector('.pm-board input:visible');
  f.check(await f.get(() => document.activeElement.tagName !== 'INPUT'), 'no keyboard until the name is tapped');
  f.check(await f.get(() => document.querySelector('.pm-board-rank').textContent) === '你排第 3 名', 'the rank');
  f.check(await f.get(() => !document.querySelector('.pm-board img') && document.querySelector('.pm-board li span').textContent.startsWith('<img')), 'a name is text, never HTML');
  f.check(await f.get(() => document.querySelectorAll('.pm-board li').length === 10 && document.querySelector('.pm-board li.me b').textContent === '850 分'), 'ten lines, mine marked, written the game\'s way');
  f.check(await f.get(reach, '.pm-board input') && await f.get(reach, '[data-stat=board-name]'), 'name and button are in reach'); await f.shot('1');
  await f.tapOn('.pm-board input'); await f.page.keyboard.type('一二三四五六七八九十多的');
  await f.page.setViewportSize({ width: f.W, height: f.H > f.W ? Math.round(f.H * .55) : 170 }); await settled(f);   // the keyboard comes out
  f.check(await f.get(reach, '.pm-board input') && await f.get(reach, '[data-stat=board-name]'), 'and stay in reach above the keyboard'); await f.shot('2');
  await f.tapOn('[data-stat=board-name]'); await f.page.waitForSelector('.pm-board input', { state: 'hidden' });
  f.check(await f.get(() => demo.renamed.join()) === '一二三四五六七八九十', 'ten letters are sent');
  await f.page.setViewportSize({ width: f.W, height: f.H }); await settled(f);
  f.check(await f.get(() => document.querySelector('.pm-board li.me span').textContent) === '一二三四五六七八九十', 'the list shows the new name');
  f.check(await f.get(reach, '[data-stat=board-skip]'), 'close is in reach');
  await f.tapOn('[data-stat=board-skip]'); f.check(await closed() === '["一二三四五六七八九十"]', 'closed with the name kept');
  await f.tapOn('#show'); await f.page.waitForSelector('.pm-board input:visible'); f.check(await f.get(() => document.querySelector('.pm-board input').value) === '一二三四五六七八九十', 'the last name is filled in');
  await f.turn(); await settled(f); f.check(await f.get(reach, '.pm-board input') && await f.get(reach, '[data-stat=board-skip]'), 'still in reach after a turn'); await f.shot('3');
  await f.tapOn('[data-stat=board-skip]'); f.check(await closed() === '["一二三四五六七八九十",null]' && await f.get(() => demo.renamed.length) === 1, 'skipping sends nothing');
} });
assert.equal(bad, 0);

const site = await serve(root), br = await chromium.launch({ args: ['--no-sandbox'] });
try {
  const p = await (await br.newContext({ viewport: { width: 1366, height: 768 } })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(site.url + 'demo/boardview.html');
  await p.evaluate(() => { window.heard = 0; addEventListener('keydown', () => heard++); demo.fake.rank = 40; demo.show(100); });
  const input = p.locator('.pm-board input'), status = p.locator('.pm-board [role=status]');
  await input.waitFor();
  assert.deepEqual(await p.locator('.pm-board li').last().evaluate(li => [li.className, li.firstChild.textContent]), ['me', '40'], 'a rank below the list gets its own line');
  await input.fill('壞'); await input.press('Enter'); assert.equal(await status.textContent(), '這個名字不能用，換一個');
  await p.evaluate(() => { demo.fake.refuse = true; }); await input.fill('小華'); await input.press('Enter'); await p.getByText('名字沒送到').waitFor();
  // Enter while a word is being put together belongs to the input method
  await p.evaluate(() => { demo.fake.refuse = false; document.querySelector('.pm-board input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })); document.querySelector('.pm-board input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true })); });
  assert.equal(await p.locator('.pm-board').count(), 1);
  assert.equal(await p.evaluate(() => heard), 0, 'the game hears no key typed here');
  await p.keyboard.press('Escape'); assert.equal(await p.locator('.pm-board').count(), 0, 'Esc skips');
  assert.equal(await p.evaluate(() => demo.view.name), '', 'nothing kept');
  // only the list; colours from the game
  await p.evaluate(() => { document.documentElement.style.setProperty('--pm-board-bg', 'rgb(1, 2, 3)'); demo.view.list(); });
  await p.locator('.pm-board li').first().waitFor();
  assert.equal(await p.locator('.pm-board form').evaluate(e => getComputedStyle(e).backgroundColor), 'rgb(1, 2, 3)');
  assert.ok(!(await input.isVisible()));
  if (out) await p.screenshot({ path: `${out}/boardview-desk.png` });
  await p.evaluate(() => { demo.fake.offline = true; demo.view.list(); }); await p.getByText('連不上排行榜').waitFor();
  assert.equal(await p.locator('.pm-board').count(), 1, 'one box at a time');
  await p.evaluate(() => { demo.show(); }); await p.getByText('連不上排行榜').waitFor(); assert.ok(!(await input.isVisible()));
  await p.evaluate(() => demo.view.close());
  // an iPhone keyboard does not shrink the page, only what is visible of it (visualViewport)
  const q = await (await br.newContext({ viewport: { width: 390, height: 760 } })).newPage(); q.on('pageerror', e => errs.push(e.message));
  await q.addInitScript(() => { const v = Object.assign(new EventTarget(), { width: 390, height: 760, offsetLeft: 0, offsetTop: 0 }); Object.defineProperty(window, 'visualViewport', { value: v }); });
  await q.goto(site.url + 'demo/boardview.html'); await q.evaluate(() => { demo.show(); }); await q.locator('.pm-board input').focus();
  for (const [height, offsetTop] of [[420, 0], [420, 120], [200, 0]]) {
    await q.evaluate(([height, offsetTop]) => { Object.assign(visualViewport, { height, offsetTop }); visualViewport.dispatchEvent(new Event('resize')); }, [height, offsetTop]);
    for (const sel of ['.pm-board input', '[data-stat=board-name]', '[data-stat=board-skip]']) assert.ok(await q.evaluate(reach, sel), `${sel} in the ${height} left over, from ${offsetTop}`);
  }
  assert.deepEqual(errs, []);
} finally { await br.close(); site.close(); }
console.log('boardview ok');
