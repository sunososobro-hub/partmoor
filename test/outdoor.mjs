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
  return Object.fromEntries(Object.entries({ sky: [.9, .06], wall: [.5, .5], foot: [.5, .69], shade: [.5, .8], ground: [.5, .95], lit: [.93, .93], near: [.22, .4], far: [.8, .4] }).map(([k, [x, y]]) => { const i = Math.round((gl ? 1 - y : y) * (H - 1)) * row + Math.round(x * (W - 1)) * 4; return [k, [...d.slice(i, i + 4)]]; })); };
const out = { webgpu: !!R.backend.isWebGPUBackend };
out.day = await shot(45, 0); out.corner = await shot(45, 0, {}, { contact: true }); out.mobile = await shot(45, 0, {}, { contact: true }, mobile); out.front = await shot(35, 180); out.grey = await shot(45, 0, { clouds: 1 }); out.fuller = await shot(45, 0, { fillPower: 2 }); out.unfilled = await shot(45, 0, { fillPower: 0 }); out.again = await shot(45, 0); out.dusk = await shot(5, 0); out.night = await shot(-30, 0); out.nightLift = await shot(-30, 0, { nightFill: 1.8 }); out.nightAgain = await shot(-30, 0); out.dayNightLift = await shot(45, 0, { nightFill: 1.8 }); out.bounce = await shot(45, 0, {}, { bounce: true }); out.beams = await shot(6, 0, {}, { beams: true, glare: true }); out.dusk2 = await shot(6, 0); { const layers = createOutdoorLight(THREE, TSL, { sun, layered: true }), plain = light.apply; scene.fogNode = layers.airNode; light.apply = q => { const m = plain.call(light, q); layers.apply(q); layers.uniforms.air.value = 1 / 3000; layers.uniforms.mist.value = 0; layers.uniforms.reach.value = q.reach; return m; }; out.hazy = await shot(45, 0, { reach: 0 }); out.layered = await shot(45, 0, { reach: 1200 }); light.apply = plain; scene.fogNode = light.airNode; }
// The same place with and without the step bounce: as it always was, and with bounceAlways. A game leaves the step out in its lighter pictures and while there are no shadow maps yet
out.steps = {}; for (const [name, more] of [['usual', {}], ['always', { bounceAlways: true }]]) {
  const other = createOutdoorLight(THREE, TSL, { sun, ...more }), plain = light.apply, done = other.finish({ renderer: R, scene, camera, ao, bloom, shadows: () => [sun.shadow] }), unready = other.finish({ renderer: R, scene, camera, ao, bloom, shadows: () => [] });
  scene.remove(light.fill); scene.add(other.fill); scene.fogNode = other.airNode; scene.backgroundNode = other.skyNode; light.apply = q => { const m = other.apply(q); plain.call(light, q); return m; };
  const of = async (o, el = 45) => ({ full: await shot(el, 0, o, { bounce: true, contact: true }, done), early: await shot(el, 0, o, { bounce: true }, unready), middle: await shot(el, 0, o, { contact: true }, done), low: await shot(el, 0, o, {}, done), again: await shot(el, 0, o, { bounce: true, contact: true }, done) });
  out.steps[name] = { pale: await of({ clouds: .85 }), clear: await of({}), rain: await of({ clouds: 1 }), before: await of({ clouds: .9 }), after: await of({ clouds: .92 }), night: await of({}, -30) };
  scene.remove(other.fill); scene.add(light.fill); scene.fogNode = light.airNode; scene.backgroundNode = light.skyNode; light.apply = plain;
}
window.compareContact = async (width, height) => {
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
window.compareClouds = async (width, height, samples) => {
  // Both pictures use the same scene, sky parameters, lighting, camera and renderer;
  // only the sky background node changes. No separate scene or fill lights required.
  const clouds = createOutdoorLight(THREE, TSL, { cloudLayer: true }), zero = createOutdoorLight(THREE, TSL, { cloudLayer: { strength: 0 } });
  R.setSize(width, height); rt.setSize(width, height);
  camera.aspect = width / height; camera.lookAt(0, 7, -12); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  const sky = [light, clouds], nodes = [...sky,zero].map(l => l.skyNode);
  const setWeather = (cover, el = 22) => {
    const e = el * Math.PI / 180, az = .32;
    const toSun = V.set(Math.sin(az)*Math.cos(e), Math.sin(e), -Math.cos(az)*Math.cos(e));
    for (const l of [...sky,zero]) l.apply({toSun, clouds: cover});
    sun.position.copy(light.toLight).multiplyScalar(200);
  };
  R.setOutputRenderTarget(rt); light.uniforms.share.value = 0;
  const autoReset = R.info.autoReset; R.info.autoReset = false;
  const draw = i => { R.info.reset(); scene.backgroundNode = nodes[i]; R.render(scene, camera); };
  const sync = () => R.readRenderTargetPixelsAsync(rt, 0, 0, 1, 1);
  const pixels = async i => {
    // renderGroup uniforms are refreshed per animation frame, not per call.
    // Wait for two frames just as the legacy outdoor test does after weather changes.
    for (let n=0;n<2;n++) { await new Promise(requestAnimationFrame); draw(i); }
    const d = await R.readRenderTargetPixelsAsync(rt, 0, 0, width, height), stride = d.length / height;
    const px = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) { const row = (R.backend.isWebGPUBackend ? y : height-1-y) * stride; px.set(d.slice(row,row+width*4),y*width*4); }
    return px;
  };
  const difference = (a,b,from=0,to=a.length) => { let changed=0,max=0,total=0; for(let i=from;i<to;i+=4) { const d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]); changed+=d>12; max=Math.max(max,d); total+=d; } return {changed,max,mean:total/((to-from)*.75)}; };
  const count = () => ({calls:R.info.render.drawCalls,triangles:R.info.render.triangles,textures:R.info.memory.textures,textureBytes:R.info.memory.texturesSize});
  setWeather(.44); const before=await pixels(0), legacy=count(), after=await pixels(1), enhanced=count();
  // Three updates a shadow map at most once per animation frame. Async readback
  // may cross that boundary for only one mode. Count the ordinary scene draws
  // synchronously with the SAME already-rendered shadow map, then restore it.
  const autoShadow = sun.shadow.autoUpdate, needsShadow = sun.shadow.needsUpdate;
  sun.shadow.autoUpdate = false; sun.shadow.needsUpdate = false;
  for (const [i, stats] of [[0,legacy],[1,enhanced]]) {
    draw(i); stats.calls = R.info.render.drawCalls; stats.triangles = R.info.render.triangles;
  }
  sun.shadow.autoUpdate = autoShadow; sun.shadow.needsUpdate = needsShadow;
  setWeather(0); const clear=difference(await pixels(0),await pixels(1));
  setWeather(.44);
  const zeroStrength=difference(await pixels(2),await pixels(0));
  // The bottom fifth is the exact same ground and lighting, never the cloud shader.
  const ground=difference(before,after,Math.floor(height*.8)*width*4);
  setWeather(.44,-20); const nightBefore=await pixels(0),nightAfter=await pixels(1);
  const skyMean = a=>{let sum=0,n=Math.floor(height*.15)*width; for(let i=0;i<n*4;i+=4) sum+=(a[i]+a[i+1]+a[i+2])/3; return sum/n;};
  const night={before:skyMean(nightBefore),after:skyMean(nightAfter)};
  setWeather(.44);
  for(let j=0;j<3;j++) for(let i=0;i<2;i++){draw(i);await sync();}
  const times=[[],[]];
  for(let j=0;j<samples;j++)for(let k=0;k<2;k++){const i=(j+k)%2;await new Promise(requestAnimationFrame);const t=performance.now();draw(i);await sync();times[i].push(performance.now()-t);}
  const quantile=(a,p)=>[...a].sort((x,y)=>x-y)[Math.floor((a.length-1)*p)];
  const canvas=document.createElement('canvas');canvas.width=width*2;canvas.height=height+34;const ctx=canvas.getContext('2d');
  ctx.fillStyle='#161a20';ctx.fillRect(0,0,canvas.width,34);ctx.fillStyle='white';ctx.font='bold 15px sans-serif';ctx.fillText('BEFORE | gradient sky',10,22);ctx.fillText('AFTER | sunlit cloud layer',width+10,22);
  ctx.putImageData(new ImageData(before,width,height),0,34);ctx.putImageData(new ImageData(after,width,height),width,34);
  scene.backgroundNode=light.skyNode;R.render(scene,camera);R.setOutputRenderTarget(null);R.info.autoReset=autoReset;clouds.cloudLayerTexture.dispose();
  return {legacy, enhanced, clear,zeroStrength,ground,night,change:difference(before,after),none:!light.cloudLayerTexture&&!zero.cloudLayerTexture,textureBytes:clouds.cloudLayerTexture.image.data.byteLength,medianMs:times.map(a=>quantile(a,.5)),p95Ms:times.map(a=>quantile(a,.95)),png:canvas.toDataURL('image/png').split(',')[1]};
};
window.out = out;
} catch (e) { window.out = { error: e.stack || String(e) }; }
</script>`;
const srv = http.createServer(async (q, s) => { const u = q.url.split('?')[0]; if (u === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page); try { s.writeHead(200, { 'content-type': 'text/javascript' }).end(await readFile(u.startsWith('/three/') ? path.join(dir, u.slice(7)) : new URL('.' + u, root))); } catch { s.writeHead(404).end(); } }).listen(0); await new Promise(r => srv.on('listening', r));
const br = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const outputDir = process.env.OUTDOOR_CONTACT_COMPARE, reports = [], cloudDir = process.env.OUTDOOR_CLOUD_COMPARE, cloudReports = [];
if (cloudDir) await mkdir(cloudDir, { recursive: true });
if (outputDir) await mkdir(outputDir, { recursive: true });
try { for (const how of ['', '?gl']) {
  const p = await br.newPage(), bad = []; p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) bad.push(m.text().slice(0, 400)); }); p.on('pageerror', e => bad.push(e.message)); await p.goto(`http://127.0.0.1:${srv.address().port}/${how}`); await p.waitForFunction('window.out', null, { timeout: 240000 }); const o = await p.evaluate('window.out'); const say = JSON.stringify({ o, bad });
  assert.ok(Math.abs(o.hazy.near[1] - o.layered.near[1]) <= 4 && Math.abs(o.hazy.far[2] - o.layered.far[2]) > 8, 'haze with a reach is the same nearby and thinner far away: ' + JSON.stringify([o.hazy, o.layered]));
  assert.ok(!o.error && !bad.length, say); if (how) assert.equal(o.webgpu, false); else if (!o.webgpu) console.log('outdoor: no WebGPU here, WebGL 2 twice');
  if (outputDir) for (const [view, width, height] of [['desktop', 640, 400], ['portrait', 360, 640], ['landscape', 640, 360]]) {
    const backend = how ? 'webgl' : (o.webgpu ? 'webgpu' : 'webgl-fallback'), result = await p.evaluate(([w,h]) => window.compareContact(w,h), [width,height]);
    await writeFile(path.join(outputDir, backend + '-' + view + '.png'), Buffer.from(result.png, 'base64'));
    const report = { backend, view, width, height, ...result.metrics };
    reports.push(report); console.log('outdoor contact comparison', JSON.stringify(report));
    await writeFile(path.join(outputDir, 'metrics.json'), JSON.stringify(reports, null, 2));
  }
  for (const [view,width,height] of [['desktop',640,400],['portrait',360,640],['landscape',640,360]]) {
    const {png,...result}=await p.evaluate(([w,h,n])=>window.compareClouds(w,h,n),[width,height,cloudDir?15:5]);
    const backend=how?'webgl':(o.webgpu?'webgpu':'webgl-fallback');
    const report={backend,view,width,height,...result}; cloudReports.push(report);
    const detail=JSON.stringify(report);
    assert.ok(result.none && result.clear.max <= 3 && result.zeroStrength.max <= 3,'clear / disabled preserves legacy pixels: '+detail);
    assert.ok(result.change.changed > width*height*.015,'clouds must be visible: '+detail);
    assert.ok(result.ground.max <= 3,'ground and lighting unchanged: '+detail);
    assert.ok(result.night.after <= result.night.before+8,'cloud layer must not brighten night sky: '+detail);
    assert.ok(result.legacy.calls>0,'draw count was recorded: '+detail);
    assert.equal(result.legacy.calls,result.enhanced.calls,'no extra draw calls: '+detail);
    assert.equal(result.legacy.triangles,result.enhanced.triangles,'no extra geometry: '+detail);
    assert.equal(result.textureBytes,65536,'one R8 density map');
    if(cloudDir){await writeFile(path.join(cloudDir,backend+'-'+view+'.png'),Buffer.from(png,'base64'));await writeFile(path.join(cloudDir,'metrics.json'),JSON.stringify(cloudReports,null,2));}
    console.log('outdoor cloud comparison',detail);
  }
  const L = c => c[0] * .3 + c[1] * .59 + c[2] * .11, blue = c => c[2] - c[0];
  for (const k of ['day', 'corner', 'mobile', 'front', 'grey', 'dusk', 'night']) assert.ok(Object.values(o[k]).every(c => c[3] === 255), 'the page must not shine through: ' + say);
  assert.ok(L(o.front.wall) > L(o.day.wall) * 1.5 && L(o.day.wall) > 35, 'a wall in the shade is darker, not black: ' + say);
  assert.ok(blue(o.day.far) > blue(o.day.near) + 15 && L(o.day.far) > L(o.day.near), 'far hills are bluer and lighter: ' + say);
  assert.ok(L(o.corner.foot) < L(o.day.foot) * .96 && Math.abs(L(o.corner.wall) - L(o.day.wall)) < 12, 'dark where wall meets ground, not on the wall: ' + say);
  assert.ok(L(o.mobile.foot) < L(o.day.foot) * .99 && Math.abs(L(o.mobile.wall) - L(o.day.wall)) < 12, 'mobile retains localized contact shading: ' + say);
  assert.ok(Math.abs(L(o.grey.ground) - L(o.grey.lit)) < 25 && Math.abs(blue(o.grey.sky)) < 40, 'overcast: grey sky, no sharp shadow: ' + say);
  assert.ok(L(o.fuller.wall) > L(o.day.wall) * 1.2 && L(o.unfilled.wall) < L(o.day.wall) * .4, 'fillPower: the shade gets lighter or black: ' + say); assert.deepEqual(o.fuller.sky, o.day.sky, 'fillPower leaves the sky: ' + say); assert.deepEqual(o.again, o.day, 'fillPower does not add up over frames: ' + say);
  assert.ok(L(o.nightLift.ground) > L(o.night.ground) + 5, 'nightFill lifts the terrain: ' + say); assert.deepEqual(o.nightLift.sky, o.night.sky, 'nightFill leaves the sky: ' + say); assert.deepEqual(o.nightAgain, o.night, 'nightFill does not accumulate: ' + say); assert.deepEqual(o.dayNightLift, o.day, 'nightFill leaves daylight: ' + say);
  assert.ok(o.dusk.sky[0] > o.day.sky[0] - 40 && blue(o.dusk.sky) < blue(o.day.sky), say); assert.ok(L(o.night.lit) > 25 && L(o.night.lit) < L(o.day.lit) * .6, 'night: dark, but one sees the ground: ' + say);
  assert.ok(L(o.beams.near) > L(o.dusk2.near) + 5 && Math.abs(L(o.beams.lit) - L(o.dusk2.lit)) < 12, 'light in the air far off, hardly any nearby: ' + say); assert.ok(L(o.bounce.wall) > L(o.day.wall) * .8 && Math.abs(L(o.bounce.lit) - L(o.day.lit)) < 7, 'bounce changes the shade, not the sun: ' + say);
  // The colour of the ground may not hang on which steps are drawn, nor on whether the shadow maps are there yet (tin-apocalypse#1411)
  const cool = c => c[2] / c[0], apart = (a, b) => Math.max(...[0, 1, 2].map(i => Math.abs(a[i] - b[i]))), { usual, always } = o.steps;
  assert.ok(cool(usual.pale.low.lit) / cool(usual.pale.full.lit) > 1.08, 'without the option the ground turns blue, or this test sees nothing: ' + say);
  for (const time of ['pale', 'clear', 'rain', 'before', 'after', 'night']) for (const way of ['early', 'middle', 'low', 'again']) for (const k of ['lit', 'ground']) {
    const a = always[time][way][k], b = always[time].full[k]; if (k === 'ground' && (time === 'clear' || way !== 'again' && time === 'night')) continue;   // in the shade of the box, where looking around is worth something
    assert.ok(Math.abs(cool(a) / cool(b) - 1) < .03 && apart(a, b) < 9, `bounceAlways: ${time}, ${way}, ${k}: ${a} and ${b}: ${say}`);
  }
  // Under a pale sky there is hardly any shade: no blue patch below every tree. Under a clear one it is as cool as in the full picture
  const step = o => cool(o.shade) / cool(o.ground); assert.ok(step(always.pale.low) < 1.07 && L(always.pale.low.shade) > L(always.pale.low.ground) * .8, 'bounceAlways: hard shade under a pale sky, ' + step(always.pale.low) + ': ' + say);
  assert.ok(apart(always.clear.low.shade, always.clear.full.shade) < 20, 'bounceAlways: shade under a clear sky: ' + say);
  for (const k of ['lit', 'ground', 'wall']) { assert.deepEqual(always.pale.full[k], usual.pale.full[k], 'bounceAlways leaves the full picture: ' + say); assert.ok(apart(always.before.full[k], always.after.full[k]) < 14, 'clouds take it away little by little: ' + say); }
  assert.equal(bad.length, 0, JSON.stringify(bad)); await p.close();
  console.log('outdoor', o.webgpu ? 'WebGPU' : 'WebGL 2', 'ok'); if (process.env.SHOW) console.log(say);
} } finally { await br.close(); srv.close(); }

