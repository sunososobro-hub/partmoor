// GroundsJS, https://github.com/maxliebscher/GroundsJS
// SPDX-FileCopyrightText: 2026 Max Liebscher
// SPDX-License-Identifier: Apache-2.0
// Modified for partmoor (2027): rewritten in TSL from src/surfaces/tilth.js (the heaps and how dry they are), src/surfaces/rammed-earth.js (the trodden skin, its flakes and stones)
// and `plate`, `lipHeight` and the finish of `crackedClay` of src/surfaces/country.js, commit 8313d356eb0eb00d8fe7a4a8529641349895d24f.
// Changed: three looks of one ground, mixed by share in patches; nothing is baked, cracks are worked out from the three nearest plates at the pixel; the small crumbs and
// the stones come out of one picture all grounds share; grass and feet hold the relief down; colours are to multiply with, slopes say how it rises; a cheap one for phones.
import { closeUp } from './closeup.js';
import { pairOf } from './seams.js';
import { standing } from './water.js';

/** SOIL: somewhere to start from, see soilNodes. Metres. A share or strength of plain 0 (clods, cracked, packed, grain, grass, pressed) is not in the shader */
export const SOIL = {
  quality: 'high',                                          // 'low' (phones): no search along the line of sight, no shade, slopes straight from the picture
  turn: 0, fade: [.006, .024], grainSize: .5,               // as in CONCRETE.close
  packed: 1,                                                // trodden earth: how strong its thin flakes and stones are. It lies wherever the other two do not
  clods: 0, cracked: 0,                                     // what share of the ground is loose lumps, what share has dried and cracked, 0..1. Together no more than 1
  patch: 1.7,                                               // so wide are the patches one look takes from another
  clodSize: .12, clodDepth: .034, clodColor: [.52, .47, .43],   // the largest lumps; from their tops down to the bottom; what the damp earth between them looks like
  plate: .25, crackWidth: .005, crackDepth: .016, curl: .005, crackColor: [.36, .31, .27],   // one dried plate; half a crack at its widest; how far the rims have curled up
  flake: .0025,                                             // how thick the trodden skin is that comes off
  grain: 1, stones: .35, stoneColor: [1.28, 1.25, 1.2],     // crumbs and stones; about what share of the stones shows
  calm: .8,                                                 // how much of the relief grass takes away where it is thick
  drain: 22, shade: .75,                                    // as in CONCRETE.close
  puddle: 1, puddleEdge: .1, puddleColor: [.5, .47, .44], waterRoughness: .07,
};

const kits = new WeakMap();
// functions with a name may be in a shader only once
function lumpsOf(TSL, groundHash) {
  if (kits.has(groundHash)) return kits.get(groundHash);
  const { Fn, vec2, float, floor, fract } = TSL;
  /** Broken lumps that lean against each other: the highest of the four nearest heaps, 0..about .36. One per unit */
  const soilLumps = Fn(([p]) => {
    const c = floor(p.sub(.5)).toVar(), top = float(0).toVar();
    for (const k of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const i = c.add(vec2(...k)).toVar(), h = groundHash(i).toVar(), h2 = fract(h.mul(157.31)).toVar(), d = p.sub(i).sub(vec2(h, h2).mul(.6).add(.2)).toVar();
      top.assign(top.max(fract(h.mul(311.7)).mul(.26).add(.1).sub(fract(h.mul(523.3)).mul(.5).add(.62).mul(d.dot(d).add(h.sub(.5).mul(1.3).mul(d.x).mul(d.y))))));
    }
    return top;
  }).setLayout({ name: 'soilLumps', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] });
  kits.set(groundHash, soilLumps); return soilLumps;
}

/**
 * Bare earth near the camera. Call the result inside Fn(), outside any If().
 * @param {object} TSL      three/tsl
 * @param {object} noises   groundNodes(TSL), or the { groundHash } the shader already has
 * @returns {object}
 *   soilClose(place, look)   ask it first, then draw the earth there is now (groundSoil, groundTexture) at the `at` it gives, and multiply with its colour
 *     place   at, dx, dy, pixel, grit, view, sun   as in concreteClose; the same picture `grit`, one for the whole game
 *             cover     0..1, what lies on it and hides it: snow, paving, a road. There nothing of it is left
 *             grass     0..1, how much grows here (groundSoilCover has it): lumps and cracks get shallow
 *             pressed   0..1, how hard feet and wheels have pressed here (`packed` of imprint): flat there
 *             wetness   0 dry .. 1 soaked, as everywhere: water stands in the lowest places first. Left out: nothing of it in the shader
 *             low       0..1, how low the place lies, if the game knows
 *     look    what differs from SOIL. Numbers, uniforms or nodes, except `quality`
 *     gives   what concreteClose gives ({ at, dx, dy, pixel, near, lit, sink, color, roughness, slope, … }), and water: 0..1, how much is under water
 */
export function soilNodes(TSL, { groundHash }) {
  const { If, Loop, vec2, vec3, float, mix, smoothstep, fract, floor, select } = TSL, pair = pairOf(TSL, groundHash), lumps = lumpsOf(TSL, groundHash), ground = closeUp(TSL), pond = standing(TSL);
  const three = v => Array.isArray(v) ? vec3(...v) : vec3(v), on = v => v !== 0 && v !== undefined, one = vec3(1);

  /** The three plates nearest to `p` (one per unit): which way their middles lie and how far apart they are. Of a plate: its number 0..1 */
  const plates = p => {
    const cell = floor(p).toVar(), a = vec3(9).toVar(), b = vec3(9).toVar(), c = vec3(9).toVar(), la = float(99).toVar(), lb = float(99).toVar(), lc = float(99).toVar();
    Loop(9, ({ i }) => {
      const k = cell.add(vec2(float(i.mod(3)), float(i.div(3)))).sub(1).toVar(), h = groundHash(k.add(701)).toVar(), h2 = fract(h.mul(157.31));
      const w = vec3(k.add(vec2(h, h2).mul(.8).add(.1)).sub(p), fract(h.mul(311.7))).toVar(), l = w.xy.dot(w.xy).toVar();
      If(l.lessThan(la), () => { c.assign(b); lc.assign(lb); b.assign(a); lb.assign(la); a.assign(w); la.assign(l); })
        .ElseIf(l.lessThan(lb), () => { c.assign(b); lc.assign(lb); b.assign(w); lb.assign(l); })
        .ElseIf(l.lessThan(lc), () => { c.assign(w); lc.assign(l); });
    });
    const ab = a.xy.sub(b.xy).length().mul(2).toVar(), ac = a.xy.sub(c.xy).length().mul(2).toVar(), bc = b.xy.sub(c.xy).length().mul(2).toVar();
    /** at `q` from there: how far it is to the nearest crack, and which plate that is */
    return q => {
      const A = a.xy.sub(q).toVar(), B = b.xy.sub(q).toVar(), C = c.xy.sub(q).toVar(), l = vec3(A.dot(A), B.dot(B), C.dot(C)).toVar();
      const first = l.x.lessThanEqual(l.y).and(l.x.lessThanEqual(l.z)), second = l.y.lessThanEqual(l.z);
      const x = l.x.sub(l.y).abs().div(ab), y = l.x.sub(l.z).abs().div(ac), z = l.y.sub(l.z).abs().div(bc);
      return { edge: select(first, x.min(y), select(second, x.min(z), y.min(z))), number: select(first, a.z, select(second, b.z, c.z)) };
    };
  };

  const soilClose = (place, look = {}) => {
    const o = { ...SOIL, ...look }, { grass, pressed, wetness, low } = place, lumpy = on(o.clods), cracks = on(o.cracked), trodden = on(o.packed), grains = on(o.grain);
    const close = ground(place, o, ({ at, run, pixel, back, turn, size, read, high }) => {
      // who has the ground here: patches with soft rims, as much of them as was asked for
      let hold = float(1); if (on(grass)) hold = hold.mul(float(grass).clamp(0, 1).mul(o.calm).oneMinus()); if (on(pressed)) hold = hold.mul(float(pressed).clamp(0, 1).mul(.9).oneMinus());
      hold = hold.toVar();
      const patch = pair(run.div(o.patch).add(211)).add(pair(run.div(float(o.patch).mul(.31)).add(223)).mul(.35)).toVar();
      const share = (much, n) => smoothstep(-.12, .12, n.add(float(much).sub(.5).mul(1.7)));
      const loose = lumpy ? share(o.clods, patch.x).toVar() : float(0), dry = cracks ? share(o.cracked, patch.y).mul(loose.oneMinus()).toVar() : float(0), firm = loose.add(dry).oneMinus().clamp(0, 1).toVar();

      const uv = at.div(size).toVar(), broad = read(1, uv, .31, .8, .6).toVar(), blur = pixel.mul(.5).toVar();
      const clod = float(o.clodSize), clodDepth = float(o.clodDepth), crackDepth = float(o.crackDepth), curl = float(o.curl);
      // plates do not end in straight lines: bent in the large here, frayed in the small below
      let cut = null, split = null; const wide = float(0).toVar(), dust = float(0).toVar();
      if (cracks) {
        const bend = pair(run.div(.38).add(17)).mul(.1).toVar(); cut = plates(run.add(bend).div(o.plate));
        wide.assign(smoothstep(-.3, .35, pair(run.div(.3).add(37)).x).mul(.85).add(.15).mul(o.crackWidth)); dust.assign(smoothstep(.45, .7, broad.y).mul(.7));
        if (high) split = plates(run.add(bend.yx.mul(.7)).div(float(o.plate).mul(.44)).add(91));
      }
      const below = q => {
        const there = uv.add(back(q).div(size)).toVar(), p = run.add(q).toVar(), n = read(1, there, 1).toVar(), down = float(0).toVar(), heap = float(1).toVar(), open = float(0).toVar(), rim = float(0).toVar(), tone = float(.5).toVar(), skin = float(0).toVar();
        const small = read(0, there, .9, .6, .8).toVar();
        if (lumpy) {
          const bent = p.add(n.xy.sub(.5).mul(.045)).add(n.zw.sub(.5).mul(.012)).div(clod).toVar();
          heap.assign(lumps(bent).mul(.8).add(lumps(bent.yx.mul(2.55).add(41)).mul(.7 / 2.55)).mul(clod).add(small.w.mul(.0065)).div(clodDepth).clamp(0, 1)); down.addAssign(heap.oneMinus().mul(clodDepth).mul(loose));
        }
        if (cracks) {
          const ragged = n.y.sub(.5).mul(.006).add(small.x.sub(.4).mul(.002)), plate = cut(q.div(o.plate)), edge = plate.edge.mul(o.plate).add(ragged).max(0).toVar(); tone.assign(plate.number);
          const gap = (e, w) => smoothstep(w.mul(.3).sub(blur), w.add(blur).add(.0008), e).oneMinus(); open.assign(gap(edge, wide));
          if (split) { const s = float(o.plate).mul(.44), e = split(q.div(s)).edge.mul(s).add(ragged), w = smoothstep(.02, .3, patch.x.add(broad.z.sub(.5))).mul(smoothstep(.0, .05, edge)).mul(.0022); open.assign(open.max(gap(e, w).mul(smoothstep(.0004, .0016, w)))); }
          rim.assign(smoothstep(.045, .006, edge).mul(tone.mul(tone).mul(.8).add(.2)));
          down.addAssign(rim.mul(open.oneMinus()).oneMinus().mul(curl).add(open.mul(crackDepth).mul(dust.oneMinus())).mul(dry));
        }
        if (trodden) {
          // the skin feet have pressed firm comes off in thin flakes
          skin.assign(smoothstep(.44, .56, broad.x.mul(.55).add(n.x.mul(.33)).add(n.w.mul(.17))).mul(o.packed)); down.addAssign(skin.mul(o.flake).mul(firm));
        }
        return { down: down.mul(hold), n, small, heap, open, rim, tone, skin };
      };
      let deepest = float(0); if (lumpy) deepest = deepest.max(clodDepth.mul(loose)); if (cracks) deepest = deepest.max(crackDepth.add(curl).mul(dry)); if (trodden) deepest = deepest.add(float(o.flake).mul(o.packed));
      return {
        below, deepest: deepest.mul(hold), shadeDepth: deepest.mul(hold).max(.002).toVar(),
        paint({ moved, here, deep, color, slope, roughness }) {
          const { n, small, heap, open, rim, tone, skin } = here, p = uv.add(moved.div(size)).toVar(), strong = hold.mul(.6).add(.4);
          if (lumpy) {
            // dry and pale on top, damp and dark below
            const up = smoothstep(.1, .8, heap.add(broad.y.sub(.5).mul(.5))); color.mulAssign(mix(one, mix(three(o.clodColor), vec3(1.2), up), loose.mul(strong)));
          }
          if (cracks) {
            const plain = tone.mul(.3).add(.86).add(rim.mul(.16)); color.mulAssign(mix(one, mix(vec3(plain), three(o.crackColor), open.mul(dust.mul(.6).oneMinus())), dry.mul(strong)));
          }
          if (trodden) color.mulAssign(mix(1, mix(1.08, .86, skin), firm.mul(strong)));
          if (grains) {
            const bare = firm.mul(skin.mul(.6).add(.3)).add(loose.mul(.35)).add(dry.mul(.12)).mul(o.stones).mul(2).toVar(), stone = read(0, p, 1).toVar(), shown = smoothstep(.1, .3, stone.w).mul(smoothstep(.62, .5, stone.x.mul(.3).add(n.z).sub(bare.mul(.5)))).mul(bare.min(1)).toVar();
            color.mulAssign(mix(one, three(o.stoneColor).mul(mix(.55, 1.3, smoothstep(.19, .79, stone.x))), shown.mul(o.grain).min(1)));
            const bump = stone.yz.sub(.5).mul(1.2).mul(shown).toVar();
            if (high) { const sand = read(0, p, 3.3, .38, .925).toVar(); bump.addAssign(turn(sand.yz.sub(.5), .38, -.925).mul(.6)); color.mulAssign(sand.x.sub(.385).mul(.9).mul(o.grain).add(1)); }
            slope.addAssign(bump.mul(o.grain)); roughness.addAssign(shown.mul(-.12).mul(o.grain));
          }
          return { open, low: deep };
        },
      };
    });
    // water in the lowest places: only close by, further off they are smaller than a pixel
    const under = float(0).toVar();
    if (on(wetness) && on(o.puddle)) {
      const lowest = (low === undefined ? float(close.low) : float(low).clamp(0, 1).mul(close.near).add(close.low).min(1)).toVar();
      const { water, hem } = pond({ full: float(wetness).clamp(0, 1).toVar(), lowest, edge: float(o.puddleEdge), much: o.puddle }); under.assign(water);
      close.color.mulAssign(mix(one, three(o.puddleColor), under.mul(.55).add(hem.mul(.45)))); close.slope.mulAssign(under.oneMinus());
    }
    return { ...close, water: under };
  };
  return { soilClose };
}
