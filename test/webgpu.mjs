// Real Chromium: warmup and timing with three.js' WebGPURenderer, on WebGPU and on WebGL 2. Needs playwright and three.js r188 or newer, found as in forest.mjs. Skipped without it.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { existsSync } from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import path from 'node:path';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright'), root = new URL('../', import.meta.url); let dir = process.env.THREE_NEW; if (!dir) try { dir = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three-new/webgpu'))); } catch { /* not installed */ }
if (!dir || !existsSync(path.join(dir, 'build/three.webgpu.js'))) { console.log('webgpu: skipped, no three.js r188 or newer (THREE_NEW)'); process.exit(0); }
const page = `<!doctype html><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script><script type="module">
import * as THREE from 'three/webgpu'; import { positionLocal, texture, uv, time } from 'three/tsl'; import { createWarmup } from '/src/warmup.js'; import { createTiming } from '/src/timing.js';
try {
  const pic = c => { const t = new THREE.DataTexture(new Uint8Array(Array.from({ length: 64 }, () => [...c, 255]).flat()), 8, 8); t.needsUpdate = true; return t; };
  const build = async () => {
    const R = new THREE.WebGPURenderer({ forceWebGL: location.search.includes('gl') }); await R.init(); R.setSize(160, 100); R.shadowMap.enabled = true; document.body.append(R.domElement);
    const S = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 1.6, .1, 50), sun = new THREE.DirectionalLight(); sun.castShadow = true; sun.position.set(3, 5, 2); S.add(sun, new THREE.HemisphereLight());
    const g = new THREE.BoxGeometry(), floor = new THREE.Mesh(g, new THREE.MeshStandardNodeMaterial()); floor.position.set(0, -2, -5); floor.receiveShadow = true;
    const wave = new THREE.MeshStandardNodeMaterial(); wave.positionNode = positionLocal.add(time.sin().mul(.01)); wave.colorNode = texture(pic([200, 90, 40]), uv());
    const hidden = new THREE.Group(); hidden.visible = false; const a = new THREE.Mesh(g, wave); a.castShadow = a.receiveShadow = true; hidden.add(a);
    const far = new THREE.Mesh(g, new THREE.MeshPhongNodeMaterial({ map: pic([0, 255, 0]), transparent: true })); far.position.z = 500; far.castShadow = true;
    const many = new THREE.InstancedMesh(g, new THREE.MeshLambertNodeMaterial({ map: pic([0, 0, 255]) }), 3); many.count = 0; for (let i = 0; i < 3; i++) many.setMatrixAt(i, new THREE.Matrix4().setPosition(i - 1, 1, -6)); S.add(floor, hidden, far, many);
    return { R, S, cam, hidden, a, far, many, wave }; };
  const reveal = q => { q.hidden.visible = true; q.a.position.z = -4; q.far.position.set(1, 0, -4); q.many.count = 3; }, frame = () => new Promise(r => requestAnimationFrame(r)), counts = q => [q.R.info.memory.programs, q.R.info.memory.textures];
  const look = async q => { for (let i = 0; i < 3; i++) { await frame(); q.R.render(q.S, q.cam); } return counts(q); };
  const q = await build(), c0 = await look(q); if (location.search.includes('cold')) { reveal(q); window.out = { c0, c1: await look(q) }; } else { const state = () => { const o = []; q.S.traverse(x => o.push([x.visible, x.layers.mask, x.frustumCulled, x.count])); return JSON.stringify([o, q.R.getViewport(new THREE.Vector4()), q.R.getScissor(new THREE.Vector4()), q.R.getScissorTest()]); }, before = state();
  const warm = createWarmup(THREE, { renderer: q.R, scene: q.S, camera: q.cam }), promise = warm.run(), during = state() === before; const one = await promise, same = state() === before, w0 = await look(q), two = await warm.run(); reveal(q); const w1 = await look(q);
  // one that comes later: ready before it is in the scene, even if it is behind the camera now
  const late = new THREE.Group(), box = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshPhysicalNodeMaterial({ map: pic([9, 200, 200]), clearcoat: 1 })); box.position.z = 30; late.add(box); const l0 = counts(q), p1 = warm.prepare(late), busy = warm.busy && box.frustumCulled; await p1; const l1 = counts(q), sent = q.R.info.memory.attributes; q.S.add(late); box.position.z = -4; const l2 = await look(q), idle = !warm.busy && q.R.info.memory.attributes === sent;
  const broken = await warm.prepare({ type: 'x', traverse() { throw new Error('no'); } }).then(() => 'fine');
  q.R.info.autoReset = false; const m = createTiming({}); m.renderer = q.R; for (let i = 0; i < 6; i++) { m.frame(i * 16 + (i > 3 ? 100 : 0)); if (i === 3) { const n = new THREE.Mesh(q.a.geometry, new THREE.MeshNormalMaterial()); n.position.z = -3; q.S.add(n); } q.R.info.reset(); q.R.render(q.S, q.cam); } m.frame(220); const s = m.stats();
  window.out = { webgpu: !!q.R.backend.isWebGPUBackend, w0, w1, one, two, during, same, l0, l1, l2, busy, idle, broken, calls: s.calls, triangles: s.triangles, hitch: m.hitches[0]?.shaders ?? null, text: m.text() }; }
} catch (e) { window.out = { error: e.stack || String(e) }; }
</script>`;
const srv = http.createServer(async (q, s) => { const u = q.url.split('?')[0]; if (u === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page); try { const f = await readFile(u.startsWith('/three/') ? path.join(dir, u.slice(7)) : new URL('.' + u, root)); s.writeHead(200, { 'content-type': 'text/javascript' }).end(f); } catch { s.writeHead(404).end(); } }).listen(0); await new Promise(r => srv.on('listening', r));
const br = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
// one renderer in each page: some versions of Chromium lose WebGPU with the second
const bad = [], open = async how => { const p = await br.newPage(); p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404|powerPreference|GPU stall|was not ready/.test(m.text())) bad.push(m.text().slice(0, 400)); }); p.on('pageerror', e => bad.push(e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/${how}`); await p.waitForFunction('window.out', null, { timeout: 120000 }); const o = await p.evaluate('window.out'); await p.close(); return o; };
try { for (const how of ['?', '?gl']) {
  const o = { ...await open(how + '&cold'), ...await open(how) }, say = JSON.stringify(o) + bad.join('\n'); assert.ok(!o.error && !bad.length, say); if (how === '?gl') assert.equal(o.webgpu, false); else if (!o.webgpu) console.log('webgpu: no WebGPU here, WebGL 2 twice');
  assert.ok(o.c1[0] > o.c0[0], 'without it shaders are built in the middle of the game ' + say); assert.equal(o.w1[0], o.w0[0], 'with it nothing new is built, shadows included ' + say); assert.equal(o.w1[1], o.w0[1], 'nor sent ' + say);
  assert.ok(o.during && o.same, 'the scene is as it was, also while it waits ' + say); assert.equal(o.one.failed, 0, say); assert.equal(o.one.kinds, 4, say); assert.deepEqual(o.two, { textures: 0, kinds: 0, failed: 0 }, say);
  assert.ok(o.l1[0] > o.l0[0] && o.busy && o.idle && o.broken === 'fine', 'prepared beside the game ' + say); assert.deepEqual(o.l2, o.l1, 'nothing is left for the frame that draws it first ' + say);
  assert.ok(o.calls > 3 && o.calls < 20 && o.triangles > 36, 'draw calls of one frame, not of all ' + say); assert.ok(o.hitch > 0, 'a shader built in the middle of the game is seen ' + say); if (o.webgpu) assert.match(o.text, /（WebGPU）/); console.log('webgpu', o.webgpu ? 'WebGPU' : 'WebGL 2', 'ok');
} } finally { await br.close(); srv.close(); }
