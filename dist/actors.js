/* partmoor 0.58.0 actors | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Who is in the picture and in which state, on top of `motion`: a game asks for everybody again in every frame, this keeps one body with bones
 * for each, starts afresh for one who was away, forgets who is not asked for any more, lets the struck down fall, lie and sink, holds a gesture
 * while the game says so, and tells the feet the slope. No three.js; `motion` is handed in by the game (createMotion), not imported.
 *   const actors = createActors(motion, { getHeight: (x, z) => height | null });
 *   each frame: actors.begin(); const role = actors.put(who, { bones, style: 'living', place: { x, y, z, turn, scale }, tall }); ...
 *               actors.near = 8; actors.update(dt, eye);  then draw actors.shown (role.man.bones)
 * `style` is taken when the person is first made (and again when the body changes), not on every put().
 * `who` is any object that stays the same for the same one. A game may keep its own things on the role. */
function createActors(motion, { getHeight = () => null, forget = 240, slopeReach = .4, lie = 25, sink = 3, sinkDepth = .6 } = {}) {
  const roles = new Map(), bodies = new WeakMap(), fallen = [];   // bodies go when their bones do
  let frame = 0, seeds = 0;

  const bodyOf = bones => { if (!bodies.has(bones)) bodies.set(bones, motion.body(bones)); return bodies.get(bones); };

  /** Only for those whose feet are worked out. Not indoors, where the floor is not the ground */
  function setSlope(man, { x, y, z, scale }) {
    man.slopeX = man.slopeZ = 0;
    if (!man.detail) return;
    const step = slopeReach * scale, here = getHeight(x, z), east = getHeight(x, z + step), north = getHeight(x + step, z);
    if (here !== null && east !== null && north !== null && Math.abs(here - y) < .2) { man.slopeX = (north - here) / step; man.slopeZ = (east - here) / step; }
  }

  const actors = {
    /** Everybody of this frame */
    shown: [],
    /** Starts a new frame: who is not asked for again is not there */
    begin() { frame++; actors.shown = []; },

    put(who, { bones, style, place, tall = 1 }) {
      let role = roles.get(who);
      if (!role || role.man.body !== bodyOf(bones)) {
        role = { man: motion.person(bodyOf(bones), { style, seed: seeds++ }), seen: frame };
        roles.set(who, role);
      } else if (role.seen < frame - 1) role.man.ready = false;   // was away: no steps from where it stood before
      const man = role.man;
      Object.assign(man, place, { scale: place.scale * tall });
      role.seen = frame;
      setSlope(man, place);
      actors.shown.push(role);
      return role;
    },

    /** Plays `name` and holds it while `on`; goes back when not. No name (the library has no such motion): nothing happens */
    hold(role, on, name, options = {}, fade = .5) {
      if (Boolean(on) === Boolean(role.holding)) return;
      role.holding = Boolean(on);
      if (!on) { role.man.stop(fade); return; }
      if (name) role.man.play(name, { hold: true, ...options });
    },

    /** Struck down: falls over (`name`) and stays there for a while, then goes into the ground */
    fell(who, name, options) {
      const role = roles.get(who);
      if (!role) return;
      roles.delete(who);
      role.down = 0;
      role.man.look = null;
      role.man.play(name, options);
      fallen.push({ role, y: role.man.y });
    },

    /** `near`: how many of the nearest are worked out in full; left alone when not set */
    near: undefined,

    update(deltaTime, eye) {
      const there = fallen.length ? new Set(actors.shown) : null;   // struck down after put() in this frame: already in the picture
      for (const { role, y } of fallen) {
        role.down += deltaTime;
        role.man.y = y - Math.max(0, role.down - lie) / sink * sinkDepth * role.man.scale;
        if (!there.has(role)) actors.shown.push(role);
      }
      while (fallen.length > 0 && fallen[0].role.down > lie + sink) fallen.shift();
      for (const [who, role] of roles) if (frame - role.seen > forget) roles.delete(who);
      if (actors.near !== undefined) motion.near = actors.near;
      motion.update(actors.shown.map(role => role.man), deltaTime, eye);
    },
  };
  return actors;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { createActors });
P.parts.actors = '0.58.0';
})();
