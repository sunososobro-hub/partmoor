// A whole home page out of one layout, under real fingers upright and sideways, then on a computer (demo/homepage.html, dist/homepage.js, dist/modelist.js).
import assert from 'node:assert/strict'; import { fingers, serve } from '../tools/fingers.mjs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.SHOTS;
/** The words of the rows that are seen, in order */
const rows = () => [...demo.home.element.querySelectorAll('.pm-mode')].filter(b => b.getClientRects().length).map(b => b.querySelector('.pm-mode-label').textContent).join();
/** A row by its id, first brought into sight as a finger would */
const row = id => `[data-stat=home-${id}]`, near = id => demo.home.modes.select(id);
const open = ['故事模式,開始,挑戰,排行榜,放鬆模式,設定', '故事模式,放鬆模式,浮潛,排行榜,設定', '故事模式,放鬆模式,設定'];
/** Boxes that must not lie over one another, and every one on the screen */
const clash = () => {
  const named = ['.pm-home-title h1', '.pm-modes', '.pm-home-top-right', '.pm-home-bottom'].map(s => [s, demo.home.element.querySelector(s).getBoundingClientRect()]), bad = [];
  for (const [s, r] of named) if (r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || !r.height) bad.push(s + ' off the screen');
  named.forEach(([s, a], i) => named.slice(i + 1).forEach(([t, b]) => { if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push(`${s} over ${t}`); }));
  return bad.join();
};
const bad = await fingers({ root, page: 'demo/homepage.html', ready: '.pm-mode:not([hidden])', exit: false, out, phones: { up: [390, 760], side: [844, 390], 'small up': [320, 560], 'small side': [667, 320] }, async play(f) {
  const upright = f.page.viewportSize().height > f.page.viewportSize().width, picked = () => f.get(() => demo.picked.join());
  f.check(await f.get(rows) === open[0], 'the group of the chosen one is open, hidden ones and empty places are not there');
  f.check(await f.page.locator('.pm-home-line').isVisible() === upright, 'the line is for an upright phone');
  const over = await f.get(clash); f.check(!over, over || 'nothing lies over another'); await f.shot('1');
  await f.tapOn(row('play')); f.check(await picked() === 'play', 'one tap goes in');
  await f.get(near, 'calm'); await f.tapOn(row('calm')); f.check(await f.get(rows) === open[1], 'the other group opens, the first closes'); f.check(await picked() === 'play', 'a group does nothing else'); await f.shot('2');
  await f.get(near, 'dive'); await f.tapOn(row('dive')); f.check(await picked() === 'play,dive', 'and its modes are played');
  await f.get(near, 'calm'); await f.tapOn(row('calm')); f.check(await f.get(rows) === open[2], 'tapped again it closes');
  f.check(await f.get(() => demo.home.modes.selected) === 'calm', 'what was folded away is not the chosen one any more');
  f.check(await f.get(() => demo.home.slot('progress').getBoundingClientRect().bottom <= innerHeight), 'the slot of the game is on the screen');
} });
assert.equal(bad, 0);

const site = await serve(root), br = await chromium.launch({ args: ['--no-sandbox'] });
try {
  const p = await (await br.newContext({ viewport: { width: 1366, height: 768 } })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto(site.url + 'demo/homepage.html');
  const now = () => p.evaluate(() => [demo.home.modes.selected, demo.home.modes.open, demo.picked.join()]), seen = () => p.evaluate(rows);
  assert.equal(await seen(), open[0]); assert.equal(await p.evaluate(clash), ''); assert.ok(!await p.locator('.pm-home-line').isVisible()); assert.deepEqual(await now(), ['play', 'story', '']);
  if (out) await p.screenshot({ path: `${out}/homepage-desk.png` });
  await p.keyboard.press('Enter'); assert.equal((await now())[2], 'play');
  for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowDown');
  assert.equal((await now())[0], 'calm', 'the keys go over the rows that are seen');
  await p.keyboard.press('Enter'); assert.deepEqual([await seen(), (await now())[1]], [open[1], 'calm'], 'Enter opens a group');
  assert.equal(await p.locator(row('calm')).getAttribute('aria-expanded'), 'true');
  assert.equal(await p.locator(row('dive')).evaluate(b => getComputedStyle(b, '::before').backgroundColor), 'rgb(31, 111, 139)', 'a colour of its own');
  await p.evaluate(() => demo.home.modes.select('hard')); assert.deepEqual([await seen(), ...(await now()).slice(0, 2)], [open[0], 'hard', 'story'], 'one chosen by the game opens its group');
  assert.equal(await p.locator('.pm-home-link').getAttribute('data-stat'), 'home-more'); assert.ok(await p.getByRole('img', { name: '輔15 級' }).isVisible());
  // only the layout changes: another order, another name, one gone, a hidden one shown; and something to go on with
  await p.evaluate(() => { demo.link = document.querySelector('.pm-home-link'); demo.layout.modes.splice(1, 2, { ...demo.layout.modes[2], label: '慢慢玩' }, demo.layout.modes[1]); const story = demo.layout.modes[2].items; story.pop(); story[2].hidden = false; demo.home.update({ layout: demo.layout, actions: { ...demo.actions, resume: demo.actions.play } }); });
  assert.equal(await seen(), '繼續,慢慢玩,故事模式,開始,挑戰,雙人連線,設定');
  assert.ok(await p.evaluate(() => demo.link === document.querySelector('.pm-home-link') && demo.home.slot('progress').textContent === '載入中 40%'), 'what did not change stays the same element');
  // a group with nothing to show goes, and what is not in the layout is not on the page
  await p.evaluate(() => demo.home.update({ actions: { play: demo.actions.play, settings: demo.actions.settings, dive: { hidden: true } } })); assert.equal(await seen(), '故事模式,開始,設定');
  await p.evaluate(() => demo.home.update({ layout: { title: '只有標題' } }));
  assert.deepEqual(await p.evaluate(() => [...demo.home.element.children].filter(e => e.getClientRects().length && e.textContent).map(e => e.textContent)), ['只有標題']);
  // a sign of the game's own fills the title's room and no more
  assert.ok(await p.evaluate(() => { demo.home.update({ layout: { title: { node: 'sign' } } }); const sign = document.createElement('div'); sign.style.height = '100%'; demo.home.slot('sign').append(sign); const [a, b] = [sign, sign.parentNode.parentNode].map(e => e.getBoundingClientRect()); return a.height > 50 && a.height === b.height && a.width === b.width; }));
  await p.evaluate(() => demo.home.destroy()); assert.equal(await p.locator('.pm-home, .pm-modes').count(), 0);
  assert.deepEqual(errs, []);
} finally { await br.close(); site.close(); }
console.log('homepage ok');
