// The phone parts under real fingers, upright and sideways, played with the same tool the games use; then once on a computer,
// then upright phones with the page drawn turned a quarter by `sideways`, and last what `sideways` does itself.
import assert from 'node:assert/strict'; import { fingers, serve } from '../tools/fingers.mjs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.SHOTS, SMALL = { 'small up': [320, 480], 'small side': [667, 320] };
const bad = await fingers({ root, page: 'demo/phone.html', ready: '#act', exit: false, out, phones: { up: [390, 760], side: [844, 390], ...SMALL }, async play(f) {
  const seen = () => f.get(() => ({ taps: demo.seen.taps.length, yaw: demo.seen.yaw, held: demo.seen.held, move: demo.input.move, kind: demo.screen.kind, lift: demo.action.lift, turns: demo.seen.turns })), { W, H } = f, up = H > W; let s = await seen();
  f.check(s.kind === (up ? 'upright' : 'sideways'), 'knows how it is held');
  await f.tap(W * .8, H * .4); f.check((await seen()).taps === 1, 'tap on the right half'); await f.tap(W * .25, H * .5); f.check((await seen()).taps === 2, 'tap on the half with the stick');
  await f.swipe(W * .9, H * .3, -90); s = await seen(); f.check(s.taps === 2 && s.yaw < -.3, 'a swipe turns the view and is not a tap'); await f.swipe(W * .25, H * .5, 0, -60); f.check((await seen()).taps === 2, 'a push on the stick is not a tap');
  await f.down(W * .8, H * .4); await f.page.waitForTimeout(450); await f.up(); f.check((await seen()).taps === 2, 'a long press is not a tap');
  // drive: the same thumb that walks also drives
  const car = () => f.page.evaluate(async () => { const d = await import('../src/drive.js'), m = demo.input.move, i = d.getDriveInput(new Set(), m.x, m.y), s = d.createDriveState({ x: 0, z: 0, heading: 0 }), spec = { length: 4, width: 2, maxSpeed: 16, reverseSpeed: 4, acceleration: 4, braking: 10, drag: 1.5, turnRadius: 5, grip: 6, lean: 0 }; for (let n = 0; n < 60; n++) d.stepDrive(s, i, spec, 1 / 60, 1, () => 0); return { speed: s.speed, x: s.x }; });
  await f.down(W * .25, H * .6, 1); await f.move(W * .25, H * .6 - 60, 1); await f.page.waitForTimeout(60); let c = await car(); f.check(c.speed > 3, 'thumb up drives forward'); await f.move(W * .25 + 60, H * .6 - 30, 1); await f.page.waitForTimeout(60); c = await car(); f.check(c.x < 0, 'thumb right turns right'); await f.up(); await f.page.waitForTimeout(60); f.check((await car()).speed === 0, 'no thumb, no pedal');
  await f.down(W * .25, H * .5, 1); await f.move(W * .25, H * .5 - 60, 1); await f.tap(W * .8, H * .4, 2); await f.page.waitForTimeout(60); s = await seen(); f.check(s.taps === 3 && s.move.y > .99, 'tap while the other thumb keeps walking'); await f.up(); await f.page.waitForTimeout(60); f.check((await seen()).move.amount === 0, 'and stops');
  await f.down(W * .7, H * .4, 1); await f.down(W * .8, H * .4, 2); await f.up(1); await f.up(2); f.check((await seen()).taps === 5, 'two thumbs tapping over each other both count');
  await f.tapOn('#act'); s = await seen(); f.check(s.held === 1 && s.taps === 5, 'a button press is not a tap on the picture');
  await f.get(() => { demo.input.enabled = false; }); await f.tap(W * .8, H * .4); await f.get(() => { demo.input.enabled = true; }); f.check((await seen()).taps === 5, 'no taps while a menu has the controls switched off');
  await f.clear('#act', ['#cap', '#gauge']); if (W >= 390) f.check((await seen()).lift === 0, 'the button stays at its own height when nothing is in the way'); await f.shot('1');
  await f.get(() => { document.querySelector('#cap').textContent = '很長的字幕'.repeat(innerWidth > 600 ? 30 : 14); }); await f.page.waitForTimeout(80); await f.clear('#act', ['#cap', '#gauge']); f.check((await seen()).lift > 0, 'it moves up for a long caption'); await f.shot('2');
  await f.get(() => { document.querySelector('#cap').textContent = '短'; document.querySelector('#gauge').hidden = false; }); await f.page.waitForTimeout(80); await f.clear('#act', ['#cap', '#gauge']); await f.shot('3');
  const turns = s.turns.length; await f.turn(); s = await seen(); f.check(s.turns.length === turns + 1 && s.kind === (up ? 'sideways' : 'upright'), 'told once that the phone was turned'); await f.clear('#act', ['#cap', '#gauge']); await f.shot('4');
  await f.get(() => { document.querySelector('#gauge').hidden = true; }); await f.page.waitForTimeout(80); f.check((await seen()).lift === 0, 'and comes back down');
  // the on-screen keyboard makes an upright phone's page wider than it is high: that is not a turn
  if (f.name === 'up') { await f.turn(); await f.get(() => { const i = document.createElement('input'); i.style.position = 'fixed'; document.body.append(i); i.focus(); }); await f.page.setViewportSize({ width: W, height: 330 }); await f.page.waitForTimeout(200); f.check((await seen()).kind === 'upright', 'the keyboard is not a turn'); }
} });
assert.equal(bad, 0);

const site = await serve(root), br = await chromium.launch({ args: ['--no-sandbox'] });
try {
  const p = await (await br.newContext({ viewport: { width: 1200, height: 700 } })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto(site.url + 'demo/phone.html'); const mid = () => p.evaluate(() => { const r = document.querySelector('#act').getBoundingClientRect(); return Math.round(r.x + r.width / 2); });
  assert.equal(await p.evaluate(() => demo.screen.kind), 'computer'); assert.equal(await mid(), 600, 'with a mouse the button is in the middle');
  await p.mouse.click(900, 200); assert.equal(await p.evaluate(() => demo.seen.taps.length), 0, 'a mouse click is not a tap');
  await p.setViewportSize({ width: 600, height: 900 }); await p.waitForTimeout(200); assert.deepEqual(await p.evaluate(() => [demo.screen.kind, demo.screen.upright]), ['computer', true], 'a tall window is still a computer');
  await p.evaluate(() => dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch' }))); assert.equal(await p.evaluate(() => demo.screen.kind), 'upright', 'the first finger on a laptop with a touch screen'); assert.ok(await mid() > 400);
  assert.deepEqual(await p.evaluate(async () => (await import('../src/drive.js')).getDriveInput(new Set(['KeyW', 'KeyD']))), { throttle: 1, steer: 1, handbrake: false }, 'keys drive on a computer');
  await p.evaluate(() => { demo.action.destroy(); demo.screen.destroy(); demo.input.destroy(); }); assert.equal(await p.evaluate(() => document.querySelector('#act').style.position), ''); assert.deepEqual(errs, []);
} finally { await br.close(); site.close(); }
// ---- a page drawn turned a quarter (<html data-pm-turned>, docs/control.md): dist/input.js, dist/buttons.js, dist/dash.js, dist/caption.js,
// dist/pause.js, dist/menu.js, dist/loading.js and dist/boardview.js, turned by dist/sideways.js. Nothing turned must look exactly
// as it did with a plain env() and vw.
const INSETS = { top: 11, right: 22, bottom: 33, left: 44 };
// everything those parts put against an edge of the screen or measure in vw, and what a browser works out for it
const measured = p => p.evaluate(() => {
  const get = (sel, ...names) => { const s = getComputedStyle(document.querySelector(sel)); return names.map(n => parseFloat(s[n])); }, sides = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'];
  return { board: get('.pm-board', ...sides), menu: get('.pm-menu', ...sides), action: get('#act', 'right', 'bottom'), caption: get('.pm-cap', 'bottom'), captionWidth: getComputedStyle(document.querySelector('.pm-cap')).maxWidth,
    dashLeft: get('.a.pm-dash', 'left', 'top'), dashRight: get('.b.pm-dash', 'right', 'bottom'), dashWidth: getComputedStyle(document.querySelector('.a.pm-dash')).maxWidth, bar: get('.pm-load .b', 'width') };
});
/** What env() gives by itself: `at` says which inset of the page lies at each side of the picture; `across` is the width vw is counted on */
const expected = (at, across) => {
  const s = k => INSETS[at[k]], eight = k => Math.max(8, s(k));
  return { board: ['top', 'right', 'bottom', 'left'].map(eight), menu: ['top', 'right', 'bottom', 'left'].map(s), action: [28 + s('right'), 92 + s('bottom')], caption: [22 + s('bottom')],
    captionWidth: `min(560px, 100% - ${32 + s('left') + s('right')}px)`, dashLeft: [12 + s('left'), 12 + s('top')], dashRight: [12 + s('right'), 12 + s('bottom')], dashWidth: `calc(100% - ${24 + s('left') + s('right')}px)`,
    bar: [Math.min(280, across * .7)] };
};
const PLAIN = { top: 'top', right: 'right', bottom: 'bottom', left: 'left' }, TURNED = { left: { left: 'top', right: 'bottom', top: 'right', bottom: 'left' }, right: { left: 'bottom', right: 'top', top: 'left', bottom: 'right' } };
const site2 = await serve(root);
const turnedBad = await fingers({ url: site2.url + 'demo/phone.html', ready: '#act', exit: false, out, phones: { 'turned left': [390, 760], 'turned right': [390, 760], 'small left': [320, 480], 'small right': [320, 480] }, async play(f) {
  // a page of its own for each side: the last gesture of one side must not be the first of the next
  const side = f.name.split(' ')[1], p = f.page, cdp = await p.context().newCDPSession(p), pw = f.W, ph = f.H;
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: INSETS });
  for (const part of ['dash', 'caption', 'pause', 'menu', 'loading', 'boardview']) await p.addScriptTag({ url: site2.url + 'dist/' + part + '.js' });
  await p.addScriptTag({ url: site2.url + 'dist/sideways.js' });
  await f.get(() => {
    const P = Partmoor, v = Object.assign(new EventTarget(), { width: innerWidth, height: innerHeight, offsetLeft: 0, offsetTop: 0 });
    Object.defineProperty(window, 'visualViewport', { value: v, configurable: true });
    document.querySelector('#cap').hidden = true;
    demo.action.destroy(); demo.action = P.placeAction(document.querySelector('#act'), { side: 'right' });
    P.createCaption().say('字幕', { seconds: 600 });
    P.createDash({ className: 'a', items: [{ key: 'n', value: 1 }] }); P.createDash({ className: 'b', side: 'right', edge: 'bottom', items: [{ key: 'n', value: 2 }] });
    demo.menu = P.createMenu({ title: '選單', items: () => [] }); demo.menu.open();
    P.createLoading({ title: '載入', steps: { a: { at: 0, next: 1, sec: 1, msg: '' } }, first: 'a' });
    demo.board = P.createBoardView({ board: { rename: async () => null, top: async () => null } }); demo.board.show(1, Promise.resolve({ rank: 1, top: [], total: 1 }));
  });
  // off: as a browser without any of this works it out
  assert.deepEqual(await measured(p), expected(PLAIN, pw), `${f.name}: nothing turned, nothing changed`);
  f.check(true, 'nothing turned: insets and vw as before');
  {
    await f.get(side => { window.turner = Partmoor.createSideways({ hint: false, sideKey: null }); if (turner.turned !== side) turner.turnRound(); }, side); await p.waitForTimeout(80);
    assert.equal(await f.turned(), side); assert.deepEqual([f.W, f.H], [ph, pw], 'the picture is what the test plays on');
    assert.deepEqual(await measured(p), expected(TURNED[side], ph), `${f.name} ${side}: each side of the picture has the inset of the page edge that lies there`);
    f.check(true, `${side}: insets and vw follow the turn`);
    // the box of the name is the picture, and everything in it can be reached
    const box = () => f.box('.pm-board'), within = async () => { const b = await box(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
    const topAt = sel => p.evaluate(([sel, w, h, side]) => { const e = document.querySelector(sel), r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; return e.contains(document.elementFromPoint(...side === 'left' ? [w - y, x] : [y, h - x])); }, [sel, pw, ph, side]);
    await f.get(() => { demo.menu.close(); document.querySelector('.pm-load').style.display = 'none'; });
    assert.deepEqual(await within(), [0, 0, ph, pw], 'the box is the turned picture, not the upright page');
    for (const sel of ['.pm-board input', '[data-stat=board-name]', '[data-stat=board-skip]']) assert.ok(await topAt(sel), `${side} ${sel} in reach`);
    assert.equal(await f.get(() => 'pmKeyboard' in document.querySelector('.pm-board').dataset), true);
    // the keyboard comes up from the bottom of the page, which is a side of the picture; an iPhone also scrolls the page up to the box
    await f.tapOn('.pm-board input'); assert.equal(await f.get(() => document.activeElement.tagName), 'INPUT', 'a finger on the picture lands on the name');
    const keyboard = (height, offsetTop) => f.get(([height, offsetTop]) => { Object.assign(visualViewport, { height, offsetTop }); visualViewport.dispatchEvent(new Event('resize')); }, [height, offsetTop]);
    for (const [height, offsetTop] of [[Math.round(ph * .6), 0], [Math.round(ph * .6), 90]]) {
      await keyboard(height, offsetTop);
      const left = side === 'left' ? offsetTop : ph - offsetTop - height, from = Math.max(0, left), to = Math.min(ph, left + height);
      assert.deepEqual(await within(), [from, 0, to, pw].map(Math.round), `${side}: keyboard, ${height} left over from ${offsetTop}`);
      const b = await f.box('.pm-board input'); assert.ok(b.left >= from && b.right <= to, 'the name is on the part that is seen');
      assert.equal(await f.get(() => document.documentElement.style.getPropertyValue('--pm-turn-shift')), '', 'the box keeps off by itself: the picture is not pushed');
    }
    // somebody else may have pushed the picture up before the box came: it counts that in (the numbers of its own box, no transform)
    const own = await f.get(height => { document.documentElement.style.setProperty('--pm-turn-shift', '50px'); Object.assign(visualViewport, { height, offsetTop: 0 }); visualViewport.dispatchEvent(new Event('resize'));
      const e = document.querySelector('.pm-board'), at = [e.offsetLeft, e.offsetLeft + e.offsetWidth]; document.documentElement.style.removeProperty('--pm-turn-shift'); return at; }, Math.round(ph * .6));
    assert.deepEqual(own, side === 'left' ? [50, 50 + Math.round(ph * .6)] : [ph - 50 - Math.round(ph * .6), ph - 50], `${side}: a pushed picture`);
    f.check(true, `${side}: the box keeps off the keyboard`); await f.shot(side + '-board');
    await f.get(() => document.activeElement.blur()); await keyboard(ph, 0); await p.waitForTimeout(450);
    // turned off while it is open: it follows visualViewport as it always did
    await f.get(() => { turner.hold('portrait'); Object.assign(visualViewport, { height: innerHeight, offsetTop: 0 }); visualViewport.dispatchEvent(new Event('resize')); }); await p.waitForTimeout(80);
    assert.deepEqual(await within(), [0, 0, pw, ph], 'back to upright');
    await f.get(() => turner.hold('landscape')); await p.waitForTimeout(80); assert.deepEqual(await within(), [0, 0, ph, pw], 'and turned again');
    // controls: the picture's own points
    await f.get(() => { demo.board.close(); demo.menu.close(); demo.seen.taps.length = 0; demo.seen.yaw = 0; demo.seen.held = 0; document.querySelector('.pm-cap').hidden = true; for (const d of document.querySelectorAll('.pm-dash')) d.hidden = true; });
    const W = f.W, H = f.H, state = () => f.get(() => ({ taps: demo.seen.taps, yaw: demo.seen.yaw, held: demo.seen.held, move: demo.input.move }));
    await f.tap(W * .7, H * .2); let s = await state(); assert.deepEqual(s.taps.map(t => t.map(Math.round)), [[Math.round(W * .7), Math.round(H * .2)]], 'a tap is told where it was on the picture');
    await f.swipe(W * .9, H * .3, -90); s = await state(); f.check(s.yaw < -.3 && s.taps.length === 1, `${side}: a swipe to the left of the picture turns the view left`);
    // the edges a phone's gestures start from are the page's left and right: the picture's top and bottom
    const walk = async (x, y) => { await f.down(x, y, 1); await f.move(x, y + (y > H / 2 ? -60 : 60), 1); await p.waitForTimeout(90); const m = (await state()).move; await f.up(); await p.waitForTimeout(60); return m.amount; };
    const look = async (x, y) => { const before = (await state()).yaw; await f.swipe(x, y, -80); return (await state()).yaw !== before; };
    f.check(await walk(W * .25, H * .5) > .9, `${side}: the stick walks`);
    f.check(await walk(5, H * .5) > .9, `${side}: the picture's left edge is no edge of the page`);
    for (const y of [8, H - 8]) { f.check(await walk(W * .25, y) === 0, `${side}: no stick at page edge, y ${y}`); f.check(!await look(W * .8, y), `${side}: no look at page edge, y ${y}`); }
    f.check(await look(W * .8, 30) && await look(W * .8, H - 30), `${side}: and just inside it there is`);
    await f.clear('#act'); await f.tapOn('#act'); f.check((await state()).held === 1, `${side}: the button is pressed`);
  }
  // and with nothing turned again, the same fingers find the old edge on the left
  await f.get(() => { turner.destroy(); document.querySelector('.pm-load').remove(); document.querySelector('.pm-cap').remove(); for (const d of document.querySelectorAll('.pm-dash')) d.remove(); demo.seen.yaw = 0; });
  await p.waitForTimeout(80); assert.equal(await f.turned(), null); assert.deepEqual([f.W, f.H], [pw, ph]);
  assert.deepEqual(await p.evaluate(() => { const z = document.querySelector('.pm-stick').style; return [z.left, z.top, z.height]; }), ['20px', '0px', ph + 'px'], 'the strip of the stick as it was');
  const yaw = () => f.get(() => demo.seen.yaw);
  await f.swipe(8, ph * .5, 100); f.check(await yaw() === 0, 'upright: nothing starts at the left edge');
  await f.swipe(pw * .8, 8, -80); f.check(await yaw() < 0, 'upright: the top is no edge');
} });
site2.close();
assert.equal(turnedBad, 0);
await import('./sideways-play.mjs');
console.log('phone: ok');
