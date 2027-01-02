// concrete: what years of damp leave on a whole wall, and what sun and wind keep clean of it. One rule for every wall: the game says which way the wall looks,
// how far it is to the water or the foot and to the upper edge, and how damp a place it stands in; where it goes dark follows from that.

/** Somewhere to start from, part of CONCRETE.wall. Colours as there: what clean white turns into */
export const PATINA = {
  patina: 1, patinaColor: [.85, .835, .71], patinaDeep: [.56, .57, .43],   // the film, and where it is always wet
  patinaDry: [1.14, 1.11, 1.03],                                // bleached by the sun: paler and a little warmer
  patinaSize: 2.2,                                            // one dark part, metres
  patinaReach: 1.5,                                           // how far up the damp of the water or the ground gets
  patinaTop: .35,                                             // how far down from the upper edge wind and sun dry it
  sunSide: [0, 1],                                            // for `facing`: where the sun mostly stands, along x and z of the world
};

/** @returns {{ color, film }}  color to multiply with; film 0..1 */
export function wallPatina(TSL, { pair, fade }, { at, pixel, above, below, damp, sunny, facing }, o) {
  const { float, vec2, vec3, mix, smoothstep } = TSL, high = o.quality !== 'low', three = v => Array.isArray(v) ? vec3(...v) : vec3(v), moist = float(damp).clamp(0, 1).toVar();
  // a wall that looks east or west has the sun for half a day: more than half of what one towards the sun gets. One that leans back gets more
  let sun = .5; if (sunny !== undefined) sun = float(sunny).clamp(0, 1); else if (facing !== undefined) { const n = vec3(facing), side = Array.isArray(o.sunSide) ? vec2(...o.sunSide.map(v => v / Math.hypot(...o.sunSide))) : vec2(o.sunSide).normalize(); sun = smoothstep(-.8, .35, n.xz.dot(side).add(n.y.max(0))); }
  sun = float(sun).toVar();
  const size = float(o.patinaSize), seen = k => fade(size.mul(k * .4), size.mul(k * 1.2), pixel), near = float(above ?? at.y).max(0).div(o.patinaReach).negate().exp().toVar(), top = below === undefined ? float(0) : float(below).max(0).div(o.patinaTop).negate().exp().toVar();
  // dark parts longer than wide; what the water carries pulls their lower edges into tongues, and close by the edges are crumbly
  const runs = pair(vec2(at.x.div(size.mul(.11)), at.y.div(size.mul(.9))).add(19)).mul(seen(.11)).toVar(); if (high) runs.addAssign(pair(vec2(at.x.div(size.mul(.035)), at.y.div(size.mul(.5))).add(43)).mul(.6).mul(seen(.035)));
  const bent = at.add(runs.mul(vec2(.06, .3)).mul(size)).div(size).toVar(), two = pair(bent.mul(high ? vec2(.9, .6) : vec2(1.3, .8)).add(7)).mul(seen(1.1)).mul(high ? 1 : 1.25).toVar();
  if (high) two.addAssign(pair(bent.mul(vec2(2.3, 1.5)).add(29)).mul(.55).mul(seen(.45)).add(pair(bent.mul(vec2(6.1, 4.7)).add(61)).mul(.35).mul(seen(.17))).add(pair(at.div(size.mul(.045)).add(5)).mul(.3).mul(seen(.045))));
  const uneven = two.x.add(runs.y.mul(.35)).toVar();
  // what share of it is dark here
  const share = moist.mul(sun.mul(-1).add(.95).add(near.mul(sun.mul(-.2).add(.35)))).sub(top.mul(sun.mul(.3).add(.15))).clamp(0, 1).toVar();
  const any = moist.mul(4).min(1).toVar();   // comes down to nothing with a `damp` that does
  // never quite clean between the dark parts where it is damp, and never one flat tone in them
  const edge = mix(.6, .3, seen(1)), film = mix(share.mul(share).mul(.85), 1, smoothstep(edge.negate(), edge, share.sub(.5).add(uneven))).mul(any).toVar();
  const deep = moist.mul(near.mul(sun.mul(-.4).add(.6)).add(sun.oneMinus().mul(.4))).add(two.y.mul(1.1)).add(runs.x.mul(.5)).clamp(0, 1);
  const dry = sun.mul(.8).add(top.mul(.4)).mul(any).clamp(0, 1);
  return { film, color: mix(vec3(1), mix(mix(vec3(1), three(o.patinaDry), dry), mix(three(o.patinaColor), three(o.patinaDeep), deep), film), float(o.patina).min(1)) };
}
