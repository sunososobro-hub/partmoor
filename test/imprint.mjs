// Real Chromium: what a stamp leaves, that it stays where it is while the player walks, is gone when he comes back from far away, heals in the time
// told, and that nothing at all is done while nothing is pressed or the part is off. WebGPU, its WebGL 2 fallback, and a phone both ways.
// Needs playwright and three.js r180 or newer, found as in grass.mjs. Skipped without it. SHOW=1 prints the numbers.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { existsSync } from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import path from 'node:path';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright'), root = new URL('../', import.meta.url); let dir = process.env.THREE_NEW; if (!dir) try { dir = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three-new/webgpu'))); } catch { /* not installed */ }
if (!dir || !existsSync(path.join(dir, 'build/three.webgpu.js'))) { console.log('imprint: skipped, no three.js r180 or newer (THREE_NEW)'); process.exit(0); }
const page = `<!doctype html><meta name="viewport" content="width=device-width"><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script><script type="module">
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl'; import { createImprint } from '/src/world/land/mark/imprint.js';
try {
const { Fn, vec2, vec3, vec4, uniform, uv } = TSL, R = new THREE.WebGPURenderer({ forceWebGL: location.search === '?gl' }); await R.init();
const W = 128, rt = new THREE.RenderTarget(W, W, { type: THREE.FloatType, depthBuffer: false });
// looks at a square of ground: every pixel also says where it is, so it does not matter which way up a picture is read
const glass = part => { const mid = uniform(new THREE.Vector2()), wide = uniform(2), make = f => { const m = new THREE.NodeMaterial(); m.blending = THREE.NoBlending; m.depthTest = false; m.fragmentNode = Fn(() => f(uv().sub(.5).mul(wide).add(mid).toVar()))(); return new THREE.QuadMesh(m); };
  const kinds = { look: make(at => { const r = part.read(at); return vec4(r.height, r.packed, at); }), tilt: make(at => { const r = part.read(at); return vec4(r.slope, at); }), face: make(at => { const r = part.read(at, { normal: vec3(.6, .8, 0) }); return vec4(r.normal, at.x); }), rough: make(at => vec4(part.height(at, .25), part.hollow(at), at)) };
  return async (kind, x, z, w = 2) => { mid.value.set(x, z); wide.value = w; R.setRenderTarget(rt); kinds[kind].render(R); R.setRenderTarget(null); const d = await R.readRenderTargetPixelsAsync(rt, 0, 0, W, W), o = new Float32Array(W * W * 4), row = d.length / W; for (let y = 0; y < W; y++) o.set(d.subarray(y * row, y * row + W * 4), y * W * 4); return o; }; };
// the pixel nearest to a place: its first two numbers
const at = (d, x, z) => { let best = 1e9, k = 0; for (let i = 0; i < W * W; i++) { const q = (d[i * 4 + 2] - x) ** 2 + (d[i * 4 + 3] - z) ** 2; if (q < best) { best = q; k = i; } } return [d[k * 4], d[k * 4 + 1]]; };
const most = (d, c = 0) => { let lo = 1e9, hi = -1e9; for (let i = c; i < d.length; i += 4) { lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]); } return [lo, hi]; };
const apart = (a, b, c = 0) => { let w = 0; for (let i = c; i < a.length; i += 4) w = Math.max(w, Math.abs(a[i] - b[i])); return w; };
const out = { webgpu: !!R.backend.isWebGPUBackend }, clean = { depth: .2, rise: .3, packed: .8, heal: 1e5, rough: 0, soften: 0 }, mk = (o = {}) => createImprint(THREE, TSL, { size: 10, texels: 256, surfaces: { snow: clean }, ...o });

// nothing pressed
const a = mk(), see = glass(a); for (let i = 0; i < 100; i++) a.update(R, .1, { x: i, z: 0 }); out.idle = { ...a.stats(), seen: most(await see('look', 99, 0)) };
// one long print along z, one along x
a.update(R, 0, { x: 0, z: 0 }); a.stamp({ x: 1, z: 2, width: .2, length: .8 }); a.stamp({ x: -1, z: -1, width: .2, length: .8, yaw: Math.PI / 2 }); a.update(R, 1 / 60, { x: 0, z: 0 });
let d = await see('look', 1, 2); out.print = { middle: at(d, 1, 2), toe: at(d, 1, 2.25)[0], side: at(d, 1.25, 2)[0], rim: Math.max(...[.12, .14, .16].map(x => at(d, 1 + x, 2)[0])), away: at(d, 1.8, 2) };
d = await see('look', -1, -1); out.turned = { toe: at(d, -.75, -1)[0], side: at(d, -1, -.75)[0] }; out.passes = a.stats();
// the slope is the slope of the height, the way round that the axes have; and a normal that leans stays leaning
const s = await see('tilt', 1, 2), h = await see('look', 1, 2), f = .04; out.slope = [[1.1, 2], [.9, 2], [1, 2.4], [1, 1.6]].map(([x, z]) => { const t = at(s, x, z); return [t[0], (at(h, x + f, z)[0] - at(h, x - f, z)[0]) / (2 * f), t[1], (at(h, x, z + f)[0] - at(h, x, z - f)[0]) / (2 * f)]; });
const n = await see('face', 3, 3); out.flat = [...n.slice(0, 3)]; d = await see('rough', 1, 2); out.rough = [at(d, 1, 2), at(d, 1.8, 2)];
// pressed again, and harder
d = await see('look', 1, 2); a.stamp({ x: 1, z: 2, width: .2, length: .8 }); a.update(R, 1 / 60, { x: 0, z: 0 }); out.again = apart(d, await see('look', 1, 2));
// the player walks about: marks do not stir by a hair
for (const [x, z] of [[.6, 0], [1.3, .9], [1.31, .9], [-.7, 2], [0, 0]]) { a.update(R, 1 / 60, { x, z }); out.still = Math.max(out.still || 0, apart(d, await see('look', 1, 2))); }
// walks off: fades, no jump from frame to frame, and nothing is left on the way back
let was = await see('look', 1, 2); out.jump = 0; for (let x = 0; x < 9; x += .1) { a.update(R, 1 / 60, { x, z: 0 }); const now = await see('look', 1, 2); out.jump = Math.max(out.jump, apart(was, now)); was = now; } out.gone = most(was);
out.back = [0, 0]; for (let x = 9; x >= 0; x -= .1) { a.update(R, 1 / 60, { x, z: 0 }); for (const c of [0, 1]) { const m = most(await see('look', 1, 2), c); out.back[c] = Math.max(out.back[c], -m[0], m[1]); } }
// a whole square further the same texel is another place: no copy there either
a.clear(); a.stamp({ x: 4, z: 0, width: .4 }); a.update(R, 0, { x: 1, z: 0 }); for (let x = 1; x > -8; x -= .25) a.update(R, 1 / 60, { x, z: 0 }); out.copy = most(await see('look', -6, 0)); a.dispose();

// one line: the same in 1, 7 and 60 pieces
const lines = []; for (const n of [1, 7, 60]) { const p = mk(), look = glass(p); for (let i = 0; i < n; i++) { p.stamp({ x: -2 + 4 * (i + 1) / n, z: .5 * (i + 1) / n, from: [-2 + 4 * i / n, .5 * i / n], width: .24 }); p.update(R, 1 / 60, { x: 0, z: 0 }); } lines.push(await look('look', 0, .25, 3)); out.passes60 = p.stats().passes; p.dispose(); }
out.line = [apart(lines[0], lines[1]), apart(lines[0], lines[2])]; out.lineDepth = at(lines[2], 0, .25)[0];

// healing: two grounds in one picture, two frame rates
out.heal = []; for (const fps of [20, 90]) { const p = mk({ surfaces: { quick: { ...clean, heal: 4 }, slow: { ...clean, heal: 400 } } }), look = glass(p), z = { x: 0, z: 0 }; p.stamp({ x: -.5, z: 0, width: .5, surface: 'quick' }); p.stamp({ x: .5, z: 0, width: .5, surface: 'slow' }); p.update(R, 0, z);
  for (let i = 0; i < 4 * fps; i++) p.update(R, 1 / fps, z); let d = await look('look', 0, 0); const one = [at(d, -.5, 0)[0], at(d, .5, 0)[0]]; for (let i = 0; i < 396; i++) p.update(R, 1, z); d = await look('look', 0, 0); const two = [at(d, -.5, 0)[0], at(d, .5, 0)[0]]; out.heal.push([...one, ...two]);
  for (let i = 0; i < 5000; i++) p.update(R, 1, z); const end = p.stats(); for (let i = 0; i < 100; i++) p.update(R, 1, z); out.end = [end.empty, p.stats().passes - end.passes, ...most(await look('look', 0, 0))]; p.dispose(); }

// far from the map's zero, and the scene's zero moves
const far = mk({ origin: [250000.25, -2650000.75] }), look = glass(far); far.stamp({ x: 1, z: 2, width: .2, length: .8 }); far.update(R, 0, { x: 0, z: 0 }); d = await look('look', 1, 2); out.far = at(d, 1, 2)[0];
far.setOrigin(250100.25, -2650050.75); far.update(R, 1 / 60, { x: -100, z: 50 }); out.moved = apart(d, await look('look', -99, 52));
// off while playing: the pictures go; on again: clean, and it works
far.set({ on: false }); out.off = [far.stats().bytes, far.stamp({ x: -99, z: 52 }), ...most(await look('look', -99, 52))]; far.set({ on: true }); far.stamp({ x: -98.5, z: 52, width: .3 }); far.update(R, 0, { x: -100, z: 50 }); d = await look('look', -99, 52); out.on = [far.stats().bytes, at(d, -98.5, 52)[0], at(d, -99, 52)[0]]; far.dispose();

// off from the start: the shader of the material has nothing of it
const none = mk({ quality: 'off', size: undefined, texels: undefined }), m = new THREE.NodeMaterial(); none.stamp({ x: 0, z: 0 }); none.warmUp(R); none.update(R, .1, { x: 0, z: 0 });
m.fragmentNode = Fn(() => { const r = none.read(uv()); return vec4(r.height, r.packed, r.slope.x, none.hollow(uv()).add(none.height(uv(), .1))); })(); const quad = new THREE.QuadMesh(m), code = await R.debug.getShaderAsync(new THREE.Scene(), quad.camera, quad); out.none = { ...none.stats(), reads: /texture/i.test(code.fragmentShader.replace(/^#.*|precision .*/gm, '')) };
// made ready while loading: the first stamp makes nothing new
const warm = mk(); warm.warmUp(R); const had = warm.stats(); warm.stamp({ x: 0, z: 0, width: .3 }); warm.update(R, 0, { x: 0, z: 0 }); out.warm = [had.passes, had.bytes, had.empty, at(await glass(warm)('look', 0, 0), 0, 0)[0]]; warm.dispose();
window.out = out;
} catch (e) { window.out = { error: e.stack || String(e) }; }
</script>`;
const srv = http.createServer(async (q, s) => { const u = q.url.split('?')[0]; if (u === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page); try { const f = await readFile(u.startsWith('/three/') ? path.join(dir, u.slice(7)) : new URL('.' + u, root)); s.writeHead(200, { 'content-type': 'text/javascript' }).end(f); } catch { s.writeHead(404).end(); } }).listen(0); await new Promise(r => srv.once('listening', r));
const br = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const phone = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, RUNS = [['desktop', '', { viewport: { width: 1000, height: 640 } }], ['desktop-gl', '?gl', { viewport: { width: 1000, height: 640 } }], ['upright', '?gl', { viewport: { width: 390, height: 844 }, ...phone }], ['sideways', '?gl', { viewport: { width: 844, height: 390 }, ...phone }]];
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`);
try { for (const [name, how, shape] of RUNS) {
  const p = await br.newPage(shape), bad = []; p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404|powerPreference|GPU stall|Instance dropped in popErrorScope/.test(m.text())) bad.push(m.text().slice(0, 900)); }); p.on('pageerror', e => bad.push(e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/${how}`); await p.waitForFunction('window.out', null, { timeout: 180000 }); const o = await p.evaluate('window.out'); if (process.env.SHOW) console.log(JSON.stringify(o, null, 1)); await p.close();
  assert.ok(!o.error && !bad.length, (o.error || '') + bad.join('\n')); if (how) assert.equal(o.webgpu, false); else if (!o.webgpu) console.log('imprint: no WebGPU here, WebGL 2 instead');
  assert.deepEqual(o.idle, { passes: 0, stamps: 0, bytes: 0, empty: true, dropped: 0, seen: [0, 0] }, 'nothing pressed: no pass, no picture');
  near(o.print.middle[0], -.2, .002, 'as deep as told'); near(o.print.middle[1], .8, .002, 'packed'); near(o.print.toe, -.2, .01, 'long along z'); assert.ok(o.print.side > -.01, 'narrow along x'); assert.ok(o.print.rim > .025, 'pushed up beside it: ' + o.print.rim); assert.deepEqual(o.print.away.map(Math.abs), [0, 0]);
  near(o.turned.toe, -.2, .01, 'turned: long along x'); assert.ok(o.turned.side > -.01); assert.equal(o.passes.passes, 1); assert.equal(o.passes.bytes, 256 * 256 * 16);
  for (const [sx, hx, sz, hz] of o.slope) { near(sx, hx, .45, 'slope along x'); near(sz, hz, .45, 'slope along z'); } assert.ok(o.slope[0][0] > 1 && o.slope[1][0] < -1 && o.slope[2][2] > 1 && o.slope[3][2] < -1, 'walls of the hole: ' + o.slope);
  o.flat.forEach((v, i) => near(v, [.6, .8, 0][i], 1e-4, 'the land keeps its own normal')); assert.ok(o.rough[0][0] < -.05 && o.rough[0][0] > -.19 && o.rough[1][0] === 0, 'coarse land gets a shallower, wider hole: ' + o.rough); assert.ok(o.rough[0][1] > .5 && o.rough[1][1] === 0, 'hollow: ' + o.rough);
  assert.ok(o.again < 1e-3, 'pressed twice is not twice as deep: ' + o.again); assert.ok(o.still < 1e-4, 'marks do not stir: ' + o.still);
  assert.ok(o.jump < .06, 'fades out at the edge of a square of 10 m, in steps of .1 m: ' + o.jump); assert.deepEqual(o.gone.map(Math.abs), [0, 0]); assert.deepEqual(o.back, [0, 0], 'nothing old comes back'); assert.deepEqual(o.copy.map(Math.abs), [0, 0], 'no copy one square away');
  assert.ok(Math.max(...o.line) < .002, 'one line, in however many pieces: ' + o.line); near(o.lineDepth, -.2, .002, 'line'); assert.equal(o.passes60, 60);
  for (const [q1, s1, q2, s2] of o.heal) { near(q1, -.1, .006, 'half after `heal`'); near(s1, -.2, .004, 'the slow one has hardly begun'); near(q2, 0, .001, 'gone'); near(s2, -.1, .006, 'half after `heal`, slow'); } assert.deepEqual(o.end.map(v => v === true || Math.abs(v)), [true, 0, 0, 0], 'healing ends, then no pass');
  near(o.far, -.2, .002, 'far from zero'); assert.ok(o.moved < .01, 'marks stay when the zero moves: ' + o.moved);
  assert.deepEqual(o.off.map(v => v && Math.abs(v)), [0, false, 0, 0], 'off: pictures given back'); assert.equal(o.on[0], 256 * 256 * 16); near(o.on[1], -.2, .002, 'on again'); near(o.on[2], 0, 0, 'and clean');
  assert.deepEqual(o.none, { passes: 0, stamps: 0, bytes: 0, empty: true, dropped: 0, reads: false }, 'off from the start'); assert.deepEqual(o.warm.slice(0, 3), [1, 256 * 256 * 16, true]); near(o.warm[3], -.2, .002, 'warm');
  console.log('imprint', name, o.webgpu ? 'WebGPU' : 'WebGL 2', 'ok');
} } finally { await br.close(); srv.close(); }
