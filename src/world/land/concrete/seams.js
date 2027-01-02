// concrete: the noise, and where joints and cracks run. Both the floor as it is seen from a distance (nodes.js) and the one close by (close.js) ask here,
// so that a joint lies in the same place in both.

const kits = new WeakMap();
// functions with a name may be in a shader only once
export function pairOf(TSL, groundHash) {
  if (kits.has(groundHash)) return kits.get(groundHash);
  const { Fn, vec2, float, floor, fract, mix } = TSL, two = p => { const h = groundHash(p).toVar(); return vec2(h, fract(h.mul(157.31))); };
  /** Two smooth noises for the price of one, each -.5..+.5, one bump per unit */
  const concretePair = Fn(([p]) => {
    const i = floor(p).toVar(), f = fract(p).toVar(); f.assign(f.mul(f).mul(float(3).sub(f.mul(2))));
    return mix(mix(two(i), two(i.add(vec2(1, 0))), f.x), mix(two(i.add(vec2(0, 1))), two(i.add(vec2(1, 1))), f.x), f.y).sub(.5);
  }).setLayout({ name: 'concretePair', type: 'vec2', inputs: [{ name: 'p', type: 'vec2' }] });
  kits.set(groundHash, concretePair); return concretePair;
}

/** The joints next to `run` (metres, along and across the way they lie). every: metres from joint to joint; off: metres to the middle of the nearest one,
 *  each way; line: its number; bay: the slab; filled(gone): how much of the filler is still there */
export function seamLines(TSL, { pair }, run, pixel, o) {
  const { vec2, float, floor, smoothstep, select } = TSL, high = o.quality !== 'low', fade = (from, to) => smoothstep(from, to, pixel).oneMinus();
  const every = Array.isArray(o.seamEvery) ? vec2(...o.seamEvery) : vec2(o.seamEvery), half = float(o.seamWidth).mul(.5).toVar(), sway = pair(run.div(1.7).add(7)).mul(.05).add(high ? pair(run.div(.21)).mul(.016).mul(fade(.06, .2)) : 0);
  const p = run.add(sway).div(every).toVar(), line = floor(p.add(.5)).toVar(), off = p.sub(line).mul(every).toVar(), bay = floor(p).toVar();
  // a joint has its own gaps along it, and is filled thicker here than there
  const along = k => pair(k).x.add(.5), goneX = along(vec2(run.y.div(1.9), line.x.mul(13).add(3))).toVar(), goneY = along(vec2(run.x.div(1.9), line.y.mul(13).add(501))).toVar();
  const filled = gone => smoothstep(float(o.seamGaps).mul(.9), float(o.seamGaps).mul(.9).add(.12), gone).mul(select(float(o.seamGaps).lessThan(.999), 1, 0));
  const thick = pair(run.div(.37).add(61)).x.mul(.8).add(1).mul(half).toVar();
  return { every, half, line, off, bay, goneX, goneY, filled, thick };
}

/** The one crack a bay may have. here: whether it has one; line(): ask inside the If(): metres to it (bent), which way that grows, how open it is along its length */
export function bayCrack(TSL, { pair, groundHash }, run, { every, bay }, o) {
  const { vec2, smoothstep } = TSL, high = o.quality !== 'low';
  return { here: groundHash(bay.add(401)).lessThan(o.seamCracks), line() {
    const way = groundHash(bay.add(409)).mul(Math.PI).toVar(), q = run.sub(bay.add(.5).mul(every)).toVar();
    const bent = q.x.mul(way.cos()).add(q.y.mul(way.sin())).add(groundHash(bay.add(419)).sub(.5).mul(every.x).mul(.5))
      .add(pair(run.div(1.9).add(83)).x.mul(1.5)).add(pair(run.div(.5).add(97)).x.mul(.3)).add(high ? pair(run.div(.11)).x.mul(.05) : 0);
    return { bent, across: () => vec2(way.cos(), way.sin()), open: smoothstep(-.12, .1, pair(run.div(2.3).add(131)).x) };
  } };
}
