/* What a page keeps on the graphics card while nobody looks at it. Another tab in front stops the frames, but every picture stays where it
 * is: three games open are three times the memory, all in the one process the browser has for the graphics card (half a gigabyte each in one
 * game). So after a while behind, the pictures the page still has a copy of are taken off the card, and three.js sends them again by itself
 * in the first frame back. The game goes on as it was: nothing is loaded again, no line to other players breaks.
 * For three.js's WebGPURenderer, WebGL 2 under it too. It reads a list three.js keeps to itself (seen with r188): where that is not there
 * nothing is touched. No import of three.js. */

export const BEHIND_DEFAULTS = {
  afterMs: 30000,            // behind for so long first: a quick look at another tab costs nothing
  smallest: 256 * 256,       // pixels of a picture, all its layers together. Small ones are not worth it
};

const has = data => !!data && (data.byteLength ?? data.length) > 0;   // a buffer handed on to a worker is empty
/** Is the whole picture still here, so that it can be sent once more? One made on the card itself cannot */
function isHere(image) {
  if (!image) return false;
  if ('data' in image) return has(image.data);
  if ('complete' in image) return image.complete && image.naturalWidth > 0;
  return image.width > 0 && (typeof image.close === 'function' || typeof image.getContext === 'function');   // an ImageBitmap that was closed is 0 wide
}

/** Can this texture be taken off the card and come back the same? */
export function canSendAgain(texture) {
  if (!texture?.isTexture || !(texture.version > 0)) return false;
  if (['isRenderTargetTexture', 'isDepthTexture', 'isFramebufferTexture', 'isStorageTexture', 'isStorageArrayTexture', 'isStorage3DTexture', 'isVideoTexture', 'isExternalTexture'].some(kind => texture[kind])) return false;
  if (texture.mipmaps?.length) return texture.mipmaps.every(level => has(level?.data));
  const images = Array.isArray(texture.image) ? texture.image : [texture.image];   // six for a cube
  return images.length > 0 && images.every(image => isHere(image?.isTexture ? image.image : image));
}

function pixels(texture) {
  const image = Array.isArray(texture.image) ? texture.image[0] : texture.image;
  return (image?.width || 0) * (image?.height || 0) * (Array.isArray(texture.image) ? 6 : image?.depth || 1);
}

/** All of it is sent, not only what was marked as changed for the copy that is gone */
function forgetChanges(texture) { texture.clearLayerUpdates?.(); texture.clearUpdateRanges?.(); }

/** The browser frees nothing before it is given work again, which a page behind never does */
function flush({ backend }) {
  try { backend?.device?.queue?.submit([]); backend?.gl?.flush?.(); } catch { /* the card has been taken away */ }
}

/**
 * Takes what can come back off the card, at once.
 * @param renderer  after its init()
 * @param {object} opts  smallest (BEHIND_DEFAULTS), and
 *   keep(texture) -> true for one the card has changed since it was sent (copied into, for example)
 *   targets       render targets that are drawn anew before anybody sees them: in every frame, or the game sees to it
 * @returns {textures: [...], targets: how many} or null when three.js has changed inside: then nothing was touched
 */
export function freePictures(renderer, { smallest = BEHIND_DEFAULTS.smallest, keep = () => false, targets = [] } = {}) {
  const known = renderer?._textures?._tracked;
  if (typeof known?.[Symbol.iterator] !== 'function') return null;
  const textures = [];
  for (const ref of [...known]) {
    const texture = ref?.deref?.();
    if (!canSendAgain(texture) || pixels(texture) < smallest || keep(texture)) continue;
    forgetChanges(texture); texture.dispose(); textures.push(texture);
  }
  const gone = targets.filter(target => target?.isRenderTarget);
  for (const target of gone) target.dispose();
  flush(renderer);
  return { textures, targets: gone.length };
}

/**
 * Does it by itself whenever the page has been behind for a while. Make one, once.
 * @param {object} opts  BEHIND_DEFAULTS, plus
 *   renderer() -> the renderer, or null while there is none or it must not be touched
 *   keep, targets()    as for freePictures, targets asked for each time
 *   onFree({textures, targets}), onBack(seconds behind)   before the first frame back; not called when nothing was freed
 * @returns {isFree, destroy()}
 */
export function createBehind(opts = {}) {
  const o = { ...BEHIND_DEFAULTS, ...opts }, doc = opts.document || document, now = opts.now || (() => Date.now());
  let timer = 0, since = 0, freed = null;
  function free() {
    timer = 0;
    if (!doc.hidden || freed) return;
    const renderer = o.renderer?.();
    // still starting: looked at again, as such a page may stay behind for hours
    if (!renderer) { timer = setTimeout(free, o.afterMs); return; }
    freed = freePictures(renderer, { smallest: o.smallest, keep: o.keep, targets: o.targets?.() });
    if (freed) o.onFree?.(freed);
  }
  function change() {
    clearTimeout(timer); timer = 0;
    if (doc.hidden) { since = now(); timer = setTimeout(free, o.afterMs); return; }
    if (!freed) return;
    const { textures } = freed; freed = null;
    textures.forEach(forgetChanges);   // what came in while it was behind is in the copy here already
    o.onBack?.((now() - since) / 1000);
  }
  doc.addEventListener('visibilitychange', change);
  if (doc.hidden) change();   // opened behind another tab
  return {
    /** True while the pictures are off the card */
    get isFree() { return !!freed; },
    destroy() { clearTimeout(timer); timer = 0; doc.removeEventListener('visibilitychange', change); },
  };
}
