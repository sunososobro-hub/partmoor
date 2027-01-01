// Real Chromium: keepshaders' spreadShaders with three.js' WebGPURenderer, on WebGPU and on WebGL 2. Needs the same as webgpu.mjs. Skipped without it.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { existsSync } from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import path from 'node:path';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright'), root = new URL('../', import.meta.url); let dir = process.env.THREE_NEW; if (!dir) try { dir = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three-new/webgpu'))); } catch { /* not installed */ }
if (!dir || !existsSync(path.join(dir, 'build/three.webgpu.js'))) { console.log('spread: skipped, no three.js r188 or newer (THREE_NEW)'); process.exit(0); }
const page = `<!doctype html><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script><script type="module">
import * as THREE from 'three/webgpu'; import { spreadShaders } from '/src/keepshaders.js'; import { createWarmup } from '/src/warmup.js';
try {
  const how = new URLSearchParams(location.search), frame = () => new Promise(r => requestAnimationFrame(r));
  const R = new THREE.WebGPURenderer({ forceWebGL: how.has('gl') }); await R.init(); R.setSize(160, 100); R.shadowMap.enabled = true; const RT = new THREE.RenderTarget(160, 100, { type: THREE.UnsignedByteType }); R.setOutputRenderTarget(RT);
  const left = how.has('plain') ? () => 0 : spreadShaders(R, { ms: 0 });      // every new kind takes longer than that
  const S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 1.6, .1, 50), sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = true; sun.position.set(3, 5, 2); S.add(sun, new THREE.HemisphereLight());
  const g = new THREE.BoxGeometry(), put = (m, x, y) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, -5); o.castShadow = o.receiveShadow = true; S.add(o); return o; };
  const same = new THREE.MeshStandardNodeMaterial({ color: 0xff4422 }); put(same, -2, 0); put(same, -2, 1.5); put(new THREE.MeshLambertNodeMaterial({ color: 0x22ff44 }), 0, 0); put(new THREE.MeshPhongNodeMaterial({ color: 0x2244ff }), 2, 0); put(new THREE.MeshNormalNodeMaterial(), 0, 1.5);
  let drawn = [], shadows = 0; const draw = R.backend.draw; R.backend.draw = function (o, info) { if (o.material.isShadowPassMaterial) shadows++; else if (!o.object.isQuadMesh) drawn.push(o.material.type); return draw.call(this, o, info); };
  const shown = [], cast = []; for (let i = 0; i < 7; i++) { await frame(); drawn = []; shadows = 0; R.render(S, cam); shown.push(drawn.length); cast.push(shadows); }
  const pixels = [...await R.readRenderTargetPixelsAsync(RT, 0, 0, 160, 100)], before = left();
  const late = new THREE.Mesh(new THREE.SphereGeometry(.5, 8, 6), new THREE.MeshToonNodeMaterial()), later = new THREE.Mesh(late.geometry, new THREE.MeshPhysicalNodeMaterial({ clearcoat: 1 })); late.position.z = later.position.z = -4; later.position.x = 1;
  const warm = createWarmup(THREE, { renderer: R, scene: S, camera: cam }); await warm.prepare(late); await warm.prepare(later); S.add(late, later); await frame(); drawn = []; R.render(S, cam);
  window.out = { webgpu: !!R.backend.isWebGPUBackend, shown, cast, before, prepared: drawn.length, after: left(), pixels };
} catch (e) { window.out = { error: e.stack || String(e) }; }
</script>`;
const srv = http.createServer(async (q, s) => { const u = q.url.split('?')[0]; if (u === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page); try { const f = await readFile(u.startsWith('/three/') ? path.join(dir, u.slice(7)) : new URL('.' + u, root)); s.writeHead(200, { 'content-type': 'text/javascript' }).end(f); } catch { s.writeHead(404).end(); } }).listen(0); await new Promise(r => srv.on('listening', r));
const br = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const bad = [], open = async how => { const p = await br.newPage(); p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404|powerPreference|GPU stall|Instance dropped in popErrorScope/.test(m.text())) bad.push(m.text().slice(0, 400)); }); p.on('pageerror', e => bad.push(e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/${how}`); await p.waitForFunction('window.out', null, { timeout: 120000 }); const o = await p.evaluate('window.out'); await p.close(); return o; };
try { for (const how of ['?', '?gl']) {
  const was = await open(how + '&plain'), o = await open(how), say = JSON.stringify({ was: { ...was, pixels: 0 }, o: { ...o, pixels: 0 } }) + bad.join('\n'); assert.ok(!o.error && !was.error && !bad.length, say); if (how === '?' && !o.webgpu) console.log('spread: no WebGPU here, WebGL 2 twice');
  assert.deepEqual(was.shown, [5, 5, 5, 5, 5, 5, 5], 'without it all at once ' + say);
  assert.ok(o.shown[0] < 5 && o.shown.every((n, i) => i === 0 || n >= o.shown[i - 1]) && o.shown.slice(3).every(n => n === 5), 'one new kind a frame, two that share a shader together, and nothing goes again ' + say);
  assert.ok(o.before >= 3, say); assert.deepEqual(o.cast, was.cast, 'their shadows do not wait ' + say);
  assert.deepEqual(o.pixels, was.pixels, 'the same picture once all are there ' + say);
  assert.ok(o.prepared === 7 && o.after === o.before, 'what was prepared is there at once ' + say); console.log('spread', o.webgpu ? 'WebGPU' : 'WebGL 2', 'ok');
} } finally { await br.close(); srv.close(); }
