// Real Chromium, pictures made here: surfaceNodes reads colour, normal map and ORM with a UV of its own, on WebGPU and on WebGL 2, on models turned, scaled and mirrored.
// Needs playwright and three.js r180 or newer, found as in grass.mjs. Skipped without it. SHOW=<folder> also writes a before and after picture.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { existsSync } from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import path from 'node:path';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright'), root = new URL('../', import.meta.url); let dir = process.env.THREE_NEW; if (!dir) try { dir = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three-new/webgpu'))); } catch { /* not installed */ }
if (!dir || !existsSync(path.join(dir, 'build/three.webgpu.js'))) { console.log('surface: skipped, no three.js r180 or newer (THREE_NEW)'); process.exit(0); }
const page = `<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0;background:#111;color:#eee;font:12px sans-serif}canvas{display:block}</style><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script><script type="module">
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl'; import { createSurfaces, surfaceNodes } from '/src/world/surface/surface.js';
try {
const { attribute, vec2, vec3, vec4, float, uniform, cameraViewMatrix, positionLocal, normalLocal, select } = TSL, N = 128, { surface } = surfaceNodes(TSL, THREE);
const paint = (w, at) => { const data = new Uint8Array(w * w * 4); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) data.set(at(x / w, y / w), (y * w + x) * 4); return { data, width: w, height: w }; };
const flat = c => paint(4, () => c);
// colour: a checker of sRGB 188 (linear .5) and white. normal: leaning toward +u, or toward the top of the picture. ORM: three different numbers
const PICTURES = { checker: paint(64, (u, v) => (Math.floor(u * 4) + Math.floor(v * 4)) % 2 ? [255, 255, 255, 255] : [188, 188, 188, 255]), right: flat([204, 128, 230, 255]), up: flat([128, 204, 230, 255]), orm: flat([64, 128, 192, 255]), red: flat([255, 0, 0, 255]), green: flat([0, 255, 0, 255]) };
const kit = createSurfaces(THREE, { surfaces: Object.fromEntries(['right', 'up', 'red', 'green'].map(n => [n, { version: 1, maps: { base: n === 'right' || n === 'up' ? 'checker' : n, normal: n === 'up' ? 'up' : 'right', orm: 'orm' } }])), load: async s => PICTURES[s] });
const right = await kit.get('right'), up = await kit.get('up'), red = await kit.get('red'), green = await kit.get('green');
const R = new THREE.WebGPURenderer({ forceWebGL: location.search === '?gl' }); await R.init();
const rt = new THREE.RenderTarget(N, N, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), cam = new THREE.OrthographicCamera(-1.5, 1.5, 1.5, -1.5, .1, 10); cam.position.z = 4;
const read = async (scene, camera = cam) => { R.setRenderTarget(rt); R.render(scene, camera); R.setRenderTarget(null); const d = await R.readRenderTargetPixelsAsync(rt, 0, 0, N, N); if (d.length === N * N * 4) return d; const row = d.length / N, o = new Float32Array(N * N * 4); for (let y = 0; y < N; y++) o.set(d.subarray(y * row, y * row + N * 4), y * N * 4); return o; };
// rows come bottom-up from WebGL and top-down from WebGPU
const px = (d, x, y) => { const i = x, j = R.backend.isWebGPUBackend ? y : N - 1 - y; return [...d.slice((j * N + i) * 4, (j * N + i) * 4 + 3)]; };
// a square of 2 x 2; spatialUv has v = 0 at its top as glTF does, the ordinary uv stays at one texel of a palette
const square = (mirror, upward) => { const g = new THREE.PlaneGeometry(2, 2), uv = g.attributes.uv.array, own = new Float32Array(uv.length); for (let i = 0; i < uv.length; i += 2) { own[i] = mirror ? 1 - uv[i] : uv[i]; own[i + 1] = upward ? uv[i + 1] : 1 - uv[i + 1]; uv[i] = uv[i + 1] = .5; } g.setAttribute('spatialUv', new THREE.BufferAttribute(own, 2)); return g; };
const out = { webgpu: !!R.backend.isWebGPUBackend, cases: [] };
const show = node => { const m = new THREE.NodeMaterial(); m.fragmentNode = vec4(node, 1); return m; };
// turned in the vertex shader, as a game that places many instances does
const turned = (m, q) => { const e = new THREE.Matrix4().makeRotationFromQuaternion(q), rot = uniform(new THREE.Matrix3().setFromMatrix4(e)); m.positionNode = rot.mul(positionLocal); return TSL.varying(rot.mul(TSL.attribute('normal', 'vec3'))); };
const q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const TURNS = { none: q(0, 0, 0), quarter: q(0, 0, Math.PI / 2), tilted: q(.3, .6, 2.4) };
for (const [turn, rot] of Object.entries(TURNS)) for (const [name, got, scale, mirror, upward, lean] of [['right', right, 1, false, false, [.6, 0]], ['right-x3', right, 3, false, false, [.6, 0]], ['up', up, 1, false, false, [0, .6]], ['up-x3', up, [3, 2], false, false, [0, .6]], ['mirrored', right, 1, true, false, [-.6, 0]], ['upward', up, 1, false, true, [0, .6]]]) {
  const mesh = new THREE.Mesh(square(mirror, upward)), scene = new THREE.Scene(); scene.add(mesh); mesh.frustumCulled = false;
  const of = () => { const m = new THREE.NodeMaterial(), n = turned(m, rot), s = surface({ uv: attribute('spatialUv', 'vec2'), uvScale: scale, maps: got.maps, normal: cameraViewMatrix.mul(vec4(n, 0)).xyz.normalize(), normalScale: upward ? [1, -1] : [1, 1] }); return [m, s]; };
  const take = async pick => { const [m, s] = of(); m.fragmentNode = vec4(pick(s), 1); mesh.material = m; const d = await read(scene); m.dispose(); return px(d, 64 + 3, 64 + 5); };
  const want = new THREE.Vector3(lean[0], lean[1], .8).applyQuaternion(rot).normalize().toArray();
  out.cases.push({ name, turn, want, normal: await take(s => s.normal), rest: await take(s => vec3(s.ao, s.roughness, s.metalness)) });
}
// colour: sRGB made linear by the card, the checker, the UV scale, the tint; the palette UV is left alone
{ const mesh = new THREE.Mesh(square()), scene = new THREE.Scene(); scene.add(mesh);
  const colour = async (scale, offset) => { mesh.material = show(surface({ uv: attribute('spatialUv', 'vec2'), uvScale: scale, uvOffset: offset, maps: right.maps, tint: vec3(1, .5, 1) }).color); const d = await read(scene); let flips = 0, last = null; const values = new Set(); for (let x = 25; x < 104; x++) { const c = px(d, x, 40)[0]; values.add(c.toFixed(2)); if (last !== null && Math.abs(c - last) > .2) flips++; last = c; } return { flips, values: [...values], green: Math.max(px(d, 40, 40)[1], px(d, 56, 40)[1]) }; };
  out.colour = [await colour(1), await colour(2), await colour(1, [.125, 0])];
  mesh.material = show(attribute('uv', 'vec2').xyy); out.palette = px(await read(scene), 40, 40);
  // a mask: left half without, right half with
  const half = () => surface({ uv: attribute('spatialUv', 'vec2'), maps: up.maps, mask: attribute('spatialUv', 'vec2').x.sub(.5).mul(1000).clamp(0, 1), color: vec3(.1, .2, .3), roughness: .7, metalness: .05, ao: .9 });
  out.mask = {}; for (const [k, pick] of [['color', s => s.color], ['normal', s => s.normal], ['rest', s => vec3(s.ao, s.roughness, s.metalness)]]) { mesh.material = show(pick(half())); const d = await read(scene); out.mask[k] = [px(d, 40, 40), px(d, 90, 40)]; }
  // nothing named: nothing sampled, what was handed in comes back
  const n = surface({ color: vec3(.1, .2, .3), roughness: .7, metalness: .05 }); mesh.material = show(n.color.add(vec3(n.roughness, n.metalness, n.ao).mul(10))); out.bare = px(await read(scene), 40, 40);
  // lit, on a standard material, back side of a double sided one
  mesh.rotation.y = Math.PI; const m = new THREE.NodeMaterial(); m.side = THREE.DoubleSide; m.fragmentNode = vec4(surface({ uv: attribute('spatialUv', 'vec2'), maps: right.maps }).normal, 1); mesh.material = m; out.back = px(await read(scene), 64, 64); }
// every mesh brings its own pictures: one material, one shader; with a mask and without
for (const masked of [false, true]) {
  const scene = new THREE.Scene(), m = new THREE.NodeMaterial(), s = surface({ uv: attribute('spatialUv', 'vec2'), maps: { base: 'surfaceBase', normal: 'surfaceNormal', orm: 'surfaceOrm' }, mask: masked ? float(1) : undefined });
  m.fragmentNode = vec4(s.color.add(s.normal.mul(1e-6)).add(s.ao.mul(1e-6)), 1);
  const meshes = [red, green].map((got, i) => { const mesh = new THREE.Mesh(square(), m); mesh.position.x = i ? .75 : -.75; mesh.scale.setScalar(.7); Object.assign(mesh.userData, { surfaceBase: got.maps.base, surfaceNormal: got.maps.normal, surfaceOrm: got.maps.orm }); scene.add(mesh); return mesh; });
  const first = await read(scene), one = [px(first, 32, 64), px(first, 96, 64)];
  meshes[0].userData.surfaceBase = green.maps.base; meshes[1].userData.surfaceBase = red.maps.base; const then = await read(scene);
  out['own' + (masked ? 'Masked' : '')] = [...one, px(then, 32, 64), px(then, 96, 64)]; out.names = s.names;
}
// before and after, with light on it: many instances, as they were and with the surface. Counts of draws, triangles, shaders and textures
{ const W = 480, H = 270, bumps = (u, v) => { const x = (u * 8 % 1) - .5, y = (v * 8 % 1) - .5, r = Math.hypot(x, y), k = r < .34 ? 1 : 0, nx = k * x / .42, ny = k * -y / .42, nz = Math.sqrt(1 - nx * nx - ny * ny); return [(nx * .5 + .5) * 255, (ny * .5 + .5) * 255, (nz * .5 + .5) * 255, 255]; };
  const P = { base: paint(128, (u, v) => (Math.floor(u * 8) + Math.floor(v * 8)) % 2 ? [190, 190, 196, 255] : [150, 140, 130, 255]), normal: paint(128, bumps), orm: paint(128, (u, v) => [255, u % .25 < .125 ? 50 : 210, v % .5 < .25 ? 200 : 0, 255]) };
  const own = createSurfaces(THREE, { surfaces: { steel: { version: 1, maps: { base: 'base', normal: 'normal', orm: 'orm' } } }, load: async s => P[s] }), steel = await own.get('steel');
  const stage = (withIt, scale = 1) => { const scene = new THREE.Scene(); scene.background = new THREE.Color(.05, .06, .08); const sun = new THREE.DirectionalLight(0xfff2e0, 2.6); sun.position.set(-2, 3, 4); scene.add(sun, new THREE.HemisphereLight(0xbcd4ff, 0x40382c, 1.1));
    const m = new THREE.MeshStandardNodeMaterial({ roughness: .8, metalness: 0 });
    if (withIt) { const s = surface({ uv: TSL.uv(), uvScale: [2 * scale, scale], maps: steel.maps, tint: vec3(1, 1, 1), color: vec3(.45, .47, .5), roughness: .8, roughnessFactor: 1, normal: TSL.normalViewGeometry }); m.colorNode = s.color; m.normalNode = s.normal; m.roughnessNode = s.roughness; m.metalnessNode = s.metalness.mul(.6); m.aoNode = s.ao; } else m.colorNode = vec3(.45, .47, .5);
    const tank = new THREE.InstancedMesh(new THREE.CylinderGeometry(.5, .5, 1.1, 40), m, 24), beam = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, .35, .35), m, 24), at = new THREE.Object3D();
    for (let i = 0; i < 24; i++) { at.position.set((i % 8 - 3.5) * 1.5, (Math.floor(i / 8) - 1) * 1.7 + .35, 0); at.rotation.set(.25, i * .4, (i % 3) * .3); at.updateMatrix(); tank.setMatrixAt(i, at.matrix); at.position.y -= .85; at.rotation.set(.2, .3, i % 2 ? .7 : 0); at.updateMatrix(); beam.setMatrixAt(i, at.matrix); }
    scene.add(tank, beam); return scene; };
  const view = new THREE.PerspectiveCamera(32, W / H, .1, 60); view.position.set(0, .4, 12.5);
  const big = new THREE.RenderTarget(W, H, { samples: 4 }), shots = {}; out.cost = {};
  for (const [k, withIt, scale] of [['before', false], ['after', true], ['after x2', true, 2]]) { const scene = stage(withIt, scale); R.setRenderTarget(big); R.render(scene, view); await R.backend.device?.queue.onSubmittedWorkDone(); R.info.autoReset = false; R.info.reset(); R.render(scene, view); const r = R.info.render; out.cost[k] = { drawCalls: r.drawCalls, triangles: r.triangles, textures: R.info.memory.textures, programs: R._pipelines.programs.fragment.size }; R.info.autoReset = true; R.setRenderTarget(null);
    const d = await R.readRenderTargetPixelsAsync(big, 0, 0, W, H), wide = d.length === W * H * 4 ? W * 4 : Math.ceil(W * 4 / 256) * 256, img = new ImageData(W, H); for (let y = 0; y < H; y++) { const from = (out.webgpu ? y : H - 1 - y) * wide; img.data.set(d.subarray(from, from + W * 4), y * W * 4); }
    for (let i = 0; i < img.data.length; i += 4) { for (let c = 0; c < 3; c++) img.data[i + c] = 255 * Math.pow(img.data[i + c] / 255, 1 / 2.2); img.data[i + 3] = 255; } shots[k] = img; }
  out.cost.surface = own.stats(); let differ = 0; for (let i = 0; i < shots.before.data.length; i += 4) if (Math.abs(shots.before.data[i] - shots.after.data[i]) > 12) differ++; out.differ = differ / (W * H);
  for (const k of ['before', 'after', 'after x2']) { const label = document.body.appendChild(document.createElement('div')); label.textContent = k + ' (' + (out.webgpu ? 'WebGPU' : 'WebGL 2') + ', software renderer)'; const c = document.body.appendChild(document.createElement('canvas')); c.width = W; c.height = H; c.style.width = Math.min(innerWidth, W) + 'px'; c.getContext('2d').putImageData(shots[k], 0, 0); } }
window.out = out;
} catch (e) { window.out = { error: e.stack || String(e) }; }
</script>`;
const srv = http.createServer(async (q, s) => { const u = q.url.split('?')[0]; if (u === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page); try { const f = await readFile(u.startsWith('/three/') ? path.join(dir, u.slice(7)) : new URL('.' + u, root)); s.writeHead(200, { 'content-type': 'text/javascript' }).end(f); } catch { s.writeHead(404).end(); } }).listen(0); await new Promise(r => srv.on('listening', r));
const br = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
// desktop on both, then a phone held upright and sideways
const phone = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, RUNS = [['desktop', '', { viewport: { width: 1000, height: 640 } }], ['desktop-gl', '?gl', { viewport: { width: 1000, height: 640 } }], ['upright', '?gl', { viewport: { width: 390, height: 844 }, ...phone }], ['sideways', '', { viewport: { width: 844, height: 390 }, ...phone }]];
const near = (a, b, e = .02) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < e);
try { for (const [name, how, shape] of RUNS) {
  const p = await br.newPage(shape), bad = []; p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404|powerPreference|GPU stall|Instance dropped in popErrorScope/.test(m.text())) bad.push(m.text().slice(0, 900)); }); p.on('pageerror', e => bad.push(e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/${how}`); await p.waitForFunction('window.out', null, { timeout: 240000 }); const o = await p.evaluate('window.out');
  if (process.env.SHOW) { console.log(name, JSON.stringify({ webgpu: o.webgpu, cost: o.cost, differ: o.differ })); await p.screenshot({ path: path.join(process.env.SHOW, `surface-${name}.png`), fullPage: true }); } await p.close();
  assert.ok(!o.error && !bad.length, (o.error || '') + bad.join('\n')); if (how) assert.equal(o.webgpu, false); else if (!o.webgpu) console.log('surface: no WebGPU here, WebGL 2 instead');
  for (const c of o.cases) { assert.ok(near(c.normal, c.want), 'normal map: ' + JSON.stringify(c)); assert.ok(near(c.rest, [64 / 255, 128 / 255, 192 / 255], .005), 'ORM as it is, not decoded: ' + JSON.stringify(c)); }
  const [one, two, moved] = o.colour; assert.ok(one.values.includes('0.50') || one.values.includes('0.51'), 'sRGB 188 is half: ' + one.values); assert.ok(one.values.includes('1.00')); assert.ok(two.flips > one.flips && one.flips >= 2, 'uvScale: ' + JSON.stringify(o.colour)); assert.ok(moved.values.length); assert.ok(one.green < .51, 'tint');
  assert.ok(near(o.palette, [.5, .5, .5]), 'the palette UV is untouched');
  assert.ok(near(o.mask.color[0], [.1, .2, .3], .005) && near(o.mask.normal[0], [0, 0, 1]) && near(o.mask.rest[0], [.9, .7, .05], .005), 'mask off: as without ' + JSON.stringify(o.mask));
  assert.ok(o.mask.color[1][0] > .4 && near(o.mask.normal[1], [0, .6, .8]) && near(o.mask.rest[1], [.9 * 64 / 255, 128 / 255, 192 / 255], .005), 'mask on: pictures ' + JSON.stringify(o.mask));
  assert.ok(near(o.bare, [7.1, .7, 10.3], .01), 'nothing named: ' + o.bare); assert.ok(near(o.back, [-.6, 0, .8]), 'back side: ' + o.back);
  for (const k of ['own', 'ownMasked']) { const [a, b, c, d] = o[k]; assert.ok(a[0] > .9 && a[1] < .1 && b[1] > .9 && c[1] > .9 && d[0] > .9, k + ': each mesh its own pictures ' + JSON.stringify(o[k])); }
  assert.deepEqual(o.names, ['surfaceBase', 'surfaceNormal', 'surfaceOrm']);
  assert.equal(o.cost.after.drawCalls, o.cost.before.drawCalls, 'no extra draw'); assert.equal(o.cost.after.triangles, o.cost.before.triangles); assert.equal(o.cost.surface.textures, 3); assert.ok(o.differ > .03, 'seen: ' + o.differ);
  console.log('surface', name, o.webgpu ? 'WebGPU' : 'WebGL 2', 'ok');
} } finally { await br.close(); srv.close(); }
