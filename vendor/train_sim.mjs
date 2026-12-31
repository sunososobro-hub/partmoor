/* Cut by scripts/build.mjs from vendor/train_sim/viewer.js, do not edit. https://github.com/pondahai/train_sim at 4be6a36a4fbad5b95e253a68522c0f03d9e6e4cd

MIT License

Copyright (c) 2025-2026 彭大海 (pondahai)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
const TRAM = { max: 60, accelerate: 2, brake: 3, friction: 0.2 }; // m/s、m/s²,與 tram.py 相同
const RAIL_WIDTH = 0.08, RAIL_HEIGHT = 0.15; // 軌頭寬、軌條高(公尺)
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const REVERSE_SPEED = 25 / 3.6; // 倒車按鈕的最高速度(m/s);滾輪不受此限
function drive(tram, input, length, dt, breaks, car) {
  if (tram.held) { // 停在路線終點:放開加速與倒車後再按,才駛入下一條路線
    if (input.go || input.reverse) { tram.speed = 0; return; }
    tram.held = false;
  }
  const from = tram.distance;
  const reversing = input.reverse && !input.go && !input.brake;
  if (input.go) tram.speed += TRAM.accelerate * dt;
  else if (reversing && tram.speed <= 0 && tram.speed >= -REVERSE_SPEED) {
    tram.speed = Math.max(-REVERSE_SPEED, tram.speed - TRAM.accelerate / 2 * dt);
  } else {
    const slowdown = (input.brake || reversing && tram.speed > 0 ? TRAM.brake : TRAM.friction) * dt;
    tram.speed = Math.sign(tram.speed) * Math.max(0, Math.abs(tram.speed) - slowdown);
  }
  tram.speed = clamp(tram.speed, -TRAM.max, TRAM.max);
  tram.distance += tram.speed * dt;
  if (car && length > 0) { car.drive(tram, from); return; }
  const stop = breaks.find(at => from < at - 0.02 && tram.distance >= at - 0.01 || from > at + 0.02 && tram.distance <= at + 0.01);
  if (stop !== undefined) {
    tram.distance = stop + (from < stop ? -0.01 : 0.01); tram.speed = 0; tram.held = true;
    return;
  }
  if (length <= 0 || reversing && tram.distance < 0) tram.distance = tram.speed = 0; // 按倒車退到起點就停,不繞到終點
  else if (tram.looping) tram.distance = ((tram.distance % length) + length) % length;
  else if (tram.distance < 0 || tram.distance > length) {
    tram.distance = clamp(tram.distance, 0, length);
    tram.speed = 0;
  }
}
function createRoute(meta, floats) {
  const samples = floats(meta.track.path), count = samples.length / 6;
  const angle = meta.start.angle * Math.PI / 180;
  return {
    samples, count, length: count > 1 ? meta.track.length : 0,
    at(distance, out) {
      if (count < 2) {
        out.set([...meta.start.position, Math.cos(angle), Math.sin(angle)]);
        return;
      }
      let low = 0, high = count - 1;
      while (high - low > 1) {
        const middle = (low + high) >> 1;
        if (samples[middle * 6] <= distance) low = middle; else high = middle;
      }
      const a = low * 6, b = high * 6, span = samples[b] - samples[a];
      const t = span > 0 ? clamp((distance - samples[a]) / span, 0, 1) : 0;
      for (let i = 0; i < 5; i++) out[i] = samples[a + 1 + i] + t * (samples[b + 1 + i] - samples[a + 1 + i]);
      const norm = Math.hypot(out[3], out[4]) || 1;
      out[3] /= norm; out[4] /= norm;
    },
  };
}
const CAR = {
  gap: 0.3,                      // 停在路線兩端時,車身離軌道盡頭幾公尺
  front: 0.95, eye: 1.45,        // 車頭端在列車里程前方幾公尺(與 sound_system.py 相同)、視點離車頭端
  desk: [0.35, 0.95], deskWidth: 1.35, brow: 0.4, // 駕駛台的前後位置、寬度、頂面比視點低多少
  deck: [0x9fabb5, 0x96a2ad], beam: 0x7c8893, dark: 0x3d4751, box: 0x66727e, cover: 0x84919c, console: 0x2f5d7c, seat: 0xa85f36,
};
function createCar(THREE, scene, spec, route, breaks) {
  const { length, width, floor, wheel, wheelbase, spacing, eye, left } = spec;
  const group = new THREE.Group(), color = new THREE.Color(), position = [], normal = [], colors = [];
  const add = (geometry, tint) => {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    position.push(...flat.attributes.position.array); normal.push(...flat.attributes.normal.array);
    color.set(tint);
    for (let i = 0; i < flat.attributes.position.count; i++) colors.push(color.r, color.g, color.b);
  };
  const box = (x0, x1, side, wide, low, high, tint) =>
    add(new THREE.BoxGeometry(wide, high - low, x1 - x0).translate(side, (low + high) / 2, -(x0 + x1) / 2), tint);

  const lowFloor = wheel > floor - 0.2, sill = lowFloor ? 0.16 : 0.26, plates = Math.round(length / 1.175);
  for (let i = 0; i < plates; i++) box(length * i / plates, length * (i + 1) / plates, 0, width - 0.24, floor - 0.08, floor, CAR.deck[i % 2]);
  for (const side of [-1, 1]) box(0, length, side * (width / 2 - 0.06), 0.12, floor - sill, floor, CAR.beam);
  for (const x of [0, length - 0.12]) box(x, x + 0.12, 0, width - 0.24, floor - sill, floor - 0.08, CAR.beam);
  const bogies = spacing ? [(length - spacing) / 2, (length + spacing) / 2] : [length / 2], radius = wheel / 2;
  for (const x of bogies) {
    for (const side of [-1, 1]) {
      for (const axle of [-1, 1]) add(new THREE.CylinderGeometry(radius, radius, 0.13, 24).rotateZ(Math.PI / 2).translate(side * 0.7525, radius, -(x + axle * wheelbase / 2)), CAR.dark);
      if (lowFloor) box(x - wheelbase / 2 - radius - 0.15, x + wheelbase / 2 + radius + 0.15, side * 0.7525, 0.34, floor, wheel + 0.08, CAR.cover);
      else box(x - wheelbase / 2 - 0.25, x + wheelbase / 2 + 0.25, side * 0.95, 0.12, radius - 0.08, radius + 0.08, CAR.box);
    }
    if (!lowFloor) for (const axle of [-1, 1]) box(x + axle * wheelbase / 2 - 0.07, x + axle * wheelbase / 2 + 0.07, 0, 1.4, radius - 0.07, radius + 0.07, CAR.box);
  }
  if (!lowFloor && spacing > 9) for (const [from, to] of [[0.27, 0.42], [0.46, 0.58], [0.61, 0.74]]) {
    const start = bogies[0], at = part => start + spacing * (part - 0.05);
    box(at(from), at(to), 0, width - 0.7, Math.max(0.3, floor - sill - 0.5), floor - sill, CAR.box);
  }
  const base = floor + (lowFloor ? 0.25 : 0), [x0, x1] = CAR.desk, top = eye - CAR.brow, edge = top - 0.24;
  const room = Math.max(0, width / 2 - 0.06 - CAR.deskWidth / 2), middle = clamp(left * 0.85, -room, room);
  if (lowFloor) box(0.25, 2, middle, Math.min(1.8, width - 0.3), floor, base, CAR.cover);
  const profile = new THREE.Shape([[x0, base], [x0, top], [x0 + 0.22, top], [x1, edge], [x1, edge - 0.1], [x0 + 0.35, edge - 0.18], [x0 + 0.35, base]]
    .map(([x, y]) => new THREE.Vector2(-x, y)));
  add(new THREE.ExtrudeGeometry(profile, { depth: CAR.deskWidth, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(middle + CAR.deskWidth / 2, 0, 0), CAR.console);
  const seat = eye - 0.78;
  box(CAR.eye + 0.08, CAR.eye + 0.16, left, 0.08, base, seat - 0.09, CAR.dark);
  box(CAR.eye - 0.12, CAR.eye + 0.33, left, 0.48, seat - 0.09, seat, CAR.seat);
  box(CAR.eye + 0.27, CAR.eye + 0.36, left, 0.48, seat, seat + 0.5, CAR.seat);

  const geometry = new THREE.BufferGeometry();
  for (const [name, values] of Object.entries({ position, normal, color: colors })) geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, 3));
  const body = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }));
  body.receiveShadow = true;
  group.add(body);

  const slope = Math.atan2(top - edge, x1 - x0 - 0.22), onPanel = part => [top + (edge - top) * part, -(x0 + 0.22 + (x1 - x0 - 0.22) * part)];
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 128 }), pen = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.22), new THREE.MeshBasicMaterial({ map: texture, fog: false }));
  const [screenY, screenZ] = onPanel(0.42);
  screen.position.set(middle, screenY + 0.006 * Math.cos(slope), screenZ - 0.006 * Math.sin(slope));
  screen.rotation.set(Math.PI / 2 - slope, Math.PI, 0);
  group.add(screen);
  const levers = [1, -1].map(side => {
    const lever = new THREE.Group(), [y, z] = onPanel(0.6);
    lever.add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 8).translate(0, 0.07, 0), new THREE.MeshLambertMaterial({ color: 0x20262c, fog: false })),
      new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 8).translate(0, 0.16, 0), new THREE.MeshLambertMaterial({ color: side > 0 ? 0xe7c14b : 0xc8452f, fog: false })));
    lever.position.set(middle + side * 0.45, y, z);
    group.add(lever);
    return lever;
  });
  let shown = null;
  const showSpeed = speed => {
    if (speed === shown) return;
    shown = speed;
    pen.fillStyle = '#0d1a20'; pen.fillRect(0, 0, 256, 128);
    pen.fillStyle = '#8fe3c4'; pen.textAlign = 'right'; pen.textBaseline = 'middle';
    pen.font = 'bold 92px sans-serif'; pen.fillText(speed, 168, 68);
    pen.font = '26px sans-serif'; pen.fillText('km/h', 244, 92);
    texture.needsUpdate = true;
  };

  scene.add(group);
  const limits = [0, ...breaks, route.length], a = new Float64Array(5), b = new Float64Array(5);
  const routeAt = distance => { // 所在路線的終點是 limits 的第幾個
    const found = limits.findIndex((end, i) => i > 0 && end > distance);
    return found < 0 ? limits.length - 1 : found;
  };
  const span = i => {
    const low = limits[i - 1] + length - CAR.front + CAR.gap, high = limits[i] - CAR.front - CAR.gap;
    return low < high ? [low, high] : [limits[i - 1] + 0.01, limits[i] - 0.01];
  };
  const along = (distance, near, out) => {
    const i = routeAt(near);
    const low = limits[i - 1] + 0.02, inside = clamp(distance, low, Math.max(low, limits[i] - 0.02)); // 里程是單精度,太靠近分界會取到兩條路線之間
    route.at(inside, out);
    out[0] += out[3] * (distance - inside); out[2] += out[4] * (distance - inside);
  };
  const turn = new THREE.Quaternion(), tilt = new THREE.Euler(0, 0, 0, 'YXZ');
  return {
    group,
    fit(distance) { return clamp(distance, ...span(routeAt(distance))); },
    drive(tram, from) {
      const i = routeAt(from), [low, high] = span(i), way = Math.sign(tram.speed);
      if (!way || (way > 0 ? tram.distance < high : tram.distance > low)) { if (way) tram.leaving = 0; return; }
      const next = i + way, exists = next > 0 && next < limits.length;
      if (way > 0 && !exists && tram.looping) tram.distance = span(1)[0];
      else if (exists && tram.leaving === way) { tram.distance = span(next)[way > 0 ? 0 : 1]; tram.leaving = 0; }
      else { tram.distance = way > 0 ? high : low; tram.speed = 0; tram.held = exists; tram.leaving = way; }
    },
    place(distance) {
      const center = distance + CAR.front - length / 2, reach = spacing / 2 || 3;
      along(center + reach, distance, a); along(center - reach, distance, b);
      let forwardX = a[0] - b[0], forwardZ = a[2] - b[2];
      const pitch = Math.atan2(a[1] - b[1], Math.hypot(forwardX, forwardZ));
      if (spacing) for (let i = 0; i < 3; i++) a[i] = (a[i] + b[i]) / 2;
      else { along(center, distance, a); [forwardX, forwardZ] = [a[3], a[4]]; }
      group.rotation.set(-pitch, Math.atan2(forwardX, forwardZ), 0, 'YXZ');
      group.position.set(0, 0, length / 2).applyQuaternion(group.quaternion);
      group.position.x += a[0]; group.position.y += a[1] + RAIL_HEIGHT; group.position.z += a[2];
    },
    seat(camera, view) {
      camera.position.set(left, eye, -CAR.eye).applyQuaternion(group.quaternion).add(group.position);
      camera.quaternion.copy(group.quaternion).multiply(turn.setFromEuler(tilt.set(view.pitch, view.yaw + Math.PI, 0)));
    },
    control(input, speed, dt) {
      showSpeed(Math.abs(Math.round(speed * 3.6)));
      levers.forEach((lever, i) => { lever.rotation.x += ((i ? input.brake : input.go) * 0.75 - 0.35 - lever.rotation.x) * Math.min(1, dt * 12); });
    },
  };
}
function motorNote(speed, vvvf) {
  const mode = vvvf.modes.find(([start]) => speed >= start);
  if (mode) return mode[2] + (mode[3] - mode[2]) * Math.min(1, (speed - mode[0]) / (mode[1] - mode[0]));
  return vvvf.notes[Math.min(Math.floor(speed / vvvf.step), vvvf.notes.length - 1)];
}
export { drive, createRoute, createCar, motorNote, TRAM, RAIL_HEIGHT };
