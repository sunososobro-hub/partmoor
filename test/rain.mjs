// Real Chromium: createRain with TSL on WebGPU and on WebGL 2 beside the old one on WebGLRenderer: the same drops in the same places, one drawing call, none without rain or
// indoors, far from the middle of the map, turned round, and with a depth buffer the other way round. Then demo/rain.html on a computer and a phone held both ways.
// Needs playwright and three.js r180 or newer, found as in grass.mjs. Skipped without it. SHOTS=<folder> also writes pictures to look at.
import http from 'node:http'; import { readFile, writeFile } from 'node:fs/promises'; import { existsSync } from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import path from 'node:path';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright'), root = new URL('../', import.meta.url); let dir = process.env.THREE_NEW; if (!dir) try { dir = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three-new/webgpu'))); } catch { /* not installed */ }
if (!dir || !existsSync(path.join(dir, 'build/three.webgpu.js'))) { console.log('rain: skipped, no three.js r180 or newer (THREE_NEW)'); process.exit(0); }
const map = '<script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script>';
const page = `<!doctype html>${map}<script type="module">
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl'; import * as OLD from '/three/build/three.module.js'; import { createRain } from '/src/world/sky/rain.js';
try {
const W = 320, H = 200, gl = location.search.includes('gl'), R = new THREE.WebGPURenderer({ forceWebGL: gl, reversedDepthBuffer: location.search.includes('reversed') }); await R.init(); const G = new OLD.WebGLRenderer();
// both get the very same drops
const seeded = make => { let k = 1; const was = Math.random; Math.random = () => { k = k * 16807 % 2147483647; return k / 2147483647; }; try { return make(); } finally { Math.random = was; } };
const opts = { color: '#ffffff', alpha: 1, length: .8 }, neu = seeded(() => createRain(THREE, { TSL, ...opts })), old = seeded(() => createRain(OLD, opts));
const side = T => { const scene = new T.Scene(), camera = new T.PerspectiveCamera(60, W / H, .1, 300); scene.background = new T.Color(0); return { scene, camera }; }, a = side(THREE), b = side(OLD); a.scene.add(neu.object); b.scene.add(old.object);
const rt = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType }), ot = new OLD.WebGLRenderTarget(W, H);
function aim(s, [x, y, z], [tx, ty, tz]) { s.camera.position.set(x, y, z); s.camera.lookAt(x + tx, y + ty, z + tz); s.camera.updateMatrixWorld(); }
async function both(at, to, how, seconds = 2, { move = [0, 0, 0] } = {}) {
  aim(a, at.map((v, i) => v + move[i]), to); aim(b, at, to); for (let t = 0; t < seconds; t += 1 / 30) { neu.update(1 / 30, a.camera, how); old.update(1 / 30, b.camera, how); }
  R.setRenderTarget(rt); R.info.reset(); R.render(a.scene, a.camera); const calls = R.info.render.drawCalls, d = await R.readRenderTargetPixelsAsync(rt, 0, 0, W, H), row = d.length / H;
  G.setRenderTarget(ot); G.render(b.scene, b.camera); const e = new Uint8Array(W * H * 4); G.readRenderTargetPixels(ot, 0, 0, W, H, e);
  const A = new Float32Array(W * H), B = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { A[y * W + x] = d[(gl ? y : H - 1 - y) * row + x * 4]; B[y * W + x] = e[(y * W + x) * 4]; }
  const lit = P => P.reduce((n, v) => n + (v > 20), 0), sum = P => P.reduce((n, v) => n + v, 0); let hit = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (A[y * W + x] > 20) { let m = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) m = Math.max(m, B[(y + j) * W + x + i]); if (m > 10) hit++; }
  return { calls, lit: lit(A), old: lit(B), light: sum(A) / Math.max(1, sum(B)), hit: hit / Math.max(1, lit(A)) };
}
const out = { webgpu: !!R.backend.isWebGPUBackend, wind: [4, -2] }, ahead = [0, .1, -1];
out.plain = await both([1, 2, 3], ahead, { amount: 1, wind: out.wind }); out.turned = await both([1, 2, 3], [1, .5, .4], { amount: 1, wind: out.wind }); out.half = await both([-40, 2, 70], ahead, { amount: .5 });
// a big map: twelve thousand kilometres out, a whole number of boxes away, and the same picture
out.far = await both([1, 2, 3], ahead, { amount: 1 }, 1, { move: [30 * 4e5, 0, -30 * 4e5] });
out.none = await both([1, 2, 3], ahead, { amount: 0 }); out.inside = await both([1, 2, 3], ahead, { amount: 1, inside: true });
// a black wall two metres ahead hides what falls behind it
const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color: 0 })); wall.position.set(1, 2, 1); a.scene.add(wall); out.wall = await both([1, 2, 3], ahead, { amount: 1 }); neu.destroy(); out.gone = !neu.object.parent; out.shape = [Object.keys(old).join(), Object.keys(neu).join()]; window.out = out;
} catch (e) { window.out = { error: e.stack || String(e) }; }
</script>`;
const srv = http.createServer(async (q, s) => { const u = q.url.split('?')[0]; if (u === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page);
  try { let f = await readFile(u.startsWith('/three/') ? path.join(dir, u.slice(7)) : new URL('.' + u, root)); if (u.endsWith('.html')) f = f.toString().replace(/<script type="importmap">.*?<\/script>/, map); s.writeHead(200, { 'content-type': u.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }).end(f); } catch { s.writeHead(404).end(); } }).listen(0); await new Promise(r => srv.on('listening', r));
const br = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const at = `http://127.0.0.1:${srv.address().port}`, listen = (p, bad) => { p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404|powerPreference|GPU stall|Instance dropped in popErrorScope|GPU Stall/.test(m.text())) bad.push(m.text().slice(0, 600)); }); p.on('pageerror', e => { if (!/Instance dropped in popErrorScope/.test(e.message)) bad.push(e.message); }); };
try {
  for (const how of ['', '?gl', '?reversed']) {
    const p = await br.newPage(), bad = []; listen(p, bad); await p.goto(at + '/' + how); await p.waitForFunction('window.out', null, { timeout: 180000 }); const o = await p.evaluate('window.out'), say = JSON.stringify({ o, bad }); if (process.env.SHOTS) console.log(o); await p.close();
    assert.ok(!o.error && !bad.length, (o.error || '') + bad.join('\n')); if (how === '?gl') assert.equal(o.webgpu, false); else if (!o.webgpu) console.log('rain: no WebGPU here, WebGL 2 instead');
    for (const k of ['plain', 'turned', 'half', 'far']) { const v = o[k]; assert.equal(v.calls, 1, k + ': one drawing call'); assert.ok(v.lit > 300 && Math.abs(v.lit / v.old - 1) < .15 && Math.abs(v.light - 1) < .1, `${k}: as much rain as the old one: ${say}`); assert.ok(v.hit > .9, `${k}: in the same places: ${say}`); }
    assert.ok(o.wall.calls === 2 && o.wall.lit < o.plain.lit * .15, 'a wall hides the rain behind it: ' + say); assert.ok(o.half.lit < o.plain.lit * .7, say); for (const k of ['none', 'inside']) assert.deepEqual([o[k].calls, o[k].lit], [0, 0], k + ': nothing drawn'); assert.ok(o.gone); assert.deepEqual(o.shape, ['object,update,destroy', 'object,uniforms,update,destroy'], 'the old one is as it was');
    console.log('rain', o.webgpu ? 'WebGPU' : 'WebGL 2', how, 'ok');
  }
  const phone = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
  for (const [name, how, shape] of [['computer-webgpu', '', { viewport: { width: 960, height: 540 } }], ['computer', '&gl=1', { viewport: { width: 960, height: 540 } }], ['upright', '&gl=1', { viewport: { width: 390, height: 760 }, ...phone }], ['sideways', '&gl=1', { viewport: { width: 844, height: 390 }, ...phone }]]) {
    const p = await br.newPage(shape), bad = []; listen(p, bad); p.setDefaultTimeout(120000); await p.goto(`${at}/demo/rain.html?still=1${how}`); await p.waitForFunction('window.demo', null, { timeout: 180000 });
    if (!how) await p.evaluate(() => { const { THREE, R } = demo; demo.rt = new THREE.RenderTarget(960, 540, { samples: 4, type: THREE.UnsignedByteType }); R.setOutputRenderTarget(demo.rt); });
    // headless Chromium shows a WebGPU canvas as blank: draw into a picture of our own and read that
    const shot = async n => { if (!process.env.SHOTS) return; const file = path.join(process.env.SHOTS, `rain-${name}-${n}.png`); if (how) { await p.waitForTimeout(200); return p.screenshot({ path: file }); }
      const url = await p.evaluate(async () => { const { R, rt } = demo, W = 960, H = 540, d = await R.readRenderTargetPixelsAsync(rt, 0, 0, W, H), row = d.length / H, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), i = g.createImageData(W, H); for (let y = 0; y < H; y++) for (let x = 0; x < W * 4; x++) i.data[y * W * 4 + x] = x % 4 === 3 ? 255 : d[y * row + x]; g.putImageData(i, 0, 0); return c.toDataURL(); }); await writeFile(file, Buffer.from(url.split(',')[1], 'base64')); };
    const press = id => shape.hasTouch ? p.tap(id) : p.click(id);
    const fine = await p.evaluate('demo.run(1)'); await shot('1-fine'); await press('#rain'); const wet = await p.evaluate('demo.run(25)'); await shot('2-rain'); assert.equal(wet, fine + 1, name + ': rain is one drawing call more');
    await press('#night'); await p.evaluate('demo.run(.2)'); await shot('3-night'); await press('#in'); assert.equal(await p.evaluate('demo.run(.1)'), fine, name + ': dry indoors'); assert.deepEqual(bad, []); console.log(`rain demo ${name}: ${fine} and ${wet} draw calls ok`); await p.close();
  }
} finally { await br.close(); srv.close(); }
