/* Turning the phone turns the view: a small turn away from how it was held at the start, smoothed. What stands behind somebody who takes
 * a selfie moves as it would if they stood there. Only numbers; the game puts them on its camera. Needs no three.js.
 *
 *   const turn = Partmoor.createPhoneTurn();
 *   button.onclick = () => { turn.ask(); … };      // straight in the press, before any await: an iPhone asks the player
 *   turn.start();                                   // the next reading is "straight ahead"
 *   const { yaw, pitch } = turn.step(seconds);      // every frame; radians, yaw > 0 clockwise seen from above, pitch > 0 the front camera looks up
 *   turn.stop();
 *
 * The way the front camera looks (out of the glass) is taken in the frame of the earth, so it does not matter whether the phone is held
 * upright or on its side. A phone that lies flat has no direction: the last one is kept. Without a gyroscope everything stays 0.
 */
export const PHONETURN_DEFAULTS = {
  maxPitch: 20 * Math.PI / 180,
  tau: 0.12,     // s the smoothing takes
  dead: 0.004,   // rad: smaller changes are the noise of the sensor
  flat: 0.94,    // |sin| of how far the glass looks up or down, over which the direction is not believed
};
const TURN = 2 * Math.PI, RAD = Math.PI / 180;
const wrap = a => { a = (a + Math.PI) % TURN; return (a < 0 ? a + TURN : a) - Math.PI; };

/** alpha, beta, gamma of `deviceorientation` in degrees -> where the front camera looks: {heading} clockwise from north, {up}, radians, and {flat}, 0 to 1 */
export function glassDirection(alpha, beta, gamma) {
  const [a, b, g] = [alpha * RAD, beta * RAD, gamma * RAD];
  const x = Math.sin(g) * Math.cos(a) + Math.cos(g) * Math.sin(b) * Math.sin(a), y = Math.sin(g) * Math.sin(a) - Math.cos(g) * Math.sin(b) * Math.cos(a), z = Math.cos(g) * Math.cos(b);
  return { heading: Math.atan2(x, y), up: Math.asin(Math.max(-1, Math.min(1, z))), flat: Math.abs(z) };
}

export function createPhoneTurn(options = {}) {
  const o = { ...PHONETURN_DEFAULTS, ...options };
  let first = null, want = { yaw: 0, pitch: 0 }, now = { yaw: 0, pitch: 0 }, on = false, listening = false, asked = null, readings = 0;
  const reset = () => { first = null; want = { yaw: 0, pitch: 0 }; now = { yaw: 0, pitch: 0 }; readings = 0; };
  const feed = e => {
    if (!e || e.alpha == null || e.beta == null || e.gamma == null) return false;
    const { heading, up, flat } = glassDirection(+e.alpha, +e.beta, +e.gamma);
    if (!Number.isFinite(heading) || !Number.isFinite(up)) return false;
    if (!first) { if (flat > o.flat) return false; first = { heading, up }; }
    readings++;
    if (flat <= o.flat) { const yaw = wrap(heading - first.heading); if (Math.abs(wrap(yaw - want.yaw)) > o.dead) want.yaw = yaw; }
    const pitch = Math.max(-o.maxPitch, Math.min(o.maxPitch, up - first.up));
    if (Math.abs(pitch - want.pitch) > o.dead) want.pitch = pitch;
    return true;
  };
  const unhear = () => { if (listening) globalThis.removeEventListener('deviceorientation', feed); listening = false; };
  const api = {
    get on() { return on; }, get listening() { return listening; }, get readings() { return readings; },
    feed,
    /** -> Promise<boolean>. Refused: asked again with the next press */
    ask() {
      if (asked) return asked;
      const D = globalThis.DeviceOrientationEvent;
      if (typeof D?.requestPermission !== 'function') return asked = Promise.resolve(!!D);
      try { asked = Promise.resolve(D.requestPermission()).then(r => r === 'granted', () => false); } catch { asked = Promise.resolve(false); }
      asked.then(ok => { if (!ok) asked = null; });
      return asked;
    },
    start() { if (on) return; on = true; reset(); api.ask().then(ok => { if (ok && on && !listening) { listening = true; globalThis.addEventListener('deviceorientation', feed); } }); },
    stop() { on = false; unhear(); reset(); },
    step(seconds) {
      const k = 1 - Math.exp(-Math.max(0, +seconds || 0) / o.tau);
      now.yaw = wrap(now.yaw + wrap(want.yaw - now.yaw) * k); now.pitch += (want.pitch - now.pitch) * k;
      return { yaw: now.yaw, pitch: now.pitch };
    },
  };
  return api;
}
