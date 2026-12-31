// Real Chromium, WebGPU and WebGL 2, plain and reversed depth, with and without antialiasing: what clearWaterNodes does with `depth` and `behind`. Without them the
// picture is that of 0.35.0 to the last bit; a pillar gets foam and a level bed or a beach none; a red house on the bank is mirrored, broken up by the ripples, and
// what is not on the screen leaves the sky. Needs playwright and three.js r180 or newer, found as in grass.mjs. Skipped without it. SHOW=<folder> also writes pictures of the demo.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { existsSync } from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import path from 'node:path';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright'), root = new URL('../', import.meta.url); let dir = process.env.THREE_NEW; if (!dir) try { dir = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three-new/webgpu'))); } catch { /* not installed */ }
if (!dir || !existsSync(path.join(dir, 'build/three.webgpu.js'))) { console.log('clearwater-scene: skipped, no three.js r180 or newer (THREE_NEW)'); process.exit(0); }
const page = `<!doctype html><meta name="viewport" content="width=device-width"><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script><script type="module">
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl'; import { clearWaterNodes, rippleNoise } from '/src/water.js'; import { clearWaterNodes as oldNodes } from '/test/clearwater-0.35.js';
try {
const { Fn, vec2, vec3, vec4, float, uniform, positionWorld, cameraPosition } = TSL, q = new URLSearchParams(location.search), samples = q.has('aa') ? 4 : 0, H = 128, W = Math.round(H * Math.min(2, Math.max(.5, innerWidth / innerHeight)));
const R = new THREE.WebGPURenderer({ forceWebGL: q.has('gl'), antialias: false, ...(q.has('reversed') ? { reversedDepthBuffer: true } : {}) }); await R.init();
let copies = 0; const copy = R.copyFramebufferToTexture; R.copyFramebufferToTexture = function (...a) { copies++; return copy.apply(this, a); };
const picture = new THREE.DataTexture(rippleNoise(256), 256, 256, THREE.RGBAFormat); picture.wrapS = picture.wrapT = THREE.RepeatWrapping; picture.magFilter = THREE.LinearFilter; picture.minFilter = THREE.LinearMipmapLinearFilter; picture.generateMipmaps = true; picture.needsUpdate = true;
const rt = new THREE.RenderTarget(W, H, { type: THREE.FloatType, samples }); if (samples) rt.texture.type = THREE.HalfFloatType;
const camera = new THREE.PerspectiveCamera(60, W / H, .1, 1000); camera.position.set(0, 2.5, 0); camera.lookAt(0, 0, -11); camera.updateMatrixWorld();
const scene = new THREE.Scene(), box = (w, h, d, x, y, z, c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicNodeMaterial({ color: c })); m.position.set(x, y, z); scene.add(m); return m; };
// a level bed a hand below the surface, and on the left a beach, one in ten, that comes out of the water
const bed = box(300, .1, 300, 0, -.17, -100, '#222'), beach = box(60, .1, 300, 0, 0, 0, '#222'); beach.rotation.z = -.1; beach.position.set(-32, 2.75, -100);
const pillar = box(.8, 6, .8, .6, 0, -7, '#222'), house = box(3, 5, 1, 1.2, 2.5, -16, '#f00'), above = box(9, 30, 1, 0, 24, -11, '#f00'), back = box(9, 30, 1, 0, 0, 4, '#f00');
const time = uniform(1), now = clearWaterNodes(TSL), old = oldNodes(TSL), seen = now.drawnBefore(THREE, R), level = uniform(1), base = { picture, time, strength: level, sky: { horizon: vec3(.2, .5, .6), zenith: vec3(.1, .3, .8) }, flow: vec2(.4, 0) };
const plane = new THREE.PlaneGeometry(300, 150).rotateX(-Math.PI / 2).translate(0, 0, -76), river = new THREE.Mesh(plane); scene.add(river);
const kinds = {}, make = (k, from, input, look, part = s => vec4(s.light, s.foam)) => { const m = kinds[k] = new THREE.NodeMaterial(); m.transparent = true; m.blending = THREE.NoBlending; m.fragmentNode = Fn(() => part(from.surface({ ...base, at: positionWorld.xz, toEye: cameraPosition.sub(positionWorld), ...input }, look)))(); };
const rest = s => vec4(s.color.add(s.normal), s.roughness);
make('old', old, {}); make('off', now, {}); make('oldRest', old, { shore: 3, slope: .3 }, { strands: 0 }, rest); make('offRest', now, { shore: 3, slope: .3 }, { strands: 0 }, rest);
make('zero', now, seen, { contact: 0, steps: 0 }); make('foam', now, { depth: seen.depth }); make('front', now, { depth: seen.depth }, { contactReads: 0 }); make('both', now, seen); make('mirror', now, seen, { contact: 0 }); make('few', now, seen, { contact: 0, steps: 6 }); make('asked', now, seen, { contact: 0, steps: uniform(16, 'int') });
const draw = async k => { river.material = kinds[k]; copies = 0; R.setRenderTarget(rt); R.setClearColor(0x000000, 0); R.render(scene, camera); R.setRenderTarget(null); const n = copies, raw = await R.readRenderTargetPixelsAsync(rt, 0, 0, W, H), f = samples ? THREE.DataUtils.fromHalfFloat : v => v, row = raw.length === W * H * 4 ? W * 4 : Math.ceil(W * 4 * raw.BYTES_PER_ELEMENT / 256) * 256 / raw.BYTES_PER_ELEMENT, d = new Float32Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W * 4; x++) d[(R.backend.isWebGPUBackend ? y : H - 1 - y) * W * 4 + x] = f(raw[y * row + x]); d.copies = n; return d; };
const apart = (a, b) => { let w = 0; for (let i = 0; i < a.length; i++) { const e = Math.abs(a[i] - b[i]); if (!(e <= w)) w = e; } return w; };
// the most, and the mean, of one channel over a piece of the water: metres x0..x1, z0..z1
const over = (d, c, [x0, x1, z0, z1]) => { let most = -Infinity, sum = 0, n = 0; const v = new THREE.Vector3(); for (let i = 0; i <= 24; i++) for (let j = 0; j <= 24; j++) { v.set(x0 + (x1 - x0) * i / 24, 0, z0 + (z1 - z0) * j / 24).project(camera); const x = Math.floor((v.x * .5 + .5) * W), y = Math.floor((.5 - v.y * .5) * H); if (x < 0 || y < 0 || x >= W || y >= H) continue; const e = d[(y * W + x) * 4 + c]; most = Math.max(most, e); sum += e; n++; } return { most, mean: sum / n, n }; };
const minus = (a, b) => a.map((v, i) => v - b[i]), only = (...m) => { for (const o of [bed, beach, pillar, house, above, back]) o.visible = m.includes(o); };
const out = { webgpu: !!R.backend.isWebGPUBackend, reversed: !!R.reversedDepthBuffer };
only(bed, beach, pillar, house); const off = await draw('off'), both = await draw('both');
out.same = [apart(await draw('old'), off), apart(await draw('oldRest'), await draw('offRest')), apart(await draw('zero'), off)]; out.differs = apart(off, both); out.copies = [off.copies, (await draw('zero')).copies, (await draw('foam')).copies, (await draw('both')).copies]; out.finite = [off, both].every(d => d.every(Number.isFinite));
// foam: round the pillar at three moments, on the open level bed, on the beach
only(bed, beach, pillar); out.foam = { front: 0, side: 0, frontOnly: 0, bed: 0, beach: 0 };
for (const t of [1, 2.3, 4]) { time.value = t; const plain = await draw('off'), d = minus(await draw('foam'), plain), f = minus(await draw('front'), plain), most = (k, v) => { out.foam[k] = Math.max(out.foam[k], v); };
  most('front', over(d, 3, [.2, 1, -6.55, -6.3]).most); most('side', over(d, 3, [1.02, 1.3, -7, -6.7]).most); most('frontOnly', over(f, 3, [1.05, 1.3, -7, -6.8]).most); most('bed', over(d.map(Math.abs), 3, [2, 6, -14, -8]).most); most('beach', over(d.map(Math.abs), 3, [-6, -3, -14, -8]).most); }
time.value = 1;
// the house, 3 metres wide on the axis x = 1.2, stands at z = -15.5: mirrored before it, not beside it
only(bed, house); const sky = await draw('off'), m = minus(await draw('mirror'), sky), few = minus(await draw('few'), sky), asked = minus(await draw('asked'), sky);
out.red = { before: over(m, 0, [.6, 1.6, -14, -9]).mean, few: over(few, 0, [.6, 1.6, -14, -9]).mean, asked: apart(m, asked), beside: over(m.map(Math.abs), 0, [-6, -4, -14, -9]).most };
const later = async s => { level.value = s; time.value = 1; const a = await draw('mirror'); time.value = 1.5; const b = await draw('mirror'); time.value = 1; level.value = 1; return over(minus(a, b).map(Math.abs), 0, [.2, 2.2, -14, -8]).mean; }; out.ripples = [await later(0), await later(1)];
level.value = 0; const calm = minus(await draw('mirror'), await draw('off')); out.calm = over(calm, 0, [.6, 1.6, -14, -9]).mean; level.value = 1;
only(bed, above); out.above = apart(await draw('mirror'), await draw('off')); only(bed, back); out.back = apart(await draw('mirror'), await draw('off')); only(); out.nothing = apart(await draw('both'), await draw('off'));
window.out = out;
} catch (e) { window.out = { error: e.stack || String(e) }; }
</script>`;
const srv = http.createServer(async (q, s) => { const u = q.url.split('?')[0]; if (u === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page); try { const f = await readFile(u.startsWith('/three/') ? path.join(dir, u.slice(7)) : new URL('.' + u, root)); s.writeHead(200, { 'content-type': u.endsWith('.html') ? 'text/html' : 'text/javascript' }).end(u.endsWith('.html') ? String(f).replaceAll('https://cdn.jsdelivr.net/npm/three@0.188.0/', '/three/') : f); } catch { s.writeHead(404).end(); } }).listen(0); await new Promise(r => srv.on('listening', r));
const br = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const phone = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, wide = { viewport: { width: 1000, height: 640 } }, tall = { viewport: { width: 390, height: 844 }, ...phone }, flat = { viewport: { width: 844, height: 390 }, ...phone };
const old180 = !/reversedDepthBuffer/.test(await readFile(path.join(dir, 'build/three.webgpu.js'), 'utf8')), RUNS = [['desktop', '?', wide], ['desktop aa reversed', '?aa&reversed', wide], ['desktop-gl', '?gl', wide], ['desktop-gl aa reversed', '?gl&aa&reversed', wide], ['upright', '?gl&aa', tall], ['upright webgpu', '?aa', tall], ['sideways', '?gl&aa', flat], ['sideways webgpu', '?aa', flat]];
const open = async (shape, url, ready) => { const p = await br.newPage(shape), bad = []; p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404|powerPreference|GPU stall|Instance dropped in popErrorScope/.test(m.text())) bad.push(m.text().slice(0, 600)); }); p.on('pageerror', e => bad.push(e.message)); await p.goto(`http://127.0.0.1:${srv.address().port}/${url}`); await p.waitForFunction(ready, null, { timeout: 180000 }); return { p, bad }; };
try { for (const [name, how, shape] of RUNS) {
  if (old180 && (how.includes('reversed') || how === '?gl')) continue;   // r180 has no reversed depth, and on WebGL 2 it cannot copy the depth of a target of one's own without antialiasing
  const { p, bad } = await open(shape, how, 'window.out'), o = await p.evaluate('window.out'); await p.close(); if (process.env.SHOW) console.log(name, JSON.stringify(o));
  assert.ok(!o.error && !bad.length, name + ': ' + (o.error || '') + bad.join('\n')); if (how.includes('gl')) assert.equal(o.webgpu, false); else if (!o.webgpu) console.log('clearwater-scene: no WebGPU here, WebGL 2 instead');
  assert.deepEqual(o.same, [0, 0, 0], 'without the new inputs, or with both switched off, the picture of 0.35.0'); assert.ok(o.differs > .1 && o.finite);
  assert.deepEqual(o.copies, [0, 0, 1, 2], 'one copy for foam, two with the mirror, none when off');
  assert.ok(o.foam.front > .3 && o.foam.side > .3, 'foam before and beside a pillar: ' + JSON.stringify(o.foam)); assert.ok(o.foam.frontOnly < .05, 'contactReads 0 leaves the sides out: ' + JSON.stringify(o.foam)); assert.ok(o.foam.bed < .02 && o.foam.beach < .02, 'no line on a level bed or a beach: ' + JSON.stringify(o.foam));
  assert.ok(o.red.before > .05 && o.red.few > .03 && o.red.beside < .01, 'the red house in the water before it: ' + JSON.stringify(o.red)); assert.ok(o.red.asked < 1e-3, 'steps may be a uniform: ' + o.red.asked);
  assert.ok(o.ripples[0] < .002 && o.ripples[1] > .01, 'broken up by the ripples: ' + o.ripples); assert.ok(o.calm > .05, 'a still mirror: ' + o.calm);
  assert.ok(o.above < .01 && o.back < .01 && o.nothing < .01, 'what is not on the screen leaves the sky: ' + [o.above, o.back, o.nothing]);
  console.log('clearwater-scene', name, o.webgpu ? 'WebGPU' : 'WebGL 2', o.reversed ? 'reversed depth' : '', 'ok');
}
  // the demo opens on all three shapes without a complaint; its buttons switch
  for (const [name, shape] of [['desktop', wide], ['portrait', tall], ['landscape', flat]]) {
    const { p, bad } = await open(shape, 'demo/clearwater.html?gl=1&still=3', 'document.title === "ready"'); if (process.env.SHOW) { await p.addStyleTag({ content: '#bar{display:none!important}' }); await p.screenshot({ path: path.join(process.env.SHOW, `clearwater-${name}.png`) }); await p.addStyleTag({ content: '#bar{display:flex!important}' }); }
    for (const k of ['foam', 'mirror']) { const b = p.locator(`button[data-k=${k}]`); await (shape.hasTouch ? b.tap() : b.click()); assert.equal(await b.getAttribute('class'), 'off'); } await p.evaluate('demo.frame(0)'); assert.deepEqual(bad, []); await p.close();
  }
  console.log('clearwater-scene demo ok');
} finally { await br.close(); srv.close(); }
