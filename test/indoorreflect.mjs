// Real Chromium: brushedSteel and floorSheen of `indoor`. In a room whose walls are coloured by where they are, every pixel tells which place it mirrors: it has to be the one a true mirror would show.
// Also: switched off nothing changes; what is mirrored is drawn out across the brush lines and not along them; sharper where a thing touches the floor; how often pictures are read; the probe puts back what it
// changed, and what the games load gives the same picture. WebGPU, its WebGL 2 fallback, a phone both ways. Needs playwright and a newer three.js, found as in grass.mjs. Skipped without it. SHOW=1 prints the numbers.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { existsSync } from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import path from 'node:path';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright'), root = new URL('../', import.meta.url); let dir = process.env.THREE_NEW; if (!dir) try { dir = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three-new/webgpu'))); } catch { /* not installed */ }
if (!dir || !existsSync(path.join(dir, 'build/three.webgpu.js'))) { console.log('indoorreflect: skipped, no newer three.js (THREE_NEW)'); process.exit(0); }
const page = `<!doctype html><meta name="viewport" content="width=device-width"><script type="importmap">{"imports":{"three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script><script type="module">
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl'; import { createRoomProbe, createWearPicture, indoorReflectNodes } from '/src/world/sky/indoor.js';
try {
const R = new THREE.WebGPURenderer({ forceWebGL: location.search === '?gl' }); await R.init(); const { vec3, vec4, positionWorld, uniform, emissive } = TSL, W = innerWidth > innerHeight ? 240 : 144, H = innerWidth > innerHeight ? 144 : 240;
const out = { webgpu: !!R.backend.isWebGPUBackend }, rt = new THREE.RenderTarget(W, H, { type: THREE.FloatType }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, W / H, .02, 50);
const min = [-2, 0, -4], max = [2.5, 3, 4], at = [.4, 1.3, -.5], size = max.map((v, i) => v - min[i]), mid = max.map((v, i) => (v + min[i]) / 2);   // off the middle on purpose
const where = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide }); where.colorNode = positionWorld.sub(vec3(...min)).div(vec3(...size));
const room = new THREE.Mesh(new THREE.BoxGeometry(...size), where); room.position.set(...mid); scene.add(room);
const wall = new THREE.Mesh(new THREE.PlaneGeometry(size[2], size[1]).rotateY(Math.PI / 2)), floor = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[2]).rotateX(-Math.PI / 2)); wall.position.set(min[0] + .002, mid[1], mid[2]); floor.position.set(mid[0], .002, mid[2]); scene.add(wall, floor);
const grey = new THREE.MeshBasicNodeMaterial({ color: 0x808080 }), probe = createRoomProbe(THREE, R, { min, max, at, size: 256 }), picture = createWearPicture(THREE, { size: 256 }), { brushedSteel, floorSheen, pbrReflect, roomLook } = indoorReflectNodes(TSL);
const draw = async () => { scene.updateMatrixWorld(true); cam.updateMatrixWorld(true); R.setRenderTarget(rt); R.render(scene, cam); R.setRenderTarget(null); const d = await R.readRenderTargetPixelsAsync(rt, 0, 0, W, H), o = new Float32Array(W * H * 4), row = d.length / H; for (let y = 0; y < H; y++) o.set(d.subarray(y * row, y * row + W * 4), (out.webgpu ? y : H - 1 - y) * W * 4); for (const v of o) if (!Number.isFinite(v)) throw Error('not a number in the picture'); return o; };   // row 0 on top
const std = slots => Object.assign(new THREE.MeshStandardNodeMaterial({ color: 0x909090, roughness: .5 }), slots), code = async (mesh, m) => { mesh.material = m; return (await R.debug.getShaderAsync(scene, cam, mesh)).fragmentShader; }, reads = t => (t.match(/textureSampleLevel\\(|textureSampleGrad\\(|textureLod\\(|textureGrad\\(|textureSample\\(|texture\\(/g) || []).length;
const look = (from, to) => { cam.position.set(...from); cam.lookAt(...to); cam.updateMatrixWorld(true); };

// the probe: what stands in for the mirrors is taken off again, hidden things come back
wall.material = floor.material = where; const gone = new THREE.Mesh(new THREE.SphereGeometry(.3), grey); gone.position.set(...at); gone.position.x += 1; scene.add(gone); probe.capture(scene, { instead: [[wall, null], [floor, null], [gone, null]] }); out.back = [wall.visible, floor.visible, gone.visible, wall.material === where, R.getRenderTarget() === null]; scene.remove(gone);

// every pixel mirrors the place a true mirror does
const MIRROR = { haze: 0, spread: 0, tint: [1, 1, 1], lights: 0, taps: 1 }, ray = new THREE.Raycaster();
const truth = async (mesh, normal) => {
  const d = await draw(), n = new THREE.Vector3(...normal); let worst = 0, sum = 0, count = 0; const spread = [new THREE.Vector3(9, 9, 9), new THREE.Vector3(-9, -9, -9)];
  for (let y = 3; y < H; y += 6) for (let x = 3; x < W; x += 6) {
    ray.setFromCamera(new THREE.Vector2((x + .5) / W * 2 - 1, 1 - (y + .5) / H * 2), cam); const hit = ray.intersectObjects([wall, floor, room])[0]; if (hit?.object !== mesh || [0, 1, 2].some(i => !normal[i] && Math.min(hit.point.getComponent(i) - min[i], max[i] - hit.point.getComponent(i)) < .1)) continue;   // at the rim a pixel may show the next wall
    const r = ray.ray.direction.clone().reflect(n), p = hit.point; let t = 1e9; for (let i = 0; i < 3; i++) { const v = r.getComponent(i), to = ((v > 0 ? max[i] : min[i]) - p.getComponent(i)) / v; if (to > .01) t = Math.min(t, to); }
    const q = p.clone().addScaledVector(r, t).sub(new THREE.Vector3(...min)).divide(new THREE.Vector3(...size)), got = new THREE.Vector3(...d.subarray((y * W + x) * 4, (y * W + x) * 4 + 3)), e = got.distanceTo(q); spread[0].min(got); spread[1].max(got); worst = Math.max(worst, e); sum += e; count++;
  }
  return { worst, mean: sum / count, count, spread: spread[1].distanceTo(spread[0]) };
};
look([1.2, 1.7, 1.5], [-2, 1.1, -.6]); floor.material = grey; wall.material = std(brushedSteel({ probe }, MIRROR)); out.steel = await truth(wall, [1, 0, 0]);
look([.9, 1.7, 3], [.1, 0, .2]); wall.material = grey; floor.material = std({ colorNode: vec3(0), envNode: vec3(0), ...floorSheen({ probe }, { haze: 0, spread: 0, taps: 1, facing: 1, grazing: 1 }) }); out.floor = await truth(floor, [0, 1, 0]);

// switched off: the shader it was. On: how often pictures are read
const bare = await code(floor, std()); out.off = []; for (const s of [brushedSteel({ probe, picture }, { quality: 'off' }), brushedSteel({ picture }), floorSheen({ probe }, { strength: 0 }), floorSheen({ probe }, { quality: 'off' })]) out.off.push(Object.keys(s).length === 0 && await code(floor, std(s)) === bare);
const three = reads(await code(wall, std({ metalnessNode: TSL.float(1), envNode: vec3(0) }))); /* every metal reads a table of three.js' own */ out.reads = { bare: reads(bare) }; for (const quality of ['high', 'low']) { out.reads['steel ' + quality] = reads(await code(wall, std(brushedSteel({ probe, picture }, { quality })))) - three; out.reads['floor ' + quality] = reads(await code(floor, std(floorSheen({ probe, picture }, { quality })))); }

// pbrReflect: nothing but what the material is. Every mirror is where a true one would show it; Karis' share of a white metal that smooth is .97
{ const smooth = q => { const m = new THREE.MeshStandardNodeMaterial({ color: 0xffffff, roughness: 0, metalness: 1 }); Object.assign(m, pbrReflect({ probe }, { quality: q, tint: [1 / .972, 1 / .972, 1 / .972] })); return m; };
  out.pbr = {}; for (const q of ['high', 'low']) { look([1.2, 1.7, 1.5], [-2, 1.1, -.6]); floor.material = grey; wall.material = smooth(q); out.pbr[q] = await truth(wall, [1, 0, 0]); }
  const bare = await code(floor, std()); out.pbr.off = []; for (const s of [pbrReflect({ probe }, { quality: 'off' }), pbrReflect(), pbrReflect({ probe }, { strength: 0 })]) out.pbr.off.push(Object.keys(s).length === 0 && await code(floor, std(s)) === bare);
  const base = reads(await code(floor, std({ metalnessNode: TSL.float(1), envNode: vec3(0) }))); out.pbr.reads = {}; for (const quality of ['high', 'low']) out.pbr.reads[quality] = reads(await code(floor, std(pbrReflect({ probe }, { quality })))) - base;

  // how much comes back, in a room that is white all over: looking straight down and along the floor
  const white = new THREE.MeshBasicNodeMaterial({ color: 0xffffff, side: THREE.BackSide }); room.material = white; const plain = createRoomProbe(THREE, R, { min, max, at, size: 128 }); plain.capture(scene, { instead: [[wall, null], [floor, null]] });
  const dot = async () => { const d = await draw(), i = ((H >> 1) * W + (W >> 1)) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const both = async (o, q = 'high', extra) => { const m = new THREE.MeshStandardNodeMaterial(o); Object.assign(m, pbrReflect({ probe: plain }, { quality: q, ...extra })); floor.material = m; look([.4, 2.6, .01], [.4, 0, 0]); const down = await dot(); look([.4, .2, 3.4], [.4, 0, 0]); return { down, along: await dot() }; };
  const flat = v => { const t = new THREE.DataTexture(new Uint8Array([v, v, v, 255]), 1, 1); t.needsUpdate = true; return t; };
  out.much = {}; for (const q of ['high', 'low']) out.much[q] = { paint: await both({ color: 0, roughness: .15, metalness: 0 }, q), rough: await both({ color: 0, roughness: .9, metalness: 0 }, q), metal: await both({ color: new THREE.Color().setRGB(.8, .4, .2), roughness: .15, metalness: 1 }, q) };
  out.much.numbers = await both({ color: 0x808080, roughness: .4, metalness: 1 }); out.much.maps = await both({ color: 0x808080, roughness: 1, metalness: 1, roughnessMap: flat(102), metalnessMap: flat(255) });   // 102 / 255 = .4
  out.much.own = (await both({ color: 0, roughness: .5, emissive: 0xff0000, emissiveIntensity: 2 })).down;
  out.much.lit = (await both({ color: new THREE.Color().setRGB(.5, .5, .5), roughness: .9 }, 'high', { ambient: 1 })).down;
  // taken again, the blurred copy follows
  white.color.setRGB(0, 0, 1); plain.capture(scene, { instead: [[wall, null], [floor, null]] }); out.much.again = (await both({ color: 0xffffff, roughness: .3, metalness: 1 })).down;

  // rougher is more blurred, from the material alone: a lamp in a dark room
  const dim = new THREE.MeshBasicNodeMaterial({ color: 0, side: THREE.BackSide }), one = new THREE.Mesh(new THREE.BoxGeometry(.02, .3, .3), new THREE.MeshBasicNodeMaterial()); one.material.colorNode = vec3(6); one.position.set(max[0] - .02, 1.5, 0); scene.add(one); room.material = dim; floor.visible = false;
  const night = createRoomProbe(THREE, R, { min, max, at, size: 128 }); night.capture(scene, { instead: [[wall, null], [floor, null]] }); one.visible = false; look([1.5, 1.5, 0], [-2, 1.5, 0]);
  out.blur = {}; for (const q of ['high', 'low']) { out.blur[q] = []; for (const roughness of [.1, .35, .65]) { const m = new THREE.MeshStandardNodeMaterial({ color: 0xffffff, roughness, metalness: 1 }); Object.assign(m, pbrReflect({ probe: night }, { quality: q })); wall.material = m; const d = await draw(); let peak = 0; for (let i = 0; i < d.length; i += 4) peak = Math.max(peak, d[i]); out.blur[q].push(peak); } }
  scene.remove(one); floor.visible = true; room.material = where; plain.dispose(); night.dispose(); }

// one lamp on the far wall of a dark room: drawn out across the lines
const black = new THREE.MeshBasicNodeMaterial({ color: 0, side: THREE.BackSide }), lamp = new THREE.Mesh(new THREE.BoxGeometry(.02, .3, .3), new THREE.MeshBasicNodeMaterial({ color: 0xffffff })); lamp.position.set(max[0] - .02, 1.5, 0); lamp.material.colorNode = vec3(4); scene.add(lamp); room.material = black; floor.visible = false;
const dark = createRoomProbe(THREE, R, { min, max, at, size: 128 }); dark.capture(scene, { instead: [[wall, null]] }); look([1.5, 1.5, 0], [-2, 1.5, 0]); lamp.visible = false;
const shape = d => { let s = 0, mx = 0, my = 0, xx = 0, yy = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = d[(y * W + x) * 4]; s += v; mx += v * x; my += v * y; } mx /= s; my /= s; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = d[(y * W + x) * 4]; xx += v * (x - mx) ** 2; yy += v * (y - my) ** 2; } return { sum: s, wide: Math.sqrt(xx / s), high: Math.sqrt(yy / s), at: [mx / W, my / H] }; };
out.lamp = {}; for (const quality of ['high', 'low']) for (const grain of ['level', 'up']) { wall.material = std(brushedSteel({ probe: dark, grain }, { quality, spread: .06 })); out.lamp[quality + ' ' + grain] = shape(await draw()); }
wall.material = std(brushedSteel({ probe: dark, grain: vec3(0, 1, 0) }, { spread: .06 })); out.lamp.given = shape(await draw());
// worn: still about as bright, rougher, and a number given as a node can be turned while it runs
{ const wear = uniform(0), m = std(brushedSteel({ probe: dark, picture }, { wear, brush: 0, spread: .06 })); wall.material = m; const clean = await draw(); wear.value = 2; const worn = await draw(), apart = clean.reduce((a, v, i) => a + Math.abs(v - worn[i]), 0) / clean.length, s = [shape(clean).sum, shape(worn).sum]; out.wear = { apart, share: s[1] / s[0] }; }
{ const strength = uniform(1); wall.material = std(brushedSteel({ probe: dark }, { strength, lights: 0 })); const on = shape(await draw()).sum; strength.value = 0; const d = await draw(); out.strength = [on, d.reduce((a, v, i) => i % 4 === 3 ? a : a + v, 0)]; }

// the floor: a post that stands on it is sharp at its foot and soft further up
{ lamp.visible = true; lamp.geometry = new THREE.BoxGeometry(5, 3, .02); lamp.position.set(0, 1.5, min[2] + .02); const half = lamp.material; half.colorNode = positionWorld.x.step(.4).mul(1); floor.visible = true; dark.capture(scene, { instead: [[wall, null], [floor, null]] }); wall.visible = lamp.visible = false; look([.4, 1.6, 3.4], [.4, 0, -2.2]); floor.material = std({ colorNode: vec3(0), envNode: vec3(0), ...floorSheen({ probe: dark }, { haze: .04, facing: 1, grazing: 1 }) }); const d = await draw();
  const row = z => { const v = new THREE.Vector3(.4, 0, z).project(cam), y = Math.round((1 - v.y) / 2 * H), a = d.subarray(y * W * 4, (y + 1) * W * 4); let lo = 9, hi = 0; for (let x = 0; x < W; x++) { lo = Math.min(lo, a[x * 4]); hi = Math.max(hi, a[x * 4]); } const per = new THREE.Vector3(1.4, 0, z).project(cam).x * W / 2; let n = 0; for (let x = 0; x < W; x++) { const k = (a[x * 4] - lo) / (hi - lo); if (k > .2 && k < .8) n++; } return n / per; }; out.foot = [row(-3.8), row(-1.2)]; }

// what the games load, and a graphics library that cannot
await import('/dist/indoor.js'); { const P = globalThis.Partmoor; wall.visible = true; look([1.5, 1.5, 0], [-2, 1.5, 0]); wall.material = std(brushedSteel({ probe: dark, picture })); const a = await draw(); wall.material = std(P.indoorReflectNodes(TSL).brushedSteel({ probe: dark, picture })); const b = await draw(); out.built = a.reduce((w, v, i) => Math.max(w, Math.abs(v - b[i])), 0); }
{ const warn = console.warn, said = []; console.warn = t => said.push(t); out.old = [createRoomProbe({ ...THREE, CubeRenderTarget: undefined }, R, { min, max }), said.length]; console.warn = warn; }
probe.dispose(); dark.dispose(); picture.dispose(); window.out = out;
} catch (e) { window.out = { error: e.stack || String(e) }; }
</script>`;
const srv = http.createServer(async (q, s) => { const u = q.url.split('?')[0]; if (u === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page); try { const f = await readFile(u.startsWith('/three/') ? path.join(dir, u.slice(7)) : new URL('.' + u, root)); s.writeHead(200, { 'content-type': 'text/javascript' }).end(f); } catch { s.writeHead(404).end(); } }).listen(0); await new Promise(r => srv.once('listening', r));
const br = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const phone = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, RUNS = [['desktop', '', { viewport: { width: 1000, height: 640 } }], ['desktop-gl', '?gl', { viewport: { width: 1000, height: 640 } }], ['upright', '?gl', { viewport: { width: 390, height: 844 }, ...phone }], ['sideways', '?gl', { viewport: { width: 844, height: 390 }, ...phone }]];
try { for (const [name, how, view] of RUNS) {
  const p = await br.newPage(view), bad = []; p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404|powerPreference|GPU stall|Instance dropped in popErrorScope/.test(m.text())) bad.push(m.text().slice(0, 900)); }); p.on('pageerror', e => bad.push(e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/${how}`); await p.waitForFunction('window.out', null, { timeout: 240000 }); const o = await p.evaluate('window.out'); await p.close(); if (process.env.SHOW) console.log(name, JSON.stringify(o, (k, v) => typeof v === 'number' ? +v.toPrecision(3) : v)); assert.ok(!o.error && !bad.length, (o.error || '') + bad.join('\n'));
  if (how) assert.equal(o.webgpu, false); else if (!o.webgpu) console.log('indoorreflect: no WebGPU here, WebGL 2 instead');
  assert.deepEqual(o.back, [true, true, true, true, true], 'the probe puts back what it changed');
  for (const k of ['steel', 'floor']) assert.ok(o[k].count > 100 && o[k].spread > .4 && o[k].mean < .02 && o[k].worst < .06, `${k} mirrors the right place: ${JSON.stringify(o[k])}`);
  assert.deepEqual(o.off, [true, true, true, true], 'switched off it is the shader it was'); assert.deepEqual(o.reads, { bare: 0, 'steel high': 9, 'floor high': 4, 'steel low': 5, 'floor low': 2 }, 'looks at pictures');
  for (const q of ['high', 'low']) { const a = o.lamp[q + ' level'], b = o.lamp[q + ' up']; assert.ok(a.high > a.wide * 1.5 && b.wide > b.high * 1.5, `${q}: drawn out across the lines: ${JSON.stringify([a, b])}`); for (const s of [a, b]) assert.ok(Math.abs(s.at[0] - .5) < .03 && Math.abs(s.at[1] - .5) < .03, 'and stays where the lamp is: ' + s.at); } assert.ok(o.lamp.given.wide > o.lamp.given.high * 1.5, 'lines given as a direction');
  assert.ok(o.wear.apart > .0003 && o.wear.share > .6 && o.wear.share < 1.5, 'worn: ' + JSON.stringify(o.wear)); assert.ok(o.strength[0] > 1 && o.strength[1] === 0, 'strength as a node: ' + o.strength);
  for (const q of ['high', 'low']) {
    const k = o.pbr[q]; assert.ok(k.count > 100 && k.spread > .4 && k.mean < .02 && k.worst < .07, `pbrReflect ${q} mirrors the right place: ${JSON.stringify(k)}`);
    const { paint, rough, metal } = o.much[q], says = q + ': ' + JSON.stringify(o.much[q]);
    assert.ok(paint.down[0] > .02 && paint.down[0] < .06 && paint.along[0] > paint.down[0] * 6, 'not metal: little straight down, much along it ' + says);
    assert.ok(rough.along[0] < paint.along[0] * .6 && rough.down[0] < .06, 'rough paint does not flare up at a slant ' + says);
    assert.ok([.8, .4, .2].every((c, i) => metal.down[i] > c * .88 && metal.down[i] <= c) && metal.down[0] > paint.down[0] * 12 && metal.along[0] >= metal.down[0] * .9, 'metal: strong and its own colour ' + says);
    const far = q === 'high' ? 1.5 : 1.3; assert.ok(o.blur[q][0] > o.blur[q][1] * 1.5 && o.blur[q][1] > o.blur[q][2] * far,   // low stops at the coarsest size of the picture
       `${q}: rougher is more blurred: ${o.blur[q]}`);
  }
  assert.deepEqual(o.pbr.off, [true, true, true], 'pbrReflect switched off is the shader it was'); assert.ok([1, 2].includes(o.pbr.reads.high) && o.pbr.reads.low === 1, 'reads written in the shader (r188 writes the two blurred sizes of high as one call used twice, r183 as two): ' + JSON.stringify(o.pbr.reads));
  for (const k of ['down', 'along']) o.much.maps[k].forEach((v, i) => assert.ok(Math.abs(v - o.much.numbers[k][i]) < .02, 'maps count as the numbers do: ' + JSON.stringify([o.much.maps, o.much.numbers])));
  assert.ok(o.much.own[0] > 1.9 && o.much.own[1] < .2, 'what the material gives off stays: ' + o.much.own); assert.ok(o.much.lit[0] > .45 && o.much.lit[0] < .62, 'ambient lights what is not metal: ' + o.much.lit);
  assert.ok(o.much.again[2] > .7 && o.much.again[0] < .05, 'taken again: ' + o.much.again);
  assert.ok(o.foot[0] < o.foot[1] * .5, 'sharper where it touches the floor: ' + o.foot); assert.equal(o.built, 0, 'dist is the same'); assert.deepEqual(o.old, [null, 1]); console.log('indoorreflect', name, o.webgpu ? 'WebGPU' : 'WebGL 2', 'ok');
} } finally { await br.close(); srv.close(); }
