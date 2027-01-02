// Real Chromium, WebGPU (whole) and WebGL 2 (light): the height that is drawn is the height surfaceAt() gives, still water where it is 0 deep and at a wall, never through the
// bed, white crests in a gale only, no jump when the weather or the origin changes; then the demo on all three shapes, with fingers. Needs playwright and three.js r180 or newer,
// found as in grass.mjs. Skipped without it. SHOW=<folder> also writes pictures and numbers.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { existsSync } from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import path from 'node:path';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright'), root = new URL('../', import.meta.url); let dir = process.env.THREE_NEW; if (!dir) try { dir = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three-new/webgpu'))); } catch { /* not installed */ }
if (!dir || !existsSync(path.join(dir, 'build/three.webgpu.js'))) { console.log('seawaves: skipped, no three.js r180 or newer (THREE_NEW)'); process.exit(0); }
const page = `<!doctype html><meta name="viewport" content="width=device-width"><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script><script src="/dist/seawaves.js"></script><script src="/dist/water.js"></script><script type="module">
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl';
try {
const q = new URLSearchParams(location.search), { positionGeometry, positionWorld, vec2, vec3, vec4, float } = TSL, N = 96, SIZE = 96, CELL = .5;
const R = new THREE.WebGPURenderer({ forceWebGL: q.has('gl'), antialias: false }); await R.init();
const gale = { windSpeed: 15, windFrom: 300, swellHeight: 3.5, swellPeriod: 11, swellFrom: 330 }, sea = Partmoor.createSeaWaves(THREE, TSL, { renderer: R, tier: q.get('tier') || 'auto', ...gale });
// a sheet 120 m wide, seen from straight above: each pixel holds the height of what stands there, and the white water
const rt = new THREE.RenderTarget(N, N, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), cam = new THREE.OrthographicCamera(-SIZE / 2, SIZE / 2, SIZE / 2, -SIZE / 2, .1, 200); cam.position.set(0, 100, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
const g = new THREE.PlaneGeometry(120, 120, 120 / CELL, 120 / CELL).rotateX(-Math.PI / 2), scene = new THREE.Scene(), mesh = new THREE.Mesh(g), at = positionGeometry.xz, kinds = {}; mesh.frustumCulled = false; scene.add(mesh);
const make = (k, place) => { const m = kinds[k] = new THREE.NodeMaterial(), w = sea.waves({ at, spacing: CELL, ...place }); m.blending = THREE.NoBlending; m.positionNode = vec3(at.x, 0, at.y).add(w.offset); m.fragmentNode = vec4(positionWorld.y, w.foam, w.roughness, w.normal.y); };
// depth: 1 in 10 from x = 0 to the left, land to the right; a wall along z = 0
make('open', {}); make('beach', { waterDepth: at.x.mul(-.1) }); make('wall', { waterDepth: float(30), shore: at.y.negate() });
const draw = async k => { mesh.material = kinds[k]; R.setRenderTarget(rt); R.setClearColor(0x000000, 0); R.render(scene, cam); R.setRenderTarget(null); const raw = await R.readRenderTargetPixelsAsync(rt, 0, 0, N, N), row = raw.length / N, d = new Float32Array(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N * 4; x++) d[(R.backend.isWebGPUBackend ? y : N - 1 - y) * N * 4 + x] = raw[y * row + x]; return d; };
const spot = i => [(i % N + .5) / N * SIZE - SIZE / 2, (Math.floor(i / N) + .5) / N * SIZE - SIZE / 2];
const differ = (d, place = () => undefined, skip = () => false) => { let sum = 0, most = 0, n = 0; for (let i = 0; i < N * N; i += 7) { const [x, z] = spot(i); if (skip(x, z)) continue; const e = Math.abs(d[i * 4] - sea.surfaceAt(x, z, place(x, z)).height); sum += e * e; most = Math.max(most, e); n++; } return { rms: Math.sqrt(sum / n), most }; };
const spread = d => { let s = 0, t = 0; for (let i = 0; i < N * N; i++) { s += d[i * 4]; t += d[i * 4] ** 2; } return Math.sqrt(t / N / N - (s / N / N) ** 2); }, mean = (d, c) => { let s = 0; for (let i = c; i < d.length; i += 4) s += d[i]; return s / N / N; };
const go = (seconds, n = 12) => { sea.seconds = seconds - n * .1; for (let i = 0; i < n; i++) sea.update(.1, 0, 0); };
const out = { revision: parseInt(THREE.REVISION), webgpu: !!R.backend.isWebGPUBackend, tier: sea.tier, left: sea.heightError, height: sea.height };
go(40); const open = await draw('open'); out.finite = open.every(Number.isFinite); out.open = differ(open); out.spread = spread(open); out.foam = mean(open, 1); out.rough = mean(open, 2);
go(631.5); out.late = differ(await draw('open'));   // past the 600 seconds after which the whole sea starts again
const beach = await draw('beach'), depth = x => -x * .1; out.beach = differ(beach, x => ({ waterDepth: depth(x) })); out.land = 0; out.through = -9;
for (let i = 0; i < N * N; i++) { const [x] = spot(i); if (x >= 0) out.land = Math.max(out.land, Math.abs(beach[i * 4])); else if (x < -2) out.through = Math.max(out.through, Math.abs(beach[i * 4]) - depth(x)); }
const wall = await draw('wall'); out.wall = 0; out.off = 0; for (let i = 0; i < N * N; i++) { const [, z] = spot(i); if (z >= 0) out.wall = Math.max(out.wall, Math.abs(wall[i * 4])); else if (z < -20) out.off = Math.max(out.off, Math.abs(wall[i * 4])); }
// the map's [0, 0] moves 1234.5 m east: what stood at 30 stands at 30 - 1234.5
const was = [0, 5, 9].map(x => sea.surfaceAt(x, 3).height); sea.setOrigin(1234.5, -777); out.origin = Math.max(...[0, 5, 9].map((x, i) => Math.abs(sea.surfaceAt(x - 1234.5, 3 + 777).height - was[i]))); sea.update(0, 0, 0); out.moved = differ(await draw('open')); sea.setOrigin(0, 0);
// a little more wind is a little change, at once; holes in a report do nothing
const before = [-20, 0, 20].map(x => sea.surfaceAt(x, 0).height); sea.set({ windSpeed: 15.1, swellPeriod: 11.05, swellFrom: NaN, fetch: undefined, windFrom: null }); out.jump = Math.max(...[-20, 0, 20].map((x, i) => Math.abs(sea.surfaceAt(x, 0).height - before[i]))); out.kept = [sea.settings.swellFrom, sea.settings.fetch, sea.settings.windFrom];
sea.set({ windSpeed: 2.5, swellHeight: .3, swellPeriod: 7 }); sea.set({ foam: 1 }); go(80, 120); const calm = await draw('open'); out.calm = { spread: spread(calm), foam: mean(calm, 1), ...differ(calm) };
sea.set({ windSpeed: 0, swellHeight: 0 }); go(90); out.none = spread(await draw('open'));
// the look of the open sea: old foam, and what clearWaterNodes makes of it. A gale is streaked with foam from here to far off, a calm sea and a breeze stay clean, and no old foam lies at a wall
const rich = Partmoor.createSeaWaves(THREE, TSL, { renderer: R, tier: q.get('tier') || 'auto', streaks: 1, ...gale }), nodes = Partmoor.clearWaterNodes(TSL), shift = TSL.uniform(new THREE.Vector2());
const ripples = new THREE.DataTexture(Partmoor.rippleNoise(128), 128, 128, THREE.RGBAFormat); ripples.wrapS = ripples.wrapT = THREE.RepeatWrapping; ripples.magFilter = THREE.LinearFilter; ripples.minFilter = THREE.LinearMipmapLinearFilter; ripples.generateMipmaps = true; ripples.needsUpdate = true;
for (const [k, offshore] of [['fresh', 1], ['plain', 0]]) { const m = kinds[k] = new THREE.NodeMaterial(), p = at.add(shift), w = rich.waves({ at: p, spacing: CELL }); m.blending = THREE.NoBlending; m.positionNode = vec3(at.x, 0, at.y).add(w.offset);
  m.fragmentNode = TSL.Fn(() => { const s = nodes.surface({ picture: ripples, at: p, time: float(3), toEye: vec3(0, 30, 40), sky: { horizon: vec3(.6), zenith: vec3(.3, .4, .5) }, waves: w, clip: false }, { bank: 0, strands: 0, offshore }); return vec4(s.foam, w.film, w.crest, s.color.add(s.light).dot(vec3(1 / 3))); })(); }
{ const m = kinds.fence = new THREE.NodeMaterial(), w = rich.waves({ at, spacing: CELL, shore: at.y.negate() }); m.blending = THREE.NoBlending; m.positionNode = vec3(at.x, 0, at.y).add(w.offset); m.fragmentNode = vec4(w.film, w.crest, w.foam, 1); }
const run = n => { for (let i = 0; i < n; i++) rich.update(.1, 0, 0); }, look = async () => { const d = await draw('fresh'), old = await draw('plain'); return { finite: d.every(Number.isFinite), white: mean(d, 0), film: mean(d, 1), crest: mean(d, 2), top: d.reduce((a, v, i) => i % 4 === 2 ? Math.max(a, v) : a, -9), light: mean(d, 3), before: mean(old, 0), beforeLight: mean(old, 3) }; };
run(80); out.gale = await look(); shift.value.set(900, 0); out.galeFar = await look(); shift.value.set(0, 0);
const fence = await draw('fence'); out.fence = 0; for (let i = 0; i < N * N; i++) if (spot(i)[1] >= 0) out.fence = Math.max(out.fence, Math.abs(fence[i * 4]), Math.abs(fence[i * 4 + 1]));
rich.set({ windSpeed: 2.5, swellHeight: .3, swellPeriod: 7 }); rich.update(1, 0, 0); run(20); out.still = await look(); shift.value.set(900, 0); out.stillFar = await look();
out.plain = Object.keys(sea.waves({ at })).join(); window.out = out;
} catch (e) { window.out = { error: e.stack || String(e) }; }
</script>`;
const srv = http.createServer(async (q, s) => { const u = q.url.split('?')[0]; if (u === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page); try { const f = await readFile(u.startsWith('/three/') ? path.join(dir, u.slice(7)) : new URL('.' + u, root)); s.writeHead(200, { 'content-type': u.endsWith('.html') ? 'text/html' : 'text/javascript' }).end(u.endsWith('.html') ? String(f).replaceAll('https://cdn.jsdelivr.net/npm/three@0.188.0/', '/three/') : f); } catch { s.writeHead(404).end(); } }).listen(0); await new Promise(r => srv.on('listening', r));
const br = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const phone = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, wide = { viewport: { width: 1000, height: 600 } }, tall = { viewport: { width: 390, height: 844 }, ...phone }, flat = { viewport: { width: 844, height: 390 }, ...phone };
const open = async (shape, url, ready) => { const p = await br.newPage(shape), bad = []; p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404|powerPreference|GPU stall|Instance dropped in popErrorScope/.test(m.text())) bad.push(m.text().slice(0, 900)); }); p.on('pageerror', e => bad.push(e.message)); await p.goto(`http://127.0.0.1:${srv.address().port}/${url}`); await p.waitForFunction(ready, null, { timeout: 180000 }); return { p, bad }; };
try {
  for (const [name, how] of [['whole', '?'], ['light on WebGPU', '?tier=light'], ['light', '?gl']]) {
    const { p, bad } = await open(wide, how, 'window.out'), o = await p.evaluate('window.out'); await p.close(); if (process.env.SHOW) console.log(name, JSON.stringify(o));
    assert.ok(!o.error && !bad.length, name + ': ' + (o.error || '') + bad.join('\n')); if (!o.webgpu && !how.includes('gl')) console.log('seawaves: no WebGPU here, WebGL 2 instead');
    assert.equal(o.tier, how === '?' && o.webgpu && o.revision >= 183 ? 'full' : 'light'); assert.ok(o.finite);
    // what surfaceAt leaves out, and what a sheet with a point every half metre cannot show
    const room = o.left * 1.3 + .05; for (const k of ['open', 'late', 'moved', 'beach']) assert.ok(o[k].rms < room, `${k}: drawn and asked heights differ: ${JSON.stringify(o[k])}, room ${room}`);
    assert.ok(o.spread > o.height / 4 * .5 && o.spread < o.height / 4 * 1.6, `a sea ${o.height} m high spreads ${o.spread}`);
    assert.ok(o.land < 1e-5, 'no water moves where it is 0 deep: ' + o.land); assert.ok(o.through < .02, 'never through the bed: ' + o.through); assert.ok(o.wall < 1e-5 && o.off > .5, 'still at a wall, waves further out: ' + [o.wall, o.off]);
    assert.ok(o.origin < 1e-6, 'a moved origin: ' + o.origin); assert.ok(o.jump < .15, 'a little more wind: ' + o.jump); assert.deepEqual(o.kept, [330, 90, 300]);
    assert.ok(o.foam > .003 && o.foam < .3 && o.calm.foam < 1e-4, 'white water in a gale only: ' + [o.foam, o.calm.foam]); assert.ok(o.rough > .1 && o.rough < .7); assert.ok(o.calm.spread < o.spread / 4 && o.calm.rms < .05); assert.ok(o.none < 1e-4, 'no wind, no swell: level');
    for (const k of ['gale', 'galeFar', 'still', 'stillFar']) assert.ok(o[k].finite, k); assert.equal(o.plain, 'offset,slope,normal,foam,roughness', 'without streaks nothing is added');
    assert.ok(o.gale.white > o.gale.before * 1.5 && o.gale.white > .03 && o.gale.white < .4, 'more white water in a gale, but not a white sea: ' + JSON.stringify(o.gale)); assert.ok(o.galeFar.white > .01 && o.galeFar.white < .4 && o.galeFar.film > .01, 'far off too: ' + JSON.stringify(o.galeFar));
    for (const k of ['still', 'stillFar']) { assert.ok(o[k].white < 1e-3 && o[k].film < 1e-4, 'a calm sea is clean: ' + JSON.stringify(o[k])); assert.ok(Math.abs(o[k].light / o[k].beforeLight - 1) < .35 && o[k].top < .6, 'and no darker than it was: ' + JSON.stringify(o[k])); } assert.ok(o.gale.top > .4 && o.gale.top < 3); assert.ok(o.fence < 1e-5, 'nothing at a wall: ' + o.fence);
    console.log('seawaves', name, o.webgpu ? 'WebGPU' : 'WebGL 2', 'ok');
  }
  // the demo on a computer and a phone held both ways: a tap on 大浪 and a pull at the slider change the sea
  for (const [name, shape] of [['desktop', wide], ['portrait', tall], ['landscape', flat]]) {
    const { p, bad } = await open(shape, 'demo/seawaves.html?gl=1&still=20&sea=1', 'document.title === "ready"'); if (process.env.SHOW) await p.screenshot({ path: path.join(process.env.SHOW, `seawaves-${name}.png`) });
    const b = p.locator('button[data-p="2"]'); await (shape.hasTouch ? b.tap() : b.click()); assert.equal(await p.evaluate('demo.sea.settings.windSpeed'), 15);
    const r = await p.locator('#swell').boundingBox(), x = r.x + 14, y = r.y + r.height / 2; assert.ok(r.x >= 0 && r.x + r.width <= shape.viewport.width && r.y + r.height <= shape.viewport.height, name + ': the slider is on the screen'); await (shape.hasTouch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y)); assert.ok(await p.evaluate('demo.sea.settings.swellHeight') < 1, name);
    await p.evaluate('demo.frame(.1)'); assert.deepEqual(bad, [], name); await p.close();
  }
  console.log('seawaves demo ok');
} finally { await br.close(); srv.close(); }
