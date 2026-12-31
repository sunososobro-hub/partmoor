// Real Chromium: with nothing set, flowWaterNodes gives what tiecuo's own water shader gave before it moved here (WAS below, without its types), on WebGPU and on WebGL 2;
// the pattern is carried downstream, and flow, slope, shore and the numbers do what they say.
// Needs playwright and three.js r180 or newer, found as in grass.mjs. Skipped without it. SHOW=<folder> also writes pictures to look at.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { existsSync } from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import path from 'node:path';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright'), root = new URL('../', import.meta.url); let dir = process.env.THREE_NEW; if (!dir) try { dir = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three-new/webgpu'))); } catch { /* not installed */ }
if (!dir || !existsSync(path.join(dir, 'build/three.webgpu.js'))) { console.log('flowwater: skipped, no three.js r180 or newer (THREE_NEW)'); process.exit(0); }
const page = `<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0}canvas{display:block}</style><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script><script type="module">
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl'; import { groundNodes } from '/src/ground.js'; import { flowWaterNodes, waveNoise } from '/src/water.js';
try {
const { Fn, vec2, vec3, vec4, float, mix, smoothstep, uniform, screenCoordinate, texture, attribute, varying, atan, cos, sin, dFdx, dFdy, floor, fract, fwidth, If, Discard } = TSL, kit = groundNodes(TSL), { groundNoise } = kit, water = flowWaterNodes(TSL, kit);
// tiecuo before: src/app/three/waterSurface.ts. \`flow\` stands for its decoded vertex data: xy the current, z the slope
const Directions = 16, Period = 4, Swell = vec2(26, 7), Ripple = vec2(7.5, 2.3), LevelSpeed = 0.55, SlopeSpeed = 4.6, Contrast = 2.2;
function getRunningWater(picture, at, flow, shore, pixel, time) {
  const current = smoothstep(0.03, 0.5, flow.xy.length()).toVar(), ripples = vec2(0).toVar(), streaks = float(0).toVar(), foam = float(0).toVar(), rough = float(0).toVar();
  const dx = dFdx(at).toVar(), dy = dFdy(at).toVar();
  If(current.greaterThan(0), () => {
    const steepness = flow.z.max(0).toVar();
    const middle = smoothstep(-0.5, 4, shore).toVar();
    const speed = steepness.mul(SlopeSpeed).add(LevelSpeed).mul(mix(0.4, 1, middle)).toVar();
    const turn = atan(flow.y, flow.x).div(Math.PI * 2).mul(Directions).toVar();
    const sector = floor(turn).toVar();
    const toNext = smoothstep(0.15, 0.85, turn.sub(sector)).toVar();
    const clock = time.div(Period).add(groundNoise(at.div(23).add(7)).mul(2)).toVar();
    const lights = float(0).toVar(), power = float(0).toVar();
    for (const side of [0, 1]) {
      const angle = sector.add(side).mul(Math.PI * 2 / Directions).toVar();
      const along = vec2(cos(angle), sin(angle)).toVar(), across = vec2(along.y.negate(), along.x).toVar();
      const turned = v => vec2(v.dot(along), v.dot(across));
      const place = turned(at).toVar();
      const [stepX, stepY] = [turned(dx).toVar(), turned(dy).toVar()];
      for (const half of [0, 0.5]) {
        const phase = fract(clock.add(half)).toVar(), round = floor(clock.add(half)).toVar();
        const weight = phase.mul(2).sub(1).abs().oneMinus().mul(side === 0 ? toNext.oneMinus() : toNext).toVar();
        const carried = place.sub(vec2(speed.mul(phase.sub(0.5)).mul(Period), 0)).toVar();
        const read = (size, drift) => texture(picture, carried.div(size).add(round.mul(drift))).grad(stepX.div(size), stepY.div(size)).xy.mul(2).sub(1).toVar();
        const swell = read(Swell, vec2(0.37, 0.71)), ripple = read(Ripple, vec2(0.59, 0.23));
        const slope = vec2(swell.x.mul(0.35).add(ripple.x.mul(0.45)), swell.y.mul(0.8).add(ripple.y.mul(0.9)));
        ripples.addAssign(along.mul(slope.x).add(across.mul(slope.y)).mul(weight));
        lights.addAssign(swell.y.mul(0.9).add(ripple.y.mul(0.75)).mul(weight));
        power.addAssign(weight.mul(weight));
      }
    }
    const even = power.max(0.01).sqrt().toVar();
    rough.assign(smoothstep(0.05, 0.22, steepness));
    ripples.divAssign(even);
    streaks.assign(lights.div(even).mul(Contrast).clamp(-1, 1));
    const white = smoothstep(0.1, 0.8, steepness).add(smoothstep(1.4, 0.1, shore).mul(0.12)).clamp(0, 1);
    const threshold = mix(0.92, 0.2, white).toVar();
    foam.assign(smoothstep(threshold, threshold.add(0.4), streaks).mul(0.8));
    ripples.mulAssign(mix(0.35, 0.6, rough).mul(mix(1, 0.4, smoothstep(0.1, 1.2, pixel))));
  });
  return { current, ripples, streaks, foam, rough };
}
function getStillWaves(picture, at, pixel, time) {
  const waves = (size, x, z) => texture(picture, at.add(vec2(x, z).mul(time)).div(size)).xy.mul(2).sub(1);
  return waves(17, 0.5, 0.3).add(waves(6.3, 0.35, -0.45)).mul(mix(0.5, 0.15, smoothstep(0.05, 0.6, pixel))).toVar();
}
const getSilt = (at, time) => groundNoise(at.div(29).add(time.mul(0.01))).mul(0.6).add(groundNoise(at.div(9).add(30)).mul(0.4)).toVar();
const getDeepColor = silt => mix(vec3(0.21, 0.262, 0.205), vec3(0.268, 0.302, 0.225), smoothstep(0.25, 0.75, silt));
function getOpenSea(picture, at, time, strength) {
  const slope = getStillWaves(picture, at, fwidth(at).length().toVar(), time).mul(strength);
  return { color: getDeepColor(getSilt(at, time)), roughness: float(0.12), normal: vec3(slope.x, 1.6, slope.y).normalize() };
}
function getWaterSurface(picture, at, flow, shore, time, strength) {
  const pixel = fwidth(at).length().toVar();
  const still = getStillWaves(picture, at, pixel, time);
  const running = getRunningWater(picture, at, flow, shore, pixel, time);
  Discard(shore.lessThan(0));
  const silt = getSilt(at, time);
  const depth = smoothstep(0, 9, shore.add(silt.sub(0.5).mul(3)));
  const color = mix(vec3(0.37, 0.36, 0.26), getDeepColor(silt), depth.sqrt()).mul(running.streaks.mul(running.current).mul(mix(0.12, 0.2, running.rough)).add(1));
  const slope = mix(still, running.ripples, running.current).mul(strength);
  const foam = running.foam.mul(running.current).toVar();
  return { color: mix(color, vec3(0.66, 0.7, 0.68), foam), roughness: mix(0.12, 0.7, foam), normal: vec3(slope.x, 1.6, slope.y).normalize() };
}
const SIZE = 128, picture = new THREE.DataTexture(waveNoise(SIZE), SIZE, SIZE, THREE.RGBAFormat); picture.wrapS = picture.wrapT = THREE.RepeatWrapping; picture.magFilter = THREE.LinearFilter; picture.minFilter = THREE.LinearMipmapLinearFilter; picture.generateMipmaps = true; picture.needsUpdate = true;
const N = 128, R = new THREE.WebGPURenderer({ forceWebGL: location.search === '?gl' }); await R.init();
const rt = new THREE.RenderTarget(N, N, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), scene = new THREE.Scene(); quad.frustumCulled = false; scene.add(quad);
const view = uniform(new THREE.Vector3()), time = uniform(0), place = () => view.xy.add(screenCoordinate.xy.floor().mul(view.z)).toVar();
// a river that turns all the way round, gets steeper, with land on one side; or one direction and slope everywhere
const bends = p => { const a = p.x.mul(.21).add(p.y.mul(.13)); return { flow: vec2(cos(a), sin(a)).mul(smoothstep(-6, 2, p.y.sub(1))), slope: smoothstep(0, 8, p.x).mul(.6), shore: p.y.mul(1.2).sub(.6) }; };
const flat = (x, z, slope = 0, shore = 100) => () => ({ flow: vec2(x, z), slope: float(slope), shore: float(shore) });
const was = (where, part) => p => { const w = where(p), s = getWaterSurface(picture, p, vec3(w.flow, w.slope).toVar(), w.shore.toVar(), time, float(1)); return part(s); };
const now = (where, part, look) => p => { const w = where(p); return part(water.surface({ picture, at: p, time, ...w }, look)); };
const color = s => vec4(s.color, s.roughness), normal = s => vec4(s.normal, 1);
const shaders = {}, make = (k, f) => { const m = shaders[k] = new THREE.NodeMaterial(); m.depthTest = m.depthWrite = false; m.blending = THREE.NoBlending; m.fragmentNode = Fn(() => f(place()))(); };
const red = uniform(new THREE.Vector3(1, 0, 0));
make('was', was(bends, color)); make('now', now(bends, color)); make('wasNormal', was(bends, normal)); make('nowNormal', now(bends, normal));
make('seaWas', p => color(getOpenSea(picture, p, time, float(1)))); make('sea', p => color(water.openSea({ picture, at: p, time })));
make('seaNormalWas', p => normal(getOpenSea(picture, p, time, float(1)))); make('seaNormal', p => normal(water.openSea({ picture, at: p, time })));
make('still', now(flat(0, 0), color)); make('east', now(flat(1, 0), color)); make('west', now(flat(-1, 0), color)); make('south', now(flat(0, 1), color)); make('steep', now(flat(1, 0, .6), color)); make('bank', now(flat(1, 0, 0, .3), color));
make('red', now(flat(0, 0), color, { deep: red, deepSilt: red, shore: red })); make('slow', now(flat(1, 0), color, { speed: 0 })); make('land', now(flat(1, 0, 0, -1), color)); make('noclip', p => color(water.surface({ picture, at: p, time, shore: -1, clip: false })));
const draw = async (k, v, t = 0) => { view.value.set(...v); time.value = t; quad.material = shaders[k]; R.setRenderTarget(rt); R.setClearColor(0x000000, 0); R.render(scene, cam); R.setRenderTarget(null); const d = await R.readRenderTargetPixelsAsync(rt, 0, 0, N, N); if (d.length === N * N * 4) return d; const row = d.length / N, o = new Float32Array(N * N * 4); for (let y = 0; y < N; y++) o.set(d.subarray(y * row, y * row + N * 4), y * N * 4); return o; };
const apart = (a, b) => { let worst = 0; for (let i = 0; i < a.length; i++) { const e = Math.abs(a[i] - b[i]); if (!(e <= worst)) worst = e; } return worst; };
const mean = (d, c) => { let s = 0; for (let i = c; i < d.length; i += 4) s += d[i]; return s / (N * N); };
// by how many pixels \`b\` is \`a\` moved along x: the shift that fits best
const moved = (a, b) => { let best = 0, least = Infinity; for (let s = -10; s <= 10; s++) { let e = 0; for (let y = 0; y < N; y++) for (let x = 10; x < N - 10; x++) e += Math.abs(b[(y * N + x) * 4 + 1] - a[(y * N + x - s) * 4 + 1]); if (e < least) { least = e; best = s; } } return best; };
const out = { webgpu: !!R.backend.isWebGPUBackend, same: [] }, O = 1 / 64, VIEWS = [[-4 + O, -1 + O, 1 / 16], [-30 + O, -3 + O, 1 / 2], [900 + O, 700 + O, 1 / 8]];
for (const [a, b] of [['was', 'now'], ['wasNormal', 'nowNormal'], ['seaWas', 'sea'], ['seaNormalWas', 'seaNormal']]) for (const v of VIEWS) for (const t of [0, 3.3, 517]) { const x = await draw(a, v, t), y = await draw(b, v, t); out.same.push({ name: b, v: v.join(), t, worst: apart(x, y), some: apart(x, new Float32Array(x.length)) }); }
const near = [O, O, 1 / 16], got = {}; for (const k of ['still', 'sea', 'east', 'south', 'steep', 'bank', 'red', 'slow', 'land', 'noclip']) got[k] = await draw(k, near, 1);
out.stillIsSea = apart(got.still.filter((_, i) => i % 4 < 3), got.sea.filter((_, i) => i % 4 < 3));
out.differs = { current: apart(got.still, got.east), direction: apart(got.east, got.south), slope: apart(got.east, got.steep), bank: apart(got.east, got.bank), speed: apart(got.east, got.slow) };
out.foam = { level: mean(got.east, 3), steep: mean(got.steep, 3) }; out.red = [mean(got.red, 0), mean(got.red, 1)]; out.land = mean(got.land, 3); out.noclip = mean(got.noclip, 3);
out.moved = { east: moved(await draw('east', near, 1), await draw('east', near, 1.4)), west: moved(await draw('west', near, 1), await draw('west', near, 1.4)) };
// a picture in the shape of this device, for SHOW: a river under a plain sun, left as tiecuo drew it, right with this part
const lit = s => s.color.mul(s.normal.dot(vec3(.5, .7, -.5).normalize()).max(0).mul(.9).add(.45)).add(s.normal.dot(vec3(.3, .85, -.42).normalize()).max(0).pow(200).mul(s.roughness.oneMinus()).mul(.6));
const tall = innerHeight / innerWidth, m = new THREE.NodeMaterial(); m.fragmentNode = Fn(() => { const uv = TSL.uv().toVar(), x = fract(uv.x.mul(2)).mul(20), p = vec2(x, uv.y.mul(float(tall * 40))).toVar(), mid = sin(p.y.mul(.22)).mul(4).add(10);
  const flow = vec2(cos(p.y.mul(.22)).mul(.88), 1).normalize(), shore = float(7).sub(p.x.sub(mid).abs()), slope = smoothstep(8, 30, p.y).mul(.5), right = uv.x.greaterThan(.5), land = vec3(.16, .22, .1);
  const a = getWaterSurface(picture, p, vec3(flow, slope).toVar(), shore.max(0).toVar(), time, float(1)), b = water.surface({ picture, at: p, time, flow, slope, shore: shore.max(0) });
  const c = TSL.select(right, lit(b), lit(a)); return vec4(TSL.select(shore.lessThan(0), land, c), 1); })(); quad.material = m; time.value = 2;
const W = innerWidth * devicePixelRatio, H = innerHeight * devicePixelRatio, big = new THREE.RenderTarget(W, H, { depthBuffer: false }); R.setRenderTarget(big); R.render(scene, cam); R.setRenderTarget(null); const d = await R.readRenderTargetPixelsAsync(big, 0, 0, W, H), wide = d.length === W * H * 4 ? W * 4 : Math.ceil(W * 4 / 256) * 256;
const c = document.body.appendChild(Object.assign(document.createElement('canvas'), { width: W, height: H })), g2 = c.getContext('2d'), img = g2.createImageData(W, H); c.style.width = innerWidth + 'px'; for (let y = 0; y < H; y++) { const from = (out.webgpu ? y : H - 1 - y) * wide; img.data.set(d.subarray(from, from + W * 4), y * W * 4); } g2.putImageData(img, 0, 0);
window.out = out;
} catch (e) { window.out = { error: e.stack || String(e) }; }
</script>`;
const srv = http.createServer(async (q, s) => { const u = q.url.split('?')[0]; if (u === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page); try { const f = await readFile(u.startsWith('/three/') ? path.join(dir, u.slice(7)) : new URL('.' + u, root)); s.writeHead(200, { 'content-type': 'text/javascript' }).end(f); } catch { s.writeHead(404).end(); } }).listen(0); await new Promise(r => srv.on('listening', r));
const br = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
// desktop on both, then a phone held upright and sideways
const phone = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, RUNS = [['desktop', '', { viewport: { width: 1000, height: 640 } }], ['desktop-gl', '?gl', { viewport: { width: 1000, height: 640 } }], ['upright', '?gl', { viewport: { width: 390, height: 844 }, ...phone }], ['sideways', '?gl', { viewport: { width: 844, height: 390 }, ...phone }]];
try { for (const [name, how, shape] of RUNS) {
  const p = await br.newPage(shape), bad = []; p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404|powerPreference|GPU stall|Instance dropped in popErrorScope/.test(m.text())) bad.push(m.text().slice(0, 600)); }); p.on('pageerror', e => bad.push(e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/${how}`); await p.waitForFunction('window.out', null, { timeout: 180000 }); const o = await p.evaluate('window.out'); if (process.env.SHOW) { console.table(o.same); console.log(o); await p.screenshot({ path: path.join(process.env.SHOW, `flowwater-${name}.png`) }); } await p.close();
  assert.ok(!o.error && !bad.length, (o.error || '') + bad.join('\n')); if (how) assert.equal(o.webgpu, false); else if (!o.webgpu) console.log('flowwater: no WebGPU here, WebGL 2 instead');
  for (const c of o.same) { assert.ok(c.worst < .001, 'nothing set: as before: ' + JSON.stringify(c)); assert.ok(c.some > .05, 'something to compare: ' + JSON.stringify(c)); }
  assert.ok(o.stillIsSea < .002, 'still water far from banks is the open sea: ' + o.stillIsSea); for (const [k, v] of Object.entries(o.differs)) assert.ok(v > .01, k + ' changes the water: ' + v);
  assert.ok(o.foam.steep > o.foam.level, 'white where it is steep'); assert.ok(o.red[0] > .5 && o.red[1] < .001, 'colours from the game, live'); assert.equal(o.land, 0, 'land is discarded'); assert.ok(o.noclip > 0, 'clip: false');
  assert.ok(o.moved.east > 0 && o.moved.west < 0, 'carried downstream: ' + JSON.stringify(o.moved)); console.log('flowwater', name, o.webgpu ? 'WebGPU' : 'WebGL 2', 'ok');
} } finally { await br.close(); srv.close(); }
