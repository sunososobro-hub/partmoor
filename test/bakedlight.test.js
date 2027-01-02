// What `bakedlight` does without a graphics card: finds the numbers in a file, asks for the right pictures, and leaves everything alone where it cannot work
import test from 'node:test'; import assert from 'node:assert/strict';
import { bakedLightData, loadBakedLight, createBakedLight } from '../src/world/sky/bakedlight.js';
const data = { size: 4, sets: { day: { file: 'a_day.webp', scale: 3 }, night: { file: 'a_night.webp', scale: 2 } } };
const T = { Texture: class { constructor(i) { this.image = i; } dispose() { this.gone = true; } }, SRGBColorSpace: 'srgb', LinearFilter: 1 };
test('the numbers are found wherever the loader put them', () => { const tree = list => ({ traverse: f => list.forEach(f) }); assert.equal(bakedLightData(tree([{ userData: {} }, { userData: { bakedLight: data } }])), data); assert.equal(bakedLightData(tree([{}])), null); assert.equal(bakedLightData(null), null); });
test('pictures: only the sets asked for, at the address the game gives, and never with smaller copies', async () => {
  const asked = [], load = async at => { asked.push(at); return { at, close() {} }; }, t = await loadBakedLight(T, data, { url: f => 'https://x/' + f, sets: ['night'], load });
  assert.deepEqual(asked, ['https://x/a_night.webp']); assert.deepEqual(Object.keys(t), ['night']); assert.equal(t.night.generateMipmaps, false); assert.equal(t.night.flipY, false); assert.equal(t.night.colorSpace, 'srgb');
  await assert.rejects(loadBakedLight(T, data, { sets: ['noon'], load }), /no set noon/);
});
test('no TSL or a three.js without lightMapNode: one warning, nothing touched', t => {
  const said = t.mock.method(console, 'warn', () => {}), mesh = { isMesh: true, material: {}, userData: { baked: [1, 1, 0, 0] }, geometry: { attributes: { uv1: {} } } }, was = mesh.material, root = { traverse: f => f(mesh) };
  for (const [three, TSL] of [[T, undefined], [{ ...T, MeshStandardNodeMaterial: class {} }, {}]]) { const b = createBakedLight(three, TSL, { data, textures: { day: new T.Texture({}) } }); assert.equal(b.apply(root), 0); b.set({ day: .5 }); b.remove(root); b.dispose(); }
  assert.equal(mesh.material, was); assert.equal(said.mock.callCount(), 2);
});
test('a set nobody baked is an error, not darkness', () => { assert.throws(() => createBakedLight(T, undefined, { data, textures: { noon: {} } }), /no set noon/); });
