// Real Chromium: the light on WebGPU and on WebGL 2, read back from the picture. Needs playwright and three.js r188 or newer: THREE_NEW=<folder of the npm package>. Skipped without it.
import http from 'node:http'; import { readFile, mkdir, writeFile } from 'node:fs/promises'; import { existsSync } from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import path from 'node:path';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright'), root = new URL('../', import.meta.url); let dir = process.env.THREE_NEW; if (!dir) try { dir = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three-new/webgpu'))); } catch { /* not installed */ }
if (!dir || !existsSync(path.join(dir, 'examples/jsm/tsl/display/GTAONode.js'))) { console.log('outdoor: skipped, no three.js r188 or newer (THREE_NEW)'); process.exit(0); }
const page = `<!doctype html><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script><script type="module">
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl'; import { ao } from '/three/examples/jsm/tsl/display/GTAONode.js'; import { bloom } from '/three/examples/jsm/tsl/display/BloomNode.js'; import { createOutdoorLight } from '/src/outdoor.js';
try {
const R = new THREE.WebGPURenderer({ antialias: true, reversedDepthBuffer: true, forceWebGL: location.search === '?gl' }); await R.init(); const W = 256, H = 160; R.setSize(W, H); R.shadowMap.enabled = true;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, W / H, .1, 60000), sun = new THREE.DirectionalLight(); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, far: 400 });
const light = createOutdoorLight(THREE, TSL, { sun }), add = (g, x, y, z, c) => { const m = new THREE.Mesh(g, new THREE.MeshStandardNodeMaterial({ color: c, roughness: .9 })); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
scene.add(light.fill, sun, sun.target); scene.backgroundNode = light.skyNode; scene.fogNode = light.airNode; light.filmColor(R);
add(new THREE.PlaneGeometry(16000, 16000, 100, 100).rotateX(-Math.PI / 2), 0, 0, 0, '#8a8a80'); add(new THREE.BoxGeometry(6, 6, 6), 0, 3, 0, '#b0a898'); add(new THREE.BoxGeometry(200, 160, 10), -150, 80, -400, '#4c5a3c'); add(new THREE.BoxGeometry(9000, 1500, 10), 0, 700, -7000, '#4c5a3c');
camera.position.set(0, 3, 16); camera.lookAt(0, 3, 0); camera.updateMatrixWorld(); const finish = light.finish({ renderer: R, scene, camera, ao, bloom, shadows: () => [sun.shadow] });
const mobile = light.finish({ renderer: R, scene, camera, ao, bloom, shadows: () => [sun.shadow], contact: { quality: 'mobile' } });
const rt = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType }), V = new THREE.Vector3();
const shot = async (el, az, o = {}, extra = {}, selected = finish) => { const e = el * Math.PI / 180, a = az * Math.PI / 180; light.apply({ toSun: V.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)), ...o }); sun.position.copy(light.toLight).multiplyScalar(200); selected.set({ contact: false, glare: false, beams: false, bounce: false, ...extra });
  R.setOutputRenderTarget(rt); for (let i = 0; i < 2; i++) { selected.render(); await new Promise(requestAnimationFrame); } const d = await R.readRenderTargetPixelsAsync(rt, 0, 0, W, H), gl = !R.backend.isWebGPUBackend; R.setOutputRenderTarget(null); const row = d.length / H | 0;
  return Object.fromEntries(Object.entries({ sky: [.9, .06], wall: [.5, .5], foot: [.5, .69], ground: [.5, .95], lit: [.93, .93], near: [.22, .4], far: [.8, .4] }).map(([k, [x, y]]) => { const i = Math.round((gl ? 1 - y : y) * (H - 1)) * row + Math.round(x * (W - 1)) * 4; return [k, [...d.slice(i, i + 4)]]; })); };
const out = { webgpu: !!R.backend.isWebGPUBackend };
out.day = await shot(45, 0); out.corner = await shot(45, 0, {}, { contact: true }); out.mobile = await shot(45, 0, {}, { contact: true }, mobile); out.front = await shot(35, 180); out.grey = await shot(45, 0, { clouds: 1 }); out.fuller = await shot(45, 0, { fillPower: 2 }); out.unfilled = await shot(45, 0, { fillPower: 0 }); out.again = await shot(45, 0); out.dusk = await shot(5, 0); out.night = await shot(-30, 0); out.bounce = await shot(45, 0, {}, { bounce: true }); out.beams = await shot(6, 0, {}, { beams: true, glare: true }); out.dusk2 = await shot(6, 0); window.compareContact = async (width, height) => {
  // Exactly the existing test scene, camera pose, clear daylight and renderer; only the contact mode changes.
  R.setSize(width, height); camera.aspect = width / height; camera.updateProjectionMatrix();
  rt.setSize(width, height); light.apply({ toSun: V.set(0, Math.SQRT1_2, -Math.SQRT1_2) });
  sun.position.copy(light.toLight).multiplyScalar(200);
  const modes = ['off', 'legacy', 'mobile'], labels = ['CONTACT OFF (reference)', 'BEFORE (16 taps)', 'AFTER (4 taps)'];
  const select = mode => {
    const f = mode === 'mobile' ? mobile : finish;
    f.set({ contact: mode !== 'off', glare: false, beams: false, bounce: false });
    return f;
  };
  R.setOutputRenderTarget(rt);
  const sync = () => R.readRenderTargetPixelsAsync(rt, 0, 0, 1, 1);
  // Warm both pipelines before measurement. Readback synchronizes completion, so these numbers
  // include readback/driver overhead, not pure GPU time or hardware-phone FPS.
  for (const mode of modes) for (let i = 0; i < 2; i++) {
    await new Promise(requestAnimationFrame); select(mode).render(); await sync();
  }
  const times = Object.fromEntries(modes.map(mode => [mode, []]));
  for (let i = 0; i < 7; i++) for (let j = 0; j < modes.length; j++) {
    const mode = modes[(i + j) % modes.length], f = select(mode);
    await new Promise(requestAnimationFrame);
    const t = performance.now(); f.render(); await sync(); times[mode].push(performance.now() - t);
  }
  const canvas = document.createElement('canvas'); canvas.width = width * 3; canvas.height = height + 30;
  const ctx = canvas.getContext('2d'); ctx.fillStyle = '#17191c'; ctx.fillRect(0, 0, canvas.width, 30);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 14px sans-serif';
  const images = {};
  for (let j = 0; j < modes.length; j++) {
    const mode = modes[j]; await new Promise(requestAnimationFrame); select(mode).render();
    const d = await R.readRenderTargetPixelsAsync(rt, 0, 0, width, height), stride = d.length / height;
    const pixels = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      const row = (R.backend.isWebGPUBackend ? y : height - 1 - y) * stride;
      pixels.set(d.slice(row, row + width * 4), y * width * 4);
    }
    images[mode] = pixels;
    ctx.putImageData(new ImageData(pixels, width, height), j * width, 30);
    ctx.fillText(labels[j], j * width + 10, 20);
  }
  R.setOutputRenderTarget(null);
  const lum = (p, i) => p[i] * .2126 + p[i + 1] * .7152 + p[i + 2] * .0722;
  const yFoot = Math.round(height * .69), xFoot = Math.round(width * .5);
  const metrics = Object.fromEntries(modes.map(mode => {
    const a = times[mode].slice().sort((a,b) => a-b);
    return [mode, { medianMs: a[3], minMs: a[0], maxMs: a[6], samples: times[mode], footLuma: lum(images[mode], (yFoot * width + xFoot) * 4) }];
  }));
  return { metrics, png: canvas.toDataURL('image/png').split(',')[1] };
};
window.out = out;
} catch (e) { window.out = { error: e.stack || String(e) }; }
</script>`;
const srv = http.createServer(async (q, s) => { const u = q.url.split('?')[0]; if (u === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page); try { s.writeHead(200, { 'content-type': 'text/javascript' }).end(await readFile(u.startsWith('/three/') ? path.join(dir, u.slice(7)) : new URL('.' + u, root))); } catch { s.writeHead(404).end(); } }).listen(0); await new Promise(r => srv.on('listening', r));
const br = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const outputDir = process.env.OUTDOOR_CONTACT_COMPARE, reports = [];
if (outputDir) await mkdir(outputDir, { recursive: true });
try { for (const how of ['', '?gl']) {
  const p = await br.newPage(), bad = []; p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) bad.push(m.text().slice(0, 400)); }); p.on('pageerror', e => bad.push(e.message)); await p.goto(`http://127.0.0.1:${srv.address().port}/${how}`); await p.waitForFunction('window.out', null, { timeout: 240000 }); const o = await p.evaluate('window.out'); const say = JSON.stringify({ o, bad });
  assert.ok(!o.error && !bad.length, say); if (how) assert.equal(o.webgpu, false); else if (!o.webgpu) console.log('outdoor: no WebGPU here, WebGL 2 twice');
  if (outputDir) for (const [view, width, height] of [['desktop', 640, 400], ['portrait', 360, 640], ['landscape', 640, 360]]) {
    const backend = how ? 'webgl' : (o.webgpu ? 'webgpu' : 'webgl-fallback'), result = await p.evaluate(([w,h]) => window.compareContact(w,h), [width,height]);
    await writeFile(path.join(outputDir, backend + '-' + view + '.png'), Buffer.from(result.png, 'base64'));
    const report = { backend, view, width, height, ...result.metrics };
    reports.push(report); console.log('outdoor contact comparison', JSON.stringify(report));
    await writeFile(path.join(outputDir, 'metrics.json'), JSON.stringify(reports, null, 2));
  }
  const L = c => c[0] * .3 + c[1] * .59 + c[2] * .11, blue = c => c[2] - c[0];
  for (const k of ['day', 'corner', 'mobile', 'front', 'grey', 'dusk', 'night']) assert.ok(Object.values(o[k]).every(c => c[3] === 255), 'the page must not shine through: ' + say);
  assert.ok(L(o.front.wall) > L(o.day.wall) * 1.5 && L(o.day.wall) > 35, 'a wall in the shade is darker, not black: ' + say);
  assert.ok(blue(o.day.far) > blue(o.day.near) + 15 && L(o.day.far) > L(o.day.near), 'far hills are bluer and lighter: ' + say);
  assert.ok(L(o.corner.foot) < L(o.day.foot) * .96 && Math.abs(L(o.corner.wall) - L(o.day.wall)) < 12, 'dark where wall meets ground, not on the wall: ' + say);
  assert.ok(L(o.mobile.foot) < L(o.day.foot) * .99 && Math.abs(L(o.mobile.wall) - L(o.day.wall)) < 12, 'mobile retains localized contact shading: ' + say);
  assert.ok(Math.abs(L(o.grey.ground) - L(o.grey.lit)) < 25 && Math.abs(blue(o.grey.sky)) < 40, 'overcast: grey sky, no sharp shadow: ' + say);
  assert.ok(L(o.fuller.wall) > L(o.day.wall) * 1.2 && L(o.unfilled.wall) < L(o.day.wall) * .4, 'fillPower: the shade gets lighter or black: ' + say); assert.deepEqual(o.fuller.sky, o.day.sky, 'fillPower leaves the sky: ' + say); assert.deepEqual(o.again, o.day, 'fillPower does not add up over frames: ' + say);
  assert.ok(o.dusk.sky[0] > o.day.sky[0] - 40 && blue(o.dusk.sky) < blue(o.day.sky), say); assert.ok(L(o.night.lit) > 25 && L(o.night.lit) < L(o.day.lit) * .6, 'night: dark, but one sees the ground: ' + say);
  assert.ok(L(o.beams.near) > L(o.dusk2.near) + 5 && Math.abs(L(o.beams.lit) - L(o.dusk2.lit)) < 12, 'light in the air far off, hardly any nearby: ' + say); assert.ok(L(o.bounce.wall) > L(o.day.wall) * .8 && Math.abs(L(o.bounce.lit) - L(o.day.lit)) < 7, 'bounce changes the shade, not the sun: ' + say);
  assert.equal(bad.length, 0, JSON.stringify(bad)); await p.close();
  console.log('outdoor', o.webgpu ? 'WebGPU' : 'WebGL 2', 'ok'); if (process.env.SHOW) console.log(say);
} } finally { await br.close(); srv.close(); }

