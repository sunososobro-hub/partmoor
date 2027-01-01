/* partmoor 0.61.0 keepshaders | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Shaders that have been built stay, and one that is not there yet does not hold up the picture. three.js throws a shader away with the last
 * mesh that used it and builds it again for the next one, in the middle of a frame. Works on functions of WebGPURenderer that three.js keeps
 * to itself (seen with r188): when they are not there nothing is touched. Call after `await renderer.init()`. No import of three.js.
 * Do not let the first picture of a game wait for shaders built beside: on a slow phone the town showed up 5 to 8 seconds later. */

const KEEPSHADERS_DEFAULTS = {
  most: 300,           // texts of shaders kept although nobody uses them just now; far more than a game needs, a lid against mistakes
};

const SPREADSHADERS_DEFAULTS = {
  ms: 8,               // once new things have taken so many milliseconds of a frame, the others that are new come in the next ones
  frame: () => globalThis.document?.timeline?.currentTime ?? performance.now(),   // the same number for as long as a frame lasts
};

/** -> a function giving how many are kept; null when three.js has changed inside */
function keepShaders(renderer, opts = {}) {
  const o = { ...KEEPSHADERS_DEFAULTS, ...opts }, pipelines = renderer?._pipelines, nodes = renderer?._nodes;
  if (typeof pipelines?._releasePipeline !== 'function' || typeof pipelines._releaseProgram !== 'function' || !nodes?.nodeBuilderCache) return null;
  pipelines._releasePipeline = () => {};   // they stay in the tables of three.js, which finds them there for the next mesh
  pipelines._releaseProgram = () => {};
  const kept = new Set(), forget = nodes.delete;
  nodes.delete = function (object) {
    const state = object.isRenderObject ? this.get(object).nodeBuilderState : null;
    // one more user that never goes. What is not in the table was made for this one mesh; that of a shadow is short, with one for nearly every mesh
    if (state?.usedTimes === 1 && !object.material.isShadowPassMaterial && !kept.has(state) && kept.size < o.most &&
      this.nodeBuilderCache.get(this.getForRenderCacheKey(object)) === state) { state.usedTimes++; kept.add(state); }
    return forget.call(this, object);
  };
  return () => kept.size;
}

/** A mesh whose shader is not there yet is left out for a few frames instead of holding up everything. Not those that cover the whole
 * picture: without them there is none -> boolean */
function buildShadersBeside(renderer) {
  const backend = renderer?.backend;
  if (!backend?.isWebGPUBackend || typeof backend.createRenderPipeline !== 'function' || typeof renderer._pipelines?.isReady !== 'function') return false;
  const create = backend.createRenderPipeline;
  backend.createRenderPipeline = function (renderObject, promises) { create.call(this, renderObject, promises ?? (renderObject.object.isQuadMesh ? null : [])); };
  return true;
}

/** Many kinds of things seen for the first time in the same frame (the first piece of a town: ground, roads, houses, fences) come one after the
 * other in the next few frames. Writing the text of a shader is work of the page itself, 50 to 200 ms on a slow phone, and all of them at once stop
 * the picture for a second. The first new one of a frame is always drawn, so they come as fast as the phone can write them. At once as before: what
 * covers the whole picture, shadow maps (short, and a map may be drawn once and kept) and render bundles. What was prepared (`warmup`) is not new.
 * A picture of the scene drawn only once and kept has to be prepared first. Call it before anything else that replaces how the renderer draws a
 * mesh -> a function giving how often something was left for a later frame; null when three.js has changed inside */
function spreadShaders(renderer, opts = {}) {
  const { ms, frame } = { ...SPREADSHADERS_DEFAULTS, ...opts }, draw = renderer?._renderObjectDirect, objects = renderer?._objects, nodes = renderer?._nodes;
  if (typeof draw !== 'function' || typeof objects?.get !== 'function' || typeof nodes?.getForRender !== 'function' ||
    typeof nodes.getForRenderCacheKey !== 'function' || typeof nodes.nodeBuilderCache?.has !== 'function') return null;
  const write = nodes.getForRender;
  let began = null, at = null, spent = 0, left = 0;
  const isWritten = object => nodes.get(object).nodeBuilderState !== undefined || nodes.nodeBuilderCache.has(nodes.getForRenderCacheKey(object));
  nodes.getForRender = function (object) { if (began === null && !isWritten(object)) began = performance.now(); return write.call(this, object); };
  const spread = function (object, material, scene, camera, lights, group, clipping, pass) {
    if (spent >= ms && frame() === at && !object.isQuadMesh && !material.isShadowPassMaterial && !this._currentRenderBundle &&
      !isWritten(objects.get(object, material, scene, camera, lights, this._currentRenderContext, clipping, pass))) { left++; return; }
    began = null;      // one written beside, between two frames, does not count
    draw.call(this, object, material, scene, camera, lights, group, clipping, pass);
    if (began === null) return;
    const now = frame(); if (now !== at) { at = now; spent = 0; }
    spent += performance.now() - began; began = null;
  };
  renderer._renderObjectDirect = spread;
  if (renderer._handleObjectFunction === draw) renderer._handleObjectFunction = spread;
  return () => left;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { KEEPSHADERS_DEFAULTS, SPREADSHADERS_DEFAULTS, keepShaders, buildShadersBeside, spreadShaders });
P.parts.keepshaders = '0.61.0';
})();
