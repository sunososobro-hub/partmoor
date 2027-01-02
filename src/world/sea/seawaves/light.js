/* The same sea for phones and WebGL 2: a handful of waves added up in the vertices. No compute shaders, no textures. Crests are pointed the way
 * F. J. Gerstner described in 1802: the water goes round in circles instead of up and down. */
import { WAVE, breaking, steepnessOf } from './spectrum.js';

export function lightWaves(THREE, TSL, o) {
  const { uniformArray, uniform, Loop, int, float, vec2, vec3, vec4, sin, cos, smoothstep } = TSL;
  const count = o.waves, rows = new Float64Array(count * WAVE), turns = new Float64Array(count), list = Array.from({ length: count }, () => new THREE.Vector4(1, 0, 0, 0)), waves = uniformArray(list, 'vec4'), chop = uniform(1), fold = uniform(new THREE.Vector2(.6, 2));
  let begun = false;
  return {
    rows,   // as they stand at this moment: addUp(rows, x, z, 0, …)
    /** In a vertex: { offset, slope, fold } */
    offset(at, spacing) {
      const moved = vec3(0).toVar(), slope = vec2(0).toVar(), pull = vec3(0).toVar(), wide = float(spacing).max(.01).toVar();
      Loop({ start: int(0), end: int(count), type: 'int', condition: '<' }, ({ i }) => {
        const w = waves.element(i).toVar(), k = w.xy.length().toVar(), way = w.xy.div(k).toVar(), a = w.xy.dot(at).add(w.w).toVar();
        const size = w.z.mul(smoothstep(2, 4, float(Math.PI * 2).div(k.mul(wide)))).toVar(), up = cos(a).mul(size).toVar(), side = sin(a).mul(size).negate().toVar();
        moved.addAssign(vec3(way.x.mul(side).mul(chop), up, way.y.mul(side).mul(chop))); slope.addAssign(w.xy.mul(side)); pull.subAssign(vec3(way.x.mul(w.x), way.y.mul(w.y), way.x.mul(w.y)).mul(up).mul(chop));
      });
      return { moved, slope, pull };
    },
    /** In a pixel, from what the vertex found */
    surface(slope, pull, share, crest, wind) {
      const jx = pull.x.mul(share).add(1).toVar(), jz = pull.y.mul(share).add(1).toVar(), jxz = pull.z.mul(share);
      // with streaks: nothing stays behind here, so the old foam is laid where a crest has just been: on top, and on the side that looks back to where the wind comes from
      const film = crest === undefined ? undefined : smoothstep(.1, .85, crest.add(slope.dot(wind).mul(1.6))).mul(.55).mul(share);
      return { film, slope: vec2(slope.x.mul(share).div(jx.max(.25)), slope.y.mul(share).div(jz.max(.25))), foam: fold.x.sub(jx.mul(jz).sub(jxz.mul(jxz))).mul(fold.y).clamp(0, 1).mul(share) };
    },
    /** x, z: the place where a change must not be seen */
    change(next, o, x, z) {
      for (let j = 0; j < count; j++) {
        const at = j * WAVE, size = Math.hypot(next[at + 3], next[at + 4]), turn = Math.atan2(next[at + 4], next[at + 3]);
        turns[j] = begun && Math.hypot(rows[at + 3], rows[at + 4]) > 0 && size > 0 ? turns[j] + (rows[at] - next[at]) * x + (rows[at + 1] - next[at + 1]) * z : turn - next[at + 2] * this.seconds;
        for (let i = 0; i < WAVE; i++) rows[at + i] = next[at + i]; list[j].set(next[at], next[at + 1], size * 2, 0);
      }
      begun = true; chop.value = o.choppiness; fold.value.set(...breaking(o, steepnessOf(rows), 3));   // nothing stays behind here, so more at a time
    },
    seconds: 0,
    update(seconds, ox, oz) {
      const gone = seconds - this.seconds; this.seconds = seconds;
      for (let j = 0; j < count; j++) {
        const at = j * WAVE, size = list[j].z / 2, turn = turns[j] = (turns[j] - rows[at + 2] * gone) % (Math.PI * 2);
        rows[at + 3] = size * Math.cos(turn); rows[at + 4] = size * Math.sin(turn); list[j].w = (turn + rows[at] * ox + rows[at + 1] * oz) % (Math.PI * 2);
      }
    },
    dispose() {},
  };
}
