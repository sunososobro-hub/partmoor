// A whole home page out of one layout, under real fingers upright and sideways, then on a computer (demo/homepage.html, dist/homepage.js, dist/modelist.js).
import assert from 'node:assert/strict'; import { fingers, serve } from '../tools/fingers.mjs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.SHOTS;
/** The words of the rows that are seen, in order */
const rows = () => [...demo.home.element.querySelectorAll('.pm-mode')].filter(b => b.getClientRects().length).map(b => b.querySelector('.pm-mode-label').textContent).join();
/** A row by its id, first brought into sight as a finger would */
const row = id => `[data-stat=home-${id}]`, near = id => demo.home.modes.select(id);
/** The picture on top, once it is all there: 'street', 'bay' or 'reef' of the demo */
const art = () => { const all = [...demo.home.element.querySelectorAll('.pm-home-art img')]; return all.length === 1 && all[0].complete && all[0].naturalWidth ? demo.art(all[0].getAttribute('src')) : null; };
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
  f.check(await f.get(art) === 'street', 'the picture of the page');
  await f.tapOn(row('play')); f.check(await picked() === 'play', 'one tap goes in');
  await f.get(near, 'calm'); await f.tapOn(row('calm')); f.check(await f.get(rows) === open[1], 'the other group opens, the first closes'); f.check(await picked() === 'play', 'a group does nothing else');
  f.check(await f.page.waitForFunction(`(${art})() === 'bay'`, null, { timeout: 5000 }).then(() => true, () => false), 'and its picture lies behind'); await f.shot('2');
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

  // the picture behind follows the chosen row: by mouse, by key, by opening a group
  await p.goto(site.url + 'demo/homepage.html'); const is = name => p.waitForFunction(`(${art})() === '${name}'`, null, { timeout: 5000 });
  await is('street'); await p.locator(row('calm')).hover(); await is('bay'); await p.locator(row('settings')).hover(); await p.waitForTimeout(400); await is('bay');
  await p.keyboard.press('ArrowUp'); await p.keyboard.press('Enter'); await p.keyboard.press('ArrowDown'); assert.equal(await p.evaluate(() => demo.home.modes.selected), 'dive'); await is('reef');
  if (out) await p.screenshot({ path: `${out}/homepage-desk-reef.png` });
  await p.evaluate(() => demo.home.modes.select('play')); await is('street');

  // pictures that take their time, or never come: /art/<name>.svg, each held until it is let go
  const held = new Map(), asked = []; let hold = true;
  const answer = (route, name) => name.startsWith('gone') ? route.fulfill({ status: 404 }) : route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="400"><rect width="900" height="400" fill="#${({ a: 'a00', b: '0b0', c: '00c', d: 'dd0' })[name]}"/></svg>` });
  await p.route('**/art/*.svg', route => { const name = route.request().url().match(/(\w+)\.svg/)[1]; asked.push(name); if (hold) held.set(name, () => answer(route, name)); else answer(route, name); });
  const let_go = async name => { for (let i = 0; !held.has(name) && i < 100; i++) await p.waitForTimeout(20); await held.get(name)(); held.delete(name); };
  const start = (modes, more = {}) => p.evaluate(({ modes, more }) => {
    demo.home?.destroy(); const go = () => {}, ids = modes.flatMap(m => [m.id, ...(m.items ?? []).map(i => i.id)]);
    demo.home = Partmoor.createHomePage({ list: Partmoor.createModeList, actions: Object.fromEntries(ids.map(id => [id, go])), layout: { background: { image: '/art/a.svg', at: '10% 50%' }, modes }, ...more });
  }, { modes, more });
  const pic = name => ({ image: `/art/${name}.svg` }), pick = id => p.evaluate(id => demo.home.modes.select(id), id);
  const behind = () => p.evaluate(() => [...document.querySelectorAll('.pm-home-art img')].filter(e => e.getClientRects().length).map(e => e.getAttribute('src').match(/(\w+)\.svg/)[1]).join());
  const until = names => p.waitForFunction(names => [...document.querySelectorAll('.pm-home-art img')].map(e => e.getAttribute('src').match(/(\w+)\.svg/)[1]).join() === names, names, { timeout: 5000 });
  const three = [{ id: 'one', label: '一' }, { id: 'two', label: '二', background: { ...pic('b'), at: '20% 50%' } }, { id: 'three', label: '三', background: pic('c') }, { id: 'later', label: '四', background: pic('d'), hidden: true }];
  await start(three); await p.waitForTimeout(400); assert.deepEqual(asked, ['a'], 'at first only the one that is seen');
  await let_go('a'); await let_go('b'); await let_go('c'); await p.waitForTimeout(300); assert.deepEqual(asked, ['a', 'b', 'c'], 'then the others, one by one; not that of a hidden row'); assert.equal(await behind(), 'a');

  // the last one chosen counts, whatever comes first; the old one stays until then
  asked.length = 0; held.clear(); await p.reload(); await start(three); await let_go('a'); await p.waitForFunction(() => document.querySelector('.pm-home-art img').naturalWidth);
  await pick('two'); await pick('three'); assert.equal(await behind(), 'a', 'the old one stays while the new one loads');
  await let_go('c'); await until('c'); await let_go('b'); await p.waitForTimeout(400); assert.equal(await behind(), 'c', 'one that comes late does not take its place');
  await pick('two'); await pick('one'); await pick('two'); await until('b'); assert.equal(await p.locator('.pm-home-art img').evaluate(e => getComputedStyle(e).objectPosition), '20% 50%');
  await pick('one'); await until('a'); assert.equal(await p.locator('.pm-home-art img').evaluate(e => getComputedStyle(e).objectPosition), '10% 50%');
  // while one comes up something whole lies under it at all times
  assert.ok(await p.evaluate(async () => { for (let i = 0, ids = ['two', 'three', 'one']; i < 24; i++) { demo.home.modes.select(ids[i % 3]); await new Promise(f => setTimeout(f, 40)); if (+getComputedStyle(document.querySelector('.pm-home-art img')).opacity < 1) return false; } return true; }), 'never dark');
  await until('a');

  // one that cannot be had: the next address, or the old one stays; no less motion for somebody who asked for less
  hold = false; await start([{ id: 'one', label: '一' }, { id: 'two', label: '二', background: pic('gone1') }, { id: 'three', label: '三', background: { image: ['/art/gone2.svg', '/art/d.svg'] } }, { id: 'four', label: '四', background: 'keep' }]);
  await until('a'); await pick('two'); await p.waitForTimeout(400); assert.equal(await behind(), 'a', 'nothing came, so the old one stays');
  await pick('three'); await until('d'); await pick('four'); await p.waitForTimeout(400); assert.equal(await behind(), 'd', 'keep leaves what is there'); await pick('one'); await until('a');
  await p.emulateMedia({ reducedMotion: 'reduce' }); await p.evaluate(() => { const animate = Element.prototype.animate; demo.faded = 0; Element.prototype.animate = function (...a) { demo.faded++; return animate.apply(this, a); }; });
  await pick('three'); await until('d'); assert.equal(await p.evaluate(() => demo.faded), 0, 'at once'); await p.emulateMedia({ reducedMotion: 'no-preference' }); await pick('one'); await until('a'); assert.equal(await p.evaluate(() => demo.faded), 1);

  // nobody writes a picture of a row: one image, the same element, whatever is chosen; the game can still change it or take it away
  await start([{ id: 'one', label: '一' }, { id: 'two', label: '二' }]); await until('a'); await p.evaluate(() => { demo.image = document.querySelector('.pm-home-art img'); demo.home.modes.select('two'); });
  await p.evaluate(() => demo.home.update({ layout: { background: { image: '/art/b.svg' }, modes: [{ id: 'one', label: '一' }] } })); await until('b'); assert.ok(await p.evaluate(() => demo.image === document.querySelector('.pm-home-art img')));
  await p.evaluate(() => demo.home.update({ layout: { title: '沒有圖' } })); assert.equal(await behind(), '');
  // the picture of the page comes to be known late, after the modes
  await p.evaluate(() => { const layout = { background: { image: null }, modes: [{ id: 'one', label: '一' }, { id: 'two', label: '二', background: { image: '/art/c.svg' } }] }; demo.home.update({ layout }); demo.home.update({ layout: { ...layout, background: { image: '/art/a.svg' } } }); }); await until('a'); await pick('two'); await until('c');
  assert.deepEqual(errs, []);
} finally { await br.close(); site.close(); }
console.log('homepage ok');
