/* partmoor 0.30.0 surface | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* The surface of a model: base colour, normal map and ORM (R ambient occlusion, G roughness, B metalness, as glTF packs them), read with a UV of
 * its own, not the one a palette lives on. In TSL, for WebGPURenderer (three.js r180 or newer), on WebGPU and on WebGL 2. Opt in, surface by surface:
 * what has no approved surface keeps the material it had, and pays nothing. Nothing is imported here: TSL and THREE are handed in.
 * Two halves: createSurfaces() holds the pictures (one copy each, however many models use them), surfaceNodes() is the shader. */

/**
 * The pictures of the surfaces a game has approved. A surface is asked for by its ID; an ID that is not in the list gives null.
 * The same picture (file and colour space) is loaded and held on the graphics card once, however many surfaces and models name it.
 * @param {object} THREE
 * @param {object} o
 *   surfaces   { id: { version, maps: { base, normal, orm } } }, each map either a source or { 512: source, 1024: source } by width.
 *              A source is whatever `load` understands, usually an address; an object is one source per object. A table is a plain object
 *              whose names are all widths. A map that is left out is not sampled
 *   load(source, role)   -> Promise of an image, an ImageBitmap, { data, width, height } or a THREE.Texture. role: 'base' | 'normal' | 'orm'.
 *              A Texture handed out twice for two colour spaces is not allowed: give a new one each call. It is changed to be read as
 *              glTF reads (flipY false, mipmaps, linear filters, repeat); a compressed one must already have v = 0 on top and bring its mipmaps
 *   anisotropy (1)
 * @returns {object}
 *   get(id, { size })    -> Promise of { id, version, size, maps: { base?, normal?, orm? } } (Textures), or null: unknown ID, no maps,
 *                           or one of them did not load (the whole surface falls back; asking again tries again).
 *                           size: the widest picture wanted (all of them). Per map the widest that fits, else the narrowest there is
 *   release(surface)     what get() gave, once it is no longer used; a picture nobody uses is disposed
 *   stats()              { textures, bytes }: what is held now; bytes is an estimate: RGBA8 with all mip levels, or the size of a compressed one's levels
 */
function createSurfaces(THREE, { surfaces = {}, load, anisotropy = 1 } = {}) {
  const held = new Map(), given = new WeakMap(), ids = new WeakMap();
  let nextId = 0;
  const pick = (map, size) => {
    // a table of widths is a plain object with nothing but widths for names; every other object is a source
    const names = map && [Object.prototype, null].includes(Object.getPrototypeOf(map)) ? Object.keys(map) : [];
    if (!names.length || !names.every(n => /^[1-9]\d*$/.test(n))) return { source: map, width: 0 };
    const widths = names.map(Number).sort((a, b) => a - b), fit = widths.filter(w => w <= size), width = fit.length ? fit[fit.length - 1] : widths[0];
    return { source: map[width], width };
  };
  const make = (got, role) => {
    let t = got;
    if (!t?.isTexture) t = got?.data ? new THREE.DataTexture(got.data, got.width, got.height) : new THREE.Texture(got);
    // as glTF, also for a Texture handed over: v = 0 is the top of the picture, smaller copies are used. A compressed picture cannot be
    // flipped or get copies made here: it keeps what it brought
    const levels = t.mipmaps?.length || 0;
    if (!t.isCompressedTexture) { t.flipY = false; t.premultiplyAlpha = false; t.generateMipmaps = !levels; }
    t.minFilter = t.isCompressedTexture && levels < 2 ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    t.colorSpace = role === 'base' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = anisotropy;
    return t;
  };
  const drop = key => {
    const h = held.get(key);
    if (!h || --h.users > 0) return;
    held.delete(key); h.ready.then(t => t?.dispose()); // the image may be the caller's: not closed
  };
  // one picture per version, source and colour space: two surfaces that name the same file share it
  // an object is itself: told apart by which one it is, never by a name that a string could also be
  const hold = (version, source, role) => {
    const object = source !== null && (typeof source === 'object' || typeof source === 'function');
    if (object && !ids.has(source)) ids.set(source, nextId++);
    const key = JSON.stringify([role === 'base', version, object ? 'object' : typeof source, object ? ids.get(source) : String(source)]);
    let h = held.get(key);
    if (!h) {
      h = { users: 0, texture: null, ready: null }; held.set(key, h);
      const mine = h;
      h.ready = Promise.resolve().then(() => load(source, role)).then(got => got ? (mine.texture = make(got, role)) : null).catch(() => null)
        .then(t => { if (!t && held.get(key) === mine) held.delete(key); return t; });
    }
    h.users++;
    return { key, ready: h.ready };
  };
  return {
    async get(id, { size = Infinity } = {}) {
      const s = Object.hasOwn(surfaces, id) ? surfaces[id] : null, roles = ['base', 'normal', 'orm'].filter(r => s?.maps?.[r]);
      if (!roles.length) return null;
      const picked = roles.map(r => { const p = pick(s.maps[r], size); return { role: r, width: p.width, ...hold(s.version, p.source, r) }; });
      const textures = await Promise.all(picked.map(p => p.ready));
      if (textures.some(t => !t)) { picked.forEach((p, i) => textures[i] && drop(p.key)); return null; }
      const out = { id, version: s.version, size: Math.max(...picked.map(p => p.width)) || null, maps: Object.fromEntries(picked.map((p, i) => [p.role, textures[i]])) };
      given.set(out, picked.map(p => p.key));
      return out;
    },
    release(surface) {
      const keys = surface && given.get(surface);
      if (!keys) return;
      given.delete(surface); keys.forEach(drop);
    },
    stats() {
      let textures = 0, bytes = 0;
      for (const { texture: t } of held.values()) if (t) {
        textures++;
        bytes += t.isCompressedTexture ? (t.mipmaps || []).reduce((sum, m) => sum + (m.data?.byteLength || 0), 0) : Math.round((t.image?.width || 0) * (t.image?.height || 0) * 4 * 4 / 3);
      }
      return { textures, bytes };
    },
  };
}

/**
 * The shader. surface() gives nodes for a NodeMaterial; where no picture is named, what was handed in comes back untouched and nothing is sampled.
 * The frame of the normal map is worked out per pixel from the screen derivatives of the place and the UV, so it needs no tangents in the model
 * and follows instances that positionNode turns or scales, and mirrored UVs.
 * @param {object} TSL    three/tsl
 * @param {object} THREE  only for maps named by a string
 * @returns {object}
 *   surface(input) -> { color, alpha, normal, roughness, metalness, ao, names }
 *     uv         vec2 node, needed with maps: the UV of the pictures, v = 0 at their top (as glTF). Below 0 or above 1 repeats
 *     uvScale    number, [x, y] or vec2 node (1); uvOffset likewise (0). For a UV in metres: 1 / metres per picture
 *     maps       { base, normal, orm }, each optional: a Texture, or a string: then every mesh brings its own in mesh.userData[string], so
 *                meshes that differ in their pictures share one material and one shader. `names` in the result lists those strings
 *     --- what the thing is without pictures (also what comes out where mask is 0)
 *     color      vec3 linear (tint)   roughness (1)   metalness (0)   ao (1)   alpha (1)
 *     normal     view space, unit. Hand over your own if positionNode turns the model (default: the geometry's, flipped on back sides)
 *     --- used together with the pictures
 *     tint             vec3 linear, times the base picture (1): vertex colour, instance tint. sRGB values must be made linear first
 *     roughnessFactor  times G of the ORM (1)   metalnessFactor  times B (1)   aoStrength  how much of R (1)
 *     normalScale      [x, y] or vec2 node ([1, 1]): strength of the normal map. It is read as glTF and OpenGL draw it: green = toward the top of
 *                      the picture. For a UV that runs the other way (v = 0 at the bottom) give [1, -1]
 *     mask             float node, for a model of which only a part has this surface (one mesh, one draw): above .5 the pictures, else as
 *                      without. Pixels outside do not read the pictures
 *   color is vec3, alpha is the picture's alpha times `alpha`; hand it to opacityNode or maskNode. ao is for aoNode (indirect light only).
 */
function surfaceNodes(TSL, THREE) {
  const { Fn, If, float, vec2, vec3, vec4, mix, texture, dFdx, dFdy, cross, dot, sign, max, inverseSqrt, normalViewGeometry, faceDirection, positionView } = TSL;
  const blanks = {};
  const blank = role => {
    if (!blanks[role]) {
      const t = new THREE.DataTexture(new Uint8Array(role === 'normal' ? [128, 128, 255, 255] : [255, 255, 255, 255]), 1, 1);
      t.colorSpace = role === 'base' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      // as createSurfaces makes them: the sampler is written into the shader from this one
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
      blanks[role] = t;
    }
    return blanks[role];
  };
  const two = (v, d) => v === undefined ? vec2(d, d) : typeof v === 'number' ? vec2(v, v) : Array.isArray(v) ? vec2(v[0], v[1]) : v;

  function surface({ uv, uvScale, uvOffset, maps = {}, mask, color, tint = vec3(1), alpha = 1, normal, roughness = 1, metalness = 0, ao = 1,
    roughnessFactor = 1, metalnessFactor = 1, aoStrength = 1, normalScale } = {}) {
    const names = Object.values(maps).filter(m => typeof m === 'string'), any = maps.base || maps.normal || maps.orm;
    if (any && !uv) throw new Error('surface: maps need a uv');
    const flat = normal || normalViewGeometry.mul(faceDirection);
    const at = any && uv.mul(two(uvScale, 1)).add(two(uvOffset, 0));
    const sample = (role, grad) => {
      const map = maps[role], own = typeof map === 'string';
      let node = texture(own ? blank(role) : map, at);
      if (grad) node = node.grad(grad[0], grad[1]);
      if (own) { node.mergeable = false; node.onObjectUpdate(({ object }) => object.userData[map]); }
      return node;
    };
    // `outside` as it is, or `inside(sample)`; with a mask the picture is only read where it is wanted
    const read = (role, outside, inside) => {
      if (!maps[role]) return outside;
      if (mask === undefined) return inside(sample(role));
      return Fn(() => {
        // taken before the branch: derivatives must not be taken where only some pixels go
        const grad = [dFdx(at).toVar(), dFdy(at).toVar()], out = outside.toVar();
        If(float(mask).greaterThan(.5), () => { out.assign(inside(sample(role, grad))); });
        return out;
      })();
    };

    const out = color === undefined ? tint : color;
    const base = read('base', vec4(out, alpha), s => vec4(s.rgb.mul(tint), s.a.mul(alpha)));
    const orm = read('orm', vec3(ao, roughness, metalness),
      s => vec3(mix(float(1), s.r, aoStrength).mul(ao), s.g.mul(roughnessFactor), s.b.mul(metalnessFactor)));

    let bent = flat;
    if (maps.normal) bent = Fn(() => {
      const N = vec3(flat).toVar(), p1 = dFdx(positionView).toVar(), p2 = dFdy(positionView).toVar(), u1 = dFdx(at).toVar(), u2 = dFdy(at).toVar();
      const a = cross(p2, N).toVar(), b = cross(N, p1).toVar(), turn = sign(dot(p1, a)).toVar();
      // along +u and along +v, each to length 1; a UV that does not change gives 0 and leaves the normal as it was
      const T = a.mul(u1.x).add(b.mul(u2.x)).mul(turn).toVar(), B = a.mul(u1.y).add(b.mul(u2.y)).mul(turn).toVar();
      T.mulAssign(inverseSqrt(max(dot(T, T), 1e-30))); B.mulAssign(inverseSqrt(max(dot(B, B), 1e-30)));
      const bend = s => {
        const m = s.xyz.mul(2).sub(1).toVar(), xy = m.xy.mul(two(normalScale, 1));
        return T.mul(xy.x).sub(B.mul(xy.y)).add(N.mul(m.z)).normalize();
      };
      if (mask === undefined) return bend(sample('normal'));
      const out = N.toVar();
      If(float(mask).greaterThan(.5), () => { out.assign(bend(sample('normal', [u1, u2]))); });
      return out;
    })();

    return {
      color: maps.base ? base.xyz : out,
      alpha: maps.base ? base.w : float(alpha),
      normal: bent,
      roughness: maps.orm ? orm.y : float(roughness),
      metalness: maps.orm ? orm.z : float(metalness),
      ao: maps.orm ? orm.x : float(ao),
      names,
    };
  }
  return { surface };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { createSurfaces, surfaceNodes });
P.parts.surface = '0.30.0';
})();
