/* partmoor 0.57.0 device | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* How much this device can take, asked before anything is loaded: 'weak' phone, 'medium' phone or 'computer'. It only says which and what it
 * read; what each gets (how far, how sharp) is the game's to decide. A first guess: from there on it is the frame rate that says (quality).
 * What a browser does not tell counts as little, and an iPhone or iPad never says how much memory it has, so they are all 'weak'.
 * Reads only, keeps nothing, sends nothing, never throws. */

const DEVICE_DEFAULTS = {
  memory: 6,        // gigabytes (the browser says 8 at the most): a phone needs this much,
  cores: 8,         // this many cores
  picture: 8192,    // and a graphics card that takes a picture this many pixels a side, all three, to be 'medium'
  levels: { weak: 2, medium: 1, computer: 0 },   // the picture level to begin with, 0 the best, as quality counts
};

/** 'weak' | 'medium' | 'computer' from facts as readDevice gives them. opts: DEVICE_DEFAULTS */
function classifyDevice({ isPhone, memory, cores, largestPicture } = {}, opts = {}) {
  const o = { ...DEVICE_DEFAULTS, ...opts };
  if (!isPhone) return 'computer';
  return memory >= o.memory && cores >= o.cores && largestPicture >= o.picture ? 'medium' : 'weak';
}

/**
 * What the browser tells -> {isPhone, memory, cores, largestPicture}; a computer gives only isPhone: false, and what is not told is undefined.
 * isPhone = a finger is the main pointer (tablets too). The graphics card is only asked when the memory is enough for it to matter.
 * opts: DEVICE_DEFAULTS, plus env = something like window (for tests)
 */
function readDevice(opts = {}) {
  const o = { ...DEVICE_DEFAULTS, ...opts }, env = o.env ?? globalThis;
  let isPhone = false;
  try { isPhone = !!env.matchMedia?.('(pointer: coarse)').matches; } catch { /* no window */ }
  if (!isPhone) return { isPhone };
  const memory = env.navigator?.deviceMemory, cores = env.navigator?.hardwareConcurrency;
  let largestPicture;
  if (memory >= o.memory) try {
    const gl = env.document.createElement('canvas').getContext('webgl2');
    largestPicture = gl?.getParameter(gl.MAX_TEXTURE_SIZE) ?? undefined;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();   // phones allow only a few of these at once
  } catch { /* none to be had */ }
  return { isPhone, memory, cores, largestPicture };
}

/** Both at once -> the facts plus tier and level (where to start quality). opts: as for readDevice */
function createDevice(opts = {}) {
  const facts = readDevice(opts), tier = classifyDevice(facts, opts);
  return { ...facts, tier, level: { ...DEVICE_DEFAULTS.levels, ...opts.levels }[tier] };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { DEVICE_DEFAULTS, classifyDevice, readDevice, createDevice });
P.parts.device = '0.57.0';
})();
