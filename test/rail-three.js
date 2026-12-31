// Just enough of three.js (and of a canvas) for the original's createCar to run under node: the shapes are nothing, the turning is real
// ('YXZ'). test/rail.mjs compares what comes out with the real three.js.
const shape = () => { const g = { index: null, attributes: { position: { array: [], count: 0 }, normal: { array: [] } }, translate: () => g, rotateY: () => g, rotateZ: () => g, setAttribute: () => g }; return g; };
function Geometry() { return shape(); }
const turn = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } });
const place = () => Object.assign(turn(), { applyQuaternion({ of: r }) {
  const y = this.y * Math.cos(r.x) - this.z * Math.sin(r.x), z = this.y * Math.sin(r.x) + this.z * Math.cos(r.x), x = this.x;
  return this.set(x * Math.cos(r.y) + z * Math.sin(r.y), y, z * Math.cos(r.y) - x * Math.sin(r.y));
} });
class Thing { constructor() { this.rotation = turn(); this.position = place(); this.quaternion = { of: this.rotation, copy() { return this; }, multiply() { return this; } }; } add() {} }
export const THREE = {
  Group: Thing, Mesh: Thing, Color: class { set() {} r = 0; g = 0; b = 0; },
  BoxGeometry: Geometry, CylinderGeometry: Geometry, ExtrudeGeometry: Geometry, PlaneGeometry: Geometry, SphereGeometry: Geometry, BufferGeometry: Geometry,
  Shape: class {}, Vector2: class {}, Float32BufferAttribute: class {}, MeshLambertMaterial: class {}, MeshBasicMaterial: class {}, CanvasTexture: class {}, Euler: class {}, Quaternion: class {},
};
globalThis.document ??= { createElement: () => ({ getContext: () => ({}) }) };
