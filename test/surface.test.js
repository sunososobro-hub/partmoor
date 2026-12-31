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
test('a Texture handed over is read the glTF way too: v = 0 on top, with smaller copies', async () => {
  const mine = Object.assign(new Texture(picture(8)), { flipY: true, generateMipmaps: false, premultiplyAlpha: true, minFilter: 0, magFilter: 0, mipmaps: [] });
  const kit = createSurfaces(THREE, { surfaces: { a: { version: 1, maps: { base: 'x' } } }, load: async () => mine });
  const t = (await kit.get('a')).maps.base;
  assert.equal(t, mine); assert.deepEqual([t.flipY, t.generateMipmaps, t.premultiplyAlpha, t.minFilter, t.magFilter, t.needsUpdate], [false, true, false, 2, 3, true]);
});
test('a compressed Texture keeps the copies it brought, and is counted by their size', async () => {
  const levels = [{ data: new Uint8Array(64), width: 8, height: 8 }, { data: new Uint8Array(16), width: 4, height: 4 }];
  const zip = n => Object.assign(new Texture({ width: 8, height: 8 }), { isCompressedTexture: true, flipY: false, generateMipmaps: false, mipmaps: levels.slice(0, n) });
  const kit = createSurfaces(THREE, { surfaces: { a: { version: 1, maps: { base: 'two' } }, b: { version: 1, maps: { base: 'one' } } }, load: async s => zip(s === 'two' ? 2 : 1) });
  const a = (await kit.get('a')).maps.base; assert.deepEqual([a.generateMipmaps, a.mipmaps.length, a.minFilter], [false, 2, 2]); assert.equal(kit.stats().bytes, 80);
  assert.equal((await kit.get('b')).maps.base.minFilter, 3, 'one level: no mip filter, or it shows black');
});
test('an object can be a source; only a table of widths is a table', async () => {
  const got = [], one = { url: 'steel.png' }, narrow = { url: 's512' }, wide = { url: 's1024' };
  const kit = createSurfaces(THREE, { surfaces: { a: { version: 1, maps: { base: one } }, b: { version: 1, maps: { base: '#0' } }, c: { version: 1, maps: { base: { 512: narrow, 1024: wide } } }, d: { version: 1, maps: { base: one } } }, load: async s => { got.push(s); return picture(); } });
  const a = await kit.get('a'), b = await kit.get('b'), c = await kit.get('c', { size: 600 }), d = await kit.get('d');
  assert.deepEqual(got, [one, '#0', narrow]); assert.equal(got[0], one); assert.notEqual(a.maps.base, b.maps.base, 'a string cannot stand for an object'); assert.notEqual(c.maps.base, a.maps.base); assert.equal(d.maps.base, a.maps.base, 'the same object is one picture'); assert.equal(c.size, 512);
});
