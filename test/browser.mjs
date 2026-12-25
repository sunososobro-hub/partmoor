// Real Chromium: fingers, keys, tab hiding, the loading screen, lighting shaders, and what the stats part really sends. Needs playwright.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright'), root = new URL('../', import.meta.url), posts = [];
const three = await readFile(process.env.THREE_MIN || createRequire(import.meta.url).resolve('three/build/three.min.js'));
const srv = http.createServer(async (q, s) => { if (q.method === 'POST') { let b = ''; for await (const c of q) b += c; posts.push(JSON.parse(b)); s.writeHead(204).end(); return; }
  try { const f = await readFile(new URL('.' + q.url.split('?')[0], root)); s.writeHead(200, { 'content-type': /\.m?js/.test(q.url) ? 'text/javascript' : 'text/html' }).end(f); } catch { s.writeHead(404).end(); } }).listen(0);
await new Promise(r => srv.on('listening', r));
const base = `http://127.0.0.1:${srv.address().port}/`, url = base + 'demo/index.html', br = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), errs = [];
const page = async o => { const c = await br.newContext(o), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(url); await p.waitForTimeout(400); await p.click('#go'); return p; };
const hide = (p, h) => p.evaluate(h => { Object.defineProperty(document, 'hidden', { configurable: true, value: h }); document.dispatchEvent(new Event('visibilitychange')); }, h);
try {
  const p = await page({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), cdp = await p.context().newCDPSession(p);
  const touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) }), st = async () => { await p.waitForTimeout(60); return p.evaluate(() => ({ m: demo.input.move, yaw: demo.me.yaw, touch: demo.input.isTouch })); }   // moves arrive with the next frame;
  assert.equal(await p.evaluate(() => document.querySelectorAll('.pm-load').length), 0, 'loading screen is gone');
  await touch('touchStart', [100, 600, 0]); await touch('touchMove', [100, 540, 0]); let s = await st(); assert.ok(s.m.y > .99 && Math.abs(s.m.x) < .01 && s.touch, 'push up = forward');
  await touch('touchStart', [100, 540, 0], [300, 500, 1]); await touch('touchMove', [100, 540, 0], [340, 500, 1]); s = await st(); assert.ok(s.yaw > .15 && s.m.y > .99, 'walk and look together');
  await touch('touchEnd'); s = await st(); assert.equal(s.m.amount, 0, 'stops when let go');
  for (let i = 0; i < 30; i++) { await touch('touchStart', [60 + i, 600, 0]); await touch('touchMove', [60 + i, 560, 0]); await touch('touchEnd'); }
  await touch('touchStart', [100, 600, 0]); await touch('touchMove', [150, 600, 0]); s = await st(); assert.ok(s.m.x > .99, 'still right after many quick strokes'); await touch('touchEnd');
  await p.waitForTimeout(400); assert.equal(await p.evaluate(() => document.querySelectorAll('.nipple, .joystick').length), 0, 'no old sticks left on the page');
  await touch('touchStart', [8, 600, 0]); await touch('touchMove', [80, 600, 0]); s = await st(); assert.equal(s.m.amount, 0, 'screen edge is left to the phone'); await touch('touchEnd');
  // walk while holding a button for a long time: the system must not take either finger away
  const hb = await p.locator('#hit').boundingBox(), hx = hb.x + 40, hy = hb.y + 40; await touch('touchStart', [100, 600, 0]); await touch('touchMove', [100, 540, 0]); await touch('touchStart', [100, 540, 0], [hx, hy, 1]); await p.waitForTimeout(1500);
  assert.ok((await st()).m.y > .99, 'still walking'); await touch('touchEnd'); await p.waitForTimeout(60); const h = await p.evaluate(() => ({ h: demo.hits.at(-1), sel: String(getSelection()) })); assert.ok(h.h && !h.h.cancelled && !h.h.tap && h.h.ms > 1300 && h.sel === '', 'long press arrives whole, nothing selected ' + JSON.stringify(h));
  await touch('touchStart', [100, 600, 0]); await touch('touchMove', [100, 540, 0]); await hide(p, true); assert.ok(await p.evaluate(() => demo.pause.paused && demo.input.move.amount === 0), 'hiding pauses and lets go');
  await hide(p, false); assert.ok(await p.evaluate(() => demo.pause.paused), 'waits for a tap'); for (const y of [540.5, 540]) { await p.waitForTimeout(150); await touch('touchMove', [100, y, 0]); } await touch('touchEnd'); await p.tap('#go'); assert.ok(!await p.evaluate(() => demo.pause.paused));

  const d = await page({ viewport: { width: 1000, height: 700 } }), mv = () => d.evaluate(() => demo.input.move);
  await d.evaluate(() => { window.asked = 0; document.getElementById('c').requestPointerLock = () => { asked++; }; }); await d.mouse.click(150, 400); assert.equal(await d.evaluate(() => asked), 1, 'a click on the left side still locks the mouse'); assert.equal((await mv()).amount, 0, 'the mouse does not move the stick');
  await d.keyboard.down('KeyW'); await d.keyboard.down('KeyD'); let m = await mv(); assert.ok(m.x > .7 && m.y > .7 && Math.hypot(m.x, m.y) < 1.001, 'diagonal is not faster');
  await d.evaluate(() => dispatchEvent(new Event('blur'))); assert.equal((await mv()).amount, 0, 'keys released on blur'); await d.keyboard.up('KeyW'); await d.keyboard.up('KeyD');
  await d.evaluate(() => { const i = document.createElement('input'); document.body.append(i); i.focus(); }); await d.keyboard.down('KeyW'); assert.equal((await mv()).amount, 0, 'typing a name does not walk'); await d.keyboard.up('KeyW');
  await d.evaluate(() => { document.activeElement.remove(); demo.input.destroy(); }); await d.keyboard.down('KeyW'); assert.equal((await mv()).amount, 0, 'destroy removes listeners');
  await d.waitForTimeout(1200); await d.evaluate(() => demo.stats.flush()); await d.waitForTimeout(300);
  const mine = posts.filter(x => x.id === posts.at(-1).id); assert.equal(mine.filter(x => x.open).length, 1, 'opens once'); assert.ok(mine.some(x => x.ev.some(e => e[0] === 'start'))); assert.ok(mine.reduce((a, x) => a + x.act, 0) >= 1, 'play time'); assert.equal(mine[0].open.ret, 0); assert.equal(mine[0].dev, 1);
  const n = posts.length; await d.goto(url + '?nostats=1'); await d.waitForTimeout(300); assert.equal(posts.slice(n).filter(x => x.open).length, 0, 'opt-out sends nothing');
  await d.goto(url + '?nostats=0'); await d.waitForTimeout(300); assert.equal(posts.at(-1).open.ret, 1, 'second visit the same day');
  const esm = await d.evaluate(async () => Object.keys(await import('/src/index.js')).sort().join()), dist = await d.evaluate(() => Object.keys(Partmoor).filter(k => k !== 'parts').sort().join()); assert.equal(esm, dist, 'both ways of loading offer the same');
  assert.deepEqual(errs, []); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });

  const f = await (await br.newContext()).newPage(); await f.route('**/dist/light.js', r => r.abort()); await f.goto(url); assert.ok(await f.evaluate(() => document.querySelector('.pm-load.err button').offsetWidth > 0), 'a missing script shows the reload button');

  const l = await (await br.newContext({ viewport: { width: 640, height: 360 } })).newPage(), log = []; l.on('console', m => { if (m.type() !== 'log') log.push(m.text()); }); l.on('pageerror', e => log.push(e.message));
  await l.route('**/three.min.js', r => r.fulfill({ body: three, contentType: 'text/javascript' })); await l.goto(base + 'demo/light.html'); await l.waitForTimeout(300);
  assert.deepEqual(await l.evaluate(() => demo.patched), [true, true, true]); const seen = {};
  for (const h of [6.6, 9, 12, 17, 23]) { seen[h] = await l.evaluate(h => { demo.s.value = h; demo.draw(); const c = document.querySelector('canvas'), t = document.createElement('canvas'); t.width = t.height = 16; const g = t.getContext('2d'); g.drawImage(c, 0, 0, 16, 16); const a = g.getImageData(0, 0, 16, 16).data; let v = 0; for (let i = 0; i < a.length; i += 4) v += a[i] + a[i + 1] + a[i + 2]; return v / 768; }, h); if (process.env.SHOT) await l.screenshot({ path: process.env.SHOT.replace('.png', `-${h}.png`) }); }
  assert.ok(seen[12] > 90 && seen[23] < 30 && seen[23] > 0 && seen[17] < seen[12], JSON.stringify(seen)); assert.deepEqual(log.filter(x => !/GPU stall|swiftshader|WebGL-/i.test(x)), [], 'shaders compile cleanly');
  // indoor scene: boxes first, then the "real" model; tilt and hide one copy; still drawn after turning away from the first copy
  for (const f of ['batch', 'indoor']) await l.addScriptTag({ url: base + `dist/${f}.js` });
  const seenAt = await l.evaluate(() => { const T = THREE, R = new T.WebGLRenderer({ preserveDrawingBuffer: true }); R.setSize(64, 64); const S = new T.Scene(), g = new T.Group(), cam = new T.PerspectiveCamera(50, 1, .1, 100); S.add(g); S.environment = Partmoor.roomReflection(T, R);
    const lamps = Partmoor.createLampLight({ ambient: () => [0, 0, 0] }); lamps.add({ x: 40, z: 0, power: 3 }); const b = Partmoor.createBatch(T, { light: i => lamps.at(i.x, i.z) }), part = c => [{ geometry: new T.BoxGeometry(1, 1, 1), material: new T.MeshBasicMaterial({ color: c }) }];
    b.add('box', { parent: g, x: 0 }); const id = b.add('box', { parent: g, x: 40 }); cam.position.set(40, 0, 3); cam.lookAt(40, 0, 0);
    const look = () => { R.render(S, cam); const c = document.createElement('canvas'); c.width = c.height = 1; const k = c.getContext('2d'); k.drawImage(R.domElement, 28, 28, 8, 8, 0, 0, 1, 1); return [...k.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    b.build('box', part('#00ff00')); const first = look(); b.build('box', part('#ff0000')); const model = look(), calls = R.info.render.calls; b.set(id, { hidden: true }); const gone = look(); b.set(id, { tilt: .1 }); const back = look(); return { first, model, gone, back, calls, children: g.children.length }; });
  assert.ok(seenAt.first[1] > 200 && seenAt.model[0] > 200 && seenAt.model[1] < 30 && seenAt.gone[0] < 30 && seenAt.back[0] > 200, JSON.stringify(seenAt)); assert.equal(seenAt.calls, 1); assert.equal(seenAt.children, 1, 'the boxes are gone once the model is there');
  // two people from one model: own bones, own colour, shape by distance, a motion held at an exact second
  await l.addScriptTag({ url: base + 'dist/crowd.js' });
  const people = await l.evaluate(() => { const T = THREE, make = (n, c) => { const g = new T.BoxGeometry(.4, 1.8, .3, 1, n, 1), k = g.attributes.position.count, one = new Float32Array(k * 4), zero = new Uint16Array(k * 4); for (let i = 0; i < k; i++) one[i * 4] = 1; g.setAttribute('skinIndex', new T.BufferAttribute(zero, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(one, 4)); const m = new T.SkinnedMesh(g, new T.MeshBasicMaterial({ color: c, skinning: true })), b = new T.Bone(), r = new T.Group(); b.name = 'Root'; r.add(b, m); r.updateMatrixWorld(true); m.bind(new T.Skeleton([b])); return r; };
    const clip = n => new T.AnimationClip(n, 1, [new T.VectorKeyframeTrack('Root.position', [0, 1], [0, 0, 0, n === 'fall' ? 5 : 1, 0, 0])]), crowd = Partmoor.createCrowd(T, { clips: [clip('walk'), clip('fall')], distances: [5], fade: 0.01 });
    const day = crowd.look([make(4, '#fff'), make(1, '#fff')]), night = crowd.look([make(4, '#0f0')]), a = crowd.actor(day), b = crowd.actor(day), x = q => q.mesh.skeleton.bones[0].position.x, S = new T.Scene(); S.add(a.object, b.object);
    a.play('fall', { at: .5 }); a.update(.1); a.play('fall', { at: .5 }); a.update(.1); b.tint(.5, 1, 1); a.wear(night); const near = a.mesh.geometry === night.shapes[0]; b.update(.1, 9); const far = b.mesh.geometry === day.shapes[1]; b.update(.1, 5); const slack = b.level;
    a.play('walk', { speed: 0 }); for (let i = 0; i < 5; i++) a.update(.1); return { a: x(a), b: x(b), bones: a.mesh.skeleton !== b.mesh.skeleton && a.mesh.skeleton.bones[0] !== b.mesh.skeleton.bones[0], red: b.mesh.material.color.r, green: a.mesh.material.color.r, near, far, slack }; });
  assert.ok(people.bones && people.near && people.far && people.slack === 1 && people.red === .5 && people.green === 0 && people.b === 0 && Math.abs(people.a) < 1, JSON.stringify(people));
  console.log('browser: ok');
} finally { await br.close(); srv.close(); }
