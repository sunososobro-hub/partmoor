/* partmoor 0.50.0 swim | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/*
 * Snorkelling: walking in from the shore, floating, putting the face in to look down, holding one's breath to dive, and
 * walking out again. Only numbers: where the eyes are against the surface of the water. Meters and seconds; what the
 * water looks and sounds like is not here, and nobody is hurt: out of breath one only comes up.
 *
 *   swim = createSwim(options)
 *   every frame: const s = swim.step({ depth, pitch, dive }, seconds)
 *     depth: of the water where the person is (0 or less on land); pitch: radians, positive looking down;
 *     dive: whether the dive button is held
 *   s = { eye, afloat, under, diving, breath, tired }
 *     eye: meters above the surface, below 0 under water. On land it is the eyes of one standing: stand - depth
 *     afloat: the feet have left the ground; under: the eyes are in the water; breath: 1 is full, 0 is none
 *     tired: out of breath, no diving until `again` of it is back
 *   swim.reset() when the person is put somewhere else
 *
 * With hold: true it is free diving: under water one stays at the depth one is at, and there is no breath (it stays 1).
 *   step also takes: up (the button to come up), forward (m/s along the look, below 0 backwards). Looking down and going
 *   forward goes down, looking up comes up; dive and up do the same without moving. From the surface the look only takes
 *   one under beyond peekPitch. Back above peek one floats again. Never faster than sink down and rise up.
 *
 * options: stand (1.6, eyes above the feet), float (0.3, eyes above the surface), peek (-0.25, face in the water),
 *   peekPitch (0.35, looking down from here on), dive (4, the deepest), least (1, no diving where one cannot get
 *   this far under), clearance (0.6, eyes above the bottom),
 *   sink (1.2), rise (1.0, both m/s), breath (15, seconds under), recover (5, seconds to get all of it back),
 *   again (0.35), hold (false)
 */
function createSwim(options = {}) {
  const o = { stand: 1.6, float: 0.3, peek: -0.25, peekPitch: 0.35, dive: 4, least: 1, clearance: 0.6, sink: 1.2, rise: 1.0, breath: 15, recover: 5, again: 0.35, hold: false, ...options };
  // below this the mouth of the snorkel is under: the breath is held
  const held = o.peek - 0.15;
  let eye = o.stand, breath = 1, tired = false;

  return {
    reset() { eye = o.stand; breath = 1; tired = false; },
    step({ depth = 0, pitch = 0, dive = false, up = false, forward = 0 }, seconds = 0) {
      const dt = Math.max(0, seconds), water = Math.max(0, depth);
      const standing = o.stand - depth, afloat = standing < o.float;
      const bottom = Math.min(o.float, -water + o.clearance);
      // deep enough to get the face in
      const low = afloat && bottom <= o.peek;
      let diving = Boolean(dive) && afloat && bottom <= -o.least && !tired && breath > 0;
      let want = standing;

      if (afloat) want = diving ? Math.max(-o.dive, bottom) : low && pitch > o.peekPitch ? o.peek : o.float;

      // free diving: which way the buttons and the look ask to go, m/s upwards
      let go = 0;
      if (o.hold && afloat) {
        const steers = eye < o.peek || pitch > o.peekPitch;
        go = (up ? o.rise : 0) - (dive ? o.sink : 0) - (steers ? Math.sin(pitch) * forward : 0);
        go = Math.max(-o.sink, Math.min(o.rise, go));
        // no going down where it is shallow
        if (bottom > -o.least) go = Math.max(0, go);
      }

      if (go < 0) eye = Math.max(eye + go * dt, Math.min(eye, Math.max(-o.dive, bottom)));
      else if (go > 0) eye = Math.min(o.float, eye + go * dt);
      // under water nothing asked for: stay
      else if (o.hold && afloat && eye < o.peek) {}
      // on the ground the eyes go with it; coming up from under, or going in, takes its time
      else if (!afloat && eye >= o.float - 0.05) eye = want;
      else eye += Math.max(-o.sink * dt, Math.min(o.rise * dt, want - eye));
      // never into the bottom, which may rise quicker than one can swim up
      eye = Math.max(eye, Math.min(o.float, -water + o.clearance));

      if (o.hold) {
        diving = afloat && eye < o.peek;
        return { eye, afloat, under: eye < 0, diving, breath, tired };
      }

      if (eye < held) breath = Math.max(0, breath - dt / o.breath);
      else breath = Math.min(1, breath + dt / o.recover);
      if (breath === 0) tired = true;
      // and only after the button was let go, or one would go straight down again
      else if (breath >= o.again && !dive) tired = false;

      return { eye, afloat, under: eye < 0, diving: diving && breath > 0, breath, tired };
    }
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { createSwim });
P.parts.swim = '0.50.0';
})();
