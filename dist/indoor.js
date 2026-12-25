/* partmoor 0.6.0 indoor | Apache-2.0 | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Indoor lighting without a single real-time lamp: how bright and what colour each spot is gets worked out once while the scene is
 * built and is multiplied into the colours of floors, walls and furniture. Phones can then show a street with forty chandeliers. */

/**
 * @param {object} o
 *   ambient(level) -> [r, g, b]   light where no lamp reaches
 *   reach    metres; lamps further away do nothing
 *   spread   metres at which a lamp has lost half its strength
 *   leak     share of the light that gets into another room (rooms are whatever `room` you pass; undefined = no walls)
 * @returns {{add(lamp), at(x, z, level, room)}}   lamp = {x, z, level, room, power, color: [r, g, b]}
 */
function createLampLight({ ambient, reach = 9.5, spread = 1.8, leak = 0.4 }) {
  const levels = new Map(), far = reach * reach, half = spread * spread;
  return {
    add(lamp) { const l = { level: 0, power: 1, color: [1, 1, 1], ...lamp }; if (!levels.has(l.level)) levels.set(l.level, []); levels.get(l.level).push(l); return l; },
    /** Add first, ask later: lamps added after a question do not change earlier answers. */
    at(x, z, level = 0, room = undefined) {
      const c = [...ambient(level)];
      for (const l of levels.get(level) || []) {
        const q = (l.x - x) ** 2 + (l.z - z) ** 2; if (q > far) continue;
        const k = l.power * (room === undefined || l.room === undefined || l.room === room ? 1 : leak) / (1 + q / half);
        for (let i = 0; i < 3; i++) c[i] += l.color[i] * k;
      }
      return c;
    },
  };
}

/**
 * Something for brass, marble and glass to reflect: a small made-up room with a few bright lamps. Without it metal looks black.
 * Use the result as scene.environment. Colours are ordinary CSS colours.
 */
function roomReflection(THREE, renderer, { wall = '#5a4632', lamp = '#ffdca8', power = 9 } = {}) {
  const scene = new THREE.Scene(), box = new THREE.BoxGeometry(1, 1, 1), used = [];
  const lin = c => { const k = new THREE.Color(c); return k.convertSRGBToLinear && !('SRGBColorSpace' in THREE) ? k.convertSRGBToLinear() : k; };
  const add = (c, x, y, z, w, h, d, k = 1) => { const m = new THREE.MeshBasicMaterial({ color: lin(c).multiplyScalar(k), side: THREE.DoubleSide }), o = new THREE.Mesh(box, m); used.push(m); o.position.set(x, y, z); o.scale.set(w, h, d); scene.add(o); };
  add(wall, 0, 0, 0, 20, 10, 20);
  for (const [x, z] of [[-5, -4], [5, -4], [-5, 4], [5, 4], [0, 0]]) add(lamp, x, 4.6, z, 1.6, .2, 1.6, power);
  add(lamp, -9.7, 0, 0, .1, 3, 5, power * .28); add(lamp, 9.7, 0, 3, .1, 3, 5, power * .28);
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(scene, .03).texture;
  p.dispose(); box.dispose(); used.forEach(m => m.dispose()); return t;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { createLampLight, roomReflection });
P.parts.indoor = '0.6.0';
})();
