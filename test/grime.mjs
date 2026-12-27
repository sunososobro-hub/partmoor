// Real Chromium: with nothing set, grimeNodes gives what tiecuo's own shader gave before it moved here (WAS below, word for word), on WebGPU and on WebGL 2; and every number does what it says.
// Needs playwright and three.js r180 or newer, found as in grass.mjs. Skipped without it. SHOW=<folder> also writes pictures to look at.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { existsSync } from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import path from 'node:path';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright'), root = new URL('../', import.meta.url); let dir = process.env.THREE_NEW; if (!dir) try { dir = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three-new/webgpu'))); } catch { /* not installed */ }
if (!dir || !existsSync(path.join(dir, 'build/three.webgpu.js'))) { console.log('grime: skipped, no three.js r180 or newer (THREE_NEW)'); process.exit(0); }
const page = `<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0}canvas{display:block}</style><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script><script type="module">
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl'; import { groundNodes } from '/src/ground.js'; import { GRIME, grimeNodes } from '/src/grime.js';
try {
const N = 128, { Fn, vec2, vec3, vec4, float, mix, smoothstep, uniform, screenCoordinate } = TSL, kit = groundNodes(TSL), { groundNoise } = kit, { wallGrime, groundGrime } = grimeNodes(TSL, kit);
// tiecuo before: materials.ts getWallGrime without what stays in the game (glass, roofs), groundNodes.ts groundGrime
const WAS = {
  wall(place, strength) {
    const ragged = groundNoise(place.mul(vec2(5, 4))).sub(0.5).mul(0.3);
    const foot = smoothstep(0.02, 0.32, place.y.add(ragged)).oneMinus().mul(0.9);
    const streak = smoothstep(0.55, 0.85, groundNoise(place.mul(vec2(11, 0.9)).add(31)))
      .mul(smoothstep(0.3, 0.7, groundNoise(place.mul(vec2(1.3, 0.5)).add(57)))).mul(0.5);
    const stain = smoothstep(0.55, 0.9, groundNoise(place.mul(vec2(0.9, 1.4)).add(113))).mul(0.3);
    const amount = foot.add(streak).add(stain).mul(strength);
    return mix(vec3(1), vec3(0.68, 0.64, 0.57), amount.min(1));
  },
  ground(at, strength) {
    const big = smoothstep(0.45, 0.8, groundNoise(at.div(5.3).add(91)).mul(0.65).add(groundNoise(at.div(1.6).add(7)).mul(0.35)));
    const spot = smoothstep(0.66, 0.82, groundNoise(at.div(0.55).add(143)));
    return mix(vec3(1), vec3(0.74, 0.72, 0.67), big.mul(0.7).add(spot.mul(0.45)).mul(strength).min(1));
  } };
const high = uniform(.32), red = uniform(new THREE.Vector3(1, 0, 0));
const CASES = { wallWas: p => WAS.wall(p, 1), wall: p => wallGrime(p), wallHalfWas: p => WAS.wall(p, .5), wallHalf: p => wallGrime(p, float(.5), {}), wallMuchWas: p => WAS.wall(p, 2.5), wallMuch: p => wallGrime(p, 2.5),
  groundWas: p => WAS.ground(p, 1), ground: p => groundGrime(p), groundHalfWas: p => WAS.ground(p, .5), groundHalf: p => groundGrime(p, float(.5), {}), wallClean: p => wallGrime(p, 0), groundClean: p => groundGrime(p, 0),
  wallNone: p => wallGrime(p, 1, { foot: 0, streak: 0, stain: 0 }), groundNone: p => groundGrime(p, 1, { patch: 0, spot: 0 }), foot: p => wallGrime(p, 1, { streak: 0, stain: 0 }), straight: p => wallGrime(p, 1, { streak: 0, stain: 0, footRagged: 0 }), live: p => wallGrime(p, 1, { streak: 0, stain: 0, footHeight: high }),
  streak: p => wallGrime(p, 1, { foot: 0, stain: 0 }), stain: p => wallGrime(p, 1, { foot: 0, streak: 0 }), wallRed: p => wallGrime(p, 1, { color: red }), groundRed: p => groundGrime(p, 1, { color: [1, 0, 0] }), patch: p => groundGrime(p, 1, { spot: 0 }), spot: p => groundGrime(p, 1, { patch: 0 }),
  stainBig: p => wallGrime(p.mul(2), 1, { foot: 0, streak: 0, size: 2 }), groundBig: p => groundGrime(p.mul(2), 1, { size: 2 }) };
const R = new THREE.WebGPURenderer({ forceWebGL: location.search === '?gl' }); await R.init();
const rt = new THREE.RenderTarget(N, N, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), scene = new THREE.Scene(); quad.frustumCulled = false; scene.add(quad);
const view = uniform(new THREE.Vector3()), shaders = {}; for (const k in CASES) { const m = shaders[k] = new THREE.NodeMaterial(); m.depthTest = m.depthWrite = false; m.blending = THREE.NoBlending; m.fragmentNode = Fn(() => { const p = view.xy.add(screenCoordinate.xy.floor().mul(view.z)).toVar(); return vec4(CASES[k](p), p.y); })(); }
const draw = async (k, v) => { view.value.set(...v); quad.material = shaders[k]; R.setRenderTarget(rt); R.render(scene, cam); R.setRenderTarget(null); const d = await R.readRenderTargetPixelsAsync(rt, 0, 0, N, N); if (d.length === N * N * 4) return d; const row = d.length / N, o = new Float32Array(N * N * 4); for (let y = 0; y < N; y++) o.set(d.subarray(y * row, y * row + N * 4), y * N * 4); return o; };
const apart = (a, b) => { let worst = 0; for (let i = 0; i < a.length; i++) { const e = Math.abs(a[i] - b[i]); if (!(e <= worst)) worst = e; } return worst; }, dirt = d => { let s = 0; for (let i = 0; i < d.length; i += 4) s += 1 - d[i + 2]; return s / d.length * 4; };
// how far up the dirt goes, in floors
const reach = d => { let y = -1; for (let i = 0; i < d.length; i += 4) if (d[i + 2] < .99) y = Math.max(y, d[i + 3]); return y; }, O = 3 / 128, WALLS = [[O, O, 1 / 32], [40 + O, -.2 + O, 1 / 128], [310 + O, 9 + O, 1 / 8]], GROUNDS = [[O, O, 1 / 16], [-900 + O, 700 + O, 1 / 4], [31000 + O, -28000 + O, 1 / 4]], out = { webgpu: !!R.backend.isWebGPUBackend, same: [] };
for (const [name, views] of [['wall', WALLS], ['wallHalf', WALLS], ['wallMuch', WALLS], ['ground', GROUNDS], ['groundHalf', GROUNDS]]) for (const v of views) { const a = await draw(name + 'Was', v), b = await draw(name, v); out.same.push({ name, v: v.join(), worst: apart(a, b), dirt: dirt(a) }); }
const wall = WALLS[0], floor = GROUNDS[0], one = async (k, v) => { const d = await draw(k, v); return { dirt: dirt(d), reach: reach(d), data: d }; }, got = {};
for (const k of ['wallClean', 'wallNone', 'foot', 'straight', 'streak', 'stain', 'wall']) got[k] = await one(k, wall); for (const k of ['groundClean', 'groundNone', 'patch', 'spot', 'ground']) got[k] = await one(k, floor);
got.low = await one('live', wall); high.value = 1.2; got.tall = await one('live', wall);
const only = (a, b) => { let worst = 0, seen = 0; for (let i = 0; i < a.length; i += 4) { worst = Math.max(worst, Math.abs(a[i] - 1)); seen = Math.max(seen, 1 - a[i + 1]); } return { worst, seen }; };
out.wallRed = only(await draw('wallRed', wall)); out.groundRed = only(await draw('groundRed', floor)); out.sizes = [apart(await draw('stainBig', wall), await draw('stain', wall)), apart(await draw('groundBig', floor), await draw('ground', floor))];
out.got = Object.fromEntries(Object.entries(got).map(([k, { dirt, reach }]) => [k, { dirt, reach }])); out.live = apart(got.foot.data, got.low.data); out.defaults = JSON.stringify(GRIME);
// a picture in the shape of this device, for SHOW. Not drawn to the canvas of the renderer: without a real screen that can take the whole GPU process down with it, now and then (264f85f). Read back and shown by a plain canvas: a wall above, paved ground below, left as it is, right with other numbers
const m = new THREE.NodeMaterial(); m.fragmentNode = Fn(() => { const uv = TSL.uv().toVar(), tall = float(innerHeight / innerWidth), right = uv.x.greaterThan(.5), x = uv.x.mul(8), w = vec2(x, uv.y.sub(.5).mul(tall).mul(8)), g = vec2(x, uv.y.mul(tall).mul(8)).mul(2);
  const up = TSL.select(right, wallGrime(w, 1, { color: [.45, .5, .4], footHeight: .9, size: 1.5 }), wallGrime(w)), down = TSL.select(right, groundGrime(g, 1, { color: [.5, .4, .3], size: 2 }), groundGrime(g)); return vec4(TSL.select(uv.y.greaterThan(.5), up.mul(vec3(.85, .84, .8)), down.mul(vec3(.7, .7, .7))), 1); })(); quad.material = m;
const W = innerWidth * devicePixelRatio, H = innerHeight * devicePixelRatio, big = new THREE.RenderTarget(W, H, { depthBuffer: false }); R.setRenderTarget(big); R.render(scene, cam); R.setRenderTarget(null); const d = await R.readRenderTargetPixelsAsync(big, 0, 0, W, H), wide = d.length === W * H * 4 ? W * 4 : Math.ceil(W * 4 / 256) * 256;
const c = document.body.appendChild(Object.assign(document.createElement('canvas'), { width: W, height: H })), g2 = c.getContext('2d'), img = g2.createImageData(W, H); c.style.width = innerWidth + 'px'; for (let y = 0; y < H; y++) { const from = (out.webgpu ? y : H - 1 - y) * wide; img.data.set(d.subarray(from, from + W * 4), y * W * 4); } g2.putImageData(img, 0, 0);
// the wall is above, light and with mud at its foot; the changed half differs from the one left alone
const at = (x, y) => [...img.data.slice((Math.floor(y * H) * W + Math.floor(x * W)) * 4).slice(0, 3)]; out.look = { left: at(.25, .495), right: at(.75, .495) };
window.out = out;
} catch (e) { window.out = { error: e.stack || String(e) }; }
</script>`;
const srv = http.createServer(async (q, s) => { const u = q.url.split('?')[0]; if (u === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page); try { const f = await readFile(u.startsWith('/three/') ? path.join(dir, u.slice(7)) : new URL('.' + u, root)); s.writeHead(200, { 'content-type': 'text/javascript' }).end(f); } catch { s.writeHead(404).end(); } }).listen(0); await new Promise(r => srv.on('listening', r));
const br = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
// desktop on both, then a phone held upright and sideways
const phone = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, RUNS = [['desktop', '', { viewport: { width: 1000, height: 640 } }], ['desktop-gl', '?gl', { viewport: { width: 1000, height: 640 } }], ['upright', '?gl', { viewport: { width: 390, height: 844 }, ...phone }], ['sideways', '?gl', { viewport: { width: 844, height: 390 }, ...phone }]];
try { for (const [name, how, shape] of RUNS) {
  const p = await br.newPage(shape), bad = []; p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404|powerPreference|GPU stall|Instance dropped in popErrorScope/.test(m.text())) bad.push(m.text().slice(0, 600)); }); p.on('pageerror', e => bad.push(e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/${how}`); await p.waitForFunction('window.out', null, { timeout: 120000 }); const o = await p.evaluate('window.out'); if (process.env.SHOW) { console.table(o.same); console.log(o); await p.screenshot({ path: path.join(process.env.SHOW, `grime-${name}.png`) }); } await p.close();
  assert.ok(!o.error && !bad.length, (o.error || '') + bad.join('\n')); if (how) assert.equal(o.webgpu, false); else if (!o.webgpu) console.log('grime: no WebGPU here, WebGL 2 instead');
  for (const c of o.same) { assert.ok(c.worst < .001, 'nothing set: as before: ' + JSON.stringify(c)); assert.ok(c.dirt > .005, 'something to compare: ' + JSON.stringify(c)); }
  const g = o.got; for (const k of ['wallClean', 'wallNone', 'groundClean', 'groundNone']) assert.equal(g[k].dirt, 0, k); for (const k of ['foot', 'streak', 'stain', 'patch', 'spot']) assert.ok(g[k].dirt > .002 && g[k].dirt < g[/patch|spot/.test(k) ? 'ground' : 'wall'].dirt, k + ' is a part of the whole');
  assert.ok(g.straight.reach < .32 && g.foot.reach < .48 && g.foot.reach > g.straight.reach, 'mud stays at the foot, its edge is ragged'); assert.ok(o.live < 1e-6, 'a uniform is as good as a number'); assert.ok(g.tall.reach > .9 && g.tall.dirt > g.low.dirt * 2, 'footHeight, changed while it runs');
  for (const r of [o.wallRed, o.groundRed]) assert.ok(r.worst < 1e-6 && r.seen > .3, 'color: ' + JSON.stringify(r)); for (const s of o.sizes) assert.ok(s < .001, 'size 2 is the same picture twice as big: ' + s); assert.ok(o.look.left.join() !== o.look.right.join() && o.look.left[0] > o.look.left[2] && o.look.right[1] > o.look.right[0], 'mud at the foot, brown and green: ' + JSON.stringify(o.look)); console.log('grime', name, o.webgpu ? 'WebGPU' : 'WebGL 2', 'ok');
} } finally { await br.close(); srv.close(); }
