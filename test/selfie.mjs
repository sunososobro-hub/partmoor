// demo/selfie.html in Chrome with a made-up camera (dist/frontcam.js, dist/cutout.js, dist/photo.js, dist/phoneturn.js): a computer, a phone upright and on its side.
// Nothing is asked or fetched before the press, every way out turns the camera off, no picture leaves the page, the edge keeps nothing of the wall behind.
// REAL=1 takes the real model from the network too; SHOTS=folder keeps pictures.
import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import fs from 'node:fs'; import { serve } from '../tools/fingers.mjs';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const site = await serve(new URL('../', import.meta.url).pathname), out = process.env.SHOTS, real = !!process.env.REAL;
const br = await chromium.launch({ args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
// counts cameras and what is sent, before the page does anything
const watch = () => {
  const w = window.seen = { asked: [], tracks: [], sent: [] }, md = navigator.mediaDevices, get = md.getUserMedia.bind(md);
  md.getUserMedia = async c => { w.asked.push(c); if (w.hold) await w.hold; if (w.refuse) throw new DOMException('no', w.refuse); const s = await get(c); w.tracks.push(...s.getTracks()); return s; };
  for (const [o, n] of [[window, 'fetch'], [navigator, 'sendBeacon'], [XMLHttpRequest.prototype, 'send'], [WebSocket.prototype, 'send']]) { const f = o[n]; o[n] = function (...a) { w.sent.push([n, String(a[0]?.url ?? a[0]), a[1]?.method ?? 'GET', !!a[1]?.body]); return f.apply(this, a); }; }
};
const off = p => p.evaluate(() => ({ live: demo.cam.live, on: seen.tracks.filter(t => t.readyState === 'live').length, src: demo.cam.video?.srcObject ?? null, turn: demo.turn.on, picture: demo.cutout.picture }));
const OFF = { live: false, on: 0, src: null, turn: false, picture: null };
try {
  for (const [name, options] of [['computer', { viewport: { width: 1200, height: 700 } }], ['upright', { viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true }], ['on its side', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }]]) {
    const c = await br.newContext(options), p = await c.newPage(), errs = [], away = []; p.on('pageerror', e => errs.push(e.message)); p.on('request', r => { if (!r.url().startsWith(site.url) && !/^(blob|data):/.test(r.url())) away.push(r.url()); });
    await p.addInitScript(watch); await p.goto(site.url + 'demo/selfie.html' + (real ? '' : '?fake')); await p.waitForTimeout(200);
    assert.deepEqual(await p.evaluate(() => [seen.asked.length, seen.sent.length, !!document.querySelector('video')]), [0, 0, false], name + ': nothing before the press'); assert.deepEqual(away, []);
    const open = async () => { await p.click('#open'); await p.waitForFunction(() => demo.cutout.ready, null, { timeout: 60000 }); };
    await open(); assert.deepEqual(await p.evaluate(() => [seen.asked[0].audio, seen.asked[0].video.facingMode, seen.tracks.length]), [false, 'user', 1]);
    // the buttons are on the page, big enough, and not on top of each other
    const boxes = await p.$$eval('#bar button', l => l.map(b => { const r = b.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })), { width: W, height: H } = options.viewport;
    boxes.forEach(([l, t, r, b], i) => { assert.ok(l >= 0 && t >= 0 && r <= W && b <= H && b - t >= 44, name + ': a button off the page'); boxes.slice(i + 1).forEach(o => assert.ok(r <= o[0] || o[2] <= l || b <= o[1] || o[3] <= t, name + ': buttons overlap')); });
    // moved and made bigger
    const mid = () => p.evaluate(() => { const b = demo.figure.box(innerWidth, innerHeight); return [b.x + b.w / 2, b.y + b.h / 2, demo.figure.at.scale]; });
    const [x, y] = (await mid()).map(Math.round), from = await mid();
    if (options.hasTouch) {
      const s = await c.newCDPSession(p), touch = (type, ...at) => s.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([a, b], id) => ({ id, x: a, y: b })) });
      await touch('touchStart', [x, y - 30]); await touch('touchMove', [x - 60, y - 60]); await touch('touchEnd'); const m = await mid(); assert.ok(Math.abs(m[0] - from[0] + 60) < 2 && Math.abs(m[1] - from[1] + 30) < 2, name + ': follows the finger');
      await touch('touchStart', [m[0] - 20, m[1]]); await touch('touchStart', [m[0] - 20, m[1]], [m[0] + 20, m[1]]); await touch('touchMove', [m[0] - 30, m[1]], [m[0] + 30, m[1]]); await touch('touchEnd'); assert.ok(Math.abs((await mid())[2] - 1.5) < 0.02, name + ': two fingers');
    } else {
      await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x - 80, y - 40); await p.mouse.up(); assert.ok(Math.abs((await mid())[0] - from[0] + 80) < 2); await p.mouse.wheel(0, -200); await p.waitForTimeout(100); assert.ok((await mid())[2] > 1.1);
    }
    await p.click('#flip'); assert.equal(await p.evaluate(() => demo.figure.at.mirror), false);
    // the picture: as big as the scene, not blank, the words in the corner
    await p.click('#take'); await p.waitForFunction(() => !document.querySelector('#shot').hidden);
    assert.deepEqual(await p.evaluate(() => [demo.canvas.width === document.querySelector('#scene').width, Partmoor.isBlank(demo.canvas), Partmoor.isBlank(document.createElement('canvas'))]), [true, false, true]);
    if (out) { fs.mkdirSync(out, { recursive: true }); await p.screenshot({ path: `${out}/selfie-${name.replaceAll(' ', '-')}.png` }); }
    const got = p.waitForEvent('download'); await p.click('#save'); assert.equal((await got).suggestedFilename(), 'selfie.png'); await p.click('#again');
    // every way out
    await p.click('#open'); assert.deepEqual(await off(p), OFF, name + ': closed'); assert.equal(await p.evaluate(() => demo.why), 'closed');
    for (const [way, why, go] of [['hidden', 'hidden', () => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; }], ['the page is left', 'left', () => window.dispatchEvent(new Event('pagehide'))], ['taken away', 'ended', () => seen.tracks.at(-1).dispatchEvent(new Event('ended'))]]) {
      await open(); await p.evaluate(go); assert.deepEqual(await off(p), OFF, `${name}: ${way}`); assert.equal(await p.evaluate(() => demo.why), why);
    }
    // closed while the browser still asks: the camera that comes late goes off
    await p.evaluate(() => { seen.hold = new Promise(r => { seen.go = r; }); }); await p.click('#open'); await p.waitForTimeout(50); await p.click('#open'); await p.evaluate(() => { seen.go(); seen.hold = null; }); await p.waitForTimeout(600); assert.deepEqual(await off(p), OFF, name + ': came late');
    for (const [refuse, word] of [['NotAllowedError', '沒有鏡頭權限'], ['NotFoundError', '找不到鏡頭']]) { await p.evaluate(r => { seen.refuse = r; }, refuse); await p.click('#open'); await p.waitForFunction(w => document.querySelector('#say').textContent.includes(w), word); assert.deepEqual(await off(p), OFF); }
    // nothing but the files of the model was ever asked for, and nothing handed over
    const sent = await p.evaluate(() => seen.sent); assert.ok(sent.every(([n, url, method, body]) => n === 'fetch' && method === 'GET' && !body && Object.keys(Partmoor.CUTOUT_FILES.hashes).some(f => url.endsWith('/' + f))), JSON.stringify(sent)); if (!real) assert.deepEqual(away, []);
    await p.evaluate(() => demo.cutout.release()); assert.equal(await p.evaluate(() => demo.cutout.loaded), false); if (!real) assert.equal(await p.evaluate(() => demo.closed), 1);
    assert.deepEqual(errs, []); await c.close(); console.log('ok   selfie:', name);
  }
  // somebody in black before a white wall, put on black: no pale rim; the same the other way round
  const p = await br.newPage(); await p.goto(site.url + 'demo/selfie.html?fake');
  const rim = (person, wall) => p.evaluate(([person, wall]) => {
    const w = 256, h = 192, src = document.createElement('canvas'), sure = new Uint8Array(w * h), inside = (x, y) => Math.hypot(x - 128, y - 110) < 60; src.width = 640; src.height = 480; const s = src.getContext('2d');
    s.fillStyle = wall; s.fillRect(0, 0, 640, 480); s.fillStyle = person; s.beginPath(); s.arc(320, 275, 150, 0, 7); s.fill();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sure[y * w + x] = Math.max(0, Math.min(255, 127 + (61.5 - Math.hypot(x - 128, y - 110)) * 40));   // the model takes in a little of the wall
    const pic = Partmoor.createCutout().cutWith(src, sure, w, h), d = pic.getContext('2d').getImageData(0, 0, pic.width, pic.height).data; let worst = 0, soft = 0, solid = 0;
    for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; if (a > 0.9) solid++; else if (a > 0.1) soft++; if (a > 0.05) worst = Math.max(worst, a * Math.abs(d[i] - (person === '#000' ? 0 : 255))); } return { worst, soft, solid, corner: d[3] };
  }, [person, wall]);
  for (const [a, b] of [['#000', '#fff'], ['#fff', '#000']]) { const r = await rim(a, b); console.log('rim', a, 'before', b, r); assert.ok(r.worst < 50 && r.soft > 500 && r.solid > 50000 && r.corner === 0, JSON.stringify(r)); }
  console.log('ok   selfie: the edge');
  // the careful cut for the picture that is kept: a made-up runtime in the real worker, and every way it can fail still gives a picture
  const FAKE = { runtime: `export const env = { wasm: {} };
    export class Tensor { constructor(type, data, dims) { Object.assign(this, { data, dims }); } }
    export const InferenceSession = { async create(model) { const mode = new TextDecoder().decode(model), mjs = await import(env.wasm.wasmPaths.mjs), wasm = await (await fetch(env.wasm.wasmPaths.wasm)).text(); if (mjs.default !== 'glue' || wasm !== 'wasm' || env.wasm.numThreads !== 1) throw new Error('not handed over'); if (mode === 'no start') throw new Error('out of memory');
      return { inputNames: ['input'], outputNames: ['output'], async run({ input: { data, dims: [, , h, w] } }) { if (mode === 'hangs') await new Promise(() => {}); if (mode === 'breaks') throw new Error('broke'); if (mode === 'silent') { Promise.reject(new Error('nobody caught')); await new Promise(() => {}); }
        // light is the person: the picture itself is the mask
        return { output: { data: Float32Array.from({ length: w * h }, (_, i) => (data[i] + 1) / 2) } }; } }; } };`, glue: `export default 'glue';`, wasm: 'wasm' };
  const { createHash } = await import('node:crypto'), files = mode => Object.fromEntries(Object.entries({ ...FAKE, model: mode }).map(([k, body]) => [k, { roots: ['https://one.test/', 'https://two.test/'], path: `${mode.replaceAll(' ', '-')}/${k}`, hash: 'sha384-' + createHash('sha384').update(mode === 'changed' && k === 'model' ? 'another' : body).digest('base64'), body }]));
  for (const [name, options] of [['computer', { viewport: { width: 1200, height: 700 } }], ['upright', { viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true }], ['on its side', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }]]) {
    const c = await br.newContext(options), p = await c.newPage(), errs = [], got = []; p.on('pageerror', e => errs.push(e.message));
    await p.route(/^https:\/\/(one|two)\.test\//, r => { const u = new URL(r.request().url()), [mode, k] = u.pathname.slice(1).split('/'); got.push([r.request().method(), u.host, mode, k]); const f = files(mode.replaceAll('-', ' ')); return u.host === 'one.test' && k === 'glue' || mode === 'gone' ? r.fulfill({ status: 503 }) : r.fulfill({ body: f[k].body, headers: { 'access-control-allow-origin': '*' } }); });
    await p.goto(site.url + 'demo/selfie.html?fake');
    const use = (mode, timeout = 5000) => p.evaluate(async ([files, timeout]) => { demo.portrait.release(); demo.portrait = Partmoor.createPortrait({ files, timeout }); try { await demo.portrait.load(); return 'ok'; } catch (e) { return e.why; } }, [files(mode), timeout]);
    const takes = async () => { await p.click('#take'); await p.waitForFunction(() => !document.querySelector('#shot').hidden, null, { timeout: 20000 }); const r = await p.evaluate(() => [Partmoor.isBlank(demo.canvas), demo.canvas.width, document.querySelector('#say').textContent, demo.portrait.loaded]); await p.click('#again'); assert.equal(r[0], false); assert.equal(r[1], await p.evaluate(() => document.querySelector('#scene').width)); return r; };
    await p.click('#open'); await p.waitForFunction(() => demo.cutout.ready);
    // still on its way, lost, another file than was looked at, no memory to start, stuck, broken, silent: the quick cut goes into the picture, and nothing is asked of it again
    await p.evaluate(() => { demo.portrait = Partmoor.createPortrait({ loader: () => new Promise(() => {}) }); demo.portrait.load().catch(() => {}); }); assert.equal((await takes())[3], false);
    for (const mode of ['gone', 'changed', 'no start']) { assert.equal(await use(mode), 'failed', mode); await takes(); }
    for (const mode of ['hangs', 'breaks', 'silent']) { assert.equal(await use(mode, 400), 'ok', mode); const [, , said, loaded] = await takes(); assert.deepEqual([said, loaded], ['', false], mode); }
    // the good one: what comes back is as fine as the camera's picture, light parts solid, dark ones gone, and the worker ends with the camera
    assert.equal(await use('good'), 'ok'); assert.equal((await takes())[3], true);
    const cut = await p.evaluate(async () => {
      const s = document.createElement('canvas'); s.width = 1600; s.height = 1200; const g = s.getContext('2d'); g.fillRect(0, 0, 1600, 1200); g.fillStyle = '#fff'; g.fillRect(500, 300, 600, 900); const said = [];
      const first = demo.portrait.cut(s); await demo.portrait.cut(s).catch(e => said.push(e.why)); const c = await first, d = demo.cutout.dress(c), at = (c, x, y) => [...c.getContext('2d').getImageData(x, y, 1, 1).data];
      const late = demo.portrait.cut(s).catch(e => said.push(e.why)); demo.cam.close(); await late; await demo.portrait.cut(s).catch(e => said.push(e.why)); return { size: [c.width, c.height, d.width, d.height], in: at(c, 640, 700)[3], out: at(c, 100, 700)[3], dressed: at(d, 640, 700)[3], said, loaded: demo.portrait.loaded };
    });
    assert.deepEqual(cut, { size: [1280, 960, 1280, 960], in: 255, out: 0, dressed: 255, said: ['busy', 'released', 'early'], loaded: false });
    assert.ok(got.every(([method]) => method === 'GET') && got.some(([, host, mode, k]) => host === 'two.test' && mode === 'good' && k === 'glue'), 'the second address when the first fails'); assert.deepEqual(errs, []); await c.close(); console.log('ok   selfie: the careful cut,', name);
  }
} finally { await br.close(); site.close(); }
