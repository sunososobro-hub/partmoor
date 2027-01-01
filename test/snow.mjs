// Real Chromium: the snow of ground. The colours of tin-apocalypse's Mount Fuji come out as they were; what is finer than a pixel fades instead of
// flickering while the camera creeps; shadows are bluer than the sunlit snow and nothing sparkles in them; snow shines when one looks into the sun;
// the phone's look has none of the fine work in its shader. WebGPU, its WebGL 2 fallback, and a phone both ways.
// Needs playwright and three.js r180 or newer, found as in grass.mjs. Skipped without it. SHOW=1 prints the numbers.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { existsSync } from 'node:fs'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import path from 'node:path';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = req('playwright'), root = new URL('../', import.meta.url); let dir = process.env.THREE_NEW; if (!dir) try { dir = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three-new/webgpu'))); } catch { /* not installed */ }
if (!dir || !existsSync(path.join(dir, 'build/three.webgpu.js'))) { console.log('snow: skipped, no three.js r180 or newer (THREE_NEW)'); process.exit(0); }
const page = `<!doctype html><meta name="viewport" content="width=device-width"><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script><script type="module">
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl'; import { groundNodes, snowNodes, addSnowLight } from '/src/world/land/ground.js';
try {
const { Fn, vec2, vec3, vec4, float, uniform, uv, mix, property, positionWorld, fwidth, cameraViewMatrix } = TSL, R = new THREE.WebGPURenderer({ forceWebGL: location.search === '?gl' }); await R.init(); R.shadowMap.enabled = true;
const W = innerWidth > innerHeight ? 320 : 180, H = innerWidth > innerHeight ? 180 : 320, rt = new THREE.RenderTarget(W, H, { type: THREE.FloatType }), kit = groundNodes(TSL), { groundNoise } = kit;
const read = async () => { R.setRenderTarget(null); const d = await R.readRenderTargetPixelsAsync(rt, 0, 0, W, H), o = new Float32Array(W * H * 4), row = d.length / H; for (let y = 0; y < H; y++) o.set(d.subarray(y * row, y * row + W * 4), y * W * 4); for (const v of o) if (!Number.isFinite(v)) throw Error('not a number in the picture'); return o; };
const mid = uniform(new THREE.Vector2()), wide = uniform(40), flat = async f => { const m = new THREE.NodeMaterial(); m.blending = THREE.NoBlending; m.depthTest = false; m.fragmentNode = Fn(() => f(uv().sub(.5).mul(wide).add(mid).toVar()))(); const quad = new THREE.QuadMesh(m); R.setRenderTarget(rt); quad.render(R); return read(); };
const apart = (a, b, from = 0) => { let w = 0; for (let i = from; i < a.length; i++) w = Math.max(w, Math.abs(a[i] - b[i])); return w; }, mean = (d, c) => { let s = 0; for (let i = c; i < d.length; i += 4) s += d[i]; return s / (d.length / 4); }, most = (d, c) => { let w = 0; for (let i = c; i < d.length; i += 4) w = Math.max(w, Math.abs(d[i])); return w; };
const out = { webgpu: !!R.backend.isWebGPUBackend };

// Mount Fuji as the game wrote it (x north, z east), and the same out of here
const fuji = { quality: 'low', fresh: [.89, .905, .925], packed: [.74, .79, .87], drift: [23, 41], tone: .6, windFrom: 270, north: [1, 0] }, rill = at => groundNoise(at.div(9).add(17)); wide.value = 400; mid.value.set(1234, -2345);
out.fuji = apart(await flat(at => vec4(mix(vec3(.74, .79, .87), vec3(.89, .905, .925), groundNoise(vec2(at.x.div(23), at.y.div(41)).add(5)).mul(.6).add(rill(at).mul(.4))), 1)),
  await flat(at => vec4(snowNodes(TSL, fuji, kit).surface({ at, amount: 1, pixel: 1, hollow: rill(at) }).color, 1)));
// the amount is the caller's: 0 and 1 stay, patches keep the average, far away there are none
mid.value.set(50, 50); wide.value = 40; const ragged = snowNodes(TSL, { ragged: 1 }, kit); out.amount = []; for (const [a, pixel] of [[0, .1], [1, .1], [.5, .1], [.5, 5]]) { const d = await flat(at => vec4(ragged.surface({ at, amount: a, pixel }).amount, 0, 0, 1)); out.amount.push([mean(d, 0), Math.max(...d.filter((v, i) => i % 4 === 0)) - Math.min(...d.filter((v, i) => i % 4 === 0))]); }
// normals: near they lean, on average nowhere; far away the land's own; none of it where no snow lies; a 90 degrees other wind turns them
const snow = snowNodes(TSL, {}, kit), lean = (look, o) => flat(at => vec4(look.surface({ at, ...o }).normal, 1)); wide.value = 30;
let d = await lean(snow, { amount: 1, pixel: .002 }); out.near = [most(d, 0), mean(d, 0), mean(d, 1), mean(d, 2)]; out.along = [0, 1].map(c => { let s = 0; for (let i = c * 2; i < d.length; i += 4) s += d[i] ** 2; return s; });
d = await lean(snowNodes(TSL, { windFrom: 0 }, kit), { amount: 1, pixel: .002 }); out.across = [0, 1].map(c => { let s = 0; for (let i = c * 2; i < d.length; i += 4) s += d[i] ** 2; return s; });
// the same ridges kilometres from the origin: from one pixel to the next a small part of what they lean, as near by
const rough = d => { let step = 0, size = 0; for (let y = 0; y < H; y++) for (let x = 1; x < W; x++) { const i = (y * W + x) * 4; step += Math.abs(d[i + 2] - d[i - 2]); size += Math.abs(d[i + 2]); } return step / size; };
wide.value = 8; mid.value.set(3, 3); out.rough = [rough(await lean(snow, { amount: 1, pixel: .05 }))]; mid.value.set(12345, -6789); out.rough.push(rough(await lean(snow, { amount: 1, pixel: .05 }))); wide.value = 30; mid.value.set(50, 50);
d = await lean(snow, { amount: 1, pixel: 2, normal: vec3(.6, .8, 0) }); out.far = [...d.slice(0, 3)]; d = await lean(snow, { amount: 0, pixel: .002 }); out.bare = most(d, 0);
d = await lean(snowNodes(TSL, { quality: 'low' }, kit), { amount: 1, pixel: .002 }); out.low = most(d, 0);
// the slope is the slope of a real shape: round a closed way the ups and downs cancel out
wide.value = 1.2; mid.value.set(3, 3); const step = 1.2 / W, sq = await flat(at => vec4(snow.surface({ at, amount: 1, pixel: .004 }).normal, 1)); { const at = (x, y) => { const i = (y * W + x) * 4; return [-sq[i] / sq[i + 1], -sq[i + 2] / sq[i + 1]]; }; let loop = 0, way = 0; const sy = 1.2 / H, a = 20, b = W - 20, c = 20, e = H - 20, add = (v, l) => { loop += v * l; way += Math.abs(v) * l; };
  const up = mid.value.y; for (let x = a; x < b; x++) { add((at(x, c)[0] + at(x + 1, c)[0]) / 2, step); add(-(at(x, e)[0] + at(x + 1, e)[0]) / 2, step); } const turn = (await flat(at => vec4(at, 0, 1)))[1] > up ? -1 : 1; for (let y = c; y < e; y++) { add(turn * (at(b, y)[1] + at(b, y + 1)[1]) / 2, sy); add(-turn * (at(a, y)[1] + at(a, y + 1)[1]) / 2, sy); } out.loop = Math.abs(loop) / way; }

// a plain with a wall on it, in the sun
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, W / H, .05, 4000), sun = new THREE.DirectionalLight('#fff', 3); scene.add(sun, sun.target, new THREE.HemisphereLight('#fff', '#fff', 1)); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 200 });
const wall = new THREE.Mesh(new THREE.BoxGeometry(6, 3, .3), new THREE.MeshBasicMaterial({ color: '#000' })); wall.castShadow = true; wall.position.set(0, 1.5, -6); scene.add(wall);
const ground = (look, guess) => { const m = new THREE.MeshStandardNodeMaterial(), pixel = property('float'), rough = property('float'), face = property('vec3');
  m.colorNode = Fn(() => { const at = positionWorld.xz.toVar(); pixel.assign(guess ? 1e-4 : fwidth(at).length()); if (!look) { rough.assign(.62); face.assign(vec3(0, 1, 0)); return vec4(.8, .85, .92, 1); } const s = snowNodes(TSL, look, kit).surface({ at, amount: 1, pixel }); rough.assign(s.roughness); face.assign(s.normal); return vec4(s.color, 1); })();
  m.roughnessNode = rough; m.normalNode = cameraViewMatrix.mul(vec4(face, 0)).xyz.normalize(); if (look) addSnowLight(THREE, TSL, m, { pixel, ...look }); const g = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000, 200, 200).rotateX(-Math.PI / 2), m); g.receiveShadow = true; return g; };
const grounds = { high: ground({}), low: ground({ quality: 'low' }), plain: ground(null), raw: ground({}, true), matt: ground({ sparkle: 0 }) }; for (const g of Object.values(grounds)) scene.add(g);
const shot = async (name, from = 0, move = 0) => { for (const [k, g] of Object.entries(grounds)) g.visible = k === name; const a = from * Math.PI / 180; sun.position.set(Math.sin(a) * 60, 32, -Math.cos(a) * 60); camera.position.set(move, 1.7, 4); camera.lookAt(move, .6, -4); R.setRenderTarget(rt); R.render(scene, camera); return read(); };
// what colour a place on the ground has in the picture, over a little square
const spot = (d, x, z, r = 3) => { const v = new THREE.Vector3(x, 0, z).project(camera), px = Math.round((v.x + 1) / 2 * W), up = Math.round((v.y + 1) / 2 * H), py = R.backend.isWebGPUBackend ? H - 1 - up : up; const s = [0, 0, 0]; let n = 0; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const k = ((py + j) * W + px + i) * 4; for (let c = 0; c < 3; c++) s[c] += d[k + c]; n++; } return s.map(v => v / n); };
out.light = {}; for (const name of ['high', 'low', 'plain']) { const d = await shot(name); out.light[name] = { shade: spot(d, 0, -4.2), sun: spot(d, 0, .5) }; }
// sparkle: only where the sun falls, and when one looks towards it
const spark = async from => { const a = await shot('high', from), b = await shot('matt', from); let n = 0, top = 0; for (let i = 0; i < a.length; i += 4) { const v = a[i] - b[i]; if (v > .05) n++; top = Math.max(top, v); } return [n, top, ...spot(a, 0, -4.2, 4).map((v, i) => v - spot(b, 0, -4.2, 4)[i])]; }; out.spark = [await spark(0), await spark(180)];
// creeping sideways by 3 cm a frame, a part of a pixel out there: the ground from 25 m on holds still. raw: the same snow that is not told how big a pixel is; plain: one white, where only the sun's own gloss moves
const creep = async name => { let was = await shot(name, 40), worst = 0, sum = 0, n = 0; for (let i = 1; i <= 8; i++) { const now = await shot(name, 40, i * .03); for (let y = 0; y < H; y++) { const up = R.backend.isWebGPUBackend ? H - 1 - y : y, v = (up + .5) / H * 2 - 1, far = new THREE.Vector3(0, v, .5).unproject(camera).sub(camera.position); const fall = far.y / far.z; if (fall < .004 || fall > 1.7 / 25) continue; for (let x = 0; x < W; x++) { const k = (y * W + x) * 4 + 1, e = Math.abs(now[k] - was[k]); worst = Math.max(worst, e); sum += e; n++; } } was = now; } return [worst, sum / n, n]; };
// a place without snow in a material that may have some: the light of any other material
{ const bare = (snowy) => { const m = new THREE.MeshStandardNodeMaterial({ roughness: .8 }), much = property('float'); m.colorNode = Fn(() => { much.assign(0); return vec4(.4, .3, .2, 1); })(); if (snowy) addSnowLight(THREE, TSL, m, { amount: much, pixel: .01 }); const g = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), m); g.receiveShadow = true; scene.add(g); return g; };
  grounds.soil = bare(false); grounds.thawed = bare(true); const a = await shot('soil'), b = await shot('thawed'); out.thawed = apart(a, b); for (const k of ['soil', 'thawed']) { scene.remove(grounds[k]); delete grounds[k]; } }
wall.visible = false; out.creep = { high: await creep('high'), raw: await creep('raw'), plain: await creep('plain') };
// the phone's shader has nothing of the fine work in it
const code = async g => (await R.debug.getShaderAsync(scene, camera, g)).fragmentShader; for (const g of Object.values(grounds)) g.visible = true; out.code = [/snowWave/.test(await code(grounds.high)), /snowWave/.test(await code(grounds.low)), (await code(grounds.high)).length, (await code(grounds.low)).length, (await code(grounds.plain)).length];
window.out = out;
} catch (e) { window.out = { error: e.stack || String(e) }; }
</script>`;
const srv = http.createServer(async (q, s) => { const u = q.url.split('?')[0]; if (u === '/') return s.writeHead(200, { 'content-type': 'text/html' }).end(page); try { const f = await readFile(u.startsWith('/three/') ? path.join(dir, u.slice(7)) : new URL('.' + u, root)); s.writeHead(200, { 'content-type': 'text/javascript' }).end(f); } catch { s.writeHead(404).end(); } }).listen(0); await new Promise(r => srv.once('listening', r));
const br = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const phone = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, RUNS = [['desktop', '', { viewport: { width: 1000, height: 640 } }], ['desktop-gl', '?gl', { viewport: { width: 1000, height: 640 } }], ['upright', '?gl', { viewport: { width: 390, height: 844 }, ...phone }], ['sideways', '?gl', { viewport: { width: 844, height: 390 }, ...phone }]];
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`), blue = c => c[2] / c[0];
try { for (const [name, how, shape] of RUNS) {
  const p = await br.newPage(shape), bad = []; p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/404|powerPreference|GPU stall|Instance dropped in popErrorScope/.test(m.text())) bad.push(m.text().slice(0, 900)); }); p.on('pageerror', e => bad.push(e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/${how}`); await p.waitForFunction('window.out', null, { timeout: 180000 }); const o = await p.evaluate('window.out'); if (process.env.SHOW) console.log(JSON.stringify(o, null, 1)); await p.close();
  assert.ok(!o.error && !bad.length, (o.error || '') + bad.join('\n')); if (how) assert.equal(o.webgpu, false); else if (!o.webgpu) console.log('snow: no WebGPU here, WebGL 2 instead');
  assert.ok(o.fuji < 2e-3, 'Mount Fuji keeps its colours: ' + o.fuji);
  assert.deepEqual(o.amount.slice(0, 2), [[0, 0], [1, 0]], 'none stays none, all stays all'); near(o.amount[2][0], .5, .04, 'patches keep the average'); assert.ok(o.amount[2][1] > .5, 'patches: ' + o.amount[2]); near(o.amount[3][0], .5, 1e-4, 'far'); near(o.amount[3][1], 0, 1e-4, 'far, no patches');
  assert.ok(o.near[0] > .15 && o.near[0] < .9, 'carved by the wind: ' + o.near); near(o.near[1], 0, .02, 'leans nowhere'); near(o.near[3], 0, .02, 'leans nowhere'); assert.ok(o.near[2] > .95);
  assert.ok(o.along[1] > o.along[0] * 1.2 && o.across[0] > o.across[1] * 1.2, 'ridges run with the wind: ' + o.along + ' / ' + o.across); assert.ok(o.loop < .05, 'a shape, not noise: ' + o.loop);
  assert.ok(o.rough[1] < o.rough[0] * 1.5, 'a kilometre away the ridges are as wide as near by: ' + o.rough);
  o.far.forEach((v, i) => near(v, [.6, .8, 0][i], 1e-4, 'far away the land keeps its normal')); near(o.bare, 0, 1e-6, 'no snow, no waves'); near(o.low, 0, 1e-6, 'phone: flat');
  for (const k of ['high', 'low']) { const { shade, sun } = o.light[k], plain = o.light.plain; assert.ok(blue(shade) > blue(sun) * 1.08, k + ': shadows are bluer than the sunlit snow: ' + blue(shade) + ' ' + blue(sun)); assert.ok(blue(shade) > blue(plain.shade) * 1.08, k + ': and bluer than a plain white'); assert.ok(shade[1] > plain.shade[1] * .7 && shade[1] < sun[1] * .8, k + ': still a shadow, and not a black one'); }
  assert.ok(o.spark[0][0] >= 5 && o.spark[0][1] > .2, 'sparkles towards the sun: ' + o.spark[0]); assert.ok(o.spark[1][0] < o.spark[0][0] / 4, 'hardly with the sun behind: ' + o.spark[1]); for (const s of o.spark) for (const v of s.slice(2)) near(v, 0, 1e-5, 'never in a shadow');
  near(o.thawed, 0, 1e-5, 'no snow, the light of any other ground');
  assert.ok(o.creep.high[2] > 500 && o.creep.high[0] < o.creep.plain[0] + .02 && o.creep.high[1] < o.creep.plain[1] + .0005 && o.creep.high[1] < o.creep.raw[1] / 5, 'the far snow holds still: ' + JSON.stringify(o.creep));
  assert.deepEqual(o.code.slice(0, 2), [true, false], 'phone: nothing of the fine work');
  console.log('snow', name, o.webgpu ? 'WebGPU' : 'WebGL 2', 'ok');
} } finally { await br.close(); srv.close(); }
