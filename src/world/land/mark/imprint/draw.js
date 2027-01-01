// imprint: the two pictures, the pass that writes them, and what a material reads.
import { IMPRINT_QUALITY, IMPRINT_SURFACES, KINDS, STAMPS, bytesOf, createPlan } from './plan.js';

/**
 * @param {object} THREE  three/webgpu
 * @param {object} TSL    three/tsl
 * @param {object} [opts]
 *   quality       'high' (40 m, 17 MB), 'low' (20 m, 4 MB, phones) or 'off': no picture, no pass, and the nodes below are plain constants
 *   size, texels  the two numbers by hand: metres, and a power of two
 *   surfaces      { name: numbers of IMPRINT_SURFACES }, at most 4; the first is used when a stamp names none ({ snow })
 *   origin        [x, z] for big maps: the scene's own zero, in the coordinates of the map
 * @returns {object}
 *   stamp({...}) -> boolean      the one way in, for all that leaves a mark. Call it when it touches the ground. Metres, scene coordinates
 *     x, z          where
 *     width (.1)    across
 *     length        along `yaw` (round if not given); yaw: radians, 0 = along +z, as rotation.y of a model that looks along +z
 *     from [x, z]   instead of length and yaw: where it was at the last call. One line from there to here, no gaps and no beads at any speed
 *     press (1)     how hard, multiplies the numbers of the surface
 *     surface       name of the ground
 *     depth, rise, packed, rough   instead of those of the surface: metres, metres, 0..1, 0..1
 *   update(renderer, dt, at)     once a frame before drawing; at: {x, z} the square follows, the player. Draws only if there is something to do
 *   read(at, { pixel, normal })  call inside Fn() of a material. at: vec2, scene x and z. pixel: metres under a pixel, calms it far off.
 *                                normal: world normal of the land (straight up). Gives nodes:
 *     height        metres, below 0 = pressed down, above = pushed up
 *     slope         vec2, metres of height per metre along x and z
 *     normal        world normal with the mark in it, y up
 *     packed        0..1
 *   height(at, spacing)          the same height for positionNode, smoothed to what land with a point every `spacing` metres can show
 *   hollow(at)                   0..1, how deep in a hole: darken with it where the land is too coarse to have the hole. Reads 4 more spots
 *   warmUp(renderer)             makes the pictures and the shader while the game loads; else the first stamp does
 *   setOrigin(x, z)              the scene's zero has moved; marks stay where they are on the map
 *   setSurface(name, numbers)    from now on
 *   set({ on })                  off: marks gone, pictures given back, nothing drawn or read; on: starts clean
 *   clear()                      marks gone
 *   stats()                      { passes, stamps, bytes, empty, dropped }
 *   dispose()
 */
export function createImprint(THREE, TSL, opts = {}) {
  const tier = IMPRINT_QUALITY[opts.quality] || IMPRINT_QUALITY.high, size = opts.size ?? tier.size, texels = size > 0 ? 2 ** Math.round(Math.log2(opts.texels ?? tier.texels)) : 0;
  const { Fn, If, Loop, float, int, uint, vec2, vec3, vec4, uvec2, uniform, uniformArray, uv, texture, mix, smoothstep, exp, floor, fract, mod, max, min, abs, bitXor } = TSL;
  const up = vec3(0, 1, 0);
  if (!(size > 0 && texels > 0)) {   // off: what the material reads folds away
    const none = { passes: 0, stamps: 0, bytes: 0, empty: true, dropped: 0 }, idle = () => {};
    return { stamp: () => false, update: idle, read: (at, o = {}) => ({ height: float(0), slope: vec2(0), normal: o.normal ?? up, packed: float(0) }), height: () => float(0), hollow: () => float(0),
      warmUp: idle, setOrigin: idle, setSurface: idle, set: idle, clear: idle, stats: () => none, dispose: idle };
  }
  const plan = createPlan({ size, texels, surfaces: opts.surfaces || { snow: IMPRINT_SURFACES.snow }, origin: opts.origin }), texel = plan.texel;
  const many = n => Array.from({ length: n }, () => new THREE.Vector4());
  const where = many(STAMPS), how = many(STAMPS), which = many(STAMPS), heal = many(KINDS);
  const U = {
    count: uniform(0, 'int'), base: uniform(new THREE.Vector2()), shift: uniform(new THREE.Vector2()), fresh: uniform(1), box: uniform(new THREE.Vector4()),
    where: uniformArray(where, 'vec4'), how: uniformArray(how, 'vec4'), which: uniformArray(which, 'vec4'), heal: uniformArray(heal, 'vec4'),
    live: uniform(0), focus: uniform(new THREE.Vector2()), offset: uniform(new THREE.Vector2(...plan.offset)),
  };
  const picture = n => { const t = new THREE.RenderTarget(n, n, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }); t.texture.name = 'imprint'; return t; };
  const blank = picture(1);   // stands in until something is pressed: bound, never read
  let pair = null, now = 0, on = true, passes = 0, stamps = 0;
  const before = texture(blank.texture), shown = texture(blank.texture);

  // ---- the pass. red: depth, green: pushed up, both metres; blue: packed 0..1; alpha: which kind of ground
  const hash = p => { const q = uvec2(p).mul(uvec2(1597334673, 3812015801)).toVar(), n = bitXor(q.x, q.y).mul(uint(1597334673)); return float(n.shiftRight(uint(8))).div(16777215); };
  const noise = at => {
    const i = floor(at).toVar(), f = fract(at).toVar(); f.assign(f.mul(f).mul(float(3).sub(f.mul(2))));
    return mix(mix(hash(i), hash(i.add(vec2(1, 0))), f.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), f.x), f.y);
  };
  const painter = new THREE.NodeMaterial(); painter.depthTest = painter.depthWrite = false; painter.blending = THREE.NoBlending; painter.name = 'imprint';
  painter.fragmentNode = Fn(() => {
    const N = texels, cell = floor(uv().mul(N)).toVar(), here = cell.add(.5).div(N).toVar();
    // whole texels from the middle of the square, then the same spot as the last pass had it
    const off = mod(cell.sub(U.base).add(N * 1.5), vec2(N)).sub(N / 2).toVar(), old = off.add(U.shift).toVar();
    const held = p => p.x.greaterThanEqual(-N / 2).and(p.y.greaterThanEqual(-N / 2)).and(p.x.lessThan(N / 2)).and(p.y.lessThan(N / 2));
    const v = vec4(0).toVar();
    If(U.fresh.lessThan(.5).and(held(old)), () => {
      v.assign(before.sample(here).level(0));
      const gone = U.heal.element(int(v.w.add(.5))).toVar();
      If(gone.x.greaterThan(0), () => {
        // a neighbour that is not in the old square holds something from its far side
        const around = vec2(0).toVar();
        for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const d = vec2(x, y); around.addAssign(held(old.add(d)).select(before.sample(here.add(d.div(N))).level(0).xy, v.xy)); }
        v.xy.addAssign(around.sub(v.xy.mul(4)).mul(gone.w));
        // halves every `heal` seconds, but towards a little below nothing: it ends
        const rest = vec3(plan.level, plan.level, plan.loose);
        v.xyz.assign(max(v.xyz.sub(v.xyz.add(rest).mul(gone.xyz)), vec3(0)));
      });
    });
    const at = off.add(.5).mul(texel).toVar(), fixed = cell.add(.5).mul(texel).toVar();   // from the middle; and one that stays with the ground
    // only round the stamps: the rest of the square does not go through the list
    If(at.x.greaterThan(U.box.x).and(at.y.greaterThan(U.box.y)).and(at.x.lessThan(U.box.z)).and(at.y.lessThan(U.box.w)), () => { Loop({ start: int(0), end: U.count, type: 'int', condition: '<' }, ({ i }) => {
      const line = U.where.element(i).toVar(), s = U.how.element(i).toVar(), r = s.x, edge = max(r.mul(.3), texel).toVar();
      const p = at.sub(line.xy).toVar(), along = p.dot(line.zw).div(max(line.zw.dot(line.zw), 1e-6)).toVar(), d = p.sub(line.zw.mul(along.clamp(0, 1))).length().toVar();
      If(d.lessThan(r.add(edge.mul(3))), () => {
        const more = U.which.element(i).toVar();
        // the same ragged edge for every stamp of one line: it belongs to the ground, not to the stamp
        d.addAssign(noise(fixed.div(r).mul(1.3).add(17)).sub(.5).mul(.44).mul(more.y).mul(r));
        const core = smoothstep(r.sub(edge), r.add(edge.mul(.3)), d).oneMinus().toVar();
        const out = d.sub(r).sub(edge.mul(.75)).div(edge.mul(.8)).toVar(), ring = exp(out.mul(out).negate()).toVar();
        // a line that goes on from the last place pushes nothing up behind it: that is where the last piece lies
        If(more.z.greaterThan(.5).and(along.lessThan(0)), () => { ring.assign(0); });
        const pile = s.z.mul(ring).mul(noise(fixed.div(r).mul(4)).mul(.56).add(.72)).toVar();
        // nothing is pushed up inside a groove that is there already; and inside its own crest nothing stands higher than this stamp would push it,
        // so pressing again wears nothing away and a line in pieces has no bumps
        const free = v.x.div(max(s.y, 1e-4)).mul(3).clamp(0, 1).oneMinus(), stands = pile.add(smoothstep(0, 1.2, out)).add(along.lessThan(0).and(more.z.greaterThan(.5)).select(float(1).sub(core), float(0)));
        v.y.assign(min(max(v.y, pile.mul(free)), stands));
        v.x.assign(max(v.x, s.y.mul(core)));
        v.z.assign(max(v.z, s.w.mul(core)));
        v.w.assign(max(core, ring).greaterThan(.1).select(more.x, v.w));
      });
    }); });
    return v;
  })();
  const quad = new THREE.QuadMesh(painter);

  const ready = () => { if (!pair) { pair = [picture(texels), picture(texels)]; now = 0; } };
  const release = () => { shown.value = before.value = blank.texture; U.live.value = 0; for (const t of pair || []) t.dispose(); pair = null; };
  const pass = (renderer, job) => {
    ready();
    U.count.value = job.stamps.length; U.base.value.set(...job.base); U.shift.value.set(...job.shift); U.fresh.value = job.fresh ? 1 : 0; U.box.value.set(...job.box);
    job.heal.forEach((h, i) => heal[i].set(...h));
    job.stamps.forEach((s, i) => { where[i].set(s.a[0], s.a[1], s.b[0] - s.a[0], s.b[1] - s.a[1]); how[i].set(s.r, s.depth, s.rise, s.packed); which[i].set(s.kind, s.rough, s.on ? 1 : 0, 0); });
    before.value = pair[now].texture; now = 1 - now;
    const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel(), mrt = renderer.getMRT?.() ?? null;
    renderer.setMRT?.(null); renderer.setRenderTarget(pair[now]); quad.render(renderer); renderer.setRenderTarget(target, face, mip); renderer.setMRT?.(mrt);
    shown.value = pair[now].texture; passes++; stamps += job.stamps.length;
  };
  const update = (renderer, dt, at) => {
    if (!on) return;
    U.focus.value.set(at.x, at.z);
    const job = plan.step(Math.max(0, dt || 0), at.x, at.z);
    if (job) pass(renderer, job);
    U.live.value = plan.empty ? 0 : 1;
  };

  // ---- what a material reads. The square wraps round: a spot of the map always has the same spot in the picture
  const spot = at => vec2(at).add(U.offset).div(size);
  // fades out before the edge, so a mark neither stops at a line nor pops up
  const weight = at => { const d = abs(vec2(at).sub(U.focus)).div(size / 2).toVar(); return smoothstep(.8, .93, max(d.x, d.y)).oneMinus(); };
  const level = (at, x = 0, y = 0) => shown.sample(at.add(vec2(x, y))).level(0);
  const read = (at, { pixel = 0, normal = up } = {}) => {
    const place = vec2(at).toVar(), height = float(0).toVar(), slope = vec2(0).toVar(), packed = float(0).toVar(), w = float(0).toVar();
    If(U.live.greaterThan(.5), () => { w.assign(weight(place)); });
    If(w.greaterThan(0), () => {
      const c = spot(place).toVar(), far = max(float(pixel), texel).toVar(), e = far.div(size).toVar(), calm = smoothstep(texel * 4, texel * 14, far).oneMinus();
      const h = v => v.y.sub(v.x), m = level(c).toVar();
      height.assign(h(m).mul(w)); packed.assign(m.z.mul(w));
      slope.assign(vec2(h(level(c.add(vec2(e, 0)))).sub(h(level(c.sub(vec2(e, 0))))), h(level(c.add(vec2(0, e)))).sub(h(level(c.sub(vec2(0, e)))))).div(far.mul(2)).mul(w).mul(calm));
    });
    const n = vec3(normal), flat = max(n.y, .05);
    return { height, slope, packed, normal: vec3(n.x.div(flat).sub(slope.x), 1, n.z.div(flat).sub(slope.y)).normalize() };
  };
  const height = Fn(([at, spacing]) => {
    const sum = float(0).toVar(), w = float(0).toVar();
    If(U.live.greaterThan(.5), () => { w.assign(weight(at)); });
    If(w.greaterThan(0), () => {
      const c = spot(at).toVar(), e = float(spacing).div(size).toVar();
      for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) { const v = level(c.add(vec2(x, y).mul(e))).toVar(); sum.addAssign(v.y.sub(v.x).mul((2 - Math.abs(x)) * (2 - Math.abs(y)) / 16)); }
    });
    return sum.mul(w);
  });
  const hollow = Fn(([at]) => {
    const deep = float(0).toVar(), w = float(0).toVar();
    If(U.live.greaterThan(.5), () => { w.assign(weight(at)); });
    If(w.greaterThan(0), () => {
      const c = spot(at).toVar(), e = .16 / size, h = v => v.y.sub(v.x), round = float(0).toVar();
      for (const [x, y] of [[1, .4], [-1, -.4], [-.4, 1], [.4, -1]]) round.addAssign(h(level(c, x * e, y * e)).mul(.25));
      deep.assign(round.sub(h(level(c))).div(.12).clamp(0, 1).mul(w));
    });
    return deep;
  });

  return {
    stamp: s => on && plan.stamp(s), update, read, height: (at, spacing = texel) => height(vec2(at), float(spacing)), hollow: at => hollow(vec2(at)),
    warmUp(renderer) { if (!on || !plan.empty) return; pass(renderer, { stamps: [], base: [0, 0], shift: [0, 0], fresh: true, heal: [], box: [0, 0, 0, 0] }); },
    setOrigin(x, z) { plan.setOrigin(x, z); U.offset.value.set(...plan.offset); },
    setSurface: plan.setSurface,
    set({ on: want } = {}) { if (want === undefined || !!want === on) return; on = !!want; plan.clear(); if (!on) release(); },
    clear() { plan.clear(); U.live.value = 0; },
    stats: () => ({ passes, stamps, bytes: pair ? bytesOf(texels) : 0, empty: plan.empty, dropped: plan.dropped }),
    dispose() { on = false; plan.clear(); release(); blank.dispose(); painter.dispose(); },
  };
}
