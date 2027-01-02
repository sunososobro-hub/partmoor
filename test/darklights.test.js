import test from 'node:test'; import assert from 'node:assert/strict';
import { skipDarkLights } from '../src/perf/card/darklights.js';

// just enough of three/tsl to see what stands in an if()
const node = name => new Proxy({}, { get: (_, k) => k === 'toString' || k === Symbol.toPrimitive ? () => name : () => node(`${name}.${String(k)}`) });
const makeTSL = ifs => ({ vec3: () => node('v'), If: (when, then) => { ifs.push(String(when)); then(); } });
function makeLight() {
  class Own { constructor(light) { this.light = light; this.colorNode = node('colour'); this.cutoffDistanceNode = node('reach'); this.done = 0; } static get type() { return 'Own'; } getLightVector() { return node('way'); } setup() { this.done++; } }
  return class Light { static registerNode(n) { this.prototype._lightNode = n; } static { this.registerNode(Own); } };
}
test('darklights: a plain lamp is worked out inside an if, once', () => {
  const ifs = [], Light = makeLight(); assert.equal(skipDarkLights(makeTSL(ifs), [Light]), 1);
  const n = new (new Light()._lightNode)({}); n.setup({}); assert.deepEqual([ifs.length, n.done, n.constructor.type], [1, 1, 'Own']);
  assert.equal(skipDarkLights(makeTSL(ifs), [Light]), 0, 'not a second time');
});
test('darklights: lamps with a shadow or a picture are left as they are', () => {
  const ifs = [], Light = makeLight(); skipDarkLights(makeTSL(ifs), [Light]);
  for (const lamp of [{ castShadow: true }, { map: {} }]) { const n = new (new Light()._lightNode)(lamp); n.setup({}); assert.deepEqual([ifs.length, n.done], [0, 1]); }
});
test('darklights: another three.js is left alone', () => {
  class Old {} class Odd { static registerNode() { throw new Error('touched'); } } Odd.prototype._lightNode = class {};
  assert.equal(skipDarkLights(makeTSL([]), [Old, Odd, undefined]), 0);
});
