import test from 'node:test'; import assert from 'node:assert/strict';
import { createSurfaces } from '../src/world/surface/surface.js';

// only what the cache touches of three.js
class Texture { constructor(image) { this.image = image; this.isTexture = true; this.gone = false; } dispose() { this.gone = true; } }
class DataTexture extends Texture { constructor(data, width, height) { super({ data, width, height }); } }
const THREE = { Texture, DataTexture, SRGBColorSpace: 'srgb', NoColorSpace: '', RepeatWrapping: 1, LinearMipmapLinearFilter: 2, LinearFilter: 3 };
const picture = (w = 4) => ({ data: new Uint8Array(w * w * 4), width: w, height: w });
const make = (surfaces, fails = new Set()) => { const asked = []; return { asked, kit: createSurfaces(THREE, { surfaces, load: async (s, role) => { asked.push(`${role}:${s}`); return fails.has(s) ? null : picture(+s.match(/\d+/)?.[0] || 4); } }) }; };
const STEEL = { version: 1, maps: { base: { 512: 'c512', 1024: 'c1024' }, normal: 'n8', orm: 'o8' } };

test('one picture per file and colour space, however often it is asked for', async () => {
  const { kit, asked } = make({ steel: STEEL, beam: { version: 1, maps: { base: { 1024: 'c1024' }, normal: 'n8' } } });
  const [a, b, c] = await Promise.all([kit.get('steel'), kit.get('steel'), kit.get('beam')]);
  assert.equal(a.maps.base, b.maps.base); assert.equal(a.maps.base, c.maps.base); assert.equal(a.maps.normal, c.maps.normal);
  assert.deepEqual(asked.sort(), ['base:c1024', 'normal:n8', 'orm:o8']); assert.equal(kit.stats().textures, 3);
  assert.equal(a.maps.base.colorSpace, 'srgb'); assert.equal(a.maps.normal.colorSpace, ''); assert.equal(a.maps.orm.colorSpace, ''); assert.equal(a.maps.base.flipY, false); assert.equal(a.maps.base.wrapS, 1);
  assert.equal(kit.stats().bytes, Math.round(1024 * 1024 * 4 * 4 / 3) + 2 * Math.round(8 * 8 * 4 * 4 / 3));
  kit.release(a); kit.release(a); kit.release(c); await 0; assert.equal(b.maps.base.gone, false, 'still used by b');
  kit.release(b); await new Promise(r => setTimeout(r)); assert.ok(b.maps.base.gone && b.maps.orm.gone); assert.deepEqual(kit.stats(), { textures: 0, bytes: 0 });
});
test('a narrower picture on a weaker device, never no picture', async () => {
  const { kit } = make({ steel: STEEL });
  assert.equal((await kit.get('steel', { size: 512 })).maps.base.image.width, 512);
  assert.equal((await kit.get('steel', { size: 800 })).size, 512);
  assert.equal((await kit.get('steel', { size: 64 })).maps.base.image.width, 512, 'none fits: the narrowest');
  assert.equal((await kit.get('steel')).size, 1024);
});
test('an unknown surface and a picture that does not load leave the model as it is', async () => {
  const fails = new Set(['n8']), { kit, asked } = make({ steel: STEEL, bare: { version: 1, maps: {} } }, fails);
  for (const id of ['wood', 'bare', 'toString', undefined]) assert.equal(await kit.get(id), null, String(id));
  assert.equal(asked.length, 0);
  assert.equal(await kit.get('steel'), null); await new Promise(r => setTimeout(r)); assert.equal(kit.stats().textures, 0, 'the pictures that did load are let go');
  fails.clear(); assert.ok(await kit.get('steel'), 'asked again, it loads');
});
test('a new version is a new picture', async () => {
  const surfaces = { steel: { version: 1, maps: { base: 'c8' } } }, { kit } = make(surfaces);
  const a = await kit.get('steel'); surfaces.steel = { version: 2, maps: { base: 'c8' } };
  assert.notEqual((await kit.get('steel')).maps.base, a.maps.base);
});
