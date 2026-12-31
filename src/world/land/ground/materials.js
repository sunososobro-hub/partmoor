// ground: putting grounds into a three.js material (WebGLRenderer).
import { GROUND_GLSL } from './glsl.js';

/**
 * Lay a second ground over the `map` of a three.js material (Lambert, Standard, Phong or Basic). Changes the material: hand over a copy.
 * @param {object} o
 *   map      texture of the second ground, repeat wrapping
 *   height   its height map (`_h` in the library), optional; without it the brightness of the colour is used
 *   size     metres per tile, for both textures; the mesh needs no uv
 *   baseSize metres per tile of the material's own map
 *   amount   GLSL for how much there is, 0..1, from `at` (world x and z in metres). The default is patches of about 12 m
 */
export function mixGround(material, { map, height = null, size = 2, baseSize = size, amount = 'smoothstep(.4, .6, groundNoise(at / 12.) * .7 + groundNoise(at / 2.7) * .3)' }) {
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
export function layerGround(material, { layers, lines = '', soft = .15, drift = .25 }) {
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
