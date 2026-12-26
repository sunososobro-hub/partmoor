// The corner panel in real Chromium: upright and sideways phones with real fingers, then a computer.
import assert from 'node:assert/strict'; import { fingers, serve } from '../tools/fingers.mjs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright'), root = new URL('../', import.meta.url).pathname;
const bad = await fingers({ root, page: 'demo/dash.html', ready: '#hit', exit: false, out: process.env.SHOTS, phones: { up: [390, 760], side: [844, 390], 'small up': [320, 480], 'small side': [667, 320] }, async play(f) {
  const see = () => f.get(() => { const e = demo.war.element, r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: innerWidth, h: innerHeight, row: e.classList.contains('row'), text: e.innerText.replace(/\s+/g, ' ') }; });
  const fits = (s, what) => f.check(s.l === 12 && s.t === 12 && s.r <= s.w - 12 && s.b < s.h * .3 && s.row === s.w > s.h, `${what} ${JSON.stringify(s)}`);
  fits(await see(), 'it sits in the corner and folds to the shape'); await f.tapOn('#hit'); await f.tapOn('#hurt'); await f.tapOn('#hurt'); await f.page.waitForFunction(() => demo.war.element.querySelector('.warn'));
  const s = await see(); f.check(/殺敵 1 傷害 345 體力 20/.test(s.text), 'shows the new values: ' + s.text); await f.shot('war'); await f.turn(); fits(await see(), 'after turning the phone');
  f.check(await f.get(() => { const r = demo.war.element.getBoundingClientRect(); return !demo.war.element.contains(document.elementFromPoint(r.left + 20, r.top + 10)); }), 'a finger goes through it');
  await f.tapOn('#look'); f.check(await f.get(() => demo.shop.element.innerText.includes('$1,400') && demo.shop.element.innerText.includes('★★★★☆') && demo.war.element.getBoundingClientRect().width === 0), 'another game shows other lines'); await f.shot('shop');
} });
assert.equal(bad, 0);
const site = await serve(root), br = await chromium.launch({ args: ['--no-sandbox'] }), errs = [];
try {
  const p = await br.newPage({ viewport: { width: 1200, height: 700 } }); p.on('pageerror', e => errs.push(e.message)); await p.goto(site.url + 'demo/dash.html');
  const r = await p.evaluate(async () => {
    const out = {}, hp = { v: 50, max: 100 }; let drawn = 0;
    const d = Partmoor.createDash({ y: 200, items: [{ key: 'name', label: '<img src=x>', value: '<b>x</b>' }, { key: 'hp', value: () => hp.v, max: () => hp.max, unit: '%' }, { key: 'own', value: 1, draw() { drawn++; } }, { key: 'late', label: '晚', value: 7, hidden: true }] });
    let writes = 0; const seen = new MutationObserver(m => { writes += m.length; }); seen.observe(d.element, { subtree: true, childList: true, characterData: true, attributes: true });
    const line = k => d.element.querySelector(`[data-key=${k}]`), bar = () => line('hp').querySelector('s').style.transform, tick = () => new Promise(r => setTimeout(r));
    out.safe = d.element.querySelectorAll('img').length === 0 && line('name').textContent.includes('<b>x</b>');
    for (let i = 0; i < 50; i++) { d.update(i * 200); d.set('own', 1); d.set('name', '<b>x</b>'); } await tick(); out.quiet = writes; out.drawn = drawn;
    hp.max = 200; d.update(); out.bar = bar(); hp.v = 500; d.update(20000); out.full = bar(); hp.v = NaN; d.update(20050); out.early = bar(); d.update(20100); out.nan = [bar(), line('hp').textContent];
    out.gone = line('late').getBoundingClientRect().height; d.show('late'); out.back = line('late').innerText.replace(/\s+/g, ' ');
    d.add({ key: 'first', value: 0 }, 'name'); out.order = [...d.element.children].map(e => e.dataset.key); d.remove('own'); out.left = d.element.children.length;
    out.errors = [() => d.set('kils', 1), () => d.add({ key: 'hp' }), () => d.add({})].map(f => { try { f(); return ''; } catch (e) { return e.message; } });
    let hits = 0; const low = Partmoor.createDash({ edge: 'bottom', x: 40, y: 20, items: [{ key: 'eat', value: '吃', hint: 'G', press: () => hits++ }] }), l = low.element.getBoundingClientRect(), row = low.element.firstChild;
    row.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); out.low = [innerHeight - l.bottom, l.left, row.querySelector('kbd').textContent, getComputedStyle(row).pointerEvents, hits]; low.destroy();
    d.place({ side: 'right', x: 30 }); const b = d.element.getBoundingClientRect(); out.right = [innerWidth - b.right, b.top]; d.destroy(); out.end = d.element.isConnected; return out;
  });
  assert.deepEqual(r, { safe: true, quiet: 0, drawn: 1, bar: 'scaleX(0.25)', full: 'scaleX(1)', early: 'scaleX(1)', nan: ['scaleX(0)', ''], gone: 0, back: '晚 7', order: ['first', 'name', 'hp', 'own', 'late'], left: 4,
    errors: ['dash: no line called kils', 'dash: two lines called hp', 'dash: a line needs a key'], right: [30, 200], low: [20, 40, 'G', 'auto', 1], end: false });
  assert.deepEqual(await p.evaluate(() => [0, -0.2, 999.6, 1234567, -1234, Infinity, null, undefined, '好', false].map(Partmoor.dashText)), ['0', '0', '1,000', '1,234,567', '-1,234', '∞', '', '', '好', 'false']); assert.deepEqual(errs, []);
} finally { await br.close(); site.close(); }
console.log('dash: ok');
