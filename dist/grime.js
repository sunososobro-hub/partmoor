/* partmoor 0.57.0 grime | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Dirt on what stands and lies outdoors, worked out per pixel, no pictures: mud splashed along the foot of a wall, streaks the rain has drawn
 * downwards, stains; big damp patches on paved ground. In TSL, for WebGPURenderer (three.js r180 or newer). It gives a colour to multiply with.
 * How to draw only: which wall is dirty, that glass stays cleaner and that roofs have none is the game's business, through `strength`.
 * Nothing is imported here: TSL and the noise (groundNodes of `ground`) are handed in. */

/** What is used when nothing is said. A game that keeps its own numbers can start from these. Colours: what clean white turns into, for pictures still in sRGB */
const GRIME = {
  wall: { color: [.68, .64, .57], size: 1, footHeight: .32, footRagged: .9375, foot: .9, streak: .5, stain: .3 },
  ground: { color: [.74, .72, .67], size: 1, patch: .7, spot: .45 },
};

/**
 * Call the results inside Fn(). Every number may also be a TSL node (a uniform), so it can be changed while the game runs without new shaders.
 * @param {object} TSL                   three/tsl
 * @param {object} o
 *   groundNoise(p)                      smooth noise 0..1, one bump per unit: hand over groundNodes(TSL)
 * @returns {object}
 *   wallGrime(place, strength, look)    vec3 to multiply the colour of a wall with
 *     place      vec2: x along the wall, in window widths (about 1.5 to 3 m); y up from its foot, in floors
 *     strength   how dirty, 0 = clean (1). Above 1 is allowed. Multiply in here what the game knows: glass, roofs, a bad part of town
 *     look       color       [r, g, b] or a vec3 node: the colour of the dirt
 *                size        how big streaks, stains and the ragged edge of the mud are; 2 = twice as big (1), more than 0
 *                footHeight  how high the mud reaches, in floors (.32), more than 0; for none set `foot` to 0
 *                footRagged  how uneven its upper edge is, as a share of footHeight (.9375); 0 = a straight line
 *                foot, streak, stain   how strong each of the three is (.9, .5, .3); 0 = none
 *   groundGrime(at, strength, look)     vec3 to multiply the colour of paved ground with
 *     at         vec2 in metres
 *     look       color, size as above; patch (.7): areas of some metres; spot (.45): stains of half a metre
 */
function grimeNodes(TSL, { groundNoise }) {
  const { float, vec2, vec3, mix, smoothstep } = TSL;
  const tint = c => Array.isArray(c) ? vec3(...c) : vec3(c), stained = (color, amount) => mix(vec3(1), tint(color), amount.min(1));
  const wallGrime = (place, strength = 1, look = {}) => {
    const { color, size, footHeight, footRagged, foot, streak, stain } = { ...GRIME.wall, ...look }, at = vec2(place).div(float(size)).toVar(), high = float(footHeight);
    const ragged = groundNoise(at.mul(vec2(5, 4))).sub(.5).mul(high.mul(footRagged));
    const mud = smoothstep(high.div(16), high, vec2(place).y.add(ragged)).oneMinus().mul(foot);
    // narrow across, long downwards, and only under some floors
    const run = smoothstep(.55, .85, groundNoise(at.mul(vec2(11, .9)).add(31))).mul(smoothstep(.3, .7, groundNoise(at.mul(vec2(1.3, .5)).add(57)))).mul(streak);
    const spots = smoothstep(.55, .9, groundNoise(at.mul(vec2(.9, 1.4)).add(113))).mul(stain);
    return stained(color, mud.add(run).add(spots).mul(strength));
  };
  const groundGrime = (at, strength = 1, look = {}) => {
    const { color, size, patch, spot } = { ...GRIME.ground, ...look }, p = vec2(at).div(float(size)).toVar();
    const big = smoothstep(.45, .8, groundNoise(p.div(5.3).add(91)).mul(.65).add(groundNoise(p.div(1.6).add(7)).mul(.35)));
    const small = smoothstep(.66, .82, groundNoise(p.div(.55).add(143)));
    return stained(color, big.mul(patch).add(small.mul(spot)).mul(strength));
  };
  return { wallGrime, groundGrime };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { GRIME, grimeNodes });
P.parts.grime = '0.57.0';
})();
