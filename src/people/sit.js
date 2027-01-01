/* Somebody sat on a saddle or a chair with the hands on two grips and the feet on a floorboard: tracks for `stills`' bakePose, or any
 * skinning that takes '<bone>.rotation'. No three.js. Bones as `people` names them.
 *   seat = { seatTop, grip: [x, y, z] (right one; the left is mirrored), gripRadius, floor, ankle: [x, z] }   metres, +z forward
 *   sitPose(person, seat) -> { tracks, head(point), headTurn(direction), wrists, ankles }
 *   sitPose(person, seat, how): `how` also leans a rider into a bend: side (metres the hips go towards +x), roll (radians the back tips that way),
 *     headRoll and headYaw (radians, towards +x), knees ([of the leg at +x, at -x] how far each points outwards, .12), footPitch (toes down, radians)
 *   closeHands(person, seat) -> mesh positions with the fingers wound round the grip */
/** How one sits; a game may give its own numbers. seatToHip: under the hip joint, half a thigh pressed into the seat. hipBack/hipFront: sat as far back as the
 * arms allow, but not off these. reach: part of the arm's length in use with the hands on the grips. palm: from the wrist to the middle of the palm */
const SIT = { seatToHip: .066, hipBack: -.28, hipFront: -.12, reach: .97, lean: { root: .12, chest: .24, head: .04 }, palm: .075 };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => add(a, b, -1);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const size = (a) => Math.hypot(...a);
const unit = (a) => a.map(v => v / (size(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const apply = ([x, y, z], v) => add(add(add([0, 0, 0], x, v[0]), y, v[1]), z, v[2]);
const transpose = (m) => [0, 1, 2].map(i => [m[0][i], m[1][i], m[2][i]]);
const multiply = (a, b) => b.map(column => apply(a, column));
const pitch = (angle) => [
  [1, 0, 0], [0, Math.cos(angle), Math.sin(angle)], [0, -Math.sin(angle), Math.cos(angle)]
];
/** Tipped towards +x, and turned towards +x: on top of what it was */
const tip = (angle, turn) => angle ? multiply([[Math.cos(angle), -Math.sin(angle), 0], [Math.sin(angle), Math.cos(angle), 0], [0, 0, 1]], turn) : turn;
const look = (angle, turn) => angle ? multiply([[Math.cos(angle), 0, -Math.sin(angle)], [0, 1, 0], [Math.sin(angle), 0, Math.cos(angle)]], turn) : turn;
/** The axes of a limb: along it, and which way its front looks */
function frame(along, front) {
  const a = unit(along);
  const f = unit(add(front, a, -dot(front, a)));
  return [a, f, cross(a, f)];
}
const between = (from, to) => multiply(to, transpose(from));
function toQuaternion([x, y, z]) {
  const trace = x[0] + y[1] + z[2];
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4];
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2;
    return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
  }
  if (y[1] > z[2]) {
    const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2;
    return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s];
  }
  const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2;
  return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
}
/** Where the knee or elbow goes, pushed out towards `pole` */
function middle(from, to, upper, lower, pole) {
  const line = sub(to, from);
  const distance = Math.min(size(line), (upper + lower) * 0.999);
  const along = unit(line);
  const out = unit(add(pole, along, -dot(pole, along)));
  const near = (distance * distance + upper * upper - lower * lower) / (2 * distance);
  return { at: add(add(from, along, near), out, Math.sqrt(Math.max(0, upper * upper - near * near))), out };
}
export function sitPose({ bones, tall }, seat, how = {}) {
  const { seatToHip: SeatToHip, hipBack: HipBack, hipFront: HipFront, reach: Reach, lean: Lean, palm: Palm } = { ...SIT, ...how, lean: { ...SIT.lean, ...how.lean } };
  const { side: aside = 0, roll = 0, headRoll = 0, headYaw = 0, knees = [.12, .12], footPitch = 0 } = how;
  const rest = new Map(bones.map(bone => [bone.name, bone.at]));
  const at = (name) => rest.get(name);
  const metres = (v) => v.map(x => x / tall);
  const world = new Map();
  const tracks = new Map();
  const rootTurn = tip(roll, pitch(Lean.root));
  const chestTurn = tip(roll, pitch(Lean.root + Lean.chest));
  const headTurn = tip(headRoll, look(headYaw, pitch(Lean.head)));
  const arm = size(sub(at('Forearm.R'), at('UpperArm.R'))) + size(sub(at('Grip.R'), at('Forearm.R')));
  const hipRest = [0, at('Thigh.R')[1], at('Thigh.R')[2]];
  // the hand comes to the grip from behind and above, the palm on top of it
  const handAlong = unit([0, -0.35, 1]);
  const palmDown = unit(add([0, -1, 0], handAlong, -dot([0, -1, 0], handAlong)));
  const gripAt = (side) => metres([seat.grip[0] * side, seat.grip[1], seat.grip[2]]);
  const wristAt = (side) => add(add(gripAt(side), handAlong, -Palm + 0.008), palmDown, -(seat.gripRadius / tall + 0.01));
  let root;
  let chest;
  const place = (name) => add(chest, apply(chestTurn, sub(at(name), at('Chest'))));
  for (let z = HipBack; z <= HipFront; z += 0.01) {
    const hip = metres([aside, seat.seatTop + SeatToHip, z]);
    root = sub(hip, apply(rootTurn, sub(hipRest, at('Root'))));
    chest = add(root, apply(rootTurn, sub(at('Chest'), at('Root'))));
    // moved to one side, the other arm is the one that has to reach
    if (Math.max(size(sub(wristAt(1), place('UpperArm.R'))), aside || roll ? size(sub(wristAt(-1), place('UpperArm.L'))) : 0) < arm * Reach) {
      break;
    }
  }
  world.set('Root', rootTurn).set('Chest', chestTurn).set('Head', headTurn);
  tracks.set('Root.translation', sub(root, at('Root')));
  for (const [name, side] of [['R', 1], ['L', -1]]) {
    const front = [0, 0, 1];
    const limb = (upper, lower, end, from, to, pole, bend) => {
      const [a, b, c] = [at(upper), at(lower), at(end)];
      const { at: joint, out } = middle(from, to, size(sub(b, a)), size(sub(c, b)), pole);
      const face = out.map(v => v * bend);
      world.set(upper, between(frame(sub(b, a), front), frame(sub(joint, from), face)));
      world.set(lower, between(frame(sub(c, b), front), frame(sub(to, joint), face)));
    };
    const thigh = add(root, apply(rootTurn, sub(at(`Thigh.${name}`), at('Root'))));
    const ankle = [
      seat.ankle[0] * side / tall, seat.floor / tall + at(`Foot.${name}`)[1], seat.ankle[1] / tall
    ];
    limb(`Thigh.${name}`, `Shin.${name}`, `Foot.${name}`, thigh, ankle, [side * knees[side > 0 ? 0 : 1], 0.6, 1], 1);
    world.set(`Foot.${name}`, footPitch ? pitch(footPitch) : [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
    limb(`UpperArm.${name}`, `Forearm.${name}`, `Grip.${name}`, place(`UpperArm.${name}`), wristAt(side), [side * 0.7, -1, -0.3], -1);
    // a resting palm looks at the thigh
    const hand = between(frame([0, -1, 0], [-side, 0, 0]), frame(handAlong, palmDown));
    world.set(`Grip.${name}`, hand);
  }
  for (const { name, parent } of bones) {
    const turn = world.get(name);
    tracks.set(`${name}.rotation`, toQuaternion(parent < 0 ? turn : multiply(transpose(world.get(bones[parent].name)), turn)));
  }
  const neck = place('Head');
  return {
    tracks,
    head: point => add(neck, apply(headTurn, sub(point, at('Head')))).map(v => v * tall),
    headTurn: direction => apply(headTurn, direction),
    wrists: [1, -1].map(side => wristAt(side).map(v => v * tall)),
    ankles: [1, -1].map(side => [seat.ankle[0] * side, seat.floor + at('Foot.R')[1] * tall, seat.ankle[1]])
  };
}
/**
 * The hands of the resting body with the fingers closed: whatever lies past the palm is wound round a bar.
 * The bones end at the wrist, so this is done on the points themselves
 */
export function closeHands({ mesh, bones, tall }, seat, { palm: Palm = SIT.palm } = {}) {
  const position = mesh.position.slice();
  const radius = seat.gripRadius / tall + 0.012;
  for (const [index, side] of [[8, -1], [14, 1]]) {
    const wrist = bones[index].at;
    for (let v = 0; v < position.length / 3; v++) {
      const weight = [0, 1, 2, 3].reduce((sum, k) => sum + (mesh.joints[v * 4 + k] === index ? mesh.weights[v * 4 + k] : 0), 0);
      const past = wrist[1] - position[v * 3 + 1] - Palm;
      if (weight < 128 || past <= 0) {
        continue;
      }
      // towards the palm
      const inwards = -(position[v * 3] - wrist[0]) * side;
      const angle = Math.min(past / radius, Math.PI * 1.1);
      const arm = Math.max(0.004, radius - inwards);
      position[v * 3] = wrist[0] - side * (radius - arm * Math.cos(angle));
      position[v * 3 + 1] = wrist[1] - Palm - arm * Math.sin(angle);
    }
  }
  return position;
}
