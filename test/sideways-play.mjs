// The rest of test/phone.mjs, for `sideways` itself (demo/sideways.html, dist/sideways.js, dist/spots.js, dist/drivepad.js): what it does to
// a page and what it must leave alone, under real fingers. Imported by test/phone.mjs; not a test of its own.
import assert from 'node:assert/strict'; import { fingers, serve } from '../tools/fingers.mjs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.SHOTS, site = await serve(root), URL_ = site.url + 'demo/sideways.html';

/** Everything the part may put its hand on: true while it is still the browser's own and the page is not written on */
const untouched = p => p.evaluate(() => {
  const native = f => typeof f === 'function' && /\[native code\]/.test(Function.prototype.toString.call(f)), get = (o, n) => Object.getOwnPropertyDescriptor(o, n).get;
  return {
    sizes: ['innerWidth', 'innerHeight'].every(n => native(get(window, n))),
    points: [['clientX', MouseEvent], ['clientY', MouseEvent], ['pageX', MouseEvent], ['x', MouseEvent], ['movementX', MouseEvent], ['clientX', Touch], ['pageY', Touch]].every(([n, t]) => native(get(t.prototype, n))),
    boxes: native(Element.prototype.getBoundingClientRect), media: native(window.matchMedia),
    page: !document.body.getAttribute('style') && !document.documentElement.getAttribute('style') && !document.documentElement.hasAttribute('data-pm-turned'),
    added: [...document.querySelectorAll('style')].filter(s => s.textContent.includes('pm-turn')).length + document.querySelectorAll('.pm-turn-hint').length,
  };
});
const NOTHING = { sizes: true, points: true, boxes: true, media: true, page: true, added: 0 };

// ---- a computer, a tablet, and a phone that only loads the file: nothing changes
const br = await chromium.launch({ args: ['--no-sandbox'] });
try {
  for (const [name, options, query, phone] of [['computer', { viewport: { width: 1200, height: 700 } }, '', false], ['tall window', { viewport: { width: 600, height: 900 } }, '', false],
    ['tablet', { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true }, '', false], ['phone, only loaded', { viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true }, '?plain', null]]) {
    const c = await br.newContext(options), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto(URL_ + query);
    assert.deepEqual(await untouched(p), NOTHING, name);
    if (phone === false) {
      assert.deepEqual(await p.evaluate(() => { const s = window.sideways; s.hold('portrait'); s.hold('landscape'); s.turnRound(); s.onTurn(() => {})(); s.destroy(); return [s.phone, s.turned, innerWidth]; }), [false, null, options.viewport.width], name);
      await p.click('#full'); await p.click('#hold');
      assert.deepEqual(await untouched(p), NOTHING, name + ', after calling everything'); assert.equal(await p.evaluate(() => document.fullscreenElement), null);
    }
    assert.deepEqual(errs, [], name); await c.close();
    console.log('ok   sideways leaves alone:', name);
  }
} finally { await br.close(); }

// ---- upright phones: turned, played in the picture's own points
const bad = await fingers({ url: URL_, ready: '#act', exit: false, out, phones: { 'up': [390, 760], 'small up': [320, 480] }, async play(f) {
  const p = f.page, [pw, ph] = [f.W, f.H].map((v, i) => p.viewportSize()[i ? 'height' : 'width']);
  const seen = () => f.get(() => ({ ...demo.seen, taps: demo.seen.taps.map(t => t.map(Math.round)), move: demo.input.move }));
  const wait = ms => p.waitForTimeout(ms);
  f.check(await f.turned() === 'left', 'turned as soon as it is made'); assert.deepEqual([f.W, f.H], [ph, pw]);
  assert.deepEqual(await f.get(() => [innerWidth, innerHeight, document.body.getBoundingClientRect().width, document.body.getBoundingClientRect().height, document.documentElement.scrollWidth <= 500 ]), [ph, pw, ph, pw, true], 'the sizes are the picture\'s');
  // styles and matchMedia speak of the picture
  assert.match(await f.get(() => getComputedStyle(document.querySelector('#t'), '::after').content), /樣式/);
  assert.deepEqual(await f.get(() => { window.heard = []; window.m = matchMedia('(orientation: landscape)'); m.addEventListener('change', e => heard.push(e.matches)); m.onchange = e => heard.push('on ' + e.matches);
    return [m.matches, matchMedia('(max-width: 400px)').matches, matchMedia('(pointer:coarse)').matches]; }), [true, false, true]);
  f.check(await f.get(() => !!document.querySelector('.pm-turn-hint')), 'says to turn the phone'); await f.shot('sideways-hint'); await wait(2100); f.check(await f.get(() => !document.querySelector('.pm-turn-hint')), 'and stops saying it');

  // two fingers at once
  await f.down(f.W * .2, f.H * .6, 1); await f.move(f.W * .2, f.H * .6 - 60, 1); await f.tap(f.W * .42, f.H * .2, 2); await wait(90);
  let s = await seen(); f.check(s.move.y > .9 && Math.abs(s.move.x) < .1 && s.taps.length === 1, 'one thumb walks up the picture while the other taps'); await f.up();
  assert.deepEqual(s.taps[0], [Math.round(f.W * .42), Math.round(f.H * .2)]);

  // a long press and a drag on a button, in the picture's ways
  const act = await f.middle('#act');
  await f.down(...act); await wait(500); await f.up(); s = await seen(); f.check(s.held === 1 && s.ups.at(-1) === 'up', 'a long press');
  await f.down(...act); await f.move(act[0] - 40, act[1] - 20); await wait(60); await f.up(); s = await seen(); assert.deepEqual(s.drag.map(Math.round), [-40, -20], 'a drag is told in the picture\'s ways');

  // a finger that is down while the picture changes is let go, and the view does not jump
  const held = async (what, change) => {
    await f.down(...act, 1); await f.down(f.W * .47, f.H * .8, 2); await f.move(f.W * .47 - 30, f.H * .8, 2); await f.down(f.W * .15, f.H * .6, 3); await f.move(f.W * .15, f.H * .6 - 60, 3); await wait(90);
    const before = await seen(); assert.ok(before.move.amount > .9, what + ': walking');
    await f.get(change); await f.turned(); await wait(90);
    const after = await seen(); assert.equal(after.ups.at(-1), 'cancel', what + ': the button is let go'); assert.equal(after.move.amount, 0, what + ': the stick is let go');
    await f.move(f.W * .47, f.H * .5, 2); await f.move(f.W * .3, f.H * .3, 1); await wait(90);
    assert.equal((await seen()).yaw, after.yaw, what + ': the view does not jump'); await f.up();
    await f.down(f.W * .15, f.H * .6, 1); await f.move(f.W * .15, f.H * .6 - 60, 1); await wait(90); f.check((await seen()).move.y > .9, what + ': let go, and a new finger works'); await f.up(); await wait(150);
  };
  await held('turned round', () => sideways.turnRound()); f.check(await f.turned() === 'right', 'turned round');
  assert.deepEqual(await f.get(() => [innerWidth, innerHeight, localStorage.getItem('pm-side')]), [ph, pw, 'right']);
  await held('held upright', () => sideways.hold('portrait')); f.check(await f.turned() === null && await f.get(() => innerWidth) === pw, 'a page that is to be seen upright');
  assert.deepEqual(await f.get(() => [m.matches, heard, getComputedStyle(document.querySelector('#t'), '::after').content]), [false, [false, 'on false'], 'none'].map((v, i) => i === 1 ? ['on false', false] : v));
  await held('held sideways again', () => sideways.hold('landscape')); f.check(await f.turned() === 'right', 'and turned again, on the side chosen');
  await wait(2100);

  // the side is kept in this browser
  await p.reload(); await p.waitForSelector('#act'); f.check(await f.turned() === 'right', 'the side is still the chosen one after loading anew'); await wait(2100);

  // a slider: along it changes the number, across it the panel scrolls
  const top = () => f.get(() => document.querySelector('#panel').scrollTop);
  let r = await f.middle('#range'); const w = await f.get(() => document.querySelector('#range').getBoundingClientRect().width);
  await f.get(() => { window.changes = 0; document.querySelector('#range').addEventListener('change', () => changes++); });
  await f.swipe(r[0], r[1], w * .3, 0); s = await seen(); f.check(s.value > 70 && s.value < 90 && await top() === 0, 'a swipe along the slider, ' + s.value); assert.ok(await f.get(() => changes) >= 1);
  // the browser itself puts the knob where the finger comes down: come down on the knob
  const had = s.value; r = await f.middle('#range'); await f.swipe(r[0] - w / 2 + 8 + (w - 16) * had / 100, r[1], 0, -70); await wait(100); s = await seen(); f.check(s.value === had && await top() > 30, 'a swipe across it scrolls the panel');
  // a list: a finger moves it, a flick goes on, and neither picks anything
  await f.get(() => { document.querySelector('#panel').scrollTop = 0; });
  const at = await f.middle('#panel'); await f.swipe(at[0], at[1] + 50, 0, -90, { steps: 4 }); const first = await top(); await wait(500);
  s = await seen(); f.check(first >= 60 && await top() > first && s.picked === 0, `a flick scrolls (${first} -> ${await top()}) and picks nothing`);
  // a list the game moves itself while a flick still glides stays where the game put it
  await f.swipe(at[0], at[1] + 50, 0, -90, { steps: 4 }); await f.get(() => { document.querySelector('#panel').scrollTop = 100; }); await wait(200); assert.equal(await top(), 100, 'the glide gives way');
  await f.tapOn('#list button:first-child'); f.check((await seen()).picked === 1, 'a tap picks');

  // the keyboard comes up from the bottom of the page: what is typed into is pushed clear of it, and the sizes stay
  await f.get(side => { const i = document.querySelector('#name'); if (side === 'right') return; i.style.left = 'auto'; i.style.right = '16px'; }, await f.turned());
  await f.get(() => { const v = Object.assign(new EventTarget(), { width: innerWidth, height: 0, offsetLeft: 0, offsetTop: 0 }); window.view = v; });
  const typeInto = async side => {
    await f.get(() => document.querySelector('#name').focus());
    const height = Math.round(ph * .55);
    await f.get(height => { Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => height }); visualViewport.dispatchEvent(new Event('resize')); }, height);
    await f.turned(); await wait(80);
    // where it lies on the upright page, asked of the part that is not covered
    const got = await p.evaluate(([w, h, side]) => { const e = document.querySelector('#name'), b = e.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2, shift = parseFloat(document.documentElement.style.getPropertyValue('--pm-turn-shift')) || 0;
      const page = [side === 'left' ? [w - b.top, b.left - shift] : [b.top, h - shift - b.left], side === 'left' ? [w - b.bottom, b.right - shift] : [b.bottom, h - shift - b.right]];
      return { lowest: Math.max(page[0][1], page[1][1]), shift, onTop: document.elementFromPoint(...side === 'left' ? [w - y, x - shift] : [y, h - shift - x]) === e, sizes: [innerWidth, innerHeight] }; }, [pw, ph, side]);
    assert.ok(got.lowest <= height && got.onTop, `${side}: the box typed into is seen ${JSON.stringify(got)}`); assert.deepEqual(got.sizes, [ph, pw]);
    assert.equal(await f.get(() => (document.activeElement.blur(), 1)), 1); await f.tapOn('#name'); f.check(await f.get(() => document.activeElement.id === 'name'), `${side}: a finger lands on it while pushed (${got.shift})`);
    await f.get(() => { document.activeElement.blur(); delete visualViewport.height; visualViewport.dispatchEvent(new Event('resize')); }); await wait(600);
    assert.equal(await f.get(() => document.documentElement.style.getPropertyValue('--pm-turn-shift')), '', 'and comes back down');
    return got.shift;
  };
  // right: the picture's left side is the bottom of the page, where the box is
  f.check(await typeInto('right') > 0, 'right: pushed clear');
  await f.get(() => { sideways.turnRound(); const i = document.querySelector('#name'); i.style.left = 'auto'; i.style.right = '16px'; }); await f.turned(); await wait(100);
  f.check(await typeInto('left') > 0, 'left: pushed clear');

  // full screen and the lock are asked for during the tap itself
  await f.get(() => { window.asked = []; document.documentElement.requestFullscreen = async () => { asked.push('full ' + navigator.userActivation.isActive); };
    Object.defineProperty(screen.orientation, 'lock', { configurable: true, value: async way => { asked.push(way); } }); window.page = 1; });
  await f.get(() => { document.querySelector('#panel').scrollTop = 0; }); await f.tapOn('#full'); await wait(100); assert.deepEqual(await f.get(() => asked), ['full true', 'landscape']);
  // a page switched by a tap: nothing is loaded anew, and the points stay right both ways
  await f.tapOn('#hold'); await wait(150); f.check(await f.turned() === null && await f.get(() => page) === 1, 'switched upright without loading');
  await f.tapOn('#hold'); await wait(150); f.check(await f.turned() === 'left', 'and back by a finger on the upright page');
  assert.equal(await f.get(() => asked.length), 2, 'nothing goes full screen unasked');

  // the phone really turned: not turned twice, and the sizes are the browser's own
  await f.turn(); await wait(300); f.check(await f.turned() === null, 'laid on its side it is not turned again');
  assert.deepEqual(await f.get(() => [innerWidth, innerHeight, document.body.getAttribute('style') || '']), [ph, pw, '']);
  await f.tap(ph * .4, pw * .5); assert.deepEqual((await seen()).taps.at(-1), [Math.round(ph * .4), Math.round(pw * .5)]);
  await f.turn(); await wait(300); f.check(await f.turned() === 'left', 'and upright again');

  // run lock and the pedals of a car, on the turned picture
  for (const part of ['spots', 'drivepad']) await p.addScriptTag({ url: site.url + 'dist/' + part + '.js' });
  await f.get(() => { document.querySelector('#panel').hidden = true; window.run = Partmoor.createRunLock(demo.input, { radius: 50 }); });
  await f.down(f.W * .2, f.H * .8, 1); await f.move(f.W * .2, f.H * .8 - 130, 1); await wait(60); await f.up(); await wait(90);
  f.check(await f.get(() => run.locked && run.move.y === 1), 'pushed far up the picture and let go: runs on');
  await f.get(() => { run.destroy(); window.pad = Partmoor.createDrivePad({ press: Partmoor.press, speed: () => 5 });
    const put = (e, style) => Object.assign(e.style, { position: 'fixed', ...style }); put(pad.wheel, { left: '10px', bottom: '60px', width: '160px' }); put(pad.gas, { right: '10px', bottom: '10px', width: '70px', height: '90px' }); put(pad.brake, { right: '100px', bottom: '10px', width: '70px', height: '90px' }); });
  const wheel = await f.middle('.pm-pad-wheel'), gas = await f.middle('.pm-pad-gas'), brake = await f.middle('.pm-pad-brake');
  await f.down(...wheel, 1); await f.move(wheel[0] + 50, wheel[1], 1); await f.down(...gas, 2); await wait(60);
  let car = await f.get(() => pad.step()); f.check(car.steer > .4 && car.throttle === 1, 'steering right and gas');
  await f.move(...brake, 2); await wait(60); car = await f.get(() => pad.step()); f.check(car.throttle === -1, 'slid onto the brake'); await f.up(); await wait(60);
  await f.shot('sideways-pad');
  await f.get(() => { pad.destroy(); });

  // a second copy of partmoor does not put its own over the first
  await p.addScriptTag({ url: site.url + 'dist/sideways.js?again' });
  assert.equal(await f.get(() => Partmoor.createSideways() === sideways), true);
  await f.tap(f.W * .4, f.H * .5); assert.deepEqual((await seen()).taps.at(-1), [Math.round(f.W * .4), Math.round(f.H * .5)], 'points are turned once');

  // which way the phone lies picks the side, until the player has chosen
  await f.get(() => { localStorage.removeItem('pm-side'); }); await p.reload(); await p.waitForSelector('#act');
  const lie = x => f.get(x => { for (let i = 0; i < 12; i++) dispatchEvent(new DeviceMotionEvent('devicemotion', { accelerationIncludingGravity: { x, y: 0, z: 0 } })); return sideways.turned; }, x);
  assert.equal(await lie(-9), 'right'); assert.equal(await lie(9), 'left'); await f.get(() => sideways.turnRound()); assert.equal(await lie(9), 'right', 'chosen: the phone is not asked');

  // what the game had written on the element comes back as it was, one side of a shorthand too
  assert.deepEqual(await f.get(() => { sideways.hold('portrait'); document.body.style.marginLeft = '3px'; document.documentElement.style.overflowY = 'scroll'; sideways.hold('landscape'); sideways.hold('portrait');
    const got = [document.body.getAttribute('style'), document.documentElement.getAttribute('style')]; document.body.removeAttribute('style'); document.documentElement.removeAttribute('style'); sideways.hold('landscape'); return got; }), ['margin-left: 3px;', 'overflow-y: scroll;']);

  // taken back, everything is the browser's own again
  await f.get(() => { localStorage.removeItem('pm-side'); sideways.destroy(); }); await f.turned();
  const left = await untouched(p); assert.deepEqual({ ...left, added: 0 }, NOTHING, 'after destroy');
  assert.equal(await f.get(() => [m => 0, document.documentElement.getAttribute('style'), innerWidth].slice(2)[0]), pw);
} });

// ---- a phone held sideways already: nothing is turned until it is held upright. And what is made before the part still hears the right size
const bad2 = await fingers({ url: URL_ + '?plain', ready: '#act', exit: false, out, phones: { 'side': [844, 390], 'small side': [667, 320] }, async play(f) {
  const p = f.page, { width: pw, height: ph } = p.viewportSize();
  await f.get(() => { window.sizes = []; addEventListener('resize', () => sizes.push([innerWidth, innerHeight])); document.documentElement.requestFullscreen = async () => { window.fulls = (window.fulls || 0) + 1; };
    window.turns = []; window.sideways = Partmoor.createSideways({ tapToEnter: true, onBeforeTurn: (a, b) => turns.push(['before', a, b, innerWidth]), onTurn: (a, b) => turns.push(['after', a, b, innerWidth]) });
    const a = document.createElement('a'); a.id = 'link'; a.textContent = '連結'; a.style.cssText = 'position:fixed;left:40%;top:40%;padding:12px;background:#fff'; document.body.append(a); });
  f.check(await f.turned() === null && await f.get(() => innerWidth) === pw, 'held sideways: not turned');
  await f.tapOn('#link'); f.check(!await f.get(() => window.fulls), 'a tap on a link stays as it is');
  await f.tap(pw * .5, ph * .8); f.check(await f.get(() => window.fulls) === 1, 'tapToEnter: a tap goes full screen');
  await f.get(() => sideways.leave()); await f.tap(pw * .5, ph * .8); f.check(await f.get(() => window.fulls) === 1, 'not after the player left');
  await f.get(() => { sideways.start(); }); f.check(await f.get(() => window.fulls) === 1, 'nor by the start button'); await f.get(() => { sideways.enter(); }); f.check(await f.get(() => window.fulls) === 2, 'the full screen button does');
  // turned upright in the hand: what listened before the part was made hears the picture's size, not the page's
  await f.turn(); await p.waitForTimeout(300); f.check(await f.turned() === 'left', 'held upright: turned');
  assert.deepEqual(await f.get(() => sizes.at(-1)), [pw, ph], 'heard the picture');
  assert.deepEqual(await f.get(() => turns), [['before', 'left', null, ph], ['after', 'left', null, pw]], 'told before and after');
  await f.tapOn('#act'); f.check(await f.get(() => demo.seen.held) === 1, 'the button is pressed');
  await f.turn(); await p.waitForTimeout(300); assert.deepEqual(await f.get(() => sizes.at(-1)), [pw, ph]); f.check(await f.turned() === null, 'back');
} });
site.close();
assert.equal(bad + bad2, 0);
