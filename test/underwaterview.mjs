// Real Chromium: above water createUnderwater changes not one pixel and adds no drawing; under water red goes first, the net of light moves over the
// bottom and fades with depth, the surface is a bright window with a mirror round it. WebGPU, its WebGL 2 fallback, and a phone both ways.
// Needs playwright and three.js r180 or newer, found as in grass.mjs. Skipped without it.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { existsSync } from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import path from 'node:path';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright'), root = new URL('../', import.meta.url); let dir = process.env.THREE_NEW; if (!dir) try { dir = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three-new/webgpu'))); } catch { /* not installed */ }
if (!dir || !existsSync(path.join(dir, 'build/three.webgpu.js'))) { console.log('underwaterview: skipped, no three.js r180 or newer (THREE_NEW)'); process.exit(0); }
const page = `<!doctype html><meta name="viewport" content="width=device-width"><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script><script type="module">
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl'; import { createUnderwaterView } from '/src/underwaterview-test.js';
try {
const R = new THREE.WebGPURenderer({ forceWebGL: location.search === '?gl' }); await R.init(); R.info.autoReset = false;
const W = 64, H = 64, rt = new THREE.RenderTarget(W, H, { type: THREE.FloatType }), camera = new THREE.PerspectiveCamera(60, 1, .1, 500);
// a floor, a white wall 3 m off on the left and one 20 m off on the right; a lit and a plain material, so both kinds are wrapped
const build = () => { const scene = new THREE.Scene(); scene.background = new THREE.Color(.5, .6, .7); scene.fog = new THREE.Fog(new THREE.Color(.5, .6, .7), 30, 300);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(.5, .5, .5) })); floor.position.y = -10;
  const lit = new THREE.MeshLambertMaterial({ color: '#888' }), box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), lit); box.position.set(0, -9, -6);
  const wall = (x, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(-z * .3, -z * .3), new THREE.MeshBasicNodeMaterial({ color: '#fff' })); m.position.set(x * -z, -5, z); m.userData.wall = 1; return m; };
  const near = wall(-.3, -3), far = wall(.3, -20), other = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicNodeMaterial({ color: '#f00' })); other.position.set(0, 50, 0);
  const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(1, 3, 1); scene.add(floor, box, near, far, other, sun);
  return { scene, floor, box, other, walls: [near, far] }; };
const plain = build(), water = build(), u = createUnderwaterView(THREE, TSL, { level: 0, hide: [water.other], sun: [0, 1, 0] });
u.apply(water.floor.material); u.apply(water.box.material); const off = u.attach(water.scene); water.scene.add(u.object);
const shot = async (s, pos, look, dt = 0, part = u) => { camera.position.set(...pos); camera.lookAt(...look); camera.updateMatrixWorld(); if (s === water.scene && part) part.update(R, camera, dt); R.info.reset(); R.setRenderTarget(rt); R.render(s, camera); const calls = R.info.render.drawCalls; R.setRenderTarget(null); const d = await R.readRenderTargetPixelsAsync(rt, 0, 0, W, H), o = new Float32Array(W * H * 4), row = d.length / H; for (let y = 0; y < H; y++) o.set(d.subarray(y * row, y * row + W * 4), (R.backend.isWebGPUBackend ? y : H - 1 - y) * W * 4); return { d: o, calls }; };
const apart = (a, b) => { let w = 0; for (let i = 0; i < a.length; i++) w = Math.max(w, Math.abs(a[i] - b[i])); return w; };
const at = (d, x, y) => [...d.subarray((Math.round(y * (H - 1)) * W + Math.round(x * (W - 1))) * 4).slice(0, 3)];
const spread = d => { let s = 0, q = 0; for (let i = 0; i < W * H; i++) { const v = d[i * 4 + 1]; s += v; q += v * v; } const m = s / (W * H); return Math.sqrt(Math.max(0, q / (W * H) - m * m)) / Math.max(m, 1e-6); };
const out = { webgpu: !!R.backend.isWebGPUBackend };
// above, and with the eye exactly on the surface
for (const [name, y] of [['above', 3], ['level', 0]]) { const a = await shot(plain.scene, [0, y, 0], [0, y - 3, -8]), b = await shot(water.scene, [0, y, 0], [0, y - 3, -8], .1); out[name] = { same: apart(a.d, b.d), calls: b.calls - a.calls, renders: u.renders, seen: u.object.visible, hidden: !water.other.visible }; }
// walls, straight ahead
const walls = async y => { water.walls.forEach(m => m.position.y = y); const s = await shot(water.scene, [0, y, 0], [0, y, -10], .1); return { near: at(s.d, .24, .5), far: at(s.d, .76, .5) }; };
out.two = await walls(-2); out.six = await walls(-6);
// the bottom from straight above it
const down = (y, dt = 0, part) => shot(water.scene, [0, y, 0], [0, -10, -.01], dt, part);
water.walls.forEach(m => m.visible = false); water.box.visible = false;
const first = await down(-7, .1), later = await down(-7, .7); out.net = spread(first.d); out.moves = apart(first.d, later.d); out.hidden = !water.other.visible;
u.set({ causticStrength: 0 }); out.flat = spread((await down(-7)).d); u.set({ causticStrength: 1 });
u.set({ level: 20 }); out.deep = spread((await down(-7)).d); u.set({ level: 0 });
water.box.visible = true; const lit = await shot(water.scene, [0, -6, 0], [0, -9, -6], .1); u.set({ causticStrength: 0 }); out.litBox = apart(lit.d, (await shot(water.scene, [0, -6, 0], [0, -9, -6])).d); u.set({ causticStrength: 1 }); water.box.visible = false;
// up: the window in the middle, the mirror beyond it
const up = await shot(water.scene, [0, -3, 0], [0, 0, -.01], .1); out.window = at(up.d, .5, .5)[1]; const slant = await shot(water.scene, [0, -3, 0], [0, -1.2, -4], .1); out.mirror = at(slant.d, .5, .5)[1]; out.surface = u.object.visible;
// coming through
out.amounts = []; for (const y of [.01, 0, -.01, -.125, -.25, -2]) { camera.position.set(0, y, 0); camera.updateMatrixWorld(); out.amounts.push(u.update(R, camera, 0)); }
out.step = apart((await shot(water.scene, [0, 0, 0], [0, -3, -8], .1)).d, (await shot(water.scene, [0, -.004, 0], [0, -3.004, -8], .1)).d);
// back out: everything as before
water.walls.forEach(m => m.visible = true); water.box.visible = true; water.walls.forEach(m => m.position.y = -5);
const a = await shot(plain.scene, [0, 3, 0], [0, 0, -8]), b = await shot(water.scene, [0, 3, 0], [0, 0, -8], .1); out.back = { same: apart(a.d, b.d), hidden: !water.other.visible };
// one second at 60 frames
const count = async part => { camera.position.set(0, -3, 0); camera.updateMatrixWorld(); part.update(R, camera, 0); const was = part.renders; for (let i = 0; i < 60; i++) part.update(R, camera, 1 / 60); return part.renders - was; };
const low = createUnderwaterView(THREE, TSL, { quality: 'low' }); out.tiers = { high: [u.picture.width, await count(u)], low: [low.picture.width, await count(low)] };
off(); out.off = water.scene.fogNode == null && water.scene.backgroundNode == null; u.dispose(); low.dispose();
window.out = out;
} catch (e) { window.out = { error: e.stack || String(e) }; }
</script>`;
const srv = http.createServer(async (q, s) => { const u = q.url.split('?')[0]; if (u === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page); try { const f = await readFile(u.startsWith('/three/') ? path.join(dir, u.slice(7)) : new URL('.' + u.replace('underwaterview-test.js', 'world/land/underwaterview.js'), root)); s.writeHead(200, { 'content-type': 'text/javascript' }).end(f); } catch { s.writeHead(404).end(); } }).listen(0); await new Promise(r => srv.once('listening', r));
const br = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const phone = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, RUNS = [['desktop', '', { viewport: { width: 1000, height: 640 } }], ['desktop-gl', '?gl', { viewport: { width: 1000, height: 640 } }], ['upright', '?gl', { viewport: { width: 390, height: 844 }, ...phone }], ['sideways', '?gl', { viewport: { width: 844, height: 390 }, ...phone }]];
try { for (const [name, how, shape] of RUNS) {
  const p = await br.newPage(shape), bad = []; p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404|powerPreference|GPU stall|Instance dropped in popErrorScope/.test(m.text())) bad.push(m.text().slice(0, 600)); }); p.on('pageerror', e => bad.push(e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/${how}`); await p.waitForFunction('window.out', null, { timeout: 180000 }); const o = await p.evaluate('window.out'); if (process.env.SHOW) console.log(JSON.stringify(o)); await p.close();
  assert.ok(!o.error && !bad.length, (o.error || '') + bad.join('\n')); if (how) assert.equal(o.webgpu, false); else if (!o.webgpu) console.log('underwaterview: no WebGPU here, WebGL 2 instead');
  for (const k of ['above', 'level']) assert.deepEqual(o[k], { same: 0, calls: 0, renders: 0, seen: false, hidden: false }, 'above water nothing is changed or added: ' + k);
  const redness = c => c[0] / c[2];
  assert.ok(redness(o.two.far) < redness(o.two.near) * .8, 'red goes with distance: ' + JSON.stringify(o.two)); assert.ok(redness(o.six.near) < redness(o.two.near), 'and with depth: ' + JSON.stringify([o.two, o.six]));
  assert.ok(o.two.far[2] > o.two.far[0] * 1.5, 'blue far off');
  assert.ok(o.net > .05 && o.net > o.flat * 4 && o.moves > .03, 'a net of light that moves: ' + [o.net, o.flat, o.moves]); assert.ok(o.deep < o.net * .5, 'fades with depth: ' + [o.net, o.deep]); assert.ok(o.litBox > .01, 'on a lit classic material too');
  assert.ok(o.hidden && o.surface && o.window > o.mirror * 1.15, 'a window in a mirror: ' + [o.window, o.mirror]);
  assert.deepEqual(o.amounts.map(v => Math.round(v * 100) / 100), [0, 0, 0, .5, 1, 1]); assert.ok(o.step < .02, 'no jump at the surface: ' + o.step);
  assert.deepEqual(o.back, { same: 0, hidden: false }, 'and back out'); assert.ok(o.off);
  assert.equal(o.tiers.high[0], 512); assert.equal(o.tiers.low[0], 256); assert.ok(o.tiers.high[1] >= 29 && o.tiers.high[1] <= 31 && o.tiers.low[1] >= 11 && o.tiers.low[1] <= 13, 'redrawn less often on the low tier: ' + JSON.stringify(o.tiers));
  console.log('underwaterview', name, o.webgpu ? 'WebGPU' : 'WebGL 2', 'ok');
} } finally { await br.close(); srv.close(); }
