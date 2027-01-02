// concrete: what years of damp leave on a whole wall, and what sun and wind keep clean of it. One rule for every wall: the game says which way the wall looks,
// how far it is to the water or the foot and to the upper edge, and how damp a place it stands in; where it goes dark follows from that.

/** Somewhere to start from, part of CONCRETE.wall. Colours as there: what clean white turns into */
export const PATINA = {
  patina: 1, patinaColor: [.7, .69, .57], patinaDeep: [.5, .51, .39],   // the film, and where it is always wet
  patinaDry: [1.1, 1.06, .97],                                // bleached by the sun: paler and a little warmer
  patinaSize: 2.2,                                            // one dark part, metres
  patinaReach: 1.5,                                           // how far up the damp of the water or the ground gets
  patinaTop: .35,                                             // how far down from the upper edge wind and sun dry it
  sunSide: [0, 1],                                            // for `facing`: where the sun mostly stands, along x and z of the world
};

/** @returns {{ color, film }}  color to multiply with; film 0..1 */
export function wallPatina(TSL, { pair, fade }, { at, pixel, above, below, damp, sunny, facing }, o) {
  const { float, vec2, vec3, mix, smoothstep } = TSL, high = o.quality !== 'low', three = v => Array.isArray(v) ? vec3(...v) : vec3(v), moist = float(damp).clamp(0, 1).toVar();
  // a wall that looks east or west has the sun for half a day: more than half of what one towards the sun gets. One that leans back gets more
  let sun = .5; if (sunny !== undefined) sun = float(sunny).clamp(0, 1); else if (facing !== undefined) { const n = vec3(facing), side = Array.isArray(o.sunSide) ? vec2(...o.sunSide) : vec2(o.sunSide); sun = smoothstep(-.8, .5, n.xz.dot(side.normalize()).add(n.y.max(0))); }
  sun = float(sun).toVar();
  const size = float(o.patinaSize), seen = k => fade(size.mul(k * .4), size.mul(k * 1.2), pixel), near = float(above ?? at.y).max(0).div(o.patinaReach).negate().exp().toVar(), top = below === undefined ? float(0) : float(below).max(0).div(o.patinaTop).negate().exp().toVar();
  // dark parts that run down the wall: what the water carries pulls their lower edges into tongues
  const runs = pair(vec2(at.x.div(size.mul(.17)), at.y.div(size.mul(2.3))).add(19)).mul(seen(.17)).toVar(); if (high) runs.addAssign(pair(vec2(at.x.div(size.mul(.06)), at.y.div(size.mul(1.3))).add(43)).mul(.5).mul(seen(.06)));
  const q = vec2(at.x, at.y.add(runs.x.mul(size.mul(.8)))).div(size).toVar(), two = pair(q.mul(vec2(1, .7)).add(7)).mul(seen(1)).toVar(); if (high) two.addAssign(pair(q.mul(vec2(2.7, 1.5)).add(29)).mul(.45).mul(seen(.4)));
  const uneven = two.x.add(runs.y.mul(.3)).toVar();
  // what share of it is dark here
  const share = moist.mul(sun.mul(-.75).add(.95).add(near.mul(.45))).sub(top.mul(sun.mul(.35).add(.2))).toVar();
  const soft = mix(.5, .2, seen(1)), film = smoothstep(soft.negate(), soft, share.sub(.5).add(uneven)).toVar();
  const deep = moist.mul(near.mul(.6).add(sun.oneMinus().mul(.45))).add(two.y.mul(.9)).add(runs.x.mul(.3)).clamp(0, 1);
  const dry = sun.mul(.8).add(top.mul(.4)).mul(moist.mul(4).min(1)).clamp(0, 1);
  return { film, color: mix(vec3(1), mix(mix(vec3(1), three(o.patinaDry), dry), mix(three(o.patinaColor), three(o.patinaDeep), deep), film), float(o.patina).min(1)) };
}
