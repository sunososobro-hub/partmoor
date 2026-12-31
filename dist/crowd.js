/* partmoor 0.37.0 crowd | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* People with bones: many of them, each at its own point of a motion, with simpler bodies further away.
 * One skeleton per person; changing clothes, turning into a monster or walking away only swaps the shape and the material on it,
 * so nothing jumps and nothing is built while playing. Bodies far away or behind a wall move their bones less often, or not at all.
 * Needs three.js from the game; nothing is imported here. */

/** Which body to draw: 0 near, 1 middle, 2 far. A little slack keeps someone standing on the border from flickering. */
function levelFor(distance, limits, was = 0, slack = .12) {
  let l = 0;
  while (l < limits.length && distance > limits[l] * (l < was ? 1 - slack : 1 + slack)) l++;
  return l;
}

/**
 * @param {object} THREE  the game's own three.js
 * @param {object} o
 *   clips     THREE.AnimationClip list; bone names must match the models
 *   distances metres where the middle and the far body take over
 *   fade      seconds to blend from one motion to the next
 *   height    metres, only used to know when somebody is out of the picture (lying down included)
 * @returns {{look(levels), actor(look), setDistances(list)}}
 *   look(levels)  levels = loaded models of the same person, near to far (one is enough) -> something actor.wear() takes
 *   actor(look)   -> {object, wear(look), play(name, {speed, at}), tint(r, g, b), update(dt, distance), level}
 */
function createCrowd(THREE, { clips, distances = [7, 18], fade = .22, height = 1.9 }) {
  const byName = new Map(clips.map(c => [c.name, c])); let limits = distances, nth = 0;
  const skinned = root => { let m = null; root.traverse(q => { if (q.isSkinnedMesh && !m) m = q; }); if (!m) throw new Error('crowd: this model has no bones'); return m; };

  function look(levels) {
    const list = levels.map(skinned);
    for (const m of list) m.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, height / 2, 0), height * .95);
    return { root: levels[0], mesh: list[0], shapes: list.map(m => m.geometry), material: list[0].material };
  }

  function actor(first) {
    const object = first.root.clone(true), mesh = skinned(object), bones = {}, id = nth++, own = new Map(), colour = new THREE.Color(1, 1, 1);
    object.traverse(q => { if (q.isBone) bones[q.name] = q; });
    // clone() leaves the copy hanging on the first person's bones
    mesh.bind(new THREE.Skeleton(first.mesh.skeleton.bones.map(b => bones[b.name]), first.mesh.skeleton.boneInverses), first.mesh.bindMatrix);
    // newer three.js looks at the mesh's own sphere, not the shape's, and would take it from the first pose only
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, height / 2, 0), height * .95);
    const mixer = new THREE.AnimationMixer(object), actions = new Map();
    let now = null, name = '', worn = null, owed = 0, frame = id, held = false;
    const a = {
      object, mesh, level: 0, get playing() { return name; },
      wear(l) {
        if (worn === l) return; worn = l;
        if (!own.has(l)) own.set(l, l.material.clone());   // same picture and shader, own colour
        mesh.material = own.get(l); mesh.material.color.copy(l.material.color).multiply(colour); mesh.geometry = l.shapes[Math.min(a.level, l.shapes.length - 1)];
      },
      /** speed 1 = as recorded. `at` = exact second, for motions the game's own clock drives (falling, getting up). */
      play(n, { speed = 1, at = null } = {}) {
        if (n !== name) {
          const c = byName.get(n); if (!c) throw new Error('crowd: no motion ' + n);
          let to = actions.get(n); if (!to) actions.set(n, to = mixer.clipAction(c));
          to.reset(); to.play(); if (at === null) to.time = (id * .37 % 1) * c.duration;   // a crowd never walks in step
          if (now) { now.paused = false; now.crossFadeTo(to, fade, false); } now = to; name = n;
        }
        held = at !== null; now.setEffectiveTimeScale(held ? 0 : speed); if (held) now.time = Math.min(at, byName.get(n).duration - 1e-3);
      },
      tint(r, g, b) { if (Math.abs(colour.r - r) + Math.abs(colour.g - g) + Math.abs(colour.b - b) < .01) return; colour.setRGB(r, g, b); if (worn) mesh.material.color.copy(worn.material.color).multiply(colour); },
      /** Call every frame for people who may be in the picture; leave it out for the rest. */
      update(dt, distance = 0) {
        const l = levelFor(distance, limits, a.level); if (l !== a.level) { a.level = l; if (worn) mesh.geometry = worn.shapes[Math.min(l, worn.shapes.length - 1)]; }
        owed += dt; if (frame++ % (l + 1)) return;   // middle: every 2nd frame, far: every 3rd
        mixer.update(owed); owed = 0;
      },
    };
    a.wear(first); return a;
  }
  return { look, actor, setDistances(d) { limits = d; } };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { levelFor, createCrowd });
P.parts.crowd = '0.37.0';
})();
