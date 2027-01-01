/* partmoor 0.60.0 ground | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Ground made of several textures: concrete yards with weeds in the joints, bare soil, lawn. The textures are in the shared model library
 * (`base/textures/ground`, `surface`). Three ideas: patches come from noise, so nobody paints a mask; where two grounds meet the higher
 * one shows first, so grass stands out of the cracks instead of fading; one texture is laid twice at different places, so it does not repeat.
 * GROUND_GLSL is plain GLSL for WebGL 2 and works in any renderer. mixGround() puts one more ground into a three.js material, layerGround()
 * any number of them with their bumps. groundNodes() is the same in TSL, for WebGPURenderer. three.js is not imported here. *
 * This file only passes the public names on; the code is in ground/ (glsl.js and nodes.js have the two sets of functions). snow.js: snow as a surface. */

const { smoothBetween: alpineSmooth, smoothCurve } = (() => {
// Small sums that several parts need. Not a part: no state, no three.js, no DOM, no imports. build.mjs copies what a part asks
// for into its dist/ file, where nothing else can see it. Two sums belong together here only if they give the very same bits.
// Not named like TSL nodes (smoothstep…): a part's `const { smoothstep } = TSL` would hide ours without a word.

/** x held between a and b; a NaN stays a NaN. */
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
/** x held between 0 and 1; a NaN stays a NaN. */
const clamp01 = x => Math.max(0, Math.min(1, x));
/** The smooth S between 0 and 1, for a t already known to lie there: nothing is held. */
const smoothCurve = t => t * t * (3 - 2 * t);
/** smoothCurve of x, held between 0 and 1 first. */
const smooth01 = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
/** 0 at a, 1 at b, smooth between and held outside; b below a runs the other way. */
const smoothBetween = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
return { smoothBetween, smoothCurve };
})();

// ground: the functions in plain GLSL.

/** Functions only, no uniforms. Everything is in metres. Keep positions below about 40 000 m, or the noise gets coarse. */
const GROUND_GLSL = `
float groundHash(vec2 p) {
  uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  return float(n >> 8) / 16777215.;
}
// Smooth noise 0..1, one bump per unit
float groundNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(groundHash(i), groundHash(i + vec2(1, 0)), f.x), mix(groundHash(i + vec2(0, 1)), groundHash(i + vec2(1, 1)), f.x), f.y);
}
// Share of the upper ground, 0..1. amount 0..1: how much of it there is; heights 0..1 from the textures; soft: width of the seam
float groundBlend(float amount, float heightBelow, float heightAbove, float soft) {
  float d = heightAbove - heightBelow + (amount * 2. - 1.) * (1. + soft);
  return smoothstep(-soft, soft, d);
}
// Snow coverage, not a colour. Place, height, line, edge, patch and detail are metres;
// slope is rise over run, pixel is metres covered by a pixel. The game chooses the
// snow region, height band, patch sizes, steepness limits and bare-rock share.
float groundSnow(vec2 at, float height, float slope, float pixel, float line, float edge,
  float patchSize, float detailSize, float steepStart, float steepEnd, float rockShare) {
  float up = (height - line) / max(edge, .001);
  float rock = smoothstep(steepStart, max(steepStart + .001, steepEnd), max(slope, 0.)) * clamp(rockShare, 0., 1.);
  // Most of the mountain is outside the transition: no noise or texture lookups there.
  if (up <= -1.7) return 0.;
  if (up >= 1.7) return 1. - rock;
  float p = max(patchSize, .001), d = max(detailSize, .001);
  float wide = (groundNoise(at / p) - .5) * 1.2 * (1. - smoothstep(p * .3, p * .8, pixel));
  float fine = (groundNoise(at / d + 31.) - .5) * .6 * (1. - smoothstep(d * .3, d * .8, pixel));
  return smoothstep(-.65, .65, up + wide + fine) * (1. - rock);
}
// The texture twice, turned and shifted, mixed by noise: no visible repeats. size: metres per tile
vec4 groundTexture(sampler2D map, vec2 at, float size) {
  vec2 a = at / size, b = vec2(a.y, -a.x) * .83 + .37;
  return mix(texture(map, a), texture(map, b), smoothstep(.35, .65, groundNoise(at / size * .45)));
}
vec4 groundTexture(highp sampler2DArray map, float layer, vec2 at, float size) {
  vec2 a = at / size, b = vec2(a.y, -a.x) * .83 + .37;
  return mix(texture(map, vec3(a, layer)), texture(map, vec3(b, layer)), smoothstep(.35, .65, groundNoise(at / size * .45)));
}
// Built-up land nobody looks after. x: concrete, y: weeds (the rest is soil), z: brightness of the concrete (stains, joints).
// pixel: metres one pixel covers, for example length(fwidth(at)); fine lines go away before they flicker
vec3 groundYard(vec2 at, float concreteShare, float pixel) {
  float big = groundNoise(at / 23.) * .6 + groundNoise(at / 9. + 40.) * .28 + groundNoise(at / 2.3 + 80.) * .12;
  float concrete = smoothstep(-.02, .02, big - mix(.75, .25, concreteShare));
  float weeds = groundNoise(at / 5.5 + 11.) * .65 + groundNoise(at / 1.3 + 60.) * .35;
  float near = 1. - smoothstep(.04, .25, pixel);
  vec2 slab = abs(fract(at / 3.6) - .5) * 3.6;
  float joint = 1. - smoothstep(.01, .01 + max(.025, pixel), 1.8 - max(slab.x, slab.y));
  float tone = 1. - .22 * smoothstep(.45, .8, groundNoise(at / 4. + 25.)) - .1 * groundNoise(at / .7) - .1 * groundHash(floor(at / 3.6 + .5));
  float growth = joint * near * smoothstep(.5, .66, weeds) * .85;
  return vec3(concrete * (1. - growth), smoothstep(.3, .75, weeds), mix(tone, tone * .6, joint * near));
}
// The same, with the joints as the game wants them. joints: x metres between them, y how dark (0..1), z share of their length that is
// missing (0..1), w share of the slabs with a crack (0..1). shade: how much one slab differs from the next; it changes on the joints.
vec3 groundYard(vec2 at, float concreteShare, float pixel, vec4 joints, float shade) {
  float big = groundNoise(at / 23.) * .6 + groundNoise(at / 9. + 40.) * .28 + groundNoise(at / 2.3 + 80.) * .12;
  float concrete = smoothstep(-.02, .02, big - mix(.75, .25, concreteShare));
  float weeds = groundNoise(at / 5.5 + 11.) * .65 + groundNoise(at / 1.3 + 60.) * .35;
  float near = 1. - smoothstep(.04, .25, pixel);
  float size = max(joints.x, .1);
  vec2 slab = abs(fract(at / size) - .5) * size, cell = floor(at / size);
  float joint = 1. - smoothstep(.01, .01 + max(.025, pixel), size * .5 - max(slab.x, slab.y));
  if (joints.z > 0.) {
    // the nearer of the two lines, and the way along it
    vec2 line = floor(at / size + .5);
    vec2 along = slab.x > slab.y ? vec2(at.y / 1.3, line.x * 7.) : vec2(at.x / 1.3, line.y * 7. + 3.);
    joint *= smoothstep(joints.z - .1, joints.z + .1, groundNoise(along) * .8 + .1);
  }
  float crack = 0.;
  if (joints.w > 0.) {
    // one line from joint to joint, at its own angle, pushed about by two sizes of noise; finer than a joint, so fainter sooner
    float turn = groundHash(cell + 19.) * 3.1416;
    float off = (fract(at.x / size) - .5) * size * cos(turn) + (fract(at.y / size) - .5) * size * sin(turn) + (groundHash(cell + 71.) - .5) * size * .5
      + (groundNoise(at / .55 + 13.) - .5) * .34 + (groundNoise(at / .13 + 29.) - .5) * .08;
    crack = (1. - smoothstep(.003, .003 + max(.012, pixel), abs(off))) * step(groundHash(cell + 37.), joints.w)
      * smoothstep(.2, .45, groundNoise(at / .9 + 57.)) * (1. - smoothstep(.02, .1, pixel));
  }
  float tone = 1. - .22 * smoothstep(.45, .8, groundNoise(at / 4. + 25.)) - .1 * groundNoise(at / .7) - shade * groundHash(cell);
  float growth = joint * near * smoothstep(.5, .66, weeds) * .85;
  return vec3(concrete * (1. - growth), smoothstep(.3, .75, weeds), mix(tone, tone * (1. - joints.y), max(joint * near, crack)));
}
// The texture at two sizes, the second 2.6 times larger and turned, swapped by noise: no repeats from close by or from the air.
// swap: from groundSwap, once per texture. dx, dy: dFdx(at), dFdy(at), so it may stand inside an if. tilt: how far the bumps lean, along the two axes of at (w = 0 without a normal map)
const mat2 GROUND_TURN = mat2(.8, .6, -.6, .8);
float groundSwap(vec2 at, float size) { return smoothstep(.36, .64, groundNoise(at / size * .37 + 7.) * .75 + groundNoise(at / size * 1.9 + 31.) * .25); }
vec4 groundTwoSizes(sampler2D map, vec2 at, float size, float swap, vec2 dx, vec2 dy) {
  mat2 t = GROUND_TURN / (size * 2.6);
  vec4 a = swap < 1. ? textureGrad(map, at / size, dx / size, dy / size) : vec4(0.);
  return swap > 0. ? mix(a, textureGrad(map, t * at + .37, t * dx, t * dy), swap) : a;
}
vec2 groundTilt(sampler2D normals, vec2 at, float size, float swap, vec2 dx, vec2 dy) {
  mat2 t = GROUND_TURN / (size * 2.6);
  vec2 a = swap < 1. ? textureGrad(normals, at / size, dx / size, dy / size).xy * 2. - 1. : vec2(0.);
  return swap > 0. ? mix(a, (textureGrad(normals, t * at + .37, t * dx, t * dy).xy * 2. - 1.) * GROUND_TURN, swap) : a;
}`;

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
function groundNodes(TSL) {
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

// ground: high-ground material, for the graphics card and for the CPU.

/**
 * Opt-in high-ground material: the game supplies all distances, height units, colours and region.
 * profile: heightRange, slopeRange, distanceRange, usageRange and brightnessRange are increasing [low, high] pairs;
 * raggedHeight >= 0, patchSize [x, z] in world units, patchOffset (scalar), brightnessMix 0..1,
 * gentleColors and steepColors each [dark RGB, light RGB] in the caller's colour space.
 * Optional bounds [minX, minZ, maxX, maxZ] in the same world space as input.at.
 * input contains at (relative world position), height, slope (rise/metre), distance, usage (0..1),
 * coarse (existing texture brightness), and optionally enabled (0 off, positive on). TSL nodes, inside Fn().
 * No texture lookups. Disabled, outside bounds, below the transition, near and built-up fragments skip the noise.
 * If the caller already owns named TSL noise functions, pass its noise node factory to avoid duplicate names.
 * Defaults to the cached groundNodes(TSL).groundNoise; WebGPURenderer WebGPU and WebGL2.
 */
function groundAlpine(TSL, input, profile, noise = groundNodes(TSL).groundNoise) {
  const { float, If, mix, smoothstep, vec2, vec3 } = TSL;
  const { at, height, slope, distance, usage, coarse, enabled = 1 } = input;
  const { heightRange, raggedHeight, slopeRange, distanceRange, usageRange, patchSize, patchOffset, bounds,
    gentleColors, steepColors, brightnessRange, brightnessMix } = profile;
  const amount = float(0).toVar(), color = vec3(0).toVar();
  If(float(enabled).greaterThan(0).and(height.greaterThan(heightRange[0] - 1.5 * raggedHeight))
    .and(distance.greaterThan(distanceRange[0])).and(usage.lessThan(usageRange[1])), () => {
    const p = at.toVar();
    const blend = () => {
      const patch = noise(p.div(vec2(...patchSize)).add(patchOffset)).toVar();
      const exposed = smoothstep(...slopeRange, slope).toVar();
      const ragged = height.add(patch.sub(.5).mul(raggedHeight)).add(exposed.mul(raggedHeight));
      amount.assign(smoothstep(...heightRange, ragged).mul(smoothstep(...distanceRange, distance))
        .mul(smoothstep(...usageRange, usage).oneMinus()));
      const gentle = mix(vec3(...gentleColors[0]), vec3(...gentleColors[1]), patch);
      const steep = mix(vec3(...steepColors[0]), vec3(...steepColors[1]), patch);
      color.assign(mix(gentle, steep, exposed).mul(mix(1, coarse.clamp(...brightnessRange), brightnessMix)));
    };
    if (bounds) If(p.x.greaterThan(bounds[0]).and(p.x.lessThan(bounds[2]))
      .and(p.y.greaterThan(bounds[1])).and(p.y.lessThan(bounds[3])), blend);
    else blend();
  });
  return { amount, color };
}

// The same integer hash and eased noise as groundNodes. Used for CPU material queries, not every pixel.
function alpineHash(x, z) {
  return (Math.imul(Math.imul(x, 1597334673) ^ Math.imul(z, 3812015801 | 0), 1597334673) >>> 8) / 16777215;
}
function alpineNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const [u, v] = [x - ix, z - iz].map(smoothCurve);
  const a = alpineHash(ix, iz) * (1 - u) + alpineHash(ix + 1, iz) * u;
  const b = alpineHash(ix, iz + 1) * (1 - u) + alpineHash(ix + 1, iz + 1) * u;
  return a * (1 - v) + b * v;
}

/** CPU counterpart of groundAlpine.amount for material picking. Same profile; at is [x, z], inputs are numbers.
 * If a custom noise is used on the GPU, pass its corresponding numeric noise(x, z) here.
 */
function groundAlpineShare(input, profile, noise = alpineNoise) {
  const { at: [x, z], height, slope, distance, usage, enabled = 1 } = input;
  const { heightRange, raggedHeight, slopeRange, distanceRange, usageRange, patchSize, patchOffset, bounds } = profile;
  if (!(enabled > 0) || height <= heightRange[0] - 1.5 * raggedHeight ||
    distance <= distanceRange[0] || usage >= usageRange[1] ||
    (bounds && (x <= bounds[0] || x >= bounds[2] || z <= bounds[1] || z >= bounds[3]))) return 0;
  const patch = noise(x / patchSize[0] + patchOffset, z / patchSize[1] + patchOffset);
  const ragged = height + (patch - .5) * raggedHeight + alpineSmooth(...slopeRange, slope) * raggedHeight;
  return alpineSmooth(...heightRange, ragged) * alpineSmooth(...distanceRange, distance) *
    (1 - alpineSmooth(...usageRange, usage));
}

// ground: light and shade of hill slopes.

/**
 * Opt-in diffuse terrain relief, evaluated at the vertex if slope/height are already
 * available there. Multiplier in linear light, not a change to geometry or material masks.
 * slope is rise/run in world x,z, sun is the unit vector towards the light (y up).
 * height and horizontal distance use the caller's world units. The caller provides
 * heightRange, distanceRange, daylightRange (ordered pairs), contrast >= 0 and
 * maxShade/maxLight (0..1). Flat ground and overhead sun are neutral; back-facing
 * slopes darken, sun-facing slopes brighten. At night and near the camera it is 1.
 * No textures, derivatives or additional draw calls. Apply to the final diffuse
 * color after mixing surfaces in linear space; optionally fade across built-up land.
 * This enhances existing DEM form, not a cast-shadow or a substitute for finer DEM.
 */
function groundRelief(TSL, { slope, sun, height, distance }, profile) {
  const { float, smoothstep } = TSL;
  const { heightRange, distanceRange, daylightRange, contrast, maxShade, maxLight } = profile;
  // A horizontal sun dot the downhill direction. The vertical term of the
  // Lambert normal is deliberately omitted: a flat plateau must stay neutral.
  const form = slope.dot(sun.xz).mul(-Math.max(0, contrast)).clamp(-Math.min(1, Math.max(0, maxShade)), Math.min(1, Math.max(0, maxLight)));
  const weight = smoothstep(...heightRange, height).mul(smoothstep(...distanceRange, distance))
    .mul(smoothstep(...daylightRange, sun.y));
  return float(1).add(form.mul(weight));
}

// ground: putting grounds into a three.js material (WebGLRenderer).

/**
 * Lay a second ground over the `map` of a three.js material (Lambert, Standard, Phong or Basic). Changes the material: hand over a copy.
 * @param {object} o
 *   map      texture of the second ground, repeat wrapping
 *   height   its height map (`_h` in the library), optional; without it the brightness of the colour is used
 *   size     metres per tile, for both textures; the mesh needs no uv
 *   baseSize metres per tile of the material's own map
 *   amount   GLSL for how much there is, 0..1, from `at` (world x and z in metres). The default is patches of about 12 m
 */
function mixGround(material, { map, height = null, size = 2, baseSize = size, amount = 'smoothstep(.4, .6, groundNoise(at / 12.) * .7 + groundNoise(at / 2.7) * .3)' }) {
  if (!material.map) { console.warn('partmoor ground: the material needs a map, left as it is'); return { uniforms: {} }; }
  // before three.js 137 the shader turns sRGB pictures into light itself; later the graphics card does
  const light = t => t?.encoding === 3001 && Number(globalThis.__THREE__) < 137 ? s => `pow(${s}, vec3(2.2))` : s => s, base = light(material.map), upper = light(map);
  const before = material.onBeforeCompile, key = material.customProgramCacheKey?.() ?? '', uniforms = { groundMap: { value: map }, groundHeight: { value: height }, groundSize: { value: [baseSize, size] } };
  material.onBeforeCompile = function (s, r) {
    before?.call(this, s, r);
    const V = '#include <begin_vertex>', F = '#include <map_fragment>';
    if (!s.vertexShader.includes(V) || !s.fragmentShader.includes(F)) { console.warn('partmoor ground: unknown shader, left as it is'); return; }
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround;').replace(V, V + '\n vGround = (modelMatrix * vec4(transformed, 1.)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vGround; uniform sampler2D groundMap, groundHeight; uniform vec2 groundSize;${GROUND_GLSL}`).replace(F, `
      #ifdef USE_MAP
      { vec2 at = vGround; vec4 a = groundTexture(map, at, groundSize.x), b = groundTexture(groundMap, at, groundSize.y);
        float ha = dot(a.rgb, vec3(.333)), hb = ${height ? 'groundTexture(groundHeight, at, groundSize.y).r' : 'dot(b.rgb, vec3(.333))'};
        diffuseColor.rgb *= mix(${base('a.rgb')}, ${upper('b.rgb')}, groundBlend(${amount}, ha, hb, .15)); }
      #endif`);
  };
  material.customProgramCacheKey = () => `${key}|partmoor-ground-${!!height}-${amount}`; material.needsUpdate = true;
  return { uniforms };
}

/**
 * Several grounds on top of each other in one three.js material (Lambert, Standard or Phong; Basic without bumps): soil, moss, gravel, grass.
 * Every texture is laid at two sizes so it does not repeat, and where two meet the higher one shows first. Layers that are not there cost
 * almost nothing. A material with its own `map` keeps it at the bottom, on the mesh's own uv: that is how soil creeps over the edge of a road.
 * Changes the material: hand over a copy. A phone does well with 3 or 4 layers and bumps on one or two.
 * @param {object} o
 *   layers   from the bottom up: { map, normal, size, amount, tint, bump }
 *              map, normal  repeat wrapping; normal is optional   size  metres per tile (3)   bump  strength of the normal map (1)
 *              amount       GLSL for how much there is, 0..1, from `at` (world x and z in metres); not used by the lowest one without a `map`
 *              tint         [r, g, b] the colour is multiplied by, to make textures from different places fit together
 *   lines    GLSL that runs first, for values several amounts share
 *   soft     width of the seams, 0..1 (.15); far away they get wider by themselves, or they flicker
 *   drift    slow change in brightness over tens of metres, 0..1 (.25)
 */
function layerGround(material, { layers, lines = '', soft = .15, drift = .25 }) {
  const uniforms = {}, own = !!material.map, num = v => Number(v).toFixed(4);
  if (!layers?.length || layers.some((l, i) => !l.map || (!l.amount && (own || i)))) { console.warn('partmoor ground: every layer needs a map, and an amount unless it is the lowest one; left as it is'); return { uniforms }; }
  const old = t => t?.encoding === 3001 && Number(globalThis.__THREE__) < 137;
  layers.forEach((l, i) => { uniforms['groundMap' + i] = { value: l.map }; if (l.normal) uniforms['groundNormal' + i] = { value: l.normal }; });
  // the height of a texture is its brightness against its own average, so a dark and a light one meet as equals
  const code = layers.map((l, i) => {
    const size = num(l.size ?? 3), map = 'groundMap' + i, first = !own && !i;
    return `{ float amount = ${first ? '1.' : `clamp(float(${l.amount}), 0., 1.)`};
      if (amount > .001) {
        float swap = groundSwap(at, ${size}); vec3 c = groundTwoSizes(${map}, at, ${size}, swap, dx, dy).rgb; const vec3 grey = vec3(.3, .59, .11);
        float h = clamp(.5 * dot(c, grey) / max(.02, dot(textureLod(${map}, vec2(.5), 20.).rgb, grey)), 0., 1.);
        float share = ${first ? '1.' : `amount > .999 ? 1. : groundBlend(amount, height, h, seam)`};
        if (share > .001) {
          ${old(l.map) ? 'c = pow(c, vec3(2.2));' : ''}
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * c * vec3(${(l.tint ?? [1, 1, 1]).map(num).join(', ')}) * drift, share); height = mix(height, h, share);
          groundLean = mix(groundLean, ${l.normal ? `groundTilt(groundNormal${i}, at, ${size}, swap, dx, dy) * ${num(l.bump ?? 1)}` : 'vec2(0.)'}, share);
        } } }`;
  }).join('\n');
  const before = material.onBeforeCompile, key = material.customProgramCacheKey?.() ?? '';
  material.onBeforeCompile = function (s, r) {
    before?.call(this, s, r);
    const V = '#include <begin_vertex>', F = '#include <map_fragment>', N = '#include <normal_fragment_maps>', C = '#include <common>';
    if (![[s.vertexShader, V], [s.vertexShader, C], [s.fragmentShader, F], [s.fragmentShader, C]].every(([a, b]) => a.includes(b)) || !/uniform vec3 diffuse;/.test(s.fragmentShader)) { console.warn('partmoor ground: unknown shader, left as it is'); return; }
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace(C, C + '\nvarying vec2 vGroundAt;').replace(V, V + '\n vGroundAt = (modelMatrix * vec4(transformed, 1.)).xz;');
    s.fragmentShader = s.fragmentShader.replace(C, `${C}\nvarying vec2 vGroundAt; vec2 groundLean = vec2(0.); uniform sampler2D ${Object.keys(uniforms).join(', ')};${GROUND_GLSL}`)
      .replace(F, `${F}
      { vec2 at = vGroundAt, dx = dFdx(at), dy = dFdy(at); float height = .5, seam = ${num(soft)} + min(1., .15 * max(length(dx), length(dy))), drift = 1. + ${num(drift)} * (groundNoise(at / 31. + 3.) * .6 + groundNoise(at / 7. + 17.) * .4 - .5) * 2.;
        ${lines}
        ${code} }`)
      .replace(N, `${N}\n normal = normalize(normal + (viewMatrix * vec4(groundLean.x, 0., groundLean.y, 0.)).xyz);`);
  };
  material.customProgramCacheKey = () => `${key}|partmoor-layers-${own}-${lines}-${soft}-${drift}-${JSON.stringify(layers.map(l => [l.size, l.amount, l.tint, l.bump, !!l.normal, old(l.map)]))}`; material.needsUpdate = true;
  return { uniforms };
}

// ground: a soil surface in TSL, with paving.

/** Build a TSL soil surface once, inside the fragment Fn. All layers refer to
 * array textures. The caller supplies palette, world sizes in metres, blend
 * weights and the existing ground kit to share named shader functions.
 * usage is the paving mask. Optional groundGrime returns a colour multiplier.
 * Keep stone and slab samples inside the paving branch. No per-frame JS.
 * profile.joints: the joints of the concrete, handed to groundYard as its fourth argument; left out, as before.
 *
 * Whole blocks: with profile.block (metres) and input.usageAt(offset) (the paving mask `offset` metres from the pixel) a block is laid
 * or not as a whole, the outer ones miss here and there, have broken corners, and earth lies over their rim; far away, where a
 * block is under a pixel, it fades to the soft mask. One slab sample less, so that usageAt may take one. Without either, as before.
 */
function groundSoil(TSL, { ground, land, grass, usage, usageAt, groundGrime }, profile, kit = groundNodes(TSL)) {
  const { vec2, vec3, float, texture, smoothstep, mix, floor, If } = TSL;
  const { groundHash, groundNoise, groundTexture, groundYard } = kit;
  const { at } = ground;
  const luminance = picture => picture.rgb.dot(vec3(0.3, 0.6, 0.1));
  const bent = at.add(vec2(groundNoise(at.div(27).add(3)), groundNoise(at.div(48).add(9))).mul(5)).toVar();
  const bentGround = {...ground, at: vec2(bent.y, bent.x), dx: ground.dx.yx, dy: ground.dy.yx};
  const near = smoothstep(0.08, 0.6, ground.pixel).oneMinus().toVar();

  const grain = mix(1, luminance(groundTexture(land, profile.soilLayer, ground, profile.soilSize)).div(0.35), near.mul(0.7).add(0.15));
  const coarse = luminance(groundTexture(land, profile.coarseLayer, bentGround, profile.coarseSize)).div(0.35).toVar();
  const light = grain.mul(mix(1, coarse, profile.coarseMix)).toVar();
  const patchy = groundNoise(bent.div(11)).mul(0.55).add(groundNoise(bent.div(3.7).add(40)).mul(0.3))
    .add(groundNoise(at.div(1.1).add(80)).mul(0.15));
  const straw = smoothstep(0.25, 0.75, groundNoise(bent.div(29).add(17)));
  const trodden = smoothstep(
    0.35, 0.8, groundNoise(bent.div(16).add(61)).mul(0.7).add(groundNoise(at.div(2.3).add(12)).mul(0.3))
  ).toVar();
  const blade = mix(1, luminance(groundTexture(land, profile.bladeLayer, ground, profile.bladeSize)).div(0.3), near.mul(0.55));
  const earth = mix(vec3(...profile.damp), vec3(...profile.dry), trodden).mul(light).toVar();
  const green = mix(vec3(...profile.leaf), vec3(...profile.straw), straw).mul(blade).mul(mix(1, coarse, 0.3));
  const cover = smoothstep(0.25, 0.75, patchy).mul(trodden.mul(-0.6).add(1)).mul(profile.cover).toVar();

  const color = mix(earth, green, cover).mul(groundNoise(bent.div(43).add(5)).mul(0.2).add(0.9)).toVar();
  const soilBump = texture(land, at.div(profile.soilSize)).depth(profile.soilNormal).xyz;
  const bump = mix(soilBump, texture(grass, at.div(profile.grassSize)).depth(profile.grassNormal).xyz, cover).toVar();

  const reached = float(0).toVar();

  If(usage.greaterThan(0), () => {
    const ragged = groundNoise(at.div(2.9).add(23)).sub(0.5).mul(0.3).add(groundNoise(at.div(0.8).add(70)).sub(0.5).mul(0.14));
    const reach = usage.add(ragged.mul(smoothstep(0.85, 1, usage).oneMinus())).toVar();
    const stony = smoothstep(0.02, 0.55, reach)
      .mul(smoothstep(0.3, 0.75, groundNoise(at.div(1.7).add(33)).mul(0.6).add(reach.mul(0.4))));
    const gravel = vec3(...profile.gravel).mul(mix(1, luminance(groundTexture(land, profile.stoneLayer, ground, profile.stoneSize)).div(0.38), near));

    reached.assign(reach);
    color.assign(mix(color, earth, smoothstep(0.04, 0.46, reach).mul(profile.earthMix)));
    color.assign(mix(color, gravel, stony.mul(profile.stoneMix)));

    const yard = groundYard(at, float(0.5), ground.pixel, profile.joints);
    const blocks = profile.block && usageAt && groundHash;
    const slab = vec3(luminance(blocks
      ? texture(land, at.div(profile.slabSize)).depth(profile.slabLayer).grad(ground.dx.div(profile.slabSize), ground.dy.div(profile.slabSize))
      : groundTexture(land, profile.slabLayer, ground, profile.slabSize)));
    const concrete = mix(vec3(...profile.paving), slab, 0.25).mul(mix(1, yard.z, 0.6))
      .mul(groundNoise(bent.div(6)).mul(0.14).add(0.93)).toVar();
    const laid = smoothstep(0.45, 0.8, reach).toVar();

    if (blocks) {
      const size = float(profile.block), cell = floor(at.div(size)).toVar(), local = at.sub(cell.mul(size)).toVar();
      const middle = cell.add(0.5).mul(size).toVar(), there = usageAt(middle.sub(at)).toVar();
      const rough = groundNoise(middle.div(2.9).add(23)).sub(0.5).mul(0.3).add(groundNoise(middle.div(0.8).add(70)).sub(0.5).mul(0.14));
      const score = there.add(rough.mul(smoothstep(0.85, 1, there).oneMinus())).sub(groundHash(cell).sub(0.5).mul(0.3).add(0.625)).toVar();
      const outer = smoothstep(0, 0.2, score).oneMinus().toVar();
      const soft = ground.pixel.max(0.006).toVar();
      // the part of a block within `width` of a line, hard but not jagged; nothing when width is nothing
      const within = (distance, width) => smoothstep(width.sub(soft), width.add(soft), distance).oneMinus().mul(smoothstep(0, 0.02, width));
      const side = local.min(vec2(size).sub(local)).toVar(), rim = side.x.min(side.y).toVar();
      const corner = vec2(groundHash(cell.add(17)), groundHash(cell.add(53))).add(0.5).floor().mul(size);
      const away = local.sub(corner).abs().toVar();
      const broken = within(away.x.add(away.y).add(groundNoise(at.div(0.09)).sub(0.5).mul(0.08)),
        size.mul(groundHash(cell.add(91)).mul(0.75)).mul(outer));
      const lapping = within(rim, groundNoise(at.div(0.21).add(5)).sub(0.3).max(0).mul(0.45).mul(outer).toVar());
      const distant = smoothstep(0.25, 0.9, ground.pixel).toVar();
      const joint = smoothstep(0.006, ground.pixel.max(0.012).add(0.006), rim).oneMinus().mul(distant.oneMinus());

      concrete.mulAssign(mix(groundHash(cell.add(7)).mul(0.14).add(0.93), 1, distant).mul(joint.mul(0.28).oneMinus()));
      // grit and blotches up close, or a lone block at one's feet is a flat grey shape
      const worn = groundNoise(at.div(0.04)).mul(0.16).add(groundNoise(at.div(0.27).add(31)).mul(0.24)).add(0.8);
      concrete.mulAssign(mix(worn, 1, smoothstep(0.01, 0.12, ground.pixel)));
      laid.assign(mix(score.step(0).oneMinus().mul(broken.oneMinus()).mul(lapping.oneMinus()), laid, distant));
    }

    color.assign(mix(color, concrete, laid));
    if (groundGrime) color.mulAssign(groundGrime(at, laid.mul(profile.grime)));
    bump.assign(mix(bump, vec3(0.5, 0.5, 1), laid));
  });
  return { color, bump, soilBump, coarse, reached };
}

// ground: snow as a surface. How much lies where is the game's (or a map library's) to say, 0..1; here is only what it looks like.
//   snowNodes(TSL, look)                     colour, roughness and normal of the snow at a place, and how it shines at a light. Inside Fn()
//   addSnowLight(THREE, TSL, material, o)    makes a standard node material shine like that in every light it gets, shadows included
// The wind pattern and the light are rewritten in TSL from snowflow_demo, MIT, Copyright (c) 2026 Maksymilian Dendura (see NOTICE);
// the colours and the large drifts come from the snow of Mount Fuji in tin-apocalypse. No textures, no extra draw calls.

/** What is used when nothing is said. Any number may be a uniform or a node, except quality, drift, windFrom and north. */
const SNOW_LOOK = {
  quality: 'high',                                    // 'low' (phones): colour, blue shade and roughness, nothing finer than the drifts
  fresh: [.83, .87, .94], packed: [.6, .68, .82],     // loose snow, and blown hard. In the colour space the caller mixes in; these are linear
  roughness: .62, packedRoughness: .5,
  drift: [23, 41], tone: .6,                          // the large drifts: metres across and along the wind; their share of the tone, the rest is input.hollow
  windFrom: 270, north: [0, -1],                      // where the wind comes FROM, degrees, 0 north, clockwise; which way north is in the game's [x, z]
  relief: 1, ridge: 2.3,                              // how deep the wind has carved, 0 smooth; length of a ridge in metres
  ragged: 0, raggedSize: 1.6,                         // breaks an amount between 0 and 1 up into patches, 0..1; metres
  soft: .5,                                           // how far light creeps round an edge into the shade
  shade: [.84, .94, 1.08],                            // colour of the light from all around: what a shadow is lit by
  deep: [.55, .72, 1],                                // colour of light that came through snow: red goes first
  through: .5,                                        // how much shines through towards the eye when looking into the sun
  sparkle: 1,                                         // the single crystals
};

// functions with a name may be in a shader only once
const snowKits = new WeakMap();
function snowNoise(TSL, groundHash) {
  if (snowKits.has(groundHash)) return snowKits.get(groundHash);
  const { Fn, vec2, vec3, floor, fract } = TSL;
  const lean = (i, f) => { const h = groundHash(i).toVar(); return vec2(h, fract(h.mul(157.31))).mul(2.6).sub(1.3).toVar(); };
  /** x: about -1..1, yz: how it changes along p. Exact, so a normal needs no second look */
  const snowWave = Fn(([p]) => {
    const i = floor(p).toVar(), f = fract(p).toVar(), u = f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10)).toVar(), du = f.mul(f).mul(30).mul(f.mul(f.sub(2)).add(1));
    const a = lean(i), b = lean(i.add(vec2(1, 0))), c = lean(i.add(vec2(0, 1))), d = lean(i.add(vec2(1, 1)));
    const va = a.dot(f).toVar(), vb = b.dot(f.sub(vec2(1, 0))).toVar(), vc = c.dot(f.sub(vec2(0, 1))).toVar(), vd = d.dot(f.sub(vec2(1, 1))).toVar();
    const k = va.sub(vb).sub(vc).add(vd).toVar(), uxy = u.x.mul(u.y);
    const slope = a.add(b.sub(a).mul(u.x)).add(c.sub(a).mul(u.y)).add(a.sub(b).sub(c).add(d).mul(uxy)).add(du.mul(vec2(u.y, u.x).mul(k).add(vec2(vb.sub(va), vc.sub(va)))));
    return vec3(va.add(vb.sub(va).mul(u.x)).add(vc.sub(va).mul(u.y)).add(k.mul(uxy)), slope);
  }).setLayout({ name: 'snowWave', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }] });
  snowKits.set(groundHash, snowWave); return snowWave;
}

/**
 * @param {object} TSL  three/tsl
 * @param {object} look  what differs from SNOW_LOOK
 * @param {object} noises  { groundHash, groundNoise } of the set the shader already has; left out, groundNodes(TSL)
 * @returns {object}
 *   surface({ at, amount, pixel, normal, hollow })  -> { amount, color, roughness, normal }, to be mixed over the ground by `amount`.
 *       at: metres in the ground plane, x and z. amount: 0..1. pixel: metres one pixel covers there; what is finer fades out instead of flickering.
 *       normal: of the land, world space, y up (left out: flat). hollow: 0..1, how sheltered (left out: .5)
 *   shine({ at, pixel, normal, toSun, toEye, axis })  -> { body, spark }, for one light. Radiance = its colour * (albedo * body + spark).
 *       body comes on top of plain Lambert light. Vectors in one space, unit length; axis: the world's x in that space (left out: world space)
 */
function snowNodes(TSL, look = {}, { groundHash, groundNoise } = groundNodes(TSL)) {
  const { float, vec2, vec3, If, mix, smoothstep, floor, fract } = TSL, o = { ...SNOW_LOOK, ...look }, high = o.quality !== 'low';
  const three = v => Array.isArray(v) ? vec3(...v) : vec3(v), fade = (from, to, pixel) => smoothstep(from, to, pixel).oneMinus();
  const turned = (Number(o.windFrom) + 180) * Math.PI / 180, far = Math.hypot(...o.north) || 1, n = o.north.map(v => v / far), c = Math.cos(turned), s = Math.sin(turned);
  const way = [n[0] * c - n[1] * s, n[1] * c + n[0] * s];   // where it blows to. East is to the right of north, seen from above

  const surface = ({ at, amount = 1, pixel = 0, normal = vec3(0, 1, 0), hollow = .5 }) => {
    const wide = float(pixel).toVar(), covered = float(amount).toVar();
    const wind = vec2(at.x.mul(way[1]).sub(at.y.mul(way[0])), at.x.mul(way[0]).add(at.y.mul(way[1]))).toVar();   // across it, along it
    if (o.ragged !== 0) {
      const size = float(o.raggedSize), finer = float(.5).sub(groundNoise(at.div(size.mul(.17)).add(23))).mul(.35).mul(fade(size.mul(.05), size.mul(.14), wide));
      const patch = covered.add(groundNoise(at.div(size).add(71)).sub(.5).add(finer).mul(covered.min(covered.oneMinus())).mul(4)).clamp(0, 1);
      covered.assign(mix(covered, smoothstep(.36, .64, patch), fade(size.mul(.3), size.mul(.8), wide).mul(o.ragged)));
    }
    const small = Math.min(...o.drift), drift = mix(.5, groundNoise(wind.div(vec2(...o.drift)).add(5)), fade(small * .3, small * .8, wide));
    const tone = drift.mul(o.tone).add(float(hollow).mul(float(1).sub(o.tone))).toVar(), slope = vec2(0).toVar();
    if (high) {
      const snowWave = snowNoise(TSL, groundHash), size = float(o.ridge);
      // what is finer than a pixel is not worked out at all
      If(covered.greaterThan(0).and(wide.lessThan(size.mul(.35))), () => {
        // the wind veers a little from place to place and carves longer or shorter: one direction everywhere looks like corduroy
        const veer = groundNoise(at.div(37).add(31)).sub(.5).mul(1.1).toVar(), thin = groundNoise(at.div(26).add(7)).mul(2.2).add(1.7).toVar();
        const scour = smoothstep(.3, .65, groundNoise(at.div(19).add(53))).mul(.8).add(.2).toVar(), cv = veer.cos().toVar(), sv = veer.sin().toVar();
        const w = vec2(wind.x.mul(cv).sub(wind.y.mul(sv)), wind.x.mul(sv).add(wind.y.mul(cv))).toVar(), carved = vec2(0).toVar();
        // ridges along the wind, sharp on top: three sizes, each turned against the one before and only where that one stands high
        const held = float(1).toVar();
        for (let i = 0, big = 1, a = .5; i < 3; i++, big *= 2.11, a *= .52) {
          const length = size.div(big), width = length.div(thin), seen = fade(width.mul(.15), width.mul(.45), wide), ct = Math.cos(i * .717), st = Math.sin(i * .717);
          If(wide.lessThan(width.mul(.45)), () => {
            const q = vec2(w.x.mul(thin), w.y).mul(big).div(size).toVar(), v = snowWave(vec2(q.x.mul(ct).sub(q.y.mul(st)), q.x.mul(st).add(q.y.mul(ct))).add(i * 17)).toVar();
            const up = v.x.abs().oneMinus().toVar(), d = vec2(v.y.mul(ct).add(v.z.mul(st)), v.z.mul(ct).sub(v.y.mul(st))).mul(up.mul(-2).mul(v.x.sign())).mul(vec2(thin, 1)).mul(big).div(size);
            const much = held.mul(a).mul(seen).mul(scour).toVar(); carved.addAssign(d.mul(much).mul(.125));
            tone.addAssign(up.mul(up).sub(.55).mul(much).mul(.7)); held.assign(mix(1, up.mul(up), .65));
          });
        }
        // ripples across the wind, most where it has not carved
        If(wide.lessThan(.066), () => {
          const v = snowWave(vec2(w.x.div(.42), w.y.div(.145))).toVar(); carved.addAssign(vec2(v.y.div(.42), v.z.div(.145)).mul(.011).mul(scour.mul(-.8).add(1.25)).mul(fade(.022, .066, wide)));
        });
        // grains
        for (const [size, depth] of [[.115, .004], [.027, .0011]]) If(wide.lessThan(size * .45), () => {
          const v = snowWave(w.div(size).add(size * 1e4)).toVar(), seen = fade(size * .15, size * .45, wide); carved.addAssign(v.yz.mul(depth / size).mul(seen)); tone.addAssign(v.x.mul(seen).mul(.12));
        });
        carved.mulAssign(float(o.relief).mul(covered));
        // back from the veered wind to the map
        const a = vec2(carved.x.mul(cv).add(carved.y.mul(sv)), carved.y.mul(cv).sub(carved.x.mul(sv))).toVar();
        slope.assign(vec2(a.x.mul(way[1]).add(a.y.mul(way[0])), a.y.mul(way[1]).sub(a.x.mul(way[0]))));
      });
    }
    const loose = tone.clamp(0, 1).toVar(), land = vec3(normal).toVar(), up = land.y.max(0);
    return {
      amount: covered, color: mix(three(o.packed), three(o.fresh), loose).toVar(), roughness: mix(float(o.packedRoughness), float(o.roughness), loose),
      normal: high ? vec3(land.x.sub(slope.x.mul(up)), land.y, land.z.sub(slope.y.mul(up))).normalize().toVar() : land,
    };
  };

  const shine = ({ at, pixel = 0, normal, toSun, toEye, axis = vec3(1, 0, 0) }) => {
    const facing = normal.dot(toSun).toVar(), soft = float(o.soft), deep = three(o.deep), spark = float(0).toVar();
    // light goes in and comes out some way further: round the edge it is still light, and bluer
    const body = deep.mul(facing.add(soft).div(soft.add(1)).clamp(0, 1).pow(soft.add(1)).sub(facing.max(0)).max(0)).div(Math.PI).toVar();
    if (!high) return { body, spark };
    body.addAssign(deep.mul(toEye.dot(toSun.add(normal.mul(.28)).normalize().negate()).clamp(0, 1).pow(6)).mul(o.through));
    // one crystal to a cell, leaning its own way; it stays where it is, and shows when it happens to throw the sun at the eye
    const across = normal.dot(toEye).clamp(0, 1).oneMinus().pow(3), lit = smoothstep(.02, .35, facing).mul(smoothstep(.55, .95, facing).mul(-.55).add(1)), open = across.mul(lit).mul(o.sparkle).toVar();
    If(open.greaterThan(.002).and(float(pixel).lessThan(.0925)), () => {
      const half = toEye.add(toSun).normalize().toVar(), side = axis.cross(normal).normalize().toVar(), ahead = side.cross(normal);
      for (const [cell, edge, much, move] of [[.052, 400, 6, 0], [.185, 700, 8, 53]]) {
        const p = at.add(move).div(cell).toVar(), id = floor(p).toVar(), h = groundHash(id).toVar(), r = h2 => fract(h.mul(h2));
        // never drawn smaller than a pixel: wider and fainter instead, then gone
        const wide = float(pixel).div(cell).mul(.6).max(.17).toVar(), off = p.sub(id).sub(.5).sub(vec2(h, r(61.7)).sub(.5).mul(.6)).length().div(wide);
        const turn = r(977.3).mul(Math.PI * 2).toVar(), lean = r(4099.1).mul(.26).add(.04);
        const face = normal.add(side.mul(turn.cos()).add(ahead.mul(turn.sin())).mul(lean)).normalize();
        spark.addAssign(off.mul(off).oneMinus().clamp(0, 1).mul(face.dot(half).clamp(0, 1).pow(edge)).mul(float(.17).div(wide).pow(2)).mul(fade(cell * .25, cell * .5, float(pixel))).mul(much));
      }
      spark.mulAssign(open);
    });
    return { body, spark };
  };
  return { surface, shine };
}

/**
 * Snow in every light the material gets (sun, moon, a lamp), each with its own shadow: no sparkle where no light falls. Before the first frame.
 * material: MeshStandardNodeMaterial or MeshPhysicalNodeMaterial, three.js r180 or newer. Its colour, normal and roughness stay as they are.
 * amount: how much of the surface is snow. at, pixel: as for surface(). All nodes that are ready once colorNode has run (TSL's property()).
 * The rest is a look, see SNOW_LOOK. Gives the material back.
 */
function addSnowLight(THREE, TSL, material, { amount = 1, at, pixel = 0, noises, ...look } = {}) {
  const make = material.setupLightingModel;
  if (typeof THREE.PhysicalLightingModel !== 'function' || typeof make !== 'function') { console.warn('snow: not for this three.js or material, its light was left as it was'); return material; }
  const { float, vec3, vec4, smoothstep, normalView, positionViewDirection, positionWorld, diffuseColor, cameraViewMatrix } = TSL, o = { ...SNOW_LOOK, ...look };
  material.setupLightingModel = function (builder) {
    const model = make.call(this, builder), { direct, indirectDiffuse } = model, { shine } = snowNodes(TSL, look, noises), much = float(amount);
    model.direct = function (light, b) {
      direct.call(this, light, b);
      const { lightDirection, lightColor, reflectedLight } = light, axis = cameraViewMatrix.mul(vec4(1, 0, 0, 0)).xyz;
      const { body, spark } = shine({ at: at ?? positionWorld.xz, pixel, normal: normalView, toSun: lightDirection, toEye: positionViewDirection, axis });
      reflectedLight.directDiffuse.addAssign(lightColor.mul(diffuseColor.rgb).mul(body).mul(much));
      if (o.quality !== 'low') reflectedLight.directSpecular.addAssign(lightColor.mul(spark).mul(smoothstep(.5, .9, much)));
    };
    model.indirectDiffuse = function (b) {
      indirectDiffuse.call(this, b);
      const { irradiance, reflectedLight } = b.context, shade = Array.isArray(o.shade) ? vec3(...o.shade) : vec3(o.shade);
      reflectedLight.indirectDiffuse.addAssign(irradiance.mul(diffuseColor.rgb).mul(shade.sub(1)).mul(much).div(Math.PI));
    };
    return model;
  };
  return material;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { GROUND_GLSL, groundNodes, groundAlpine, groundRelief, groundAlpineShare, mixGround, layerGround, groundSoil, SNOW_LOOK, snowNodes, addSnowLight });
P.parts.ground = '0.60.0';
})();
