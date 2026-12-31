// ground: high-ground material, for the graphics card and for the CPU.
import { smoothBetween as alpineSmooth, smoothCurve } from '../../../base/math.js';
import { groundNodes } from './nodes.js';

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
export function groundAlpine(TSL, input, profile, noise = groundNodes(TSL).groundNoise) {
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
export function groundAlpineShare(input, profile, noise = alpineNoise) {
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
