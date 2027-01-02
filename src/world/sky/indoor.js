/* Indoor lighting without a single real-time lamp: how bright and what colour each spot is gets worked out once while the scene is
 * built and is multiplied into the colours of floors, walls and furniture. Phones can then show a street with forty chandeliers. */
import { clamp01, smoothCurve } from '../../base/math.js';

/**
 * @param {object} o
 *   ambient(level) -> [r, g, b]   light where no lamp reaches
 *   reach    metres; lamps further away do nothing
 *   spread   metres at which a lamp has lost half its strength
 *   leak     share of the light that gets into another room (rooms are whatever `room` you pass; undefined = no walls)
 * @returns {{add(lamp), at(x, z, level, room)}}   lamp = {x, z, level, room, power, color: [r, g, b]}
 */
export function createLampLight({ ambient, reach = 9.5, spread = 1.8, leak = 0.4 }) {
  const levels = new Map(), far = reach * reach, half = spread * spread;
  return {
    add(lamp) { const l = { level: 0, power: 1, color: [1, 1, 1], ...lamp }; if (!levels.has(l.level)) levels.set(l.level, []); levels.get(l.level).push(l); return l; },
    /** Add first, ask later: lamps added after a question do not change earlier answers. */
    at(x, z, level = 0, room = undefined) {
      const c = [...ambient(level)];
      for (const l of levels.get(level) || []) {
        const q = (l.x - x) ** 2 + (l.z - z) ** 2; if (q > far) continue;
        const k = l.power * (room === undefined || l.room === undefined || l.room === room ? 1 : leak) / (1 + q / half);
        for (let i = 0; i < 3; i++) c[i] += l.color[i] * k;
      }
      return c;
    },
  };
}

/**
 * Something for brass, marble and glass to reflect: a small made-up room with a few bright lamps. Without it metal looks black.
 * Use the result as scene.environment. Colours are ordinary CSS colours.
 */
export function roomReflection(THREE, renderer, { wall = '#5a4632', lamp = '#ffdca8', power = 9 } = {}) {
  const scene = new THREE.Scene(), box = new THREE.BoxGeometry(1, 1, 1), used = [];
  const lin = c => { const k = new THREE.Color(c); return k.convertSRGBToLinear && !('SRGBColorSpace' in THREE) ? k.convertSRGBToLinear() : k; };
  const add = (c, x, y, z, w, h, d, k = 1) => { const m = new THREE.MeshBasicMaterial({ color: lin(c).multiplyScalar(k), side: THREE.DoubleSide }), o = new THREE.Mesh(box, m); used.push(m); o.position.set(x, y, z); o.scale.set(w, h, d); scene.add(o); };
  add(wall, 0, 0, 0, 20, 10, 20);
  for (const [x, z] of [[-5, -4], [5, -4], [-5, 4], [5, 4], [0, 0]]) add(lamp, x, 4.6, z, 1.6, .2, 1.6, power);
  add(lamp, -9.7, 0, 0, .1, 3, 5, power * .28); add(lamp, 9.7, 0, 3, .1, 3, 5, power * .28);
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(scene, .03).texture;
  p.dispose(); box.dispose(); used.forEach(m => m.dispose()); return t;
}

/* ---- What brushed steel and polished floors mirror, without drawing the room again every frame (WebGPURenderer and its WebGL 2 fallback, TSL).
 * createRoomProbe      the room around one point, drawn once into a small cube; every pixel then looks into it from where it really is, so lamps and doors stand where they belong
 * createWearPicture    use: brush lines, scratches, smears, dents, one small picture worked out while loading
 * indoorReflectNodes   the shader. Opt in: `quality: 'off'` or no probe gives {} and the material is the one it was
 *                      brushedSteel and floorSheen are looks with numbers of their own; pbrReflect mirrors by the roughness and metalness the material already has */

/** Lengths in metres, angles in radians, strengths 0 to 1 and above. All can be given over, and apart from quality and taps each may be a TSL node.
 *  taps: how often the room is looked at; off: never. haze: how blurred all ways; spread: how much further across the brush lines (steel) or towards the eye (floor).
 *  lights: how much real lights shine on the steel besides; 0 if the lamps are in the picture of the room already, or each shows twice */
export const INDOOR_REFLECT = {
  quality: 'high',
  steel: {
    taps: { high: 7, low: 4 }, tint: [.66, .66, .65], haze: .012, spread: .1, roughness: .34, strength: 1, lights: 1,
    brush: .4, brushSize: .4,                                 // lines: how much they show; what one picture covers
    wear: 1, wearSize: 1.3, scratch: .6, smear: .4, dent: .006, soil: [.84, .815, .77],   // wear goes over the next three; dent is an angle
    foot: 1.2, footHeight: .35, hand: .6, handHeight: [1.15, .35],   // more of it along the floor, and where hands reach: [middle, half as wide]
  },
  floor: { taps: { high: 3, low: 1 }, tint: [1, 1, 1], haze: .02, spread: .04, facing: .06, grazing: .6, strength: 1, wear: .6, wearSize: 2.6 },   // facing, grazing: share mirrored looking straight down, and along it
  // pbrReflect. taps 2: blurred the way three.js blurs scene.environment; 1: one look into the room, coarser and with nothing more on the graphics card
  pbr: { taps: { high: 2, low: 1 }, tint: [1, 1, 1], strength: 1, ambient: 0 },   // ambient: how much the room also lights what is not metal, in place of scene.environment
};

/**
 * The room as seen from one point, for the two below. Nothing is drawn until capture(), and nothing again after it until it is called again (another lamp, a door that stays open).
 * @param {object} THREE      three/webgpu
 * @param {object} renderer   WebGPURenderer, after init()
 * @param {object} o
 *   min, max   corners of the room, [x, y, z] in metres in the world, walls square to the axes: what is seen is laid on this box. One probe per room; a long passage wants several
 *   at         where from (the middle); keep it clear of furniture
 *   size       texels a side of each of the six pictures (128): 1 MB of the graphics card, 256 is 4.2 MB
 *   near, far  of the camera (.05, 200)
 * @returns {object|null} null if this three.js cannot: the materials then stay as they were. Else { texture, min, max, at, size, capture, dispose }
 *   capture(scene, { instead })   instead: [[mesh, material or null], ...]: what those wear while the picture is taken, null = not in it.
 *                                 Whatever mirrors this probe has to be in the list: a picture cannot be read while it is drawn
 */
export function createRoomProbe(THREE, renderer, { min, max, at = min.map((v, i) => (v + max[i]) / 2), size = 128, near = .05, far = 200 } = {}) {
  if (!THREE.CubeRenderTarget || !THREE.CubeCamera || !renderer.isWebGPURenderer) { console.warn('createRoomProbe: needs three/webgpu and a WebGPURenderer: left as it was'); return null; }
  if (!min.every((v, i) => v < max[i])) throw new Error('createRoomProbe: min has to be below max');
  const target = new THREE.CubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }), eye = new THREE.CubeCamera(near, far, target);
  target.texture.name = 'room'; eye.position.set(...at);
  // what CubeCamera.update does, but the blurred sizes are made after every side: older ones (r183) leave them out when that is put off to the last
  const sixWays = scene => {
    eye.updateMatrixWorld(); if (eye.coordinateSystem !== renderer.coordinateSystem) { eye.coordinateSystem = renderer.coordinateSystem; eye.updateCoordinateSystem(); }
    const was = [renderer.getRenderTarget(), renderer.getActiveCubeFace(), renderer.getActiveMipmapLevel()], xr = renderer.xr.enabled; renderer.xr.enabled = false;
    try { eye.children.forEach((camera, side) => { renderer.setRenderTarget(target, side); renderer.render(scene, camera); }); } finally { renderer.setRenderTarget(...was); renderer.xr.enabled = xr; }
  };
  return {
    texture: target.texture, min, max, at, size,
    capture(scene, { instead = [] } = {}) {
      const was = instead.map(([mesh]) => [mesh, mesh.material, mesh.visible]);
      try { for (const [mesh, material] of instead) if (material) mesh.material = material; else mesh.visible = false; sixWays(scene); } finally { for (const [mesh, material, visible] of was) { mesh.material = material; mesh.visible = visible; } }
      target.texture.needsPMREMUpdate = true;   // the blurred copy pbrReflect reads is made again from the new picture
    },
    dispose() { target.dispose(); },
  };
}

/**
 * Signs of use, one picture for the whole game. It repeats without a seam. R brush lines along u (128 on average), G scratches (0 = none), B smears, A how the sheet leans along u (128 = flat).
 * @param {object} THREE
 * @param {object} [o]   size: texels a side, a power of two (512: 1.4 MB of the graphics card; 256 for phones); scratches: how many; seed
 * @returns a THREE.DataTexture; call its dispose() when nothing uses it any more
 */
export function createWearPicture(THREE, { size: n = 512, scratches = 150, seed = 7 } = {}) {
  if (!(n >= 64 && n <= 2048 && (n & (n - 1)) === 0)) throw new Error('createWearPicture: size is a power of two, 64 to 2048');
  let s = seed >>> 0; const chance = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  // smooth chance on a grid of w by h that closes on itself, added to `out`
  const noise = (out, w, h, much) => {
    const grid = Float32Array.from({ length: w * h }, () => chance() * 2 - 1);
    for (let y = 0; y < n; y++) { const v = y * h / n, j = Math.floor(v), q = smoothCurve(v - j), a = j * w, b = (j + 1) % h * w; for (let x = 0; x < n; x++) { const u = x * w / n, i = Math.floor(u), k = (i + 1) % w, p = smoothCurve(u - i); out[y * n + x] += much * ((grid[a + i] * (1 - p) + grid[a + k] * p) * (1 - q) + (grid[b + i] * (1 - p) + grid[b + k] * p) * q); } }
  };
  const even = a => { let m = 0, d = 0; for (const v of a) m += v / a.length; for (const v of a) d += (v - m) ** 2 / a.length; d = Math.sqrt(d) || 1; return a.map(v => (v - m) / d); }, blank = () => new Float32Array(n * n);
  let lines = blank(), smears = blank(), high = blank(); const cuts = blank();
  noise(lines, 3, n, 1); noise(lines, 5, n / 2, .8); noise(lines, 2, n / 8, .7); noise(lines, 2, n / 32, .5); lines = even(lines);
  noise(smears, 2, 3, 1); noise(smears, 5, 7, .8); noise(smears, 13, 11, .5); noise(smears, 61, 29, .35); noise(smears, 128, 128, .25); smears = even(smears);
  noise(high, 3, 2, 1); noise(high, 6, 4, .3); high = even(high);
  // most scratches run about with the brush, some go anywhere; a little bent, fading out at the ends. Fainter in a small picture, where a line is wider
  for (let i = 0; i < scratches; i++) {
    const along = chance() < .6, long = (.03 + .3 * chance() ** 3) * n, deep = (.25 + .75 * chance() ** 2) * Math.min(1, n / 512) ** .7; let x = chance() * n, y = chance() * n, turn = along ? (chance() - .5) * .35 : chance() * Math.PI * 2; const bend = (chance() - .5) * 1.2 / long;
    for (let t = 0; t < long; t += .5) { const k = deep * Math.sin(Math.PI * t / long) ** .5, x0 = Math.floor(x), y0 = Math.floor(y), p = x - x0, q = y - y0; for (const [dx, dy, w] of [[0, 0, (1 - p) * (1 - q)], [1, 0, p * (1 - q)], [0, 1, (1 - p) * q], [1, 1, p * q]]) { const j = (y0 + dy & n - 1) * n + (x0 + dx & n - 1); cuts[j] = Math.max(cuts[j], k * w); } x += Math.cos(turn) * .5; y += Math.sin(turn) * .5; turn += bend * .5; }
  }
  const lean = even(high.map((_, i) => { const y = i - i % n, x = i - y; return high[y + (x + 1) % n] - high[y + (x + n - 1) % n]; }));
  const data = new Uint8Array(n * n * 4), byte = v => Math.round(Math.max(0, Math.min(255, v)));
  for (let i = 0; i < n * n; i++) { data[4 * i] = byte(128 + 42 * lines[i]); data[4 * i + 1] = byte(255 * cuts[i]); data[4 * i + 2] = byte(255 * clamp01(.5 + .3 * smears[i])); data[4 * i + 3] = byte(128 + 42 * lean[i]); }
  const t = new THREE.DataTexture(data, n, n); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; t.name = 'wear'; return t;
}

/**
 * Both give the slots of a MeshStandardNodeMaterial to fill: Object.assign(material, brushedSteel({ probe, picture })). With quality 'off', strength 0 or no probe: {}, nothing changes.
 * @param {object} TSL   three/tsl
 * @returns {object}
 *   brushedSteel(input, options) -> { colorNode, metalnessNode, roughnessNode, emissiveNode, envNode }   the whole look; envNode is black, for the probe takes the place of scene.environment here
 *     probe     createRoomProbe(), or { texture, min, max, at, size } with a cube picture of your own
 *     picture   createWearPicture(); without it clean and even
 *     grain     which way it was brushed: 'level' (what is mirrored is drawn out up and down), 'up' (drawn out sideways), or a unit vec3 node in the world that lies in the surface
 *     place     vec2 node: metres along and across the brush lines. Left out it comes from the world: for what moves (doors) or is round (columns) give your own
 *     normal    unit vec3 node in the world (the geometry's)
 *     height    metres above the floor (from the bottom of the probe's box)
 *     color     vec3 node to multiply the metal with: wallGrime of `grime`, lamp light painted on
 *   floorSheen(input, options) -> { emissiveNode }   added to what the floor is already
 *     probe, picture, normal   as above
 *     gloss     number or node (1): less where it is rough or dirty: 1 minus the roughness of its picture, 0 in the joints
 *     emissive  what the material gives off already
 *   pbrReflect(input, options) -> { emissiveNode, envNode }   for any MeshStandard- or MeshPhysicalNodeMaterial, nothing to set per material: how sharp comes from its roughness,
 *     how strong and what colour from its metalness and colour, maps included; more at a slant. envNode is black: the probe takes the place of scene.environment
 *     probe     as above
 *     normal    unit vec3 node in the world (the material's, with its normal map)
 *     emissive  what the material gives off already (its own emissive, emissiveIntensity and emissiveMap)
 *   roomLook(probe, { position, direction, cone }) -> vec3   one look into the room along a unit direction, `cone` radians wide. For looks of your own
 *   options     INDOOR_REFLECT.steel, .floor or .pbr by name, and quality: 'high' | 'low' | 'off'
 */
export function indoorReflectNodes(TSL) {
  const { Fn, float, vec2, vec3, mix, step, smoothstep, texture, cubeTexture, uniform, positionWorld, cameraPosition, normalWorldGeometry, faceDirection } = TSL;
  const own = new WeakMap(), three = v => Array.isArray(v) ? vec3(...v) : vec3(v);
  // numbers of a room are uniforms: rooms of the same kind share one shader
  const room = probe => { if (!own.has(probe)) { const live = v => uniform(vec3(...v)); own.set(probe, { min: live(probe.min), max: live(probe.max), at: live(probe.at), size: uniform(probe.size) }); } return own.get(probe); };
  // where a line meets the walls: how far that is, and which way it lies from the point the picture was taken from
  const meet = (probe, position, direction) => {
    const r = room(probe), p = vec3(position), d = vec3(direction).toVar(), on = step(vec3(0), d).toVar();   // 1 where it goes up an axis, 0 down. Not select(): in r183 that decides for all three at once
    const walls = mix(r.min, r.max, on).sub(p).div(d.abs().max(1e-5).mul(on.mul(2).sub(1))).toVar(), far = walls.x.min(walls.y).min(walls.z).max(0).toVar(), to = p.add(d.mul(far)).sub(r.at).toVar();
    return { r, far, to };
  };
  const roomLook = (probe, { position = positionWorld, direction, cone = 0 }) => {
    const { r, far, to } = meet(probe, position, direction);
    // wider the further it goes: sharp where a thing touches the floor
    const texels = float(cone).mul(far).div(to.length().max(.05)).mul(r.size);
    return cubeTexture(probe.texture, to).level(texels.max(1).log2().min(r.size.log2().sub(2))).rgb;
  };
  // looks spread over `spread` along `axis`, the middle ones counting most
  const drawnOut = (probe, { taps, position, normal, eye, axis, spread, cone, shift = 0 }) => {
    let sum = vec3(0), all = 0; const apart = taps > 1 ? 3.2 / (taps - 1) : 0, wide = float(cone).add(float(spread).mul(taps > 1 ? apart * .9 : 1.6)).toVar();
    for (let i = 0; i < taps; i++) {
      const s = i * apart - (taps > 1 ? 1.6 : 0), w = Math.exp(-s * s / 2), n = normal.add(axis.mul(float(spread).mul(s).add(shift))).normalize(), d = eye.sub(n.mul(eye.dot(n).mul(2))).toVar();
      const out = d.sub(normal.mul(d.dot(normal).min(0))).normalize();   // never into the surface
      sum = sum.add(roomLook(probe, { position, direction: out, cone: wide }).mul(w)); all += w;
    }
    return sum.div(all);
  };
  const pick = (kind, options) => { const o = { quality: INDOOR_REFLECT.quality, ...INDOOR_REFLECT[kind], ...options }; if (o.quality !== 'off' && !(typeof o.taps === 'number' ? o.taps : o.taps[o.quality])) throw new Error(`${kind}: no quality ${o.quality}`); return o; };
  const off = (o, probe) => o.quality === 'off' || o.strength === 0 || !probe, often = o => typeof o.taps === 'number' ? o.taps : o.taps[o.quality];

  function brushedSteel({ probe, picture, grain = 'level', place, normal = normalWorldGeometry.mul(faceDirection), height, color = vec3(1) } = {}, options) {
    const o = pick('steel', options); if (off(o, probe)) return {};
    const r = room(probe), N = vec3(normal).normalize().toVar(), up = vec3(0, 1, 0);
    const along = (grain === 'level' ? up.cross(N).add(vec3(1e-5, 0, 0)) : grain === 'up' ? up.sub(N.mul(N.y)).add(vec3(1e-5, 0, 0)) : vec3(grain)).normalize().toVar(), across = N.cross(along).toVar();
    const here = positionWorld.sub(r.at), at = (place ? vec2(place) : vec2(here.dot(along), here.dot(across))).toVar(), high = height === undefined ? positionWorld.y.sub(r.min.y) : float(height);
    let line = float(0), cut = float(0), smear = float(0), lean = float(0);
    if (picture) {
      const wide = texture(picture, at.div(o.wearSize)).toVar(), fine = o.quality === 'low' ? wide : texture(picture, at.div(o.brushSize).add(vec2(.37, .61))).toVar();
      const foot = smoothstep(0, float(o.footHeight), high).oneMinus().mul(o.foot), hand = smoothstep(0, float(o.handHeight[1]), high.sub(o.handHeight[0]).abs()).oneMinus().mul(o.hand), more = foot.add(hand).add(1).mul(o.wear).toVar();
      line = fine.r.sub(128 / 255).mul(2).mul(o.brush).toVar(); lean = wide.a.sub(128 / 255).mul(6).mul(o.dent).mul(o.wear);
      cut = (o.quality === 'low' ? wide.g : wide.g.max(fine.g.mul(wide.b))).mul(more).mul(o.scratch).min(1).toVar();
      smear = smoothstep(.3, 1, wide.b).mul(more).mul(o.smear).min(1).toVar();
    }
    const soil = mix(vec3(1), three(o.soil), smear).mul(line.mul(.35).add(1)).mul(three(color)).toVar();
    const reflection = Fn(() => {
      const eye = positionWorld.sub(cameraPosition).normalize().toVar(), n = N.add(along.mul(lean)).normalize().toVar(), edge = n.dot(eye).abs().oneMinus().clamp(0, 1).pow(5);
      const seen = drawnOut(probe, { taps: often(o), position: positionWorld, normal: n, eye, axis: across, spread: o.spread, cone: float(o.haze).add(cut.mul(.25)).add(smear.mul(.08)), shift: line.mul(o.spread).mul(.5) });
      return seen.mul(mix(three(o.tint), vec3(1), edge)).mul(soil).mul(cut.mul(.7).add(1)).mul(o.strength);
    })();
    return { colorNode: three(o.tint).mul(soil).mul(o.lights), metalnessNode: float(1), roughnessNode: float(o.roughness).add(cut.mul(.25)).add(smear.mul(.15)).clamp(.05, 1), emissiveNode: reflection, envNode: vec3(0) };
  }

  function floorSheen({ probe, picture, normal = normalWorldGeometry.mul(faceDirection), gloss = 1, emissive } = {}, options) {
    const o = pick('floor', options); if (off(o, probe)) return {};
    const reflection = Fn(() => {
      const r = room(probe), N = vec3(normal).normalize().toVar(), eye = positionWorld.sub(cameraPosition).normalize().toVar(), down = eye.dot(N).toVar(), axis = eye.sub(N.mul(down)).add(vec3(1e-5, 0, 0)).normalize().toVar();
      let dull = float(0);
      if (picture) { const w = texture(picture, positionWorld.xz.sub(r.at.xz).div(o.wearSize)).toVar(); dull = smoothstep(.25, .85, w.b).mul(.7).add(w.g.mul(.6)).mul(o.wear).clamp(0, 1).toVar(); }
      const share = mix(float(o.facing), float(o.grazing), down.abs().oneMinus().clamp(0, 1).pow(5));
      return drawnOut(probe, { taps: often(o), position: positionWorld, normal: N, eye, axis, spread: o.spread, cone: float(o.haze).mul(dull.mul(1.5).add(1)) }).mul(three(o.tint)).mul(share).mul(dull.mul(.6).oneMinus()).mul(gloss).mul(o.strength);
    })();
    return { emissiveNode: emissive ? vec3(emissive).add(reflection) : reflection };
  }
  function pbrReflect({ probe, normal = TSL.normalWorld, emissive = TSL.materialEmissive } = {}, options) {
    const o = pick('pbr', options); if (off(o, probe)) return {};
    const { roughness, metalness, diffuseColor, specularColor, specularColorBlended, diffuseContribution, pmremTexture, vec4, exp2 } = TSL, soft = often(o) > 1 && !!pmremTexture;
    // the room along a direction, as blurred as `rough` makes it
    const look = (direction, rough) => {
      if (!soft) return roomLook(probe, { direction, cone: rough.mul(rough).mul(.8) });
      const { far, to } = meet(probe, positionWorld, direction);
      return pmremTexture(probe.texture, to.normalize(), rough.mul(far.div(to.length().max(.05)).clamp(.2, 1).sqrt()));   // sharper close to what is mirrored
    };
    const reflection = Fn(() => {
      // what the material has worked out for this pixel, maps and all (r183 does not give out the last two)
      const f0 = specularColorBlended || mix(specularColor, diffuseColor.rgb, metalness), N = vec3(normal).normalize().toVar(), eye = positionWorld.sub(cameraPosition).normalize().toVar(), facing = N.dot(eye.negate()).clamp(0, 1).toVar();
      const mirrored = eye.sub(N.mul(eye.dot(N).mul(2))), direction = mix(mirrored, N, roughness.mul(roughness).mul(roughness).mul(roughness)).normalize();   // rough surfaces lean to where they face, as in three.js
      // share mirrored, by angle and roughness, with no picture to read for it (Karis, "Physically Based Shading on Mobile")
      const a = vec4(-1, -.0275, -.572, .022).mul(roughness).add(vec4(1, .0425, 1.04, -.04)), b = a.x.mul(a.x).min(exp2(facing.mul(-9.28))).mul(a.x).add(a.y), share = vec2(-1.04, 1.04).mul(b).add(a.zw);
      let light = look(direction, roughness).mul(f0.mul(share.x).add(share.y)).mul(three(o.tint));
      if (o.ambient !== 0) light = light.add(look(N, float(1)).mul(diffuseContribution || diffuseColor.rgb.mul(metalness.oneMinus())).mul(o.ambient));
      return light.mul(o.strength);
    })();
    return { emissiveNode: vec3(emissive).add(reflection), envNode: vec3(0) };
  }
  return { brushedSteel, floorSheen, pbrReflect, roomLook };
}
