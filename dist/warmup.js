/* partmoor 0.36.0 warmup | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Gets the graphics card ready while the loading screen is still up. A model that has arrived is not ready: its pictures are sent and its
 * shaders are built the first time it is drawn, and in the middle of a game that is a hitch of 100 to 200 ms.
 * This sends every picture, then really draws one example of each kind of thing into a single pixel, hidden and far away things included.
 * It works in small slices, so the loading bar keeps moving. three.js comes from the game (r128 and later).
 * With a WebGPURenderer (r188 or later, on WebGPU or WebGL 2) the shaders are built beside the game (compileAsync), so it may also run
 * while the player is already walking: give `shadows: false` then, or the shadows blink once. */

/**
 * @param THREE
 * @param {object} opts
 *   renderer, scene, camera
 *   draw(scene, camera)   when the game draws in its own way (effects drawn afterwards need other shaders). Default: renderer.render
 *   budget                milliseconds of work before the screen gets a turn
 *   target()              WebGPURenderer only: the RenderTarget the scene is drawn into, null for the screen. A shader built for one does not fit the other
 *   shadows               WebGPURenderer only: also draw what throws a shadow once, one a frame, for the shaders of the shadow maps
 * @returns warmup
 *   run({onProgress(0..1)})   -> {textures, kinds, failed}. Call it when everything is in the scene, before loading.done(). Later models: call
 *                                it again, only what is new is done
 *   prepare(object)           -> a promise. For what arrives while the player is walking: its shaders are built and its vertices and pictures sent before
 *                             you put it into the scene. One after the other; never rejects (what fails is only drawn with a hitch)
 *   waiting(object)          -> the promise of a prepare() still under way that has one of its materials, or null. Who shares a material with it
 *                             waits for that too: in the picture too soon it sends the pictures in the middle of a frame
 *   busy                      true while something is being prepared
 *   reset()                   call it before run() after changing the picture quality, the shadows or the number of lights: these need new shaders
 */
function createWarmup(THREE, { renderer, scene, camera, draw, budget = 12, shadows = true, target = () => null, rest } = {}) {
  let sent = new WeakSet(), drawn = new Set(), last = Promise.resolve(), waiting = 0;
  const coming = new Map();   // material -> the newest prepare() that has it
  const modern = !!renderer.isWebGPURenderer;
  const turn = rest || (() => new Promise(ok => { let done = false; const go = () => { if (!done) { done = true; ok(); } }; requestAnimationFrame(go); setTimeout(go, 100); }));   // a hidden tab gets no frames
  const materials = object => { const all = new Set(), add = o => { if (o.material) for (const m of list(o.material)) all.add(m); }; try { object.traverse ? object.traverse(add) : add(object); } catch { /* prepare() never rejects: ahead() says what is wrong */ } return all; };
  const list = m => (Array.isArray(m) ? m : [m]).filter(Boolean), now = () => performance.now();
  // two things of one kind share a shader
  const kind = (o, m) => [m.uuid, m.version, o.isInstancedMesh ? 'i' : '', o.instanceColor ? 'c' : '', o.isSkinnedMesh ? 's' + (o.skeleton?.bones.length || 0) : '', o.receiveShadow ? 'r' : '', o.castShadow ? 'w' : '',
    o.type, Object.keys(o.geometry?.attributes || {}).sort().join(), Object.keys(o.geometry?.morphAttributes || {}).join()].join('|');
  const ready = t => { const i = t.image; return !!i && !t.isRenderTargetTexture && !t.isVideoTexture && (i.width > 0 || i.data || Array.isArray(i) || Array.isArray(t.mipmaps) && t.mipmaps.length > 0) && i.complete !== false; };

  function look() {
    const textures = new Set(), examples = [], seen = new Set();
    scene.traverse(o => {
      if (!o.material || !(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
      let fresh = false;
      for (const m of list(o.material)) {
        for (const v of [...Object.values(m), ...Object.values(m.uniforms || {}).map(u => u?.value)]) if (v?.isTexture && !sent.has(v) && ready(v)) textures.add(v);
        const k = kind(o, m); if (!drawn.has(k) && !seen.has(k)) { seen.add(k); fresh = true; }
      }
      if (fresh) examples.push(o);
    });
    return { textures: [...textures], examples };
  }

  /** Draws just this one (and one that shadows fall on), whatever hides it, and puts everything back. Lamps stay as they are: their number is part of every shader. */
  function example(one, ground) {
    const undo = [], put = (o, k, v) => { const old = o[k]; if (old !== v) { undo.push(() => { o[k] = old; }); o[k] = v; } };
    const lit = new Set(); scene.traverseVisible(o => { if (o.isLight) lit.add(o); });
    scene.traverse(o => { if (o.isLight) { if (!lit.has(o)) put(o, 'visible', false); } else if (o !== one && o !== ground && (o.isMesh || o.isPoints || o.isLine || o.isSprite)) put(o.layers, 'mask', 0); });
    for (const x of [one, ground]) for (let p = x; p; p = p.parent) if (!p.isLight || lit.has(p)) put(p, 'visible', true);
    if (ground) put(ground, 'frustumCulled', false);
    put(one, 'frustumCulled', false); put(one.layers, 'mask', camera.layers.mask); if (one.isInstancedMesh && !one.count) put(one, 'count', 1);
    for (const m of list(one.material)) put(m, 'visible', true);
    const into = modern ? renderer.getRenderTarget() : null; if (modern) renderer.setRenderTarget(target() || null);
    const view = renderer.getViewport(new THREE.Vector4()), cut = renderer.getScissor(new THREE.Vector4()), test = renderer.getScissorTest();
    try { renderer.setViewport(0, 0, 1, 1); renderer.setScissor(0, 0, 1, 1); renderer.setScissorTest(true); draw ? draw(scene, camera) : renderer.render(scene, camera); }
    finally { if (modern) renderer.setRenderTarget(into); renderer.setViewport(view); renderer.setScissor(cut); renderer.setScissorTest(test); for (const f of undo.reverse()) f(); }
  }

  /** Beside the game, for the place where it will be drawn */
  function compile(object) {
    const was = renderer.getRenderTarget(); renderer.setRenderTarget(target() || null);
    try { return renderer.compileAsync(object, camera, scene); } finally { renderer.setRenderTarget(was); }
  }
  /** The same without drawing: what is asked for is put back at once, the shaders are ready when the promise is */
  function build(one) {
    const undo = [], put = (o, k, v) => { const old = o[k]; if (old !== v) { undo.push(() => { o[k] = old; }); o[k] = v; } };
    put(one, 'visible', true); put(one, 'frustumCulled', false); put(one.layers, 'mask', camera.layers.mask); if (one.isInstancedMesh) put(one, 'count', one.instanceMatrix.count);   // the number is part of the shader
    for (const c of one.children) put(c, 'visible', false);       // each has its own turn
    for (const m of list(one.material)) put(m, 'visible', true);
    try { return compile(one); } finally { for (const f of undo.reverse()) f(); }
  }
  /** The shaders of the shadow maps. three.js draws a map only while something it falls on is drawn, and once in a frame of the browser */
  async function throwShadows(casters) {
    let ground = null, on = false; scene.traverseVisible(o => { if (o.isLight && o.castShadow) on = true; }); scene.traverse(o => { if (o.isMesh && o.receiveShadow) ground ||= o; });
    if (on && ground) for (const o of casters) { const was = renderer.info.frame; for (let i = 0; i < 20 && renderer.info.frame === was; i++) await turn(); if (o.parent) example(o, ground); }
  }

  /** All of one object that is not in the scene yet */
  async function ahead(object) {
    if (modern) {
      const culled = []; object.traverse(o => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });   // behind the camera now, in front of it the next moment
      try { return compile(object); } finally { for (const o of culled) o.frustumCulled = true; }
    }
    const seen = object.visible; object.visible = false; scene.add(object);
    try { await api.run(); } finally { scene.remove(object); object.visible = seen; }
  }

  const api = {
    get busy() { return waiting > 0; },
    prepare(object) {
      const mine = materials(object);
      waiting++; const done = last = last.then(() => ahead(object)).catch(e => console.warn(`warmup: "${object.name || object.type}" was not ready before it was drawn`, e))
        .then(() => { waiting--; for (const m of mine) if (coming.get(m) === done) coming.delete(m); });
      for (const m of mine) coming.set(m, done);
      return done;
    },
    waiting(object) { let newest = null; for (const m of materials(object)) newest = coming.get(m) || newest; return newest; },
    async run({ onProgress } = {}) {
      const { textures, examples } = look(), all = textures.length + examples.length, out = { textures: 0, kinds: 0, failed: 0 }; let n = 0, t = now();
      const slice = async () => { n++; if (now() - t >= budget) { onProgress?.(n / all); await turn(); t = now(); } };
      for (const x of textures) { try { renderer.initTexture(x); sent.add(x); out.textures++; } catch (e) { out.failed++; console.warn('warmup: a picture was skipped', e); } await slice(); }
      for (const o of examples) {
        if (o.parent) try { if (modern) await build(o); else example(o); for (const m of list(o.material)) drawn.add(kind(o, m)); out.kinds++; } catch (e) { out.failed++; console.warn(`warmup: "${o.name || o.type}" was skipped`, e); }   // no parent: taken out while we waited
        await slice();
      }
      if (modern && shadows && renderer.shadowMap?.enabled) try { await throwShadows(examples.filter(o => o.castShadow)); } catch (e) { out.failed++; console.warn('warmup: the shadows were skipped', e); }
      if (renderer.shadowMap && !modern) renderer.shadowMap.needsUpdate = true;   // a shadow drawn once and kept would hold only the last example
      onProgress?.(1); return out;
    },
    reset() { drawn = new Set(); },
  };
  return api;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { createWarmup });
P.parts.warmup = '0.36.0';
})();
