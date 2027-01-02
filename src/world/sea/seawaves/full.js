/* The whole sea on the graphics card (WebGPU, compute shaders): every wave of four patches, 128 x 128 points each, added up with an inverse FFT once per frame,
 * and foam that stays behind where crests break. The patches repeat at lengths that do not fit into one another, so the sea does not.
 *
 * Ported to TSL from web-ocean (https://github.com/Noniv/web-ocean, js/wgsl/sim.js: SIM_EVOLVE, FFT_ROWS, FFT_COLS, FOAM_UPDATE; js/wgsl/ocean.js: how the patches
 * are read by vertices and pixels): MIT License, Copyright (c) 2026 Maksymilian Dendura, full text in NOTICE and, in short, at the top of spectrum.js. */
import { CELLS, LOOP, PATCHES, breaking, patchPlaces, steepnessOf } from './spectrum.js';

/** Has this three.js and this renderer what fullWaves() needs? Before r183 a level of an array of textures cannot be read (textureSampleLevel is written without the layer) */
export const canRunFull = (THREE, TSL, renderer) => !!(renderer?.backend?.isWebGPUBackend && parseInt(THREE.REVISION) >= 183 && THREE.StorageArrayTexture && TSL.workgroupArray && TSL.workgroupBarrier && TSL.computeKernel);

export function fullWaves(THREE, TSL, o, rich = false) {
  const { Fn, If, attributeArray, instancedArray, instanceIndex, invocationLocalIndex, workgroupId, workgroupArray, workgroupBarrier, textureStore, texture, uniform, uvec2, int, uint, float, vec2, vec4, cos, sin, exp, mix, smoothstep } = TSL;
  const N = CELLS, C = PATCHES.length, BITS = Math.log2(N), HALF = N / 2, all = N * N * C;
  const time = uniform(0), chop = uniform(1);
  const places = attributeArray(patchPlaces(o.seed), 'vec4').toReadOnly(), startData = new Float32Array(all * 4), start = attributeArray(startData, 'vec4').toReadOnly();
  const A = instancedArray(all, 'vec4'), B = instancedArray(all, 'vec4');
  const made = (name, size, layers) => {
    const t = layers ? new THREE.StorageArrayTexture(size, size, layers) : new THREE.StorageTexture(size, size);
    t.name = name; t.type = THREE.HalfFloatType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = t.mipmapsAutoUpdate = true; return t;
  };
  const moved = made('seaMoved', N, C), sloped = made('seaSloped', N, C);

  const times = (a, b) => vec2(a.x.mul(b.x).sub(a.y.mul(b.y)), a.x.mul(b.y).add(a.y.mul(b.x))), timesI = a => vec2(a.y.negate(), a.x);
  // what each wave is at this moment, and two real fields packed into one complex one
  const evolve = Fn(() => {
    const at = places.element(instanceIndex).toVar(), H = start.element(instanceIndex).toVar(), turn = at.z.mul(time).toVar(), c = cos(turn).toVar(), s = sin(turn).toVar();
    const h = times(H.xy, vec2(c, s.negate())).add(times(H.zw, vec2(c, s))).toVar(), ih = timesI(h).toVar(), kx = at.x, kz = at.y, pull = chop.mul(at.w).toVar();
    A.element(instanceIndex).assign(vec4(ih.mul(pull.mul(kx)).add(timesI(ih.mul(pull.mul(kz)))), h.add(timesI(h.mul(pull.mul(kx).mul(kz).negate())))));
    B.element(instanceIndex).assign(vec4(ih.mul(kx).add(timesI(ih.mul(kz))), h.mul(pull.mul(kx).mul(kx).negate()).add(timesI(h.mul(pull.mul(kz).mul(kz).negate())))));
  })().compute([all / 64, 1, 1], [64]);

  // One row or column per group of 64: in, its bits in backward order, seven rounds of butterflies, out
  const backward = i => i.mul(0x0802).bitAnd(0x22110).bitOr(i.mul(0x8020).bitAnd(0x88440)).mul(0x10101).shiftRight(uint(16)).bitAnd(0xff).shiftRight(uint(8 - BITS));
  const transform = (place, out) => Fn(() => {
    const a = workgroupArray('vec4', N), b = workgroupArray('vec4', N), one = invocationLocalIndex.toVar(), two = one.add(HALF).toVar();
    const load = e => { const from = place(e).toVar(), to = backward(e).toVar(); a.element(to).assign(A.element(from)); b.element(to).assign(B.element(from)); };
    load(one); load(two); workgroupBarrier();
    for (let round = 0; round < BITS; round++) {
      const half = 1 << round, pos = one.bitAnd(uint(half - 1)).toVar(), i = one.shiftRight(uint(round)).shiftLeft(uint(round + 1)).add(pos).toVar(), j = i.add(uint(half)).toVar();
      const angle = float(pos).mul(Math.PI / half).toVar(), w = vec2(cos(angle), sin(angle)).toVar();
      for (const list of [a, b]) { const low = list.element(i).toVar(), high = list.element(j).toVar(), t = vec4(times(high.xy, w), times(high.zw, w)).toVar(); list.element(i).assign(low.add(t)); list.element(j).assign(low.sub(t)); }
      workgroupBarrier();
    }
    for (const e of [one, two]) out(e, a.element(e).toVar(), b.element(e).toVar());
  })().compute([N * C, 1, 1], [HALF]);
  const line = workgroupId.x, rowPlace = e => line.mul(N).add(e), columnPlace = e => line.div(N).mul(N).add(e).mul(N).add(line.mod(N));
  const rows = transform(rowPlace, (e, a, b) => { A.element(rowPlace(e)).assign(a); B.element(rowPlace(e)).assign(b); });
  const columns = transform(columnPlace, (e, a, b) => {
    const at = uvec2(line.mod(N), e), layer = int(line.div(N));
    // set on the node itself: .depth() would make another one, and the first is already in the shader
    textureStore(moved, at, vec4(a.x, a.z, a.y, a.w)).depthNode = layer; textureStore(sloped, at, b).depthNode = layer;
  });

  // Foam lies on the water of a square round the player, made where the crests of all patches together fold over, and fades in seconds
  const F = o.foamCells, fine = o.foamArea / F, foamPicture = made('seaFoam', F), foamLeft = instancedArray(F * F, rich ? 'vec4' : 'vec2');
  // cells are counted over the whole sea and laid into the picture going round and round; only differences go to the card, so a place far from [0, 0] is as exact as any
  const corner = uniform(new THREE.Vector2()), gone = uniform(new THREE.Vector2(F, F)), step = uniform(0), fold = uniform(new THREE.Vector2(.6, 2)), cornerIn = PATCHES.map(() => uniform(new THREE.Vector2()));
  const folding = J => fold.x.sub(J).mul(fold.y).clamp(0, 1);
  // where nothing is known of what went before, old foam is guessed from the crests that stand there now: wider than what breaks, and thinner
  const wider = (J, by, slow) => fold.x.add(float(by).div(fold.y)).sub(J).mul(fold.y).mul(slow).clamp(0, 1), guess = J => wider(J, 2.1, .35).mul(.5);
  const foamKernel = Fn(() => {
    const cell = vec2(float(instanceIndex.mod(F)), float(instanceIndex.div(F))), from = cell.sub(corner).add(F).mod(F).toVar(), at = from.add(.5).mul(fine).toVar();
    const jxx = float(1).toVar(), jzz = float(1).toVar(), jxz = float(0).toVar();
    for (let c = 0; c < C; c++) { const level = Math.max(0, Math.log2(fine * N / PATCHES[c])), uv = at.div(PATCHES[c]).add(cornerIn[c]).toVar(), s = texture(sloped, uv).level(level).depth(c); jxx.addAssign(s.z); jzz.addAssign(s.w); jxz.addAssign(texture(moved, uv).level(level).depth(c).w); }
    const J = jxx.mul(jzz).sub(jxz.mul(jxz)).toVar(), now = folding(J).toVar(), left = foamLeft.element(instanceIndex).toVar(), was = from.add(gone).toVar();
    // the square has moved on: what was not in it before starts clean
    If(was.x.lessThan(0).or(was.y.lessThan(0)).or(was.x.greaterThanEqual(F)).or(was.y.greaterThanEqual(F)), () => { left.assign(rich ? vec4(0, 0, guess(J), 0) : vec2(0)); });
    const old = left.x.mul(exp(step.mul(-.22))).max(now).add(now.mul(step)).min(1.5), fresh = left.y.mul(exp(step.mul(-1.6))).max(now), next = vec2(old, fresh).toVar();
    // The thin film that is left long after: a crest runs over the water much faster than the water itself goes, so what it leaves is a trail along the wind
    const film = rich ? left.z.mul(exp(step.mul(-.06))).add(now.mul(step).mul(1.8).mul(left.z.oneMinus())).clamp(0, 1).toVar() : float(0);
    foamLeft.element(instanceIndex).assign(rich ? vec4(next, film, 0) : next); textureStore(foamPicture, uvec2(instanceIndex.mod(F), instanceIndex.div(F)), vec4(next, film, 1));
  })().compute([F * F / 64, 1, 1], [64]);

  // ---- for the materials. `shift`: where the game's [0, 0] lies in each patch, so that an origin that moves does not move the sea
  const foamAt = uniform(new THREE.Vector2()), foamShift = uniform(new THREE.Vector2()), shift = PATCHES.map(() => uniform(new THREE.Vector2())), uvOf = (at, c) => at.div(PATCHES[c]).add(shift[c]);
  /** In a vertex: how far the water has moved from its place of rest. `spacing`: metres between the points of the mesh; waves too short for it are left out */
  const offset = (at, spacing) => {
    const sum = vec4(0).toVar(), wide = float(spacing).max(.01).toVar();
    for (let c = 0; c < C; c++) { const level = wide.mul(N / PATCHES[c]).log2().add(.5).max(0).toVar(); sum.addAssign(texture(moved, uvOf(at, c)).level(level).depth(c).mul(level.lessThan(BITS).select(1, 0))); }
    return sum.xyz;
  };
  /** In a pixel: slopes, and how much white water there is. `kept`, only with streaks: the share of the slopes that this pixel still sees. Far off the crests are
   *  averaged out of the pictures, so what turns white is measured by what is left, or the sea would be clean from a hundred metres on */
  const surface = (at, share, kept) => {
    const sum = vec4(0).toVar(); for (let c = 0; c < C; c++) sum.addAssign(texture(sloped, uvOf(at, c)).depth(c));
    sum.mulAssign(share);
    const jx = sum.z.add(1).toVar(), jz = sum.w.add(1).toVar(), slope = vec2(sum.x.div(jx.max(.25)), sum.y.div(jz.max(.25)));
    // outside the square only what breaks at this moment
    const away = at.sub(foamAt).abs().toVar(), inside = smoothstep(o.foamArea * .36, o.foamArea * .48, away.x.max(away.y)).oneMinus(), left = texture(foamPicture, at.div(o.foamArea).add(foamShift)).toVar();
    if (!rich) return { slope, foam: mix(folding(jx.mul(jz)).mul(.8), left.x.add(left.y.mul(.5)), inside).mul(share) };
    const fold1 = jx.mul(jz).oneMinus().div(kept.max(.12)).oneMinus().toVar(), far = wider(fold1, .7, 1.3), trail = guess(fold1);
    return { slope, foam: mix(far, left.x.add(left.y.mul(.5)), inside).mul(share), film: mix(trail, left.z, inside).mul(share) };
  };
  const rest = v => v - Math.floor(v), mod = (v, n) => v - Math.floor(v / n) * n; // point 0 of a transform lies in the middle of texel 0, half a texel in
  const middle = .5 / N; let before = null, foamy = true;
  return {
    offset, surface,
    change(waves, o) { startData.set(waves.start); start.value.needsUpdate = true; chop.value = o.choppiness; fold.value.set(...breaking(o, steepnessOf(waves.found, fine * 2))); foamy = o.foam > 0; },
    update(renderer, seconds, dt, x, z, ox, oz) {
      time.value = seconds % LOOP; step.value = Math.min(.1, dt);
      PATCHES.forEach((size, c) => shift[c].value.set(rest(ox / size) + middle, rest(oz / size) + middle));
      renderer.compute([evolve, rows, columns]);
      if (!foamy) return;
      const cx = Math.round((x + ox) / fine) - F / 2, cz = Math.round((z + oz) / fine) - F / 2, far = v => Math.max(-F, Math.min(F, v));
      if (before) gone.value.set(far(cx - before[0]), far(cz - before[1])); before = [cx, cz];
      corner.value.set(mod(cx, F), mod(cz, F)); PATCHES.forEach((size, c) => cornerIn[c].value.set(rest(cx * fine / size) + middle, rest(cz * fine / size) + middle));
      foamAt.value.set(x, z); foamShift.value.set(rest(ox / o.foamArea), rest(oz / o.foamArea));
      renderer.compute(foamKernel);
    },
    dispose() { for (const t of [moved, sloped, foamPicture]) t.dispose(); for (const k of [evolve, rows, columns, foamKernel]) k.dispose(); },
  };
}
