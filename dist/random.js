/* partmoor 0.5.0 random | Apache-2.0 | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Chance that can be repeated: the same seed gives the same map, the same crowd, the same match on every device. Use it for anything that is
 * built or simulated; Math.random is fine for sparks nobody compares.
 * The numbers are those of mulberry32, the few lines most small games already copy around, so swapping it in changes no existing map. */

/** Any text or number -> a seed. Whole numbers stay what they are. */
function seedOf(v) {
  if (Number.isInteger(v)) return v | 0;
  let h = 2166136261; for (const c of String(v)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h | 0;
}

/**
 * @param {number|string} seed
 * @returns random  call it for a number from 0 up to 1, or:
 *   range(a, b)          a number between
 *   int(a, b)            a whole number, both ends included
 *   chance(p)            true p of the time
 *   pick(list, weights)  one of the list; weights = numbers or item => number, bigger comes up more often
 *   shuffle(list)        a new list in another order
 *   fork(name)           separate numbers for one job, so adding a tree does not move every house. Does not use up a number
 *   state                a whole number: save it and set it back to continue exactly here
 */
function createRandom(seed = 1) {
  let s = seedOf(seed);
  const random = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  Object.defineProperty(random, 'state', { get: () => s, set: v => { s = v | 0; } });
  return Object.assign(random, {
    range: (a, b) => a + random() * (b - a),
    int: (a, b) => a + Math.floor(random() * (b - a + 1)),
    chance: p => random() < p,
    pick(list, weights) {
      if (!weights) return list[Math.floor(random() * list.length)];
      const w = list.map((x, i) => Math.max(0, +(typeof weights === 'function' ? weights(x, i) : weights[i]) || 0)), sum = w.reduce((a, b) => a + b, 0);
      if (!(sum > 0)) return undefined;
      let r = random() * sum, last; for (let i = 0; i < list.length; i++) if (w[i] > 0) { last = list[i]; if ((r -= w[i]) < 0) break; } return last;
    },
    shuffle(list) { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; },
    fork: name => createRandom(seedOf(s + '/' + name)),
  });
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { seedOf, createRandom });
P.parts.random = '0.5.0';
})();
