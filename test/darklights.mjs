// Real Chromium: with skipDarkLights the picture is that of three.js alone, on WebGPU and on its WebGL 2 fallback: lamps off, on, some of the ground out of their
// reach, without a `distance`, with a shadow. And the lamps do stand in an if(). Needs playwright and three.js r188 or newer, found as in webgpu.mjs. Skipped without it.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { existsSync } from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import path from 'node:path';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright'), root = new URL('../', import.meta.url); let dir = process.env.THREE_NEW; if (!dir) try { dir = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three-new/webgpu'))); } catch { /* not installed */ }
if (!dir || !existsSync(path.join(dir, 'build/three.webgpu.js'))) { console.log('darklights: skipped, no three.js r188 or newer (THREE_NEW)'); process.exit(0); }
const page = `<!doctype html><meta name="viewport" content="width=device-width"><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script><script type="module">
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl'; import '/dist/darklights.js'; const { skipDarkLights } = globalThis.Partmoor;
try {
  const W = 96, out = { looks: {} };
  const draw = async skips => {
    const R = new THREE.WebGPURenderer({ forceWebGL: location.search === '?gl' }); await R.init(); out.webgpu = !!R.backend.isWebGPUBackend; R.shadowMap.enabled = true;
    if (skips) { out.done = skipDarkLights(TSL, [THREE.PointLight, THREE.SpotLight]); out.again = skipDarkLights(TSL, [THREE.PointLight]); out.changed = skipDarkLights(TSL, [class {}]); }
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, .1, 100); camera.position.set(0, 7, 9); camera.lookAt(0, 0, 0);
    const sun = new THREE.DirectionalLight(0xffffff, .6), fill = new THREE.HemisphereLight(0x8899bb, 0x443322, .5); sun.position.set(2, 5, 1);
    const near = new THREE.PointLight(0xffaa55, 0, 4, 1.5), wide = new THREE.PointLight(0x55aaff, 0, 0, 2), beam = new THREE.SpotLight(0xffffff, 0, 9, .5, .6, 1), shady = new THREE.PointLight(0xff5577, 0, 12, 2);
    near.position.set(-2, 1, 0); wide.position.set(3, 1.5, -2); beam.position.set(0, 4, 4); shady.position.set(1, 3, 1); shady.castShadow = true; scene.add(sun, fill, near, wide, beam, beam.target, shady);
    const kinds = [new THREE.MeshStandardNodeMaterial({ color: 0xbbaa99, roughness: .5 }), new THREE.MeshLambertNodeMaterial({ color: 0x77bb66 }), new THREE.MeshPhysicalNodeMaterial({ color: 0x9999cc, clearcoat: .6, roughness: .3 })];
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), kinds[0]); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    [1, 2].forEach(k => { const ball = new THREE.Mesh(new THREE.SphereGeometry(.9, 24, 16), kinds[k]); ball.position.set(k * 2.4 - 3.4, .9, 0); ball.castShadow = ball.receiveShadow = true; scene.add(ball); });
    const target = new THREE.RenderTarget(W, W, { type: THREE.UnsignedByteType }), looks = {};
    for (const [name, a, b, c, d] of [['day', 0, 0, 0, 0], ['night', 9, 0, 0, 0], ['wide', 0, 14, 0, 0], ['beam', 0, 0, 30, 0], ['shadow', 0, 0, 0, 30], ['all', 9, 14, 30, 30], ['day again', 0, 0, 0, 0]]) {
      near.intensity = a; wide.intensity = b; beam.intensity = c; shady.intensity = d; await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame);   // lights are read once a frame
      R.setRenderTarget(target); R.render(scene, camera); R.setRenderTarget(null); looks[name] = [...await R.readRenderTargetPixelsAsync(target, 0, 0, W, W)];
    }
    const { fragmentShader } = await R.debug.getShaderAsync(scene, camera, floor); R.dispose(); return { looks, ifs: (fragmentShader.match(/\\bif \\(/g) ?? []).length };
  };
  const plain = await draw(false), dark = await draw(true); out.ifs = [plain.ifs, dark.ifs];
  for (const [name, was] of Object.entries(plain.looks)) { const is = dark.looks[name]; let worst = 0, other = 0; was.forEach((v, i) => { worst = Math.max(worst, Math.abs(v - is[i])); other = Math.max(other, Math.abs(v - plain.looks.day[i])); }); out.looks[name] = [worst, other]; }
  window.out = out;
} catch (e) { window.out = { error: e.stack || String(e) }; }
</script>`;
const srv = http.createServer(async (q, s) => { const u = q.url.split('?')[0]; if (u === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page); try { const f = await readFile(u.startsWith('/three/') ? path.join(dir, u.slice(7)) : new URL('.' + u, root)); s.writeHead(200, { 'content-type': 'text/javascript' }).end(f); } catch { s.writeHead(404).end(); } }).listen(0); await new Promise(r => srv.once('listening', r));
const br = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const phone = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, RUNS = [['desktop', '', { viewport: { width: 1000, height: 640 } }], ['desktop-gl', '?gl', { viewport: { width: 1000, height: 640 } }], ['upright', '?gl', { viewport: { width: 390, height: 844 }, ...phone }], ['sideways', '', { viewport: { width: 844, height: 390 }, ...phone }]];
try { for (const [name, how, shape] of RUNS) {
  const p = await br.newPage(shape), bad = []; p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404|powerPreference|GPU stall|Instance dropped in popErrorScope/.test(m.text())) bad.push(m.text().slice(0, 900)); }); p.on('pageerror', e => bad.push(e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/${how}`); await p.waitForFunction('window.out', null, { timeout: 180000 }); const o = await p.evaluate('window.out'); if (process.env.SHOW) console.log(JSON.stringify(o)); await p.close();
  assert.ok(!o.error && !bad.length, (o.error || '') + bad.join('\n')); if (how) assert.equal(o.webgpu, false); else if (!o.webgpu) console.log('darklights: no WebGPU here, WebGL 2 instead');
  assert.deepEqual([o.done, o.again, o.changed], [2, 0, 0], 'both kinds, once; another three.js is left alone'); assert.ok(o.ifs[1] >= o.ifs[0] + 3, 'three lamps behind an if, the one with a shadow as before: ' + o.ifs);
  for (const [look, [worst, other]] of Object.entries(o.looks)) { assert.ok(worst <= 1, `${look}: the picture is the same, off by ${worst}`); assert.ok(look.startsWith('day') ? other === 0 : other > 40, `${look}: its lamps are seen, ${other}`); }
  console.log('darklights', name, o.webgpu ? 'WebGPU' : 'WebGL 2', 'ok');
} } finally { await br.close(); srv.close(); }
