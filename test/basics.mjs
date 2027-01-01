// save, caption, share, loop and timing in real Chromium on both ways of holding a phone and on a computer; warmup with a real three.js scene.
import assert from 'node:assert/strict'; import { readFile } from 'node:fs/promises'; import { fingers, serve } from '../tools/fingers.mjs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright'), root = new URL('../', import.meta.url).pathname;
const three = await readFile(process.env.THREE_MIN || createRequire(import.meta.url).resolve('three/build/three.min.js'), 'utf8');

const bad = await fingers({ root, page: 'demo/basics.html', ready: '#act', exit: false, out: process.env.SHOTS, phones: { up: [390, 760], side: [844, 390], 'small up': [320, 480], 'small side': [667, 320] }, async play(f) {
  const cap = () => f.get(() => { const e = demo.caption.element, r = e.getBoundingClientRect(); return { on: e.classList.contains('on'), text: demo.caption.text, l: r.left, r: r.right, t: r.top, b: r.bottom, w: innerWidth, h: innerHeight }; });
  await f.tapOn('#talk'); await f.page.waitForTimeout(250); let c = await cap(); f.check(c.on && c.l >= 15 && c.r <= c.w - 15 && c.t > 0 && c.b <= c.h - 20, 'the caption is on the screen ' + JSON.stringify(c)); await f.clear('#act', ['.pm-cap']); await f.shot('caption');
  await f.turn(); c = await cap(); f.check(c.on && c.l >= 15 && c.r <= c.w - 15 && c.t > 0, 'and after turning the phone'); await f.clear('#act', ['.pm-cap']);
  f.check(await f.get(() => { const e = demo.caption.element, r = e.getBoundingClientRect(); return !e.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)); }), 'a finger goes through the caption');
  await f.get(() => { navigator.share = d => { window.sent = d; return Promise.resolve(); }; }); await f.tapOn('#share'); await f.page.waitForFunction(() => demo.shared).catch(() => {}); f.check(await f.get(() => demo.shared === '已分享' && sent.url === 'https://example.com/' && sent.text === '來玩'), 'a phone opens its share sheet');
  f.check(await f.get(async () => { navigator.share = () => Promise.reject(new DOMException('', 'AbortError')); return await Partmoor.shareIt({ text: 'x' }); }) === 'closed', 'closing the sheet is not an error');
} });
assert.equal(bad, 0);

const site = await serve(root), br = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), errs = [];
try {
  const cx = await br.newContext({ viewport: { width: 1200, height: 700 }, permissions: ['clipboard-read', 'clipboard-write'] }), p = await cx.newPage(), url = site.url + 'demo/basics.html', wait = ms => p.waitForTimeout(ms); p.on('pageerror', e => errs.push(e.message)); await p.goto(url);
  assert.equal(await p.evaluate(() => demo.save.get('visits', 0)), 1); await p.reload(); assert.equal(await p.evaluate(() => demo.save.get('visits', 0)), 2, 'remembered after a reload');
  // captions: plain text, once per key, waiting in line, standing still while paused
  const text = () => p.evaluate(() => demo.caption.text), until = t => p.waitForFunction(t => demo.caption.text === t, t, { timeout: 8000 });   // a slow machine takes longer, so wait for it instead of for a time
  assert.deepEqual(await p.evaluate(() => { const c = demo.caption, a = c.say('<img src=x onerror=alert(1)>', { who: '<b>x</b>', key: 'k', seconds: 1 }); return [a, c.say('again', { key: 'k' }), c.element.querySelectorAll('img').length, c.element.children.length]; }), [true, false, 0, 2]);
  await p.evaluate(() => demo.caption.say('second', { wait: true, seconds: .4 })); assert.match(await text(), /img/); await until('second'); await until('');
  await p.click('#pause'); await p.evaluate(() => demo.caption.say('held', { seconds: .3 })); const x0 = await p.evaluate(() => demo.x); await wait(800); assert.equal(await text(), 'held', 'time stands still while paused'); assert.equal(await p.evaluate(() => demo.x), x0); await p.click('#pause'); await until(''); await p.waitForFunction(x => demo.x > x, x0);
  assert.equal(await p.evaluate(() => { demo.caption.forget('k'); return demo.caption.say('back', { key: 'k' }); }), true); await p.evaluate(() => demo.caption.clear()); assert.equal(await text(), '');
  // share and copy
  const clip = () => p.evaluate(() => navigator.clipboard.readText());
  await p.evaluate(() => { navigator.share = () => { window.opened = true; return Promise.resolve(); }; }); await p.click('#share'); await p.waitForFunction(() => demo.shared === '已複製'); assert.equal(await p.evaluate(() => window.opened), undefined); assert.equal(await clip(), '來玩\nhttps://example.com/');
  await p.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }); const b = document.createElement('button'); b.id = 'old'; b.style.cssText = 'position:fixed;right:0;top:0'; b.onclick = async () => { window.ok = await Partmoor.copyText('舊方法'); }; document.body.append(b); }); await p.click('#old'); await p.waitForFunction(() => window.ok !== undefined); assert.equal(await p.evaluate(() => ok && document.querySelectorAll('textarea').length === 0), true, 'the old way works and cleans up');
  await p.evaluate(() => { delete navigator.clipboard; }); assert.equal(await clip(), '舊方法');
  await p.evaluate(() => { const c = Partmoor.copyText; Partmoor.copyText = async t => { const v = await c(t); window.copied = true; return v; }; }); await p.click('#copy'); await p.waitForFunction(() => window.copied); const report = await clip(); assert.match(report, /基本功範例 效能紀錄[\s\S]*fps[\s\S]*畫圖/); assert.ok(!report.includes('basics.html'), 'no address in it');

  // settings and styles from the built files, on a computer and a phone held both ways: a choice is still there after a reload
  for (const [width, height, phone] of [[1200, 700, false], [390, 760, true], [844, 390, true]]) {
    const cs = await br.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone }), s = await cs.newPage(); s.on('pageerror', e => errs.push(e.message));
    const open = async () => { await s.goto(url); await s.addScriptTag({ url: site.url + 'dist/config.js' }); await s.addScriptTag({ url: site.url + 'dist/settings.js' });
      return s.evaluate(() => { window.mine = Partmoor.createSettings({ volume: { range: [0, 1], usual: .8 } }, { save: Partmoor.createSave('settings-test') }); return mine.get('volume'); }); };
    assert.equal(await open(), .8); assert.equal(await s.evaluate(() => mine.set('volume', .3)), true); assert.equal(await open(), .3, 'kept after a reload');
    assert.deepEqual(await s.evaluate(() => Partmoor.layStyle({ a: { b: 1 } }, Partmoor.pickStyle({ night: { a: { c: 2 } } }, 'night'))), { a: { b: 1, c: 2 } });
    await cs.close();
  }

  // warmup: afterwards nothing new is built when hidden, far away and shadowed things are drawn for the first time
  const w = await cx.newPage(), said = []; w.on('pageerror', e => errs.push(e.message)); w.on('console', m => { if (/warmup|THREE.*(error|Shader)/i.test(m.text())) said.push(m.text()); }); await w.goto(site.url + 'demo/basics.html'); await w.addScriptTag({ content: three }); await w.addScriptTag({ url: site.url + 'dist/warmup.js' });
  const r = await w.evaluate(async () => {
    const T = THREE, build = () => { const R = new T.WebGLRenderer(); R.setSize(200, 100); R.shadowMap.enabled = true; const S = new T.Scene(), cam = new T.PerspectiveCamera(60, 2, .1, 50), sun = new T.DirectionalLight(); sun.castShadow = true; sun.position.set(3, 5, 2); S.add(sun, new T.AmbientLight());
      const off = new T.PointLight(); off.visible = false; S.add(off); const pic = c => { const d = document.createElement('canvas'); d.width = d.height = 8; d.getContext('2d').fillStyle = c; d.getContext('2d').fillRect(0, 0, 8, 8); return new T.CanvasTexture(d); }, g = new T.BoxGeometry();
      const hidden = new T.Group(); hidden.visible = false; const a = new T.Mesh(g, new T.MeshStandardMaterial({ map: pic('#f00') })); hidden.add(a, new T.PointLight()); const far = new T.Mesh(g, new T.MeshPhongMaterial({ map: pic('#0f0'), transparent: true })); far.position.z = 500; far.castShadow = true;
      const many = new T.InstancedMesh(g, new T.MeshLambertMaterial({ map: pic('#00f') }), 3); many.count = 0; const dots = new T.Points(g, new T.PointsMaterial()); dots.position.z = -5; const own = new T.Mesh(g, new T.ShaderMaterial({ uniforms: { t: { value: pic('#fff') } }, fragmentShader: 'uniform sampler2D t; void main(){ gl_FragColor=texture2D(t,vec2(.5)); }' })); own.position.x = 400;
      S.add(hidden, far, many, dots, own); return { R, S, cam, hidden, a, far, many, own, off }; };
    const reveal = q => { q.hidden.children[1].visible = false; q.hidden.visible = true; q.a.position.z = -4; q.far.position.set(1, 0, -4); q.many.count = 3; q.own.position.set(-1, 0, -4); }, counts = q => [q.R.info.programs.length, q.R.info.memory.textures];
    const cold = build(); cold.R.render(cold.S, cold.cam); const c0 = counts(cold); reveal(cold); cold.R.render(cold.S, cold.cam); const c1 = counts(cold);
    const q = build(), state = () => { const o = []; q.S.traverse(x => o.push([x.visible, x.layers.mask, x.frustumCulled, x.count])); return JSON.stringify([o, q.R.getViewport(new T.Vector4()), q.R.getScissor(new T.Vector4()), q.R.getScissorTest()]); }, before = state(), bar = [];
    const warm = Partmoor.createWarmup(T, { renderer: q.R, scene: q.S, camera: q.cam, budget: 0 }), one = await warm.run({ onProgress: v => bar.push(v) }), same = state() === before, w0 = counts(q), two = await warm.run(); reveal(q); q.R.render(q.S, q.cam); const w1 = counts(q);
    warm.reset(); const three_ = await warm.run();
    const late = new T.Mesh(new T.SphereGeometry(1, 8, 6), new T.MeshToonMaterial()), l0 = counts(q); await warm.prepare(late); const l1 = counts(q), out = !late.parent && late.visible; late.position.z = -4; q.S.add(late); q.R.render(q.S, q.cam); const l2 = counts(q); return { l0, l1, l2, out, c0, c1, w0, w1, one, two, again: three_.kinds, same, bar };
  });
  assert.ok(r.c1[0] > r.c0[0] && r.c1[1] > r.c0[1], 'without it things are made in the middle of the game ' + JSON.stringify(r)); assert.deepEqual(r.w1, r.w0, 'with it nothing new is made ' + JSON.stringify(r)); assert.equal(r.same, true, 'everything is put back');
  assert.equal(r.one.failed, 0); assert.equal(r.one.textures, 4); assert.equal(r.one.kinds, 5); assert.deepEqual(r.two, { textures: 0, kinds: 0, failed: 0 }); assert.equal(r.again, 5); assert.equal(r.bar.at(-1), 1); assert.ok(r.bar.every((v, i) => !i || v >= r.bar[i - 1]));
  assert.ok(r.l1[0] > r.l0[0] && r.out, 'prepared before it is in the scene ' + JSON.stringify(r)); assert.deepEqual(r.l2, r.l1);
  // stream: a real three.js texture starts small and grows without a gap
  await w.addScriptTag({ url: site.url + 'dist/stream.js' });
  const g = await w.evaluate(async () => { const T = THREE, pic = (n, c) => { const d = document.createElement('canvas'); d.width = d.height = n; const x = d.getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, n, n); return d.toDataURL(); };
    const R = new T.WebGLRenderer({ preserveDrawingBuffer: true }); R.setSize(8, 8); const S = new T.Scene(), cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2); cam.position.z = 1; const t = new T.Texture(); S.add(new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({ map: t })));
    const see = () => { R.render(S, cam); const gl = R.getContext(), p = new Uint8Array(4); gl.readPixels(4, 4, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); return [...p.slice(0, 3)].map(v => v > 128 ? 1 : 0).join('') + ' ' + t.image.width + ' ' + gl.getError(); };
    const s = Partmoor.createStream({ renderer: R }); s.picture(t, { small: pic(16, '#f00'), full: pic(64, '#0f0') }); await s.ready(); const a = see(); await s.start(); return [a, see(), R.info.memory.textures]; });
  assert.deepEqual(g, ['100 16 0', '010 64 0', 1]);
  assert.deepEqual(said, []); assert.deepEqual(errs, []);
} finally { await br.close(); site.close(); }
console.log('basics: ok');
