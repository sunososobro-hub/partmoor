// GroundsJS, https://github.com/maxliebscher/GroundsJS
// SPDX-FileCopyrightText: 2026 Max Liebscher
// SPDX-License-Identifier: Apache-2.0
// Modified for partmoor (2027): rewritten in TSL from `lumps` of src/surfaces/tilth.js,
// commit 8313d356eb0eb00d8fe7a4a8529641349895d24f.
// Changed: one lump per unit instead of a size in metres, how steep it is comes with it, the numbers of a heap come out of the noise the ground already has.

const lumpKits = new WeakMap();
// functions with a name may be in a shader only once
/** The heaps of loose earth, for every ground that has some: `lumpsOf(TSL, groundHash)` gives soilLumps(p). Divide metres by how wide the largest lumps are, multiply what comes back by it */
export function lumpsOf(TSL, groundHash) {
  if (lumpKits.has(groundHash)) return lumpKits.get(groundHash);
  const { Fn, If, vec2, vec3, floor, fract } = TSL;
  /** Broken lumps that lean against each other: the highest of the four nearest heaps, 0..about .36, and how it rises along x and y. One per unit */
  const soilLumps = Fn(([p]) => {
    const c = floor(p.sub(.5)).toVar(), top = vec3(0).toVar();
    for (const k of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const i = c.add(vec2(...k)).toVar(), h = groundHash(i).toVar(), d = p.sub(i).sub(vec2(h, fract(h.mul(157.31))).mul(.6).add(.2)).toVar(), lean = h.sub(.5).mul(1.3).toVar(), steep = fract(h.mul(523.3)).mul(.5).add(.62).toVar();
      const up = fract(h.mul(311.7)).mul(.26).add(.1).sub(steep.mul(d.dot(d).add(lean.mul(d.x).mul(d.y)))).toVar();
      If(up.greaterThan(top.x), () => { top.assign(vec3(up, d.mul(2).add(d.yx.mul(lean)).mul(steep).negate())); });
    }
    return top;
  }).setLayout({ name: 'soilLumps', type: 'vec3', inputs: [{ name: 'p', type: 'vec2' }] });
  lumpKits.set(groundHash, soilLumps); return soilLumps;
}
