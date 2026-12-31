// Real Chromium: the fish and manta rays of shoal on WebGPU and on WebGL 2: one drawing call a kind, they swim, keep clear of a point and come back,
// and the wings flap. Then the demo page on a desktop and on a phone held upright and sideways.
// Needs playwright and three.js r180 or newer, found as in grass.mjs. Skipped without it. SHOW=<folder> also writes pictures to look at.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { existsSync } from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import path from 'node:path';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright'), root = new URL('../', import.meta.url); let dir = process.env.THREE_NEW; if (!dir) try { dir = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three-new/webgpu'))); } catch { /* not installed */ }
if (!dir || !existsSync(path.join(dir, 'build/three.webgpu.js'))) { console.log('shoal: skipped, no three.js r180 or newer (THREE_NEW)'); process.exit(0); }
const map = '<script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script>';
const page = `<!doctype html>${map}<script type="module">
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl'; import { createShoal, createManta, stepScare } from '/src/world/land/shoal.js';
try {
const N = 256, HALF = 12, R = new THREE.WebGPURenderer({ forceWebGL: location.search === '?gl' }); await R.init();
const rt = new THREE.RenderTarget(N, N, { type: THREE.FloatType, depthBuffer: true }), scene = new THREE.Scene();
const top = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, .1, 100); top.position.set(0, 50, 0); top.up.set(0, 0, -1); top.lookAt(0, 0, 0);
const front = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, .1, 100); front.position.set(0, 0, 50);
const white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
const fish = () => new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .6, 1, 1, 8), white), wing = () => new THREE.Mesh(new THREE.PlaneGeometry(4, 1, 24, 1).rotateX(-Math.PI / 2), white);
const out = { webgpu: !!R.backend.isWebGPUBackend };
// lit pixels as [x, z] metres seen from above, or [x, y] from the front
async function look(kind, cam = top) {
  scene.clear(); scene.add(kind.object); R.setRenderTarget(rt); R.setClearColor(0x000000, 1); R.info.reset(); R.render(scene, cam); out.calls = R.info.render.drawCalls; R.setRenderTarget(null);
  const d = await R.readRenderTargetPixelsAsync(rt, 0, 0, N, N), row = d.length / N, lit = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (d[y * row + x * 4] > .5) { const px = (x + .5) / N * 2 * HALF - HALF, up = (out.webgpu ? N - y - .5 : y + .5) / N * 2 * HALF - HALF; lit.push([px, cam === top ? -up : up]); }
  return lit;
}
const run = (k, seconds, point) => { for (let t = 0; t < seconds; t += 1 / 30) k.update(1 / 30, point); };
const nearest = (lit, p) => Math.min(...lit.map(q => Math.hypot(q[0] - p.x, q[1] - p.z)));
const same = (a, b) => { const s = new Set(a.map(String)); return b.filter(p => s.has(String(p))).length / Math.max(a.length, b.length, 1); };
const bounds = lit => { const xs = lit.map(p => p[0]), zs = lit.map(p => p[1]); return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]; };
const flock = () => createShoal(THREE, TSL, { model: fish(), count: 300, range: [6, 4], bob: 0, spread: [12, 3, 0], flee: { radius: 3, regroup: 1 } });

const calm = flock(), scared = flock();
const a = await look(calm); out.fishCalls = out.calls; out.lit = a.length; out.where = bounds(a);
run(calm, 1); out.kept = same(a, await look(calm));
// a player in the middle of the school
run(scared, 1, null); const mid = await look(scared), cx = mid.reduce((s, p) => s + p[0], 0) / mid.length, cz = mid.reduce((s, p) => s + p[1], 0) / mid.length;
const c = mid.reduce((b, q) => Math.hypot(q[0] - cx, q[1] - cz) < Math.hypot(b[0] - cx, b[1] - cz) ? q : b), p = { x: c[0], y: 0, z: c[1] };
out.before = nearest(mid, p); run(scared, 1, p); run(calm, 1); const fled = await look(scared); out.after = nearest(fled, p); out.still = fled.length; 
// gone: they come back to where they would have been
run(scared, 6, null); run(calm, 6); const back = await look(scared); out.back = same(back, await look(calm));
// far away: nothing changes
const far = flock(), far2 = flock(); run(far, 1, { x: 40, y: 0, z: 40 }); run(far2, 1); out.far = same(await look(far), await look(far2));
// one fish, going round: it looks where it goes (long side along the path)
const one = createShoal(THREE, TSL, { model: fish(), count: 1, range: [8, 8], bob: 0, spread: [0, 0, 0], wag: 0, jitter: 0, size: 4, speed: 2, seed: 3, flee: false });
const shape = async () => { const l = await look(one), x = l.reduce((s, q) => s + q[0], 0) / l.length, z = l.reduce((s, q) => s + q[1], 0) / l.length; let xx = 0, zz = 0, xz = 0; for (const q of l) { xx += (q[0] - x) ** 2; zz += (q[1] - z) ** 2; xz += (q[0] - x) * (q[1] - z); }
  const axis = .5 * Math.atan2(2 * xz, xx - zz), radial = Math.atan2(z, x); return { along: Math.abs(Math.cos(axis - radial)), r: Math.hypot(x, z), angle: radial }; };
const s0 = await shape(); run(one, 2); const s1 = await shape(); out.heading = [s0.along, s1.along]; out.radius = s1.r; out.turned = ((s1.angle - s0.angle) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
one.setCount(0); out.none = (await look(one)).length;
// height limits
const low = createShoal(THREE, TSL, { model: fish(), count: 100, bob: 3, spread: [12, 2, 4], between: [-1, 1] }); const ys = (await look(low, front)).map(q => q[1]); out.ys = [Math.min(...ys), Math.max(...ys)];
// the wings: seen from the front, a flat sheet becomes tall and changes with time
const manta = createManta(THREE, TSL, { model: wing(), count: 1, range: [.1, .1], speed: 0, bank: 0, bob: 0, spread: [0, 0, 0], size: 4, jitter: 0, beat: .25, at: [0, 0, 0] });
const shots = []; for (let i = 0; i < 4; i++) { const l = await look(manta, front); shots.push(l); run(manta, 1); } out.mantaCalls = out.calls;
out.tall = Math.max(...shots.map(l => { const b = bounds(l); return b[3] - b[2]; })); out.flaps = same(shots[0], shots[1]);
// rigid: the middle half (a turtle's shell) stays flat while the wings beat. Only the middle is drawn; unseen tips give the model its span
const plate = () => { const g = new THREE.Group(), unseen = new THREE.MeshBasicMaterial({ visible: false }); g.add(new THREE.Mesh(new THREE.BoxGeometry(2, .1, 1, 24, 1, 1), white)); for (const x of [-2, 2]) { const tip = new THREE.Mesh(new THREE.BoxGeometry(.01, .01, .01), unseen); tip.position.x = x; g.add(tip); } return g; };
out.shell = [];
for (const rigid of [0, .5]) { const ray = createManta(THREE, TSL, { model: plate(), count: 1, range: [.1, .1], speed: 0, bank: 0, bob: 0, spread: [0, 0, 0], size: 4, jitter: 0, beat: .25, sway: 0, rigid });
  let most = 0; for (let i = 0; i < 4; i++) { const v = (await look(ray, front)).map(q => q[1]); most = Math.max(most, Math.max(...v) - Math.min(...v)); run(ray, 1); } out.shell.push(most); }
// a lit material with normals compiles, and the source material is not touched
const lit = new THREE.MeshStandardMaterial({ color: 0xffffff }), shaped = createManta(THREE, TSL, { model: { geometry: new THREE.SphereGeometry(1).computeTangents() ?? new THREE.SphereGeometry(1), material: lit } });
scene.clear(); scene.add(shaped.object, new THREE.AmbientLight(0xffffff, 3)); R.setRenderTarget(rt); R.render(scene, front); R.setRenderTarget(null); out.untouched = !lit.positionNode; shaped.dispose(); out.gone = !shaped.object.parent;
// lit from above, the back of a flapping ray stays bright: the normals bend with the wings (and turn with the animal)
const sun = new THREE.DirectionalLight(0xffffff, 3); sun.position.set(0, 1, 0);
const ray = createManta(THREE, TSL, { model: { geometry: new THREE.PlaneGeometry(4, 1, 48, 1).rotateX(-Math.PI / 2), material: new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1 }) }, range: [6, 6], speed: 1, bob: 0, spread: [0, 0, 0], size: 4, jitter: 0 });
out.light = [];
for (let i = 0; i < 4; i++) { scene.clear(); scene.add(ray.object, sun); R.setRenderTarget(rt); R.render(scene, top); R.setRenderTarget(null); const d = await R.readRenderTargetPixelsAsync(rt, 0, 0, N, N), v = []; for (let k = 0; k < d.length; k += 4) if (d[k] > .001) v.push(d[k]); v.sort((a, b) => a - b); out.light.push([v.length, v[v.length * .05 | 0], v[v.length >> 1], v.at(-1)].map(x => +x.toFixed(3))); run(ray, 1.3); }
out.scare = [stepScare(0, .2, true), stepScare(1, 10, false)];
window.out = out;
} catch (e) { window.out = { error: e.stack || String(e) }; }
</script>`;
const srv = http.createServer(async (q, s) => { const u = q.url.split('?')[0]; if (u === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page);
  try { let f = await readFile(u.startsWith('/three/') ? path.join(dir, u.slice(7)) : new URL('.' + u, root)); if (u.endsWith('.html')) f = f.toString().replace(/<script type="importmap">.*?<\/script>/, map); s.writeHead(200, { 'content-type': u.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }).end(f); } catch { s.writeHead(404).end(); } }).listen(0); await new Promise(r => srv.on('listening', r));
const br = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const at = `http://127.0.0.1:${srv.address().port}`, listen = (p, bad) => { p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404|powerPreference|GPU stall|Instance dropped in popErrorScope|GPU Stall/.test(m.text())) bad.push(m.text().slice(0, 600)); }); // headless WebGPU on a canvas drops the instance on some machines (same words other tests let pass): the browser's, not the part's
  p.on('pageerror', e => { if (!/Instance dropped in popErrorScope/.test(e.message)) bad.push(e.message); }); };
try {
  for (const how of ['', '?gl']) {
    const p = await br.newPage(), bad = []; listen(p, bad); await p.goto(at + '/' + how); await p.waitForFunction('window.out', null, { timeout: 180000 }); const o = await p.evaluate('window.out'); if (process.env.SHOW) console.log(o); await p.close();
    assert.ok(!o.error && !bad.length, (o.error || '') + bad.join('\n')); if (how) assert.equal(o.webgpu, false); else if (!o.webgpu) console.log('shoal: no WebGPU here, WebGL 2 instead');
    assert.equal(o.fishCalls, 1, 'one drawing call for 300 fish'); assert.equal(o.mantaCalls, 1); assert.ok(o.lit > 300, 'seen: ' + o.lit); assert.ok(o.kept < .7, 'they swim: ' + o.kept);
    assert.ok(o.before < .5, 'fish were there: ' + o.before); assert.ok(o.after > 1.6, 'they keep clear: ' + o.after); assert.ok(o.still > 300, 'still there, only elsewhere');
    assert.ok(o.back > .97, 'back again: ' + o.back); assert.ok(o.far > .999, 'far from the player nothing changes: ' + o.far);
    for (const h of o.heading) assert.ok(h < .25, 'looks where it goes: ' + o.heading); assert.ok(Math.abs(o.radius - 8) < .3, 'on the loop: ' + o.radius); assert.ok(Math.abs(o.turned - 2 * 2 / 8) < .05, 'metres per second: ' + o.turned); assert.equal(o.none, 0, 'setCount');
    assert.ok(o.ys[0] > -1.4 && o.ys[1] < 1.4, 'between: ' + o.ys); assert.ok(o.tall > 1.5 && o.flaps < .9, 'wings flap: ' + o.tall + ' ' + o.flaps); assert.ok(o.untouched && o.gone); assert.ok(o.shell[0] > .8 && o.shell[1] < .7, 'soft without rigid, a flat middle with it: ' + o.shell);
    for (const l of o.light) assert.ok(l[0] > 300 && l[2] > .5 && l[1] > .25, 'lit from above: ' + l); assert.ok(o.scare[0] > .7 && o.scare[1] === 0); console.log('shoal', o.webgpu ? 'WebGPU' : 'WebGL 2', 'ok');
  }
  // the demo page: desktop on both, then a phone held upright and sideways
  const phone = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
  for (const [name, how, shape] of [['desktop', '', { viewport: { width: 1000, height: 640 } }], ['desktop-gl', '&gl=1', { viewport: { width: 1000, height: 640 } }], ['upright', '&gl=1', { viewport: { width: 390, height: 844 }, ...phone }], ['sideways', '&gl=1', { viewport: { width: 844, height: 390 }, ...phone }]]) {
    const p = await br.newPage(shape), bad = []; listen(p, bad); await p.goto(`${at}/demo/shoal.html?still=1${how}`); await p.waitForFunction('window.demo', null, { timeout: 180000 });
    const calls = await p.evaluate('demo.step(3)'), shot = async n => { if (process.env.SHOW) await p.screenshot({ path: path.join(process.env.SHOW, `shoal-${name}-${n}.png`) }); return p.screenshot(); };
    await p.waitForTimeout(300); const calm = await shot('calm');
    // a real finger (or mouse) puts the player into the school
    const [x, y] = await p.evaluate(() => { const v = demo.school().project(demo.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; });
    if (shape.hasTouch) await p.touchscreen.tap(x, y); else await p.mouse.click(x, y);
    assert.equal(await p.getAttribute('#near', 'aria-pressed'), 'true', name + ': the player is in'); await p.evaluate('demo.step(1.2)'); await p.waitForTimeout(300); const scare = await shot('scare');
    await p.click('#rays'); await p.evaluate('demo.step(1)'); await p.waitForTimeout(300); await shot('manta');
    assert.ok(!calm.equals(scare)); assert.ok(!bad.length, bad.join('\n')); assert.ok(calls <= 6, 'sea bed and one call a kind: ' + calls); console.log('shoal demo', name, calls, 'draw calls ok'); await p.close();
  }
} finally { await br.close(); srv.close(); }
