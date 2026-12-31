// ground: the functions in plain GLSL.

/** Functions only, no uniforms. Everything is in metres. Keep positions below about 40 000 m, or the noise gets coarse. */
export const GROUND_GLSL = `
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
