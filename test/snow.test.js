// The snow of ground without a graphics card: what a game may count on, and that another three.js is left alone. The picture itself: snow.mjs.
import test from 'node:test'; import assert from 'node:assert/strict';
import { SNOW_LOOK, addSnowLight } from '../src/world/land/ground.js';

test('the look: wind as in a weather report, colours below white, blue in the shade and deep down', () => {
  assert.deepEqual([SNOW_LOOK.quality, SNOW_LOOK.north, SNOW_LOOK.ragged], ['high', [0, -1], 0]);
  for (const c of [SNOW_LOOK.fresh, SNOW_LOOK.packed]) assert.ok(c.every(v => v > 0 && v < .96) && c[2] > c[0], 'snow is never pure white: ' + c);
  for (const c of [SNOW_LOOK.shade, SNOW_LOOK.deep]) assert.ok(c[0] < c[1] && c[1] < c[2], 'red goes first: ' + c);
});
test('a three.js or a material that it does not know keeps its light, and says so', () => {
  const warn = console.warn, said = []; console.warn = m => said.push(m);
  try { const a = { setupLightingModel() {} }, was = a.setupLightingModel, b = {}; assert.equal(addSnowLight({}, {}, a), a); assert.equal(a.setupLightingModel, was); assert.equal(addSnowLight({ PhysicalLightingModel: class {} }, {}, b), b); assert.deepEqual(b, {}); } finally { console.warn = warn; }
  assert.equal(said.length, 2); assert.match(said[0], /^snow: /);
});
test('the light is added to what the material did before, once per light, with that light\'s own colour', () => {
  const calls = [], node = new Proxy(() => {}, { get: (t, k) => k === 'then' ? undefined : k === Symbol.toPrimitive ? () => 0 : node, apply: () => node }), TSL = new Proxy({}, { get: () => node });
  const sum = name => ({ addAssign: () => calls.push(name) }), material = { setupLightingModel: () => ({ direct: () => calls.push('direct'), indirectDiffuse: () => calls.push('indirect') }) };
  const model = addSnowLight({ PhysicalLightingModel: class {} }, TSL, material, { quality: 'low' }).setupLightingModel({}), reflectedLight = { directDiffuse: sum('diffuse'), directSpecular: sum('specular'), indirectDiffuse: sum('shade') };
  model.direct({ lightDirection: node, lightColor: node, reflectedLight }, {}); model.indirectDiffuse({ context: { irradiance: node, reflectedLight } });
  assert.deepEqual(calls, ['direct', 'diffuse', 'indirect', 'shade'], 'a phone gets no sparkle');
});
