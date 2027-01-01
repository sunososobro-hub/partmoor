/* partmoor 0.47.0 sendless | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Send the graphics card only what has changed. three.js sends whatever is marked as changing often (DynamicDrawUsage) again in every pass,
 * all of it, changed or not; in one game that was half of all calls and a megabyte in every frame with the player standing still.
 * `needsUpdate` says when there is something new, so the game has to set it. Works on renderer.backend of WebGPURenderer, on functions
 * three.js keeps to itself (seen with r188): when they are not there nothing is touched. No import of three.js. */

/** Buffers go again only after needsUpdate. Call once, after `await renderer.init()` -> false when three.js has changed inside */
function sendChangedAttributes(backend) {
  if (typeof backend?.updateAttribute !== 'function' || typeof backend.getBufferAttribute !== 'function') return false;
  const send = backend.updateAttribute, sent = new WeakMap();   // the version of each buffer that is on the card
  backend.updateAttribute = function (attribute) {
    const buffer = this.getBufferAttribute(attribute);
    if (buffer.version === undefined || sent.get(buffer) !== buffer.version) { send.call(this, attribute); sent.set(buffer, buffer.version); }
  };
  return true;
}

const isSame = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };

/** Numbers of the shaders (WebGPU only): what changed in one block goes in one piece, a table that stayed the same is not sent -> boolean */
function sendChangedNumbers(backend) {
  if (!backend?.isWebGPUBackend || typeof backend.updateBinding !== 'function') return false;
  const send = backend.updateBinding, sent = new WeakMap();   // what is on the card, and in which buffer there
  backend.updateBinding = function (binding) {
    const { buffer: numbers, updateRanges } = binding, card = this.get(binding).buffer;
    if (!(numbers instanceof Float32Array) || !card) return send.call(this, binding);
    if (updateRanges.length > 0) {
      let start = Infinity, end = 0;
      for (const r of updateRanges) { start = Math.min(start, r.start); end = Math.max(end, r.start + r.count); }
      this.device.queue.writeBuffer(card, start * numbers.BYTES_PER_ELEMENT, numbers, start, end - start);
      sent.delete(binding);   // the copy kept here is old now: the next whole block is sent
      return;
    }
    const last = sent.get(binding);
    if (last?.card === card && isSame(last.numbers, numbers)) return;
    send.call(this, binding);
    if (last?.numbers.length === numbers.length) { last.card = card; last.numbers.set(numbers); }
    else sent.set(binding, { card, numbers: numbers.slice() });
  };
  return true;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { sendChangedAttributes, sendChangedNumbers });
P.parts.sendless = '0.47.0';
})();
