/* partmoor 0.6.0 ground | Apache-2.0 | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Ground made of several textures: concrete yards with weeds in the joints, bare soil, lawn. The textures are in the shared model library
 * (`base/textures/ground`, `surface`). Three ideas: patches come from noise, so nobody paints a mask; where two grounds meet the higher
 * one shows first, so grass stands out of the cracks instead of fading; one texture is laid twice at different places, so it does not repeat.
 * GROUND_GLSL is plain GLSL for WebGL 2 and works in any renderer. mixGround() puts it into a three.js material; nothing is imported here. */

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
}`;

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

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { GROUND_GLSL, mixGround });
P.parts.ground = '0.6.0';
})();
