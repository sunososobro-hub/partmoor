// Real Chromium: pictures taken off the card while the page is behind come back the same, by themselves, on WebGPU and on its WebGL 2 fallback, and so
// does what is drawn into a target first. On a phone both ways too. Needs playwright and three.js r188 or newer, found as in webgpu.mjs. Skipped without it.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { existsSync } from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import path from 'node:path';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright'), root = new URL('../', import.meta.url); let dir = process.env.THREE_NEW; if (!dir) try { dir = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three-new/webgpu'))); } catch { /* not installed */ }
if (!dir || !existsSync(path.join(dir, 'build/three.webgpu.js'))) { console.log('behind: skipped, no three.js r188 or newer (THREE_NEW)'); process.exit(0); }
const page = `<!doctype html><meta name="viewport" content="width=device-width"><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script><script type="module">
import * as THREE from 'three/webgpu'; import { int, texture, uv, vec4 } from 'three/tsl'; import '/dist/behind.js'; const { createBehind } = globalThis.Partmoor;
try {
  const R = new THREE.WebGPURenderer({ forceWebGL: location.search === '?gl' }); await R.init(); const W = 64, out = { webgpu: !!R.backend.isWebGPUBackend };
  const plain = new THREE.DataArrayTexture(new Uint8Array(256 * 256 * 4 * 3), 256, 256, 3); plain.generateMipmaps = true; plain.minFilter = THREE.LinearMipmapLinearFilter;
  const paint = (layer, c) => { for (let i = 0; i < 256 * 256; i++) plain.image.data.set([...c, 255], (layer * 256 * 256 + i) * 4); }; paint(0, [200, 40, 0]); paint(1, [0, 160, 40]); paint(2, [20, 0, 180]); plain.needsUpdate = true;
  const canvas = new OffscreenCanvas(512, 512), g = canvas.getContext('2d'); g.fillStyle = '#c80'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#08c'; g.fillRect(0, 256, 512, 256);
  const bitmap = new THREE.Texture(await createImageBitmap(canvas)); bitmap.generateMipmaps = true; bitmap.needsUpdate = true;
  const closed = new THREE.Texture(await createImageBitmap(canvas)); closed.needsUpdate = true; const tiny = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); tiny.needsUpdate = true;
  // four strips: three layers and the bitmap, times a closed one and a tiny one; first into a target with several samples, then out of that
  const first = new THREE.RenderTarget(W, W, { samples: 4, type: THREE.HalfFloatType }), last = new THREE.RenderTarget(W, W, { type: THREE.UnsignedByteType, depthBuffer: false });
  const m = new THREE.NodeMaterial(), at = uv().x.mul(4).floor(); m.fragmentNode = vec4(at.equal(3).select(texture(bitmap, uv()), texture(plain, uv()).depth(int(at.min(2)))).rgb.mul(texture(closed, uv()).rgb.length().greaterThan(.1).select(1, 0)).mul(texture(tiny, uv()).r), 1);
  const copy = new THREE.NodeMaterial(); copy.fragmentNode = texture(first.texture, uv()); const q1 = new THREE.QuadMesh(m), q2 = new THREE.QuadMesh(copy);
  const look = async () => { R.setRenderTarget(first); q1.render(R); R.setRenderTarget(last); q2.render(R); R.setRenderTarget(null); return [...await R.readRenderTargetPixelsAsync(last, 0, 0, W, W)]; };
  const before = await look(), MB = () => R.info.memory.texturesSize / 1048576, had = MB(); closed.image.close();
  let hidden = false; const doc = new EventTarget(); Object.defineProperty(doc, 'hidden', { get: () => hidden }); const go = v => { hidden = v; doc.dispatchEvent(new Event('visibilitychange')); }, told = {};
  const b = createBehind({ document: doc, afterMs: 50, renderer: () => R, targets: () => [first], onFree: f => { told.free = [f.textures.length, f.targets]; }, onBack: s => { told.back = s > 0; } });
  go(true); await new Promise(r => setTimeout(r, 20)); go(false); await new Promise(r => setTimeout(r, 100)); out.quick = [b.isFree, MB() === had];
  go(true); await new Promise(r => setTimeout(r, 200)); out.free = [b.isFree, had, MB(), told.free];
  // one layer changes meanwhile: it is there afterwards, and so are the two that did not
  paint(1, [0, 90, 90]); plain.addLayerUpdate(1); plain.needsUpdate = true; go(false);
  const after = await look(); out.back = [told.back, b.isFree, MB() === had]; const px = (d, x) => d.slice((32 * W + x) * 4, (32 * W + x) * 4 + 3); out.before = [8, 24, 40, 56].map(x => px(before, x)); out.after = [8, 24, 40, 56].map(x => px(after, x));
  let worst = 0; for (let i = 0; i < before.length; i++) if ((i >> 2) % W >> 4 !== 1) worst = Math.max(worst, Math.abs(before[i] - after[i])); out.worst = worst;
  window.out = out;
} catch (e) { window.out = { error: e.stack || String(e) }; }
</script>`;
const srv = http.createServer(async (q, s) => { const u = q.url.split('?')[0]; if (u === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page); try { const f = await readFile(u.startsWith('/three/') ? path.join(dir, u.slice(7)) : new URL('.' + u, root)); s.writeHead(200, { 'content-type': 'text/javascript' }).end(f); } catch { s.writeHead(404).end(); } }).listen(0); await new Promise(r => srv.once('listening', r));
const br = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const phone = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, RUNS = [['desktop', '', { viewport: { width: 1000, height: 640 } }], ['desktop-gl', '?gl', { viewport: { width: 1000, height: 640 } }], ['upright', '', { viewport: { width: 390, height: 844 }, ...phone }], ['sideways', '?gl', { viewport: { width: 844, height: 390 }, ...phone }]];
try { for (const [name, how, shape] of RUNS) {
  const p = await br.newPage(shape), bad = []; p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404|powerPreference|GPU stall|Instance dropped in popErrorScope/.test(m.text())) bad.push(m.text().slice(0, 900)); }); p.on('pageerror', e => bad.push(e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/${how}`); await p.waitForFunction('window.out', null, { timeout: 120000 }); const o = await p.evaluate('window.out'); if (process.env.SHOW) console.log(JSON.stringify(o)); await p.close();
  assert.ok(!o.error && !bad.length, (o.error || '') + bad.join('\n')); if (how) assert.equal(o.webgpu, false); else if (!o.webgpu) console.log('behind: no WebGPU here, WebGL 2 instead');
  assert.deepEqual(o.quick, [false, true], 'a quick look elsewhere changes nothing');
  const [isFree, had, left, free] = o.free; assert.equal(isFree, true); assert.deepEqual(free, [2, 1], 'the layers, the bitmap and the target; not the closed one'); assert.ok(left < had - 2, `${had} MB, then ${left}`);
  assert.deepEqual(o.back, [true, false, true], 'all of it is on the card again'); assert.ok(o.before.flat().some(v => v > 100), 'something was drawn: ' + o.before); assert.ok(o.worst <= 1, 'the same picture as before: ' + JSON.stringify([o.before, o.after]));
  assert.ok(Math.abs(o.after[1][1] - 90) <= 2 && Math.abs(o.after[1][2] - 90) <= 2, 'and what changed meanwhile: ' + o.after[1]);
  console.log('behind', name, o.webgpu ? 'WebGPU' : 'WebGL 2', 'ok');
} } finally { await br.close(); srv.close(); }
