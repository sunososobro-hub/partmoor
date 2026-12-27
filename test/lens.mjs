// Real Chromium: with nothing set, createLens gives what tiecuo's own body camera gave before it moved here (createWas below, word for word), on WebGPU and on WebGL 2; and every number does what it says.
// Needs playwright and three.js r180 or newer, found as in grass.mjs. Skipped without it. SHOW=<folder> also writes pictures to look at.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { existsSync } from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import path from 'node:path';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright'), root = new URL('../', import.meta.url); let dir = process.env.THREE_NEW; if (!dir) try { dir = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three-new/webgpu'))); } catch { /* not installed */ }
if (!dir || !existsSync(path.join(dir, 'build/three.webgpu.js'))) { console.log('lens: skipped, no three.js r180 or newer (THREE_NEW)'); process.exit(0); }
const page = `<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0}canvas{display:block}</style><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script><script type="module">
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl'; import { createLens, createShake } from '/src/lens.js';
try {
const {Fn, float, interleavedGradientNoise, mix, screenCoordinate, screenSize, screenUV, smoothstep, uniform, vec2, vec3, vec4, viewportSharedTexture} = TSL;
// tiecuo before: bodycam.ts createLens, word for word
const Bend = 0.32;
const Fringe = 0.014;
const Shade = 0.93;
const Grain = 0.09;
const Sharpen = 0.3;
const BlurSteps = 8;
function createWas({offset, roll, smear, gain, seed, lens}) {
	const material = new THREE.NodeMaterial();

	material.depthTest = false;
	material.depthWrite = false;
	material.fragmentNode = Fn(() => {
		// from the middle of the picture, 1 long in the corners whatever the shape of the window
		const half = screenSize.mul(0.5), diagonal = half.length();
		const place = screenUV.sub(0.5).mul(screenSize).div(diagonal).toVar();
		const far = place.dot(place).toVar();
		// The middle grows and the rim is squeezed: straight lines bow outwards, the corners look past the picture.
		// The middle of the two nearer edges stays put, so the hands at the bottom are not cut off
		const near = half.x.min(half.y).div(diagonal);
		const bent = place.mul(far.mul(Bend).mul(lens).add(1).div(near.mul(near).mul(Bend).mul(lens).add(1))).toVar();
		const toPicture = diagonal.div(screenSize);
		const turned = vec2(
			bent.x.mul(roll.cos()).sub(bent.y.mul(roll.sin())),
			bent.x.mul(roll.sin()).add(bent.y.mul(roll.cos()))
		).add(offset);
		const at = turned.mul(toPicture).add(0.5).toVar();
		const apart = bent.mul(far.mul(Fringe).mul(lens)).mul(toPicture).toVar();
		const town = viewportSharedTexture(at);
		const sharp = vec3(viewportSharedTexture(at.add(apart)).r, town.g, viewportSharedTexture(at.sub(apart)).b).toVar();
		const pixel = vec2(1, 1).div(screenSize);
		const around = viewportSharedTexture(at.add(pixel)).rgb.add(viewportSharedTexture(at.sub(pixel)).rgb).mul(0.5);
		sharp.addAssign(sharp.sub(around).mul(Sharpen));
		// what the shutter sees during a turn, as many looks along the way; the noise hides that they are few
		const jitter = interleavedGradientNoise(screenCoordinate.xy.add(seed)).toVar();
		const trail = vec3(0).toVar();

		for (let i = 0; i < BlurSteps; i++) {
			const along = jitter.add(i).div(BlurSteps).sub(0.5);

			trail.addAssign(viewportSharedTexture(at.add(smear.mul(along)).clamp(0.001, 0.999)).rgb);
		}

		// less than a pixel or two is no blur: the sharp picture stays
		const blur = smoothstep(float(0.7), float(3), smear.mul(screenSize).length());
		const rgb = mix(sharp, trail.div(BlurSteps), blur).max(0).mul(gain).toVar();
		const dark = rgb.dot(vec3(0.3, 0.6, 0.1)).min(1).oneMinus();
		const noise = screenCoordinate.xy.add(seed).dot(vec2(12.9898, 78.233)).sin().mul(43758.5453).fract().sub(0.5);
		rgb.addAssign(noise.mul(dark.mul(dark).mul(dark).mul(Grain)));
		// nothing is out there: black instead of the edge drawn out
		const outside = at.sub(0.5).abs().sub(0.5).max(vec2(0, 0));
		const inside = smoothstep(float(0), float(0.02), outside.x.max(outside.y)).oneMinus();
		const light = smoothstep(float(0.5), float(1), place.length()).mul(Shade).mul(lens).oneMinus();

		return vec4(rgb.max(0).mul(light).mul(inside), 1);
	})();

	return material;
}


const R = new THREE.WebGPURenderer({ forceWebGL: location.search === '?gl' }); await R.init(); R.autoClear = false;
// a picture in the shape of this device. Not drawn to the canvas of the renderer: without a real screen that can take the whole GPU process down with it, now and then (264f85f)
const W = Math.round(innerWidth / 2), H = Math.round(innerHeight / 2), rt = new THREE.RenderTarget(W, H, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
// the town: straight lines, dark and light, a red, a green and a blue part
const town = new THREE.NodeMaterial(); town.depthTest = town.depthWrite = false; town.fragmentNode = Fn(() => { const p = screenCoordinate.xy.div(20).toVar(), line = p.fract().x.min(p.fract().y).lessThan(.12).select(1, .15); return vec4(vec3(screenUV.x, screenUV.y, screenUV.x.oneMinus()).mul(line).add(.05), 1); })(); const townQuad = new THREE.QuadMesh(town);
const read = async () => { const d = await R.readRenderTargetPixelsAsync(rt, 0, 0, W, H), o = new Uint8Array(W * H * 4), row = d.length === o.length ? W * 4 : Math.ceil(W * 4 / 256) * 256; for (let y = 0; y < H; y++) { const from = (R.backend.isWebGPUBackend ? y : H - 1 - y) * row; o.set(d.subarray(from, from + W * 4), y * W * 4); } return o; };
const shot = async quad => { R.setRenderTarget(rt); townQuad.render(R); quad?.render(R); R.setRenderTarget(null); return read(); };
const lensOf = look => { const l = createLens(THREE, TSL, look); return { ...l, quad: new THREE.QuadMesh(l.material) }; };
const put = (u, s) => { u.offset.value.set(...(s.offset ?? [0, 0])); u.roll.value = s.roll ?? 0; u.smear.value.set(...(s.smear ?? [0, 0])); u.gain.value = s.gain ?? 1; u.seed.value = s.seed ?? 0; u.lens.value = s.lens ?? 1; };
const apart = (a, b) => { let worst = 0, sum = 0; for (let i = 0; i < a.length; i++) { const e = Math.abs(a[i] - b[i]); worst = Math.max(worst, e); sum += e; } return { worst, mean: sum / a.length }; };
const plain = await shot(), out = { webgpu: !!R.backend.isWebGPUBackend, same: [], look: {} }, now = lensOf(), u = { offset: uniform(new THREE.Vector2()), roll: uniform(0), smear: uniform(new THREE.Vector2()), gain: uniform(1), seed: uniform(0), lens: uniform(0) }, was = new THREE.QuadMesh(createWas(u));
const STATES = { zombie: {}, living: { lens: 0 }, walking: { offset: [.006, -.03], roll: .02, seed: 17 }, livingWalking: { offset: [-.006, .02], roll: -.03, seed: 340, lens: 0 }, turning: { smear: [.05, -.02], seed: 51 }, bright: { gain: 2.3 }, dark: { gain: .45, seed: 900, lens: .5 } };
for (const [name, s] of Object.entries(STATES)) { put(u, s); put(now.uniforms, s); const a = await shot(was), b = await shot(now.quad); out.same.push({ name, ...apart(a, b), seen: apart(a, plain).mean }); }
// the same shader text costs the same on every phone
const code = async quad => (await R.debug.getShaderAsync(new THREE.Scene(), quad.camera, quad)).fragmentShader; R.setRenderTarget(rt); try { const a = await code(was), b = await code(now.quad); out.code = a.length > 500 && a === b; } catch (e) { out.code = String(e); } R.setRenderTarget(null);
put(now.uniforms, {}); const zombie = await shot(now.quad), OFF = { bend: 0, fringe: 0, shade: 0, grain: 0, sharpen: 0 };
const one = async (look, s = {}) => { const l = lensOf(look); put(l.uniforms, s); return shot(l.quad); };
out.off = apart(await one(OFF), plain); out.offCheap = apart(await one({ ...OFF, blurSteps: 0 }), plain); out.zero = apart(await one({ bend: 0, fringe: 0, shade: 0 }), await one({}, { lens: 0 }));
for (const [k, v] of Object.entries({ bend: .9, fringe: .05, shade: .3, shadeFrom: .1, grain: .6, sharpen: 1.5 })) { const dial = uniform(v); out.look[k] = { changed: apart(await one({ [k]: v }), zombie).mean, live: apart(await one({ [k]: dial }), await one({ [k]: v })).worst }; }
const turn = { smear: [.08, 0] }; out.blur = { on: apart(await one(OFF, turn), plain).mean, off: apart(await one({ ...OFF, blurSteps: 0 }, turn), plain).mean, few: apart(await one({ blurSteps: 3 }, turn), await one({}, turn)).mean };
const light = (d, x, y) => { let s = 0; for (let j = 0; j < 20; j++) for (let i = 0; i < 20; i++) { const k = ((Math.floor(y * (H - 21)) + j) * W + Math.floor(x * (W - 21)) + i) * 4; s += d[k] + d[k + 1] + d[k + 2]; } return s / 1200; }; out.corner = [light(zombie, 0, 0), light(plain, 0, 0), light(zombie, .5, .5), light(plain, .5, .5)];
// follow: from a shake and a camera to the picture, as the game did it
const shake = createShake(), cam = new THREE.PerspectiveCamera(40, W / H); for (let i = 0; i < 30; i++) shake.update(1 / 60, { x: i * .05, z: 0, yaw: i * .03, pitch: i * .01, shot: i === 20 }); now.follow(shake, cam); const high = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2), f = now.uniforms;
out.follow = [[f.offset.value.x, shake.x], [f.offset.value.y, shake.y], [f.roll.value, shake.roll], [f.smear.value.x, shake.smear / (high * cam.aspect)], [f.smear.value.y, -shake.smearUp / high], [f.seed.value, 17]];
// for SHOW: before, now, a living person, other numbers
const c = document.body.appendChild(Object.assign(document.createElement('canvas'), { width: W * 2, height: H * 2 })), g = c.getContext('2d'); c.style.width = innerWidth + 'px'; put(u, { lens: 1 }); [await shot(was), zombie, await one({}, { lens: 0 }), await one({ bend: .9, fringe: .04, shade: .6, grain: .4 }, { roll: .1 })].forEach((d, i) => g.putImageData(new ImageData(new Uint8ClampedArray(d), W, H), i % 2 * W, (i >> 1) * H));
window.out = out;
} catch (e) { window.out = { error: e.stack || String(e) }; }
</script>`;
const srv = http.createServer(async (q, s) => { const u = q.url.split('?')[0]; if (u === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page); try { const f = await readFile(u.startsWith('/three/') ? path.join(dir, u.slice(7)) : new URL('.' + u, root)); s.writeHead(200, { 'content-type': 'text/javascript' }).end(f); } catch { s.writeHead(404).end(); } }).listen(0); await new Promise(r => srv.on('listening', r));
const br = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
// desktop on both, then a phone held upright and sideways
const phone = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, RUNS = [['desktop', '', { viewport: { width: 1000, height: 640 } }], ['desktop-gl', '?gl', { viewport: { width: 1000, height: 640 } }], ['upright', '?gl', { viewport: { width: 390, height: 844 }, ...phone }], ['sideways', '?gl', { viewport: { width: 844, height: 390 }, ...phone }]];
try { for (const [name, how, shape] of RUNS) {
  const p = await br.newPage(shape), bad = []; p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404|powerPreference|GPU stall|Instance dropped in popErrorScope/.test(m.text())) bad.push(m.text().slice(0, 600)); }); p.on('pageerror', e => bad.push(e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/${how}`); await p.waitForFunction('window.out', null, { timeout: 120000 }); const o = await p.evaluate('window.out'); if (process.env.SHOW) { console.table(o.same); console.dir(o, { depth: 5 }); await p.screenshot({ path: path.join(process.env.SHOW, `lens-${name}.png`) }); } await p.close();
  assert.ok(!o.error && !bad.length, (o.error || '') + bad.join('\n')); if (how) assert.equal(o.webgpu, false); else if (!o.webgpu) console.log('lens: no WebGPU here, WebGL 2 instead');
  for (const c of o.same) { assert.ok(c.worst <= 1, 'nothing set: as before: ' + JSON.stringify(c)); assert.ok(c.seen > .5, 'something to compare: ' + JSON.stringify(c)); }
  assert.equal(o.code, true, 'nothing set: the very same shader'); for (const k of ['off', 'offCheap', 'zero']) assert.ok(o[k].worst <= 1, k + ': all at 0 leaves the picture alone: ' + JSON.stringify(o[k]));
  for (const [k, v] of Object.entries(o.look)) assert.ok(v.changed > .1 && v.live <= 1, k + ' does something, a uniform is as good as a number: ' + JSON.stringify(v));
  assert.ok(o.blur.on > 1 && o.blur.off < .1 && o.blur.few > .1, 'motion blur: ' + JSON.stringify(o.blur)); assert.ok(o.corner[0] < o.corner[1] * .5 && Math.abs(o.corner[2] - o.corner[3]) < o.corner[3] * .4, 'dark corners, the middle stays: ' + o.corner); for (const [a, b] of o.follow) assert.ok(Math.abs(a - b) < 1e-9 && b !== 0, 'follow: ' + o.follow.join(' | ')); console.log('lens', name, o.webgpu ? 'WebGPU' : 'WebGL 2', 'ok');
} } finally { await br.close(); srv.close(); }
