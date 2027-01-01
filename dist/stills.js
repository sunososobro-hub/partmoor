/* partmoor 0.55.0 stills | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Still moments of a person with bones, for a renderer that draws only still meshes: every picture of a motion is skinned once on the CPU,
 * and walking is showing one still mesh after another. No three.js. Motions are the model library's people_clips.glb, bones matched by name.
 * For bodies that are posed anew all the time use `motion`.
 *   readStills(glbArrayBuffer, { Walk: 20 }) -> { Walk: [Map('<bone>.rotation' | '<bone>.translation' -> numbers)] }
 *   bakePose(person, tracks) -> { position, normal }        person as `people` makes it: { mesh, bones }
 *   shambleTracks(tracks, angles) -> tracks of one of the dead: arms out, bent forward */
const Influences = 4;
function openGLB(buffer) {
  const view = new DataView(buffer);
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)));
  const binary = 20 + jsonLength + 8;
  const sizes = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const types = {
    5121: [1, (o) => view.getUint8(o)],
    5123: [2, (o) => view.getUint16(o, true)],
    5125: [4, (o) => view.getUint32(o, true)],
    5126: [4, (o) => view.getFloat32(o, true)]
  };
  const read = (index) => {
    const accessor = json.accessors[index];
    const bufferView = json.bufferViews[accessor.bufferView];
    const [bytes, get] = types[accessor.componentType];
    const size = sizes[accessor.type];
    const stride = bufferView.byteStride ?? bytes * size;
    const start = binary + (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    const values = [];
    for (let i = 0; i < accessor.count; i++) {
      for (let j = 0; j < size; j++) {
        values.push(get(start + i * stride + j * bytes));
      }
    }
    return values;
  };
  return { json, read };
}
/** Column-major matrix of translation and rotation (quaternion) */
function compose(t, [x, y, z, w]) {
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
    t[0], t[1], t[2], 1
  ];
}
function multiply(a, b) {
  const out = new Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}
/** Value of one animated property at a moment. Rotations are blended the short way and normalized */
function sample(times, values, size, time) {
  let next = times.findIndex(t => t >= time);
  next = next === -1 ? times.length - 1 : next;
  const prev = Math.max(0, next - 1);
  const span = times[next] - times[prev];
  const k = span > 0 ? Math.min(1, Math.max(0, (time - times[prev]) / span)) : 1;
  const a = values.slice(prev * size, prev * size + size);
  const b = values.slice(next * size, next * size + size);
  const sign = size === 4 && a.reduce((sum, v, i) => sum + v * b[i], 0) < 0 ? -1 : 1;
  const out = a.map((v, i) => v * (1 - k) + b[i] * sign * k);
  if (size === 4) {
    const length = Math.hypot(...out) || 1;
    return out.map(v => v / length);
  }
  return out;
}
/**
 * @param clips `people_clips.glb`
 * @param frames how many still pictures to take of each motion
 */
function readStills(clips, frames) {
  const motion = openGLB(clips);
  const motions = {};
  for (const [name, count] of Object.entries(frames)) {
    const animation = motion.json.animations.find((a) => a.name === name);
    if (!animation) {
      throw new Error(`No motion ${name}`);
    }
    const channels = animation.channels.map((channel) => {
      const sampler = animation.samplers[channel.sampler];
      return {
        key: `${motion.json.nodes[channel.target.node].name}.${channel.target.path}`,
        size: channel.target.path === 'rotation' ? 4 : 3,
        times: motion.read(sampler.input),
        values: motion.read(sampler.output)
      };
    });
    const duration = Math.max(...channels.map((c) => c.times[c.times.length - 1]));
    motions[name] = Array.from({ length: count }, (_, frame) => new Map(channels.map((c) => [c.key, sample(c.times, c.values, c.size, frame / count * duration)])));
  }
  return motions;
}
/** One person in one moment of a motion. The rest pose has no rotations, so binding is only a shift */
function bakePose({ mesh, bones }, tracks) {
  const world = [];
  // Parents come before their children
  bones.forEach((bone, i) => {
    const offset = bone.parent < 0 ? (tracks.get(`${bone.name}.translation`) ?? [0, 0, 0]) : [0, 0, 0];
    const local = compose(bone.position.map((value, k) => value + offset[k]), tracks.get(`${bone.name}.rotation`) ?? [0, 0, 0, 1]);
    world[i] = bone.parent < 0 ? local : multiply(world[bone.parent], local);
  });
  const skin = bones.map((bone, i) => multiply(world[i], compose(bone.at.map(v => -v), [0, 0, 0, 1])));
  const { position, normal, joints, weights } = mesh;
  const outPosition = new Float32Array(position.length);
  const outNormal = new Float32Array(normal.length);
  for (let v = 0; v < position.length / 3; v++) {
    const p = v * 3;
    for (let i = 0; i < Influences; i++) {
      const weight = weights[v * Influences + i] / 255;
      if (!weight) {
        continue;
      }
      const m = skin[joints[v * Influences + i]];
      for (let r = 0; r < 3; r++) {
        outPosition[p + r] += weight * (m[r] * position[p] + m[4 + r] * position[p + 1] + m[8 + r] * position[p + 2] + m[12 + r]);
        outNormal[p + r] += weight * (m[r] * normal[p] + m[4 + r] * normal[p + 1] + m[8 + r] * normal[p + 2]);
      }
    }
    const length = Math.hypot(outNormal[p], outNormal[p + 1], outNormal[p + 2]) || 1;
    outNormal[p] /= length;
    outNormal[p + 1] /= length;
    outNormal[p + 2] /= length;
  }
  return { position: outPosition, normal: outNormal };
}

/** Turned about the line through the shoulders; negative swings a hanging arm forward */
const swing = angle => [Math.sin(angle / 2), 0, 0, Math.cos(angle / 2)];

/** A step of the living made into one of the dead. `angles`: radians for bones by name, on top of the defaults */
function shambleTracks(tracks, angles = {}) {
  const all = { Chest: .28, Head: .15, 'UpperArm.L': -1.25, 'UpperArm.R': -1.05, 'Forearm.L': -.2, 'Forearm.R': -.35, ...angles };
  return new Map([...tracks, ...Object.entries(all).map(([bone, angle]) => [bone + '.rotation', swing(angle)])]);
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { readStills, bakePose, shambleTracks });
P.parts.stills = '0.55.0';
})();
