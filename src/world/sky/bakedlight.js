/* Light worked out beforehand for what stands still: soft shadows, daylight from a window, light thrown back by a coloured wall, at the price of looking at one picture. No lamp is added to the scene and
 * nothing is drawn twice. Several pictures, one per set of lights (day, night, lamps on ...), are added up, each as strong and as tinted as the game says at the moment; light adds up, so dusk with the
 * lamps on is right and not a cross-fade of two photos. For WebGPURenderer (three.js r188 or newer) and its WebGL 2 fallback. Nothing is imported: THREE and TSL are handed in.
 * The pictures, the second UV and the numbers come from meshmoor's tools/light_bake.py (docs/light-bake.md there); how to use it: docs/sky.md. */

/** What tools/light_bake.py wrote into a file, found in a loaded glTF: { size, perMetre, sets: { day: { file, scale } } }, or null */
export function bakedLightData(root) {
  let data = null; root?.traverse?.(o => { data ??= o.userData?.bakedLight ?? null; }); return data;
}

/**
 * Fetches the pictures of the sets. -> { day: texture, night: texture }
 *   data   bakedLightData(gltf.scene), or the same object from elsewhere
 *   url    (file name) => address; games that keep their files in the library ask their own list here
 *   sets   only these (all)
 *   load   (address) => something to draw (ImageBitmap, img, canvas), instead of fetch
 */
export async function loadBakedLight(THREE, data, { url = f => f, sets = Object.keys(data.sets), load } = {}) {
  const open = load ?? (async at => { const r = await fetch(at); if (!r.ok) throw new Error(`bakedlight: ${at} ${r.status}`); return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); });
  const made = await Promise.all(sets.map(async name => {
    if (!data.sets[name]) throw new Error(`bakedlight: no set ${name}`);
    const t = new THREE.Texture(await open(url(data.sets[name].file)));
    // no smaller copies of it: pieces that lie side by side in the picture would run into one another
    t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.name = `baked ${name}`; t.needsUpdate = true; return [name, t];
  }));
  return Object.fromEntries(made);
}

/**
 * createBakedLight(THREE, TSL, { data, textures, ... }) -> { apply, remove, set, node, strength, textures, dispose }
 *   data        bakedLightData(); scale of every set is how bright white in its picture is
 *   textures    { name: texture }, from loadBakedLight or the game's own loader (sRGB, flipY off, no mipmaps)
 *   start       { name: strength } to begin with; left out: the first set 1, the others 0
 *   lights      which of the scene's own lamps still reach what is baked. [] none, and they cost nothing there; [lamp, ...] only these; left out: all of them, as before.
 *               The sun and sky that are in the picture already must not shine on it again
 *   uv          number of the second UV (1)
 *   power       times everything (1)
 *   floor       [r, g, b] light that is there however dark the sets are (0)
 */
export function createBakedLight(THREE, TSL, { data, textures, start, lights, uv: channel = 1, power = 1, floor = [0, 0, 0] } = {}) {
  const names = Object.keys(textures ?? {}), able = !!TSL && 'lightMapNode' in (THREE.MeshStandardNodeMaterial ? new THREE.MeshStandardNodeMaterial() : {});
  for (const n of names) if (!data?.sets?.[n]) throw new Error(`bakedlight: no set ${n}`);
  if (!able) console.warn('bakedlight: needs WebGPURenderer and three.js r188 or newer; everything stays as it was');
  const strength = Object.fromEntries(names.map((n, i) => [n, { weight: start ? start[n] ?? 0 : +!i, tint: [1, 1, 1] }])), dressed = new Map(), worn = new Map();
  let U = null, node = null;

  if (able) {
    const { Fn, If, uniform, texture, uv, vec3, vec4, userData, varying, renderGroup } = TSL;
    // shared by all: sent once a frame, and an ordinary material sees the change too
    U = { floor: uniform(new THREE.Vector3(...floor)).setGroup(renderGroup), gain: Object.fromEntries(names.map(n => [n, uniform(new THREE.Vector3()).setGroup(renderGroup)])) };
    const place = vec4(userData('bakedRect', 'vec4')), at = varying(uv(channel).mul(place.xy).add(place.zw));
    // read within the triangle also where it covers only part of a pixel (antialias): a hair outside lies another piece of the scene, and edges would sparkle
    at.setInterpolation(THREE.InterpolationSamplingType.PERSPECTIVE, THREE.InterpolationSamplingMode.CENTROID);
    node = Fn(() => {
      const sum = vec3(U.floor).toVar(), p = at.toVar();
      for (const n of names) If(U.gain[n].dot(vec3(1)).greaterThan(0), () => { sum.addAssign(texture(textures[n], p).level(0).rgb.mul(U.gain[n])); });   // a set that is off is not looked at
      return sum;
    })();
  }
  const send = () => { if (U) for (const n of names) { const { weight, tint } = strength[n], k = weight * data.sets[n].scale * power; U.gain[n].value.set(tint[0] * k, tint[1] * k, tint[2] * k); } };
  send();

  /** where a mesh lies in the picture: written on its node, or on the group a mesh of several materials was made into */
  const placeOf = o => { for (let n = o, k = 0; n && k < 2; n = n.parent, k++) { const r = n.userData?.baked; if (r !== undefined) return r || null; if (n.parent?.isMesh) break; } return null; };
  const dress = m => {
    if (!worn.has(m)) { const c = m.clone(); c.lightMapNode = node; if (lights) c.lightsNode = TSL.lights(lights); worn.set(m, c); }
    return worn.get(m);
  };
  const off = o => { const was = dressed.get(o); if (!was) return; o.material = was.material; if (was.rect === undefined) delete o.userData.bakedRect; else o.userData.bakedRect = was.rect; dressed.delete(o); };

  return {
    /** Lays the light on every mesh under root that was baked; the others stay as they are. Materials are copied, so what shares one with something that moves is not touched. -> how many meshes */
    apply(root) {
      let n = 0; if (!able || !names.length) return n;
      root.traverse(o => {
        const r = o.isMesh && !dressed.has(o) && o.geometry.attributes[channel ? `uv${channel}` : 'uv'] ? placeOf(o) : null; if (!r) return;
        dressed.set(o, { material: o.material, rect: o.userData.bakedRect }); o.userData.bakedRect = new THREE.Vector4(...r); o.material = Array.isArray(o.material) ? o.material.map(dress) : dress(o.material); n++;
      });
      return n;
    },
    /** As it was before, for everything under root (or for all) */
    remove(root) { if (root) root.traverse(off); else for (const o of [...dressed.keys()]) off(o); },
    /** { day: .2, night: { weight: 1, tint: [1, .9, .8] } }: what is not named stays. As often as you like: it only changes numbers */
    set(now) {
      for (const [n, v] of Object.entries(now)) { if (!strength[n]) throw new Error(`bakedlight: no set ${n}`); if (typeof v === 'number') strength[n].weight = v; else Object.assign(strength[n], v); }
      send();
    },
    /** the light itself, vec3 (three.js units of irradiance), for a material of your own: material.lightMapNode = baked.node. The mesh needs userData.bakedRect (Vector4) */
    node, strength, textures,
    /** Takes it off and frees the pictures and the copied materials */
    dispose() { this.remove(); for (const m of worn.values()) m.dispose(); worn.clear(); for (const t of Object.values(textures ?? {})) { t.image?.close?.(); t.dispose(); } },
  };
}
