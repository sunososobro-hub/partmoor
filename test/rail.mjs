// The train demo in real Chromium: driven with the keyboard on a computer, then with real fingers on phones held both ways.
// SHOTS=<folder> keeps the pictures. Also: our stand-in three.js of the unit tests gives the same places as the real ones.
import assert from 'node:assert/strict'; import { mkdirSync } from 'node:fs'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fingers, serve } from '../tools/fingers.mjs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright'), root = new URL('../', import.meta.url).pathname, out = process.env.SHOTS;

const need = createRequire(import.meta.url);
const three = await readFile(process.env.THREE_MIN || need.resolve('three/build/three.min.js'), 'utf8'), body = { body: three, contentType: 'text/javascript' };
{
  const { THREE: standIn } = await import('./rail-three.js'), { createRailPath, placeRail } = await import('../src/people/ride/rail.js');
  const points = Array.from({ length: 80 }, (_, i) => ({ x: 60 * Math.sin(i / 12), y: 4 * Math.sin(i / 9), z: i * 5 })), spec = { length: 14, spacing: 9, cars: 3 };
  for (const name of ['three', 'three-new']) {
    let real; try { real = await import(name); } catch (e) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; console.log('rail: no', name, 'here'); continue; }
    const a = createRailPath(standIn, points), b = createRailPath(real, points); let off = 0;
    for (let d = 60; d < a.length; d += 3.7) for (let car = 0; car < 3; car++) { const p = placeRail(a, d, spec, car), q = placeRail(b, d, spec, car); for (const k of Object.keys(p)) off = Math.max(off, Math.abs(p[k] - q[k])); }
    assert.ok(off < 1e-6, `${name} r${real.REVISION} places the cars elsewhere: ${off}`); console.log('rail: same places with three r' + real.REVISION);
  }
}

const site = await serve(root), br = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const p = await br.newPage({ viewport: { width: 1200, height: 700 } }), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route('**/three.min.js', r => r.fulfill(body)); await p.goto(site.url + 'demo/rail.html'); await p.waitForFunction(() => window.demo);
  const seen = () => p.evaluate(() => ({ speed: demo.state.speed, at: demo.state.distance, motor: demo.noise.motor, brake: demo.noise.brake, clacks: demo.clacks, sound: demo.sound.context?.state ?? null }));
  let s = await seen(); assert.ok(s.speed === 0 && !s.sound, 'stands, silent before the first key');
  await p.keyboard.down('KeyW'); await p.waitForFunction(() => demo.state.speed > 6, null, { timeout: 30000 }); s = await seen(); assert.ok(s.sound === 'running' && s.motor > .1, 'drives and sounds: ' + JSON.stringify(s));
  await p.waitForFunction(() => demo.clacks > 3, null, { timeout: 30000 }); await p.keyboard.up('KeyW');
  const off = await p.evaluate(() => { demo.place(); return Math.max(...demo.cars.map(g => { g.updateMatrixWorld(true); return Math.max(...[-4, 4].map(z => { const w = g.localToWorld(new THREE.Vector3(0, -.2, z)); let near = 1e9; for (let d = 0; d < demo.path.length; d += .25) { const r = demo.path.at(d); near = Math.min(near, Math.hypot(r.x - w.x, r.y - w.y, r.z - w.z)); } return near; })); })); });
  assert.ok(off < .4, 'both bogies of both cars are on the rails: ' + off);
  if (out) { mkdirSync(out, { recursive: true }); await p.screenshot({ path: path.join(out, 'computer.jpg'), type: 'jpeg', quality: 80 }); }
  const fast = (await seen()).speed; await p.keyboard.down('Space'); await p.waitForFunction(() => demo.noise.brake > .02, null, { timeout: 15000 }); await p.waitForFunction(() => demo.state.speed === 0, null, { timeout: 30000 }); await p.keyboard.up('Space'); assert.ok(fast > 5);
  await p.keyboard.down('KeyR'); await p.waitForFunction(() => demo.state.speed < -2, null, { timeout: 30000 }); await p.keyboard.up('KeyR');
  await p.keyboard.press('KeyM'); assert.equal(await p.textContent('#sound'), '聲音：關');
  // the tab goes away with a key held: paused, the key is let go, and no leap on the way back
  await p.keyboard.down('KeyW'); await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  s = await seen(); await p.waitForTimeout(1200); assert.equal((await seen()).at, s.at, 'stands still while hidden'); assert.ok(await p.evaluate(() => demo.pause.paused && !demo.input.go));
  await p.evaluate(() => { delete document.hidden; }); await p.keyboard.up('KeyW'); await p.mouse.click(600, 300); await p.waitForTimeout(150); const back = await seen(); assert.ok(Math.abs(back.at - s.at) < 3 && !(await p.evaluate(() => demo.pause.paused)), 'no leap: ' + (back.at - s.at));
  assert.deepEqual(errs, []);
} finally { await br.close(); site.close(); }

const phones = await serve(root);
const bad = await fingers({ url: 'about:blank', exit: false, out, phones: { up: [390, 760], side: [844, 390], 'small up': [320, 480], 'small side': [667, 320] }, async play(f) {
  await f.page.route('**/three.min.js', r => r.fulfill(body)); await f.page.goto(phones.url + 'demo/rail.html');
  const seen = () => f.get(() => ({ speed: demo.state.speed, at: demo.state.distance, go: demo.input.go, brake: demo.input.brake, motor: demo.noise.motor, sound: demo.sound.context?.state ?? null,
    fit: document.documentElement.scrollWidth <= innerWidth && ['go', 'brake', 'reverse', 'sound'].every(i => { const r = document.getElementById(i).getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && r.width >= 44 && r.height >= 44 && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2).id === i; }) }));
  await f.page.waitForFunction(() => window.demo); let s = await seen(); f.check(s.fit, 'every button is on the screen, big enough and on top'); f.check(!s.sound, 'silent before the first tap');
  await f.tapOn('#sound'); await f.tapOn('#sound'); await f.page.waitForTimeout(200); s = await seen(); f.check(s.sound === 'running', 'a tap starts the sound: ' + s.sound);
  const [gx, gy] = await f.middle('#go'); await f.down(gx, gy, 1); await f.page.waitForFunction(() => demo.state.speed > 5, null, { timeout: 30000 }); s = await seen(); f.check(s.go && s.motor > .1, 'holding the thumb drives');
  await f.shot('driving'); await f.up(1); await f.page.waitForTimeout(100); f.check(!(await seen()).go, 'letting go coasts');
  const [bx, by] = await f.middle('#brake'); await f.down(gx, gy, 1); await f.down(bx, by, 2); await f.page.waitForTimeout(100); s = await seen(); f.check(s.go && s.brake, 'two thumbs at once'); await f.up(1);
  await f.page.waitForFunction(() => demo.state.speed === 0, null, { timeout: 30000 }); await f.up(2); f.check(!(await seen()).brake, 'braked to a stop');
  const [rx, ry] = await f.middle('#reverse'); await f.down(rx, ry, 1); await f.page.waitForFunction(() => demo.state.speed < -2, null, { timeout: 30000 }); await f.up(1); f.check(true, 'backs up');
  await f.turn(); await f.page.waitForTimeout(300); s = await seen(); f.check(s.fit, 'still on the screen after turning the phone'); await f.shot('turned');
} });
phones.close();
assert.equal(bad, 0);
console.log('rail: ok');
