/* partmoor 0.30.0 keepshaders | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Shaders that have been built stay, and one that is not there yet does not hold up the picture. three.js throws a shader away with the last
 * mesh that used it and builds it again for the next one, in the middle of a frame. Works on functions of WebGPURenderer that three.js keeps
 * to itself (seen with r188): when they are not there nothing is touched. Call after `await renderer.init()`. No import of three.js.
 * Do not let the first picture of a game wait for shaders built beside: on a slow phone the town showed up 5 to 8 seconds later. */

const KEEPSHADERS_DEFAULTS = {
  most: 300,           // texts of shaders kept although nobody uses them just now; far more than a game needs, a lid against mistakes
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

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { KEEPSHADERS_DEFAULTS, keepShaders, buildShadersBeside });
P.parts.keepshaders = '0.30.0';
})();
