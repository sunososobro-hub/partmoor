// Real Chromium, WebGPU: waves come ashore, run up the beach, go back and leave it wet; the square goes with the player and the water neither jumps nor starts again; outside the square
// lies the sea of `seawaves`, to the millimetre; calm, middling and big seas differ; the hits are told where the shore is; without WebGPU the sea goes on as it was. Then the demo on
// all three shapes, with fingers. Needs playwright and three.js r183 or newer, found as in grass.mjs. Skipped without it. SHOW=<folder> also writes pictures and numbers.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { existsSync } from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import path from 'node:path';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright'), root = new URL('../', import.meta.url); let dir = process.env.THREE_NEW; if (!dir) try { dir = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three-new/webgpu'))); } catch { /* not installed */ }
if (!dir || !existsSync(path.join(dir, 'build/three.webgpu.js'))) { console.log('surf: skipped, no three.js r183 or newer (THREE_NEW)'); process.exit(0); }
const page = `<!doctype html><meta name="viewport" content="width=device-width"><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script><script src="/dist/seawaves.js"></script><script src="/dist/surf.js"></script><script type="module">
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl';
try {
const q = new URLSearchParams(location.search), { positionGeometry, vec2, vec3, vec4, float, uniform, Fn } = TSL, W = 200, H = 100, CELL = .5;
const R = new THREE.WebGPURenderer({ forceWebGL: q.has('gl'), antialias: false }); await R.init();
// the sea lies towards -z, the beach rises 1 in 6.5 from z = 0
const ground = (x, z) => Math.max(-9, z / 6.5), depth = p => p.y.div(-6.5).min(9), SEA = { windSpeed: 6, windFrom: 0, swellHeight: 1.5, swellPeriod: 6.2, swellFrom: 0 };
const sea = Partmoor.createSeaWaves(THREE, TSL, { renderer: R, tier: 'light', ...SEA }); let lift = 0; const surf = Partmoor.createSurf(THREE, TSL, { renderer: R, sea, ground: (x, z) => ground(x, z) + lift, tier: q.get('tier') || 'phone' });
// 100 m along the shore and 50 m across it seen from straight above: each pixel holds the height of the water at the place of rest it belongs to, its depth, how white it is, how wet the ground
const rt = new THREE.RenderTarget(W, H, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), cam = new THREE.OrthographicCamera(-50, 50, 25, -25, .1, 200); cam.up.set(0, 0, -1);
const middle = uniform(new THREE.Vector2()), g = new THREE.PlaneGeometry(110, 60, 220, 120).rotateX(-Math.PI / 2), scene = new THREE.Scene(), at = positionGeometry.xz.add(middle), high = TSL.varyingProperty('float', 'testHigh');
const make = from => { const m = new THREE.NodeMaterial(), w = from.waves({ at, waterDepth: depth(at), spacing: CELL }); m.blending = THREE.NoBlending; m.vertexNode = Fn(() => { const o = w.offset.toVar(); high.assign(o.y); return TSL.cameraProjectionMatrix.mul(TSL.cameraViewMatrix).mul(vec4(at.x, o.y.mul(1e-3), at.y, 1)); })(); m.fragmentNode = from === sea ? vec4(high, w.foam, 0, 0) : vec4(high, w.depth, w.lather.x, surf.ground(TSL.positionWorld.xz).wet); return m; };
const kinds = { surf: make(surf), sea: make(sea) }, mesh = new THREE.Mesh(g, kinds.surf); mesh.frustumCulled = false; scene.add(mesh);
const draw = async (k, x = 0, z = -8) => { mesh.material = kinds[k]; middle.value.set(x, z); cam.position.set(x, 100, z); cam.lookAt(x, 0, z); cam.updateMatrixWorld(); R.setRenderTarget(rt); R.setClearColor(0x000000, 0); R.render(scene, cam); R.setRenderTarget(null); const raw = await R.readRenderTargetPixelsAsync(rt, 0, 0, W, H), row = raw.length / H, d = new Float32Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W * 4; x++) d[(R.backend.isWebGPUBackend ? y : H - 1 - y) * W * 4 + x] = raw[y * row + x]; return d; };
const spot = (i, x = 0, z = -8) => [(i % W + .5) * CELL - 50 + x, (Math.floor(i / W) + .5) * CELL - 25 + z], done = () => R.backend.device?.queue.onSubmittedWorkDone();
const all = []; let px = 0, pz = -6; const go = async seconds => { for (let i = 0; i < Math.round(seconds * 30); i++) { sea.update(1 / 30, px, pz); surf.update(1 / 30, px, pz); if (i % 4 === 3) { await done(); await new Promise(r => setTimeout(r)); } all.push(...surf.takeHits()); } await done(); };
// how far up the beach the water stands, metres from the still line, mean over the middle 30 m; and how far the wet sand goes
const reach = d => { let sum = 0, wet = 0, n = 0, white = 0; for (let x = 70; x < 130; x++) { let up = -9, damp = -9; for (let y = 0; y < H; y++) { const i = y * W + x, z = spot(i)[1]; if (d[i * 4 + 1] > .02) up = Math.max(up, z); if (d[i * 4 + 3] > .15) damp = Math.max(damp, z); white += d[i * 4 + 2]; } sum += up; wet += damp; n++; } return { up: sum / n, wet: wet / n, white: white / n }; };
const out = { revision: parseInt(THREE.REVISION), webgpu: !!R.backend.isWebGPUBackend, tier: surf.tier }, apart = (a, b, skip = () => false, from = spot, c = 0) => { let most = 0; for (let i = 0; i < W * H; i++) if (!skip(...from(i))) most = Math.max(most, Math.abs(a[i * 4 + c] - b[i * 4 + c])); return most; };
if (surf.tier === 'light') { await go(1); const a = await draw('surf'), b = await draw('sea'); out.same = apart(a, b); out.spread = Math.max(...a.filter((v, i) => i % 4 === 0)); out.hits = all.length; }
else {
  await go(+(q.get('first') || 6)); const ups = [], whites = [];
  for (let i = 0; i < +(q.get('looks') || 16); i++) { await go(.4); const d = await draw('surf'); out.finite = (out.finite ?? true) && d.every(Number.isFinite); const r = reach(d); ups.push(r.up); whites.push(r.white); out.wet = Math.max(out.wet ?? -9, r.wet); out.wetNow = r.wet; if (i % 4 === 3) { const s = await draw('sea'); out.outside = Math.max(out.outside ?? 0, apart(d, s, (x, z) => Math.hypot(x - px, z - pz) < 32)); } }
  out.up = Math.max(...ups); out.down = Math.min(...ups); out.white = Math.max(...whites); out.hits = all.length; out.where = all.map(h => h.z); out.force = Math.max(0, ...all.map(h => h.force)); out.error = surf.ready;
  // the square goes three metres along and one in, the water stays: no time passes. Near the rim the place where surf and sea meet goes with it
  const before = await draw('surf'), close = (x, z) => Math.hypot(x - px, z - pz) > 15; px += 3; pz -= 1; for (let i = 0; i < 12; i++) surf.update(0, px, pz); out.moved = apart(before, await draw('surf'), close);
  // the map's [0, 0] goes 1234.5 m east: what stood at 3 stands at 3 - 1234.5
  // (the same numbers for the ground, so only what is there already is looked at)
  const here = await draw('surf'); sea.setOrigin(1234.5, 0); surf.setOrigin(1234.5, 0); surf.update(0, px - 1234.5, pz); sea.update(0, px - 1234.5, pz); out.origin = apart(here, await draw('surf', -1234.5), close); sea.setOrigin(0, 0); surf.setOrigin(0, 0); surf.update(0, px, pz);
  // walking on: three metres in a second, and every picture goes on from the last one
  out.walk = 0; let last = null; for (let i = 0; i < 20; i++) { px += .1; sea.update(1 / 30, px, pz); surf.update(1 / 30, px, pz); await done(); const d = await draw('surf'); if (last) out.walk = Math.max(out.walk, apart(last, d, (x, z) => Math.hypot(x - px, z - pz) < 12 || z > -3)); last = d; }
  // a tile of the map comes and the ground is 20 cm higher: the water stays where it is deep
  const old = await draw('surf'); lift = .2; surf.groundChanged(); for (let i = 0; i < 60; i++) surf.update(0, px, pz); const now = await draw('surf'); out.raised = apart(old, now, (x, z) => z > -6 || Math.hypot(x - px, z - pz) > 15); out.shallower = old[(40 * W + 100) * 4 + 1] - now[(40 * W + 100) * 4 + 1]; lift = 0; surf.groundChanged(); for (let i = 0; i < 60; i++) surf.update(0, px, pz);
  // far away at once: it starts anew there, and is not shown until it has read the ground
  px = 500; surf.update(1 / 30, px, pz); out.gone = surf.ready; for (let i = 0; i < 100 && surf.ready < 1; i++) { sea.update(1 / 30, px, pz); surf.update(1 / 30, px, pz); } out.back = surf.ready;
}
window.out = out;
} catch (e) { window.out = { error: e.stack || String(e) }; }
</script>`;
const srv = http.createServer(async (q, s) => { const u = q.url.split('?')[0]; if (u === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page); try { const f = await readFile(u.startsWith('/three/') ? path.join(dir, u.slice(7)) : new URL('.' + u, root)); s.writeHead(200, { 'content-type': u.endsWith('.html') ? 'text/html' : 'text/javascript' }).end(u.endsWith('.html') ? String(f).replaceAll('https://cdn.jsdelivr.net/npm/three@0.188.0/', '/three/') : f); } catch { s.writeHead(404).end(); } }).listen(0); await new Promise(r => srv.on('listening', r));
const br = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const phone = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, wide = { viewport: { width: 1000, height: 600 } }, tall = { viewport: { width: 390, height: 844 }, ...phone }, flat = { viewport: { width: 844, height: 390 }, ...phone };
const open = async (shape, url, ready) => { const p = await br.newPage(shape), bad = []; p.setDefaultTimeout(240000); p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404|powerPreference|GPU stall|Instance dropped in popErrorScope/.test(m.text())) bad.push(m.text().slice(0, 900)); }); p.on('pageerror', e => bad.push(e.message)); await p.goto(`http://127.0.0.1:${srv.address().port}/${url}`); await p.waitForFunction(ready, null, { timeout: 240000 }); return { p, bad }; };
try {
  for (const [name, how] of [['light', '?gl'], ['phone', '?'], ['full', '?tier=full&first=1&looks=1']].filter(([n]) => !process.env.ONLY || n === process.env.ONLY)) {
    const { p, bad } = await open(wide, how, 'window.out'), o = await p.evaluate('window.out'); await p.close(); if (process.env.SHOW) console.log(name, JSON.stringify(o));
    assert.ok(!o.error || typeof o.error === 'number', o.error); const asked = name !== 'light' && !o.webgpu;
    if (o.tier === 'light') { if (asked) console.log('surf: no WebGPU here, only the way back to the plain sea was looked at'); assert.equal(o.webgpu, false); assert.ok(bad.every(b => /partmoor surf/.test(b)) && bad.length === 1, 'says once that there is no surf: ' + bad.join('\n')); assert.ok(o.same < 1e-6 && o.spread > .1 && o.hits === 0, JSON.stringify(o)); continue; }
    assert.deepEqual(bad, [], name); assert.equal(o.tier, name); assert.ok(o.finite);
    assert.ok(o.outside < .002, 'outside the square lies the sea of seawaves: ' + o.outside); assert.ok(o.moved < .004, 'the square moves, the water stays: ' + o.moved); assert.ok(o.origin < .004, 'a moved origin: ' + o.origin); assert.ok(o.walk < .35, 'walking: ' + o.walk);
    assert.ok(o.raised < .02 && Math.abs(o.shallower - .2) < .03, 'a new ground under the same water: ' + [o.raised, o.shallower]); assert.ok(o.gone === 0 && o.back === 1, 'somewhere else at once: ' + [o.gone, o.back]);
    if (name === 'full') continue;
    assert.ok(o.up > 1.5 && o.up < 12, 'waves run up the beach: ' + o.up); assert.ok(o.up - o.down > 1.5, 'and back: ' + [o.up, o.down]); assert.ok(o.wet > o.down + 1, 'and leave it wet: ' + [o.wet, o.down]); assert.ok(o.white > 1, 'with foam: ' + o.white);
    assert.ok(o.hits > 1 && o.hits < 80 && o.force > .3, 'hits: ' + [o.hits, o.force]); assert.ok(o.where.every(z => z > -7 && z < 12), 'hits lie at the shore: ' + o.where); console.log('surf', name, 'ok');
  }
  // the demo on a computer and a phone held both ways: a tap on 大浪 changes the sea, a tap on 換位置 the view, 沿岸走 walks
  if (!process.env.ONLY) for (const [name, shape] of [['desktop', wide], ['portrait', tall], ['landscape', flat]]) {
    const { p, bad } = await open(shape, 'demo/surf.html?still=1&dpr=1&tier=phone', 'document.title === "ready"'), press = s => shape.hasTouch ? p.locator(s).tap() : p.locator(s).click(); await p.evaluate('demo.go(.5, 1 / 30)'); if (process.env.SHOW) await p.screenshot({ path: path.join(process.env.SHOW, `surf-${name}.png`) });
    for (const s of ['button[data-p="0"]', '#view', '#walk']) { const b = await p.locator(s).boundingBox(); assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= shape.viewport.width && b.y + b.height <= shape.viewport.height, `${name}: ${s} is on the screen`); }
    await press('button[data-p="2"]'); assert.equal(await p.evaluate('demo.sea.settings.swellHeight'), 3); await press('#walk'); const from = await p.evaluate('demo.along'); await p.evaluate('demo.go(.3, 1 / 30)'); assert.ok(await p.evaluate('demo.along') > from + .5, name + ': walks'); await press('#view'); await p.evaluate('demo.shot()'); assert.deepEqual(bad, [], name); await p.close();
  }
  if (!process.env.ONLY) { const { p, bad } = await open(tall, 'demo/surf.html?gl=1&still=1&dpr=1&tier=light', 'document.title === "ready"'); await p.evaluate('demo.go(.3, .1)'); await p.evaluate('demo.shot()'); assert.equal(await p.evaluate('demo.surf.tier'), 'light'); assert.deepEqual(bad, [], 'WebGL 2'); await p.close(); console.log('surf demo ok'); }
} finally { await br.close(); srv.close(); }
