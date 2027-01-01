// ground: the same functions in TSL.

const groundKits = new WeakMap();
/**
 * GROUND_GLSL in the shader language of three.js (r180 or newer, WebGPURenderer): same names, same numbers. How to draw only; sizes, shares and
 * colours come from the game. Call the results inside Fn(). One set per copy of three.js: ask as often as you like.
 * @param {object} TSL  three/tsl
 * @returns {object}
 *   groundHash(p), groundNoise(p)                 0..1
 *   groundBlend(amount, below, above, soft)       share of the upper ground, 0..1
 *   groundSnow(at, height, slope, pixel, line, edge, patch, detail, steepStart, steepEnd, rockShare)  snow coverage, 0..1
 *   groundPlace(at)                               { at, dx, dy, pixel }: where a pixel is, in metres, and how that changes to the next ones. Make it outside any If()
 *   groundTexture(map, layer, place, size)        the texture twice, no visible repeats. layer: of an array texture, or null for a plain one. May stand inside an If()
 *   groundYard(at, concreteShare, pixel, joints)  x: concrete, y: weeds, z: brightness of the concrete. joints, optional:
 *                                                 { size = 3.6, dark = .4, gaps = 0, cracks = 0, shade = .1 }, see docs/land.md
 *   paintLine(distance, halfWidth, pixel)         share of a painted line, 0..1. distance: metres to its middle; a line thinner than a pixel gets fainter, it does not flicker
 */
export function groundNodes(TSL) {
  // functions with a name may be in a shader only once, so a second set would not compile next to the first
  if (groundKits.has(TSL.Fn)) return groundKits.get(TSL.Fn);
  const { Fn, If, texture, vec2, vec3, float, uint, ivec2, uvec2, bitXor, floor, fract, mix, smoothstep, select, dFdx, dFdy, fwidth } = TSL;
  const groundHash = Fn(([p]) => {
    const q = uvec2(ivec2(p)).mul(uvec2(1597334673, 3812015801)).toVar(), n = bitXor(q.x, q.y).mul(uint(1597334673));
    return float(n.shiftRight(uint(8))).div(16777215);
  }).setLayout({ name: 'groundHash', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] });
  const groundNoise = Fn(([p]) => {
    const i = floor(p).toVar(), f = fract(p).toVar(); f.assign(f.mul(f).mul(float(3).sub(f.mul(2))));
    return mix(mix(groundHash(i), groundHash(i.add(vec2(1, 0))), f.x), mix(groundHash(i.add(vec2(0, 1))), groundHash(i.add(vec2(1, 1))), f.x), f.y);
  }).setLayout({ name: 'groundNoise', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] });
  const groundBlend = (amount, heightBelow, heightAbove, soft) => {
    const s = float(soft); return smoothstep(s.negate(), s, float(heightAbove).sub(heightBelow).add(float(amount).mul(2).sub(1).mul(s.add(1))));
  };
  const groundSnow = (at, height, slope, pixel, line, edge, patch, detail, steepStart, steepEnd, rockShare) => {
    const up = float(height).sub(line).div(float(edge).max(.001)).toVar();
    const start = float(steepStart), rock = smoothstep(start, float(steepEnd).max(start.add(.001)), float(slope).max(0)).mul(float(rockShare).clamp(0, 1)).toVar();
    const cover = smoothstep(-.65, .65, up).mul(rock.oneMinus()).toVar();
    If(up.abs().lessThan(1.7), () => {
      const p = float(patch).max(.001), d = float(detail).max(.001);
      const wide = groundNoise(at.div(p)).sub(.5).mul(1.2).mul(smoothstep(p.mul(.3), p.mul(.8), pixel).oneMinus());
      const fine = groundNoise(at.div(d).add(31)).sub(.5).mul(.6).mul(smoothstep(d.mul(.3), d.mul(.8), pixel).oneMinus());
      cover.assign(smoothstep(-.65, .65, up.add(wide).add(fine)).mul(rock.oneMinus()));
    });
    return cover;
  };
  const groundPlace = at => ({ at, dx: dFdx(at).toVar(), dy: dFdy(at).toVar(), pixel: fwidth(at).length().toVar() });
  const turn = v => vec2(v.y, v.x.negate()).mul(.83);
  const groundTexture = (map, layer, { at, dx, dy }, size) => {
    const a = at.div(size).toVar(), x = dx.div(size), y = dy.div(size), look = (uv, gx, gy) => { const t = texture(map, uv); return (layer === null ? t : t.depth(layer)).grad(gx, gy); };
    return mix(look(a, x, y), look(turn(a).add(.37), turn(x), turn(y)), smoothstep(.35, .65, groundNoise(a.mul(.45)))).toVar();
  };
  // Joints as the game wants them: the numbers and sums of the five-argument groundYard of GROUND_GLSL
  const yardJoints = (at, pixel, wide, near, weeds, { size = 3.6, dark = .4, gaps = 0, cracks = 0, shade = .1 }) => {
    const apart = float(size).max(.1), slab = fract(at.div(apart)).sub(.5).abs().mul(apart).toVar(), cell = floor(at.div(apart)).toVar();
    const joint = smoothstep(.01, wide.max(.025).add(.01), apart.mul(.5).sub(slab.x.max(slab.y))).oneMinus().toVar();
    // a plain 0 leaves its sums out of the shader; a uniform or a node is always worked out
    if (gaps !== 0) {
      const line = floor(at.div(apart).add(.5)).toVar();
      const along = select(slab.x.greaterThan(slab.y), vec2(at.y.div(1.3), line.x.mul(7)), vec2(at.x.div(1.3), line.y.mul(7).add(3)));
      const open = float(gaps);
      joint.mulAssign(select(open.greaterThan(0), smoothstep(open.sub(.1), open.add(.1), groundNoise(along).mul(.8).add(.1)), 1));
    }
    let crack = float(0);
    if (cracks !== 0) {
      const turn = groundHash(cell.add(19)).mul(3.1416).toVar(), local = fract(at.div(apart)).sub(.5).mul(apart).toVar();
      const off = local.x.mul(turn.cos()).add(local.y.mul(turn.sin())).add(groundHash(cell.add(71)).sub(.5).mul(apart).mul(.5))
        .add(groundNoise(at.div(.55).add(13)).sub(.5).mul(.34)).add(groundNoise(at.div(.13).add(29)).sub(.5).mul(.08));
      // step(edge, x) of GLSL: 1 where the share reaches the slab's number
      const here = float(cracks).greaterThan(0).and(groundHash(cell.add(37)).lessThanEqual(cracks));
      crack = select(here, smoothstep(.003, wide.max(.012).add(.003), off.abs()).oneMinus()
        .mul(smoothstep(.2, .45, groundNoise(at.div(.9).add(57)))).mul(smoothstep(.02, .1, wide).oneMinus()), 0).toVar();
    }
    const tone = float(1).sub(smoothstep(.45, .8, groundNoise(at.div(4).add(25))).mul(.22)).sub(groundNoise(at.div(.7)).mul(.1))
      .sub(groundHash(cell).mul(shade)).toVar();
    const grown = joint.mul(near).toVar();
    return { growth: grown.mul(smoothstep(.5, .66, weeds)).mul(.85), tone: mix(tone, tone.mul(float(1).sub(dark)), grown.max(crack)) };
  };
  const groundYard = (at, concreteShare, pixel, joints) => {
    const noise = (size, shift = 0) => groundNoise(at.div(size).add(shift)), wide = float(pixel);
    const big = noise(23).mul(.6).add(noise(9, 40).mul(.28)).add(noise(2.3, 80).mul(.12)), concrete = smoothstep(-.02, .02, big.sub(mix(.75, .25, concreteShare)));
    const weeds = noise(5.5, 11).mul(.65).add(noise(1.3, 60).mul(.35)).toVar(), near = smoothstep(.04, .25, wide).oneMinus();
    if (joints) {
      const j = yardJoints(at, pixel, wide, near, weeds, joints);
      return vec3(concrete.mul(j.growth.oneMinus()), smoothstep(.3, .75, weeds), j.tone).toVar();
    }
    const slab = fract(at.div(3.6)).sub(.5).abs().mul(3.6).toVar(), joint = smoothstep(.01, wide.max(.025).add(.01), float(1.8).sub(slab.x.max(slab.y))).oneMinus().mul(near).toVar();
    const tone = float(1).sub(smoothstep(.45, .8, noise(4, 25)).mul(.22)).sub(noise(.7).mul(.1)).sub(groundHash(floor(at.div(3.6).add(.5))).mul(.1)).toVar();
    return vec3(concrete.mul(joint.mul(smoothstep(.5, .66, weeds)).mul(.85).oneMinus()), smoothstep(.3, .75, weeds), mix(tone, tone.mul(.6), joint)).toVar();
  };
  const paintLine = (distance, halfWidth, pixel) => {
    const wide = float(pixel), half = float(halfWidth), soft = wide.mul(.7).max(.012);
    return smoothstep(half.sub(soft), half.add(soft), distance).oneMinus().mul(half.mul(2).div(wide.max(.001)).min(1));
  };
  const kit = { groundHash, groundNoise, groundBlend, groundSnow, groundPlace, groundTexture, groundYard, paintLine }; groundKits.set(TSL.Fn, kit); return kit;
}
