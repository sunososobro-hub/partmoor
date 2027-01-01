/* partmoor 0.54.0 horde | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Hundreds or thousands of animated people in a handful of draw calls. All motions are worked out once and kept in a small picture (one row
 * per moment, three pixels per bone); the graphics card reads everybody's pose from it. Nobody has bones of their own, so nothing per person
 * is calculated except where he stands and which moment of which motion he shows.
 * Use `crowd` for the few dozen people you can walk up to (own bones: heads that turn, hands that hold), and this for the masses behind them.
 * Needs three.js from the game; nothing is imported here. */

/** Which two rows of a motion to mix at second `t`: [row, next row, share of the next]. clip = {row, rows, seconds, loop} */
function rowsAt(clip, t, out = [0, 0, 0]) {
  const { row, rows, seconds, loop } = clip;
  if (loop) { const f = ((t / seconds) % 1 + 1) % 1 * rows, a = Math.min(rows - 1, Math.floor(f)); out[0] = row + a; out[1] = row + (a + 1) % rows; out[2] = f - a; }
  else { const f = Math.max(0, Math.min(1, t / seconds)) * (rows - 1), a = Math.min(Math.max(0, rows - 2), Math.floor(f)); out[0] = row + a; out[1] = row + Math.min(rows - 1, a + 1); out[2] = f - a; }
  return out;
}

const HEAD = `
  attribute vec4 skinIndex, skinWeight, manAt, manPose, manLook; uniform highp sampler2D tPose; uniform vec2 uPose; varying vec3 vManTint;
  vec4 manTexel(float r,float c){ return texture2D(tPose,(vec2(c,r)+.5)/uPose); }
  mat4 manBone(float b){ float c=b*3.; vec4 x=manTexel(manPose.x,c),y=manTexel(manPose.x,c+1.),z=manTexel(manPose.x,c+2.);
    if(manPose.z>.001){ x=mix(x,manTexel(manPose.y,c),manPose.z); y=mix(y,manTexel(manPose.y,c+1.),manPose.z); z=mix(z,manTexel(manPose.y,c+2.),manPose.z); }
    return mat4(x.x,y.x,z.x,0.,x.y,y.y,z.y,0.,x.z,y.z,z.z,0.,x.w,y.w,z.w,1.); }
  mat4 manSkin(){ mat4 m=manBone(skinIndex.x)*skinWeight.x; if(skinWeight.y>.004) m+=manBone(skinIndex.y)*skinWeight.y; if(skinWeight.z>.004) m+=manBone(skinIndex.z)*skinWeight.z; if(skinWeight.w>.004) m+=manBone(skinIndex.w)*skinWeight.w;
    return m/max(.001,m[3][3]); }
  mat3 manTurn(){ float c=cos(manAt.w),s=sin(manAt.w); return mat3(c,0.,-s,0.,1.,0.,s,0.,c); }
`;

/**
 * @param {object} THREE  the game's own three.js
 * @param {object} o
 *   levels     the same person as loaded models (bones inside), near to far. One is enough
 *   clips      THREE.AnimationClip list; bone names must match every level
 *   once       names of motions that stop at the end instead of repeating (falling)
 *   max        most people drawn at once
 *   distances  metres where the next level takes over; one number fewer than levels
 *   fps        moments kept per second of motion; 15 is enough, the card fills in between
 *   show       (mesh name, level) -> false to leave a part out, for example the weapons this army does not carry
 *   tinted     (mesh name) -> false for parts that keep their own colour, for example skin and hair
 *   height     metres, to know who is out of the picture (lying down included)
 *   shadows    levels that cast a shadow: 1 = only the nearest
 * @returns {{object, add(man), remove(man), play(man, name, {speed, at, fade}), update(dt, camera), men, drawn, clips}}
 *   man = {x, y, z, turn, scale, tint: [r, g, b], clip, speed}: change x, y, z, turn, tint and speed directly whenever you like. `t` = seconds into the motion
 */
function createHorde(THREE, { levels, clips, once = [], max = 1000, distances = [16, 60], fps = 15, show = () => true, tinted = () => true, height = 1.9, shadows = 1, fade = .18 }) {
  const table = {}, object = new THREE.Group(), men = [], tmp = [0, 0, 0]; let rows = 0;
  for (const c of clips) { const loop = !once.includes(c.name), n = Math.max(2, Math.ceil(c.duration * fps) + (loop ? 0 : 1)); table[c.name] = { row: rows, rows: n, seconds: Math.max(1e-3, c.duration), loop }; rows += n; }
  if (!rows) throw new Error('horde: no motions');

  /** One picture per skeleton: bone matrix x inverse bind matrix x bind matrix, for every kept moment. */
  function bake(root) {
    const found = []; root.updateMatrixWorld(true); const home = root.matrixWorld.clone().invert(), done = new Map(), M = new THREE.Matrix4();
    root.traverse(q => { if (q.isSkinnedMesh) found.push(q); }); if (!found.length) throw new Error('horde: this model has no bones');
    for (const m of found) { const k = m.skeleton.uuid + m.bindMatrix.elements.join(); if (!done.has(k)) done.set(k, { m, data: new Float32Array(m.skeleton.bones.length * 12 * rows) }); m.userData.pose = k; }
    const mixer = new THREE.AnimationMixer(root), rest = []; root.traverse(q => rest.push([q, q.position.clone(), q.quaternion.clone(), q.scale.clone()]));
    for (const c of clips) {
      const t = table[c.name], a = mixer.clipAction(c); a.setLoop(THREE.LoopRepeat); a.play();
      for (let i = 0; i < t.rows; i++) {
        a.time = t.loop ? i / t.rows * c.duration : Math.min(c.duration - 1e-4, i / (t.rows - 1) * c.duration); mixer.update(0); root.updateMatrixWorld(true);
        for (const { m, data } of done.values()) { const S = m.skeleton, B = S.bones.length; for (let b = 0; b < B; b++) { M.multiplyMatrices(home, S.bones[b].matrixWorld).multiply(S.boneInverses[b]).multiply(m.bindMatrix); const e = M.elements, k = ((t.row + i) * B + b) * 12; for (let r = 0; r < 3; r++) for (let col = 0; col < 4; col++) data[k + r * 4 + col] = e[col * 4 + r]; } }
      }
      a.stop(); mixer.uncacheAction(c);
      for (const [q, p, r, s] of rest) { q.position.copy(p); q.quaternion.copy(r); q.scale.copy(s); }   // a bone this motion does not mention must not keep the last one's pose
    }
    root.updateMatrixWorld(true);
    for (const d of done.values()) { const w = d.m.skeleton.bones.length * 3, t = new THREE.DataTexture(d.data, w, rows, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; d.uniforms = { tPose: { value: t }, uPose: { value: new THREE.Vector2(w, rows) } }; }
    return found.map(m => ({ mesh: m, uniforms: done.get(m.userData.pose).uniforms }));
  }

  function dress(material, uniforms, tint = true) {
    const before = material.onBeforeCompile, was = material.customProgramCacheKey?.() ?? ''; material.skinning = false;
    if ('morphTargets' in material) material.morphTargets = material.morphNormals = false;   // face shapes would use up the card's 16 inputs, and nobody sees them from here
    material.onBeforeCompile = function (s, r) {
      before?.call(this, s, r); Object.assign(s.uniforms, uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n mat3 manN=manTurn()*mat3(manSkin()); objectNormal=manN*objectNormal;\n#ifdef USE_TANGENT\n objectTangent=manN*objectTangent;\n#endif`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed=manTurn()*((manSkin()*vec4(transformed,1.)).xyz*manLook.w)+manAt.xyz; vManTint=manLook.rgb;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vManTint;').replace('#include <color_fragment>', `#include <color_fragment>${tint ? '\n diffuseColor.rgb*=vManTint;' : ''}`);
    };
    material.customProgramCacheKey = () => 'partmoor-horde' + tint + was; return material;
  }

  const tiers = levels.map((root, l) => {
    const attrs = ['manAt', 'manPose', 'manLook'].map(() => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); return a; });
    const shapes = bake(root).filter(({ mesh }) => show(mesh.name, l) !== false).map(({ mesh, uniforms }) => {
      const g = new THREE.InstancedBufferGeometry(); for (const k in mesh.geometry.attributes) g.setAttribute(k, mesh.geometry.attributes[k]); g.setIndex(mesh.geometry.index); for (const x of mesh.geometry.groups) g.addGroup(x.start, x.count, x.materialIndex);
      ['manAt', 'manPose', 'manLook'].forEach((n, i) => g.setAttribute(n, attrs[i])); g.instanceCount = 0;
      const mats = [].concat(mesh.material).map(x => dress(x.clone(), uniforms, tinted(mesh.name) !== false)), out = new THREE.Mesh(g, Array.isArray(mesh.material) ? mats : mats[0]);
      out.name = mesh.name; out.frustumCulled = false; out.matrixAutoUpdate = false; out.castShadow = l < shadows; out.receiveShadow = l < shadows;
      if (out.castShadow) { const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: mats[0].side }); if (mats[0].alphaTest) { d.map = mats[0].map; d.alphaTest = mats[0].alphaTest; } out.customDepthMaterial = dress(d, uniforms); }
      object.add(out); return out;
    });
    return { attrs, shapes, n: 0 };
  });

  const frustum = new THREE.Frustum(), PV = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), height * .95); let drawn = 0;
  const clipOf = n => { const c = table[n]; if (!c) throw new Error('horde: no motion ' + n); return c; };
  return {
    object, men, clips: table,
    get drawn() { return drawn; },
    add({ clip = clips[0].name, ...man }) { const c = clipOf(clip), m = { x: 0, y: 0, z: 0, turn: 0, scale: 1, tint: [1, 1, 1], speed: 1, hidden: false, level: 0, ...man, clip, from: 0, left: 0, fade: 1, nth: men.length }; m.t = man.t ?? (c.loop ? Math.random() * c.seconds : 0); men.push(m); return m; },   // a crowd never walks in step
    remove(m) { const i = m.nth; if (men[i] !== m) return; const last = men.pop(); if (last !== m) { men[i] = last; last.nth = i; } m.nth = -1; },
    play(m, name, { speed = m.speed, at = 0, fade: f = fade } = {}) {
      m.speed = speed; if (m.clip === name && at === 0 && clipOf(name).loop) return;
      const c = clipOf(name); rowsAt(clipOf(m.clip), m.t, tmp); m.from = tmp[2] < .5 ? tmp[0] : tmp[1]; m.left = m.fade = Math.max(1e-3, f); m.clip = name; m.t = at;
      if (f <= 0) m.left = 0; m.done = !c.loop && at >= c.seconds;
    },
    /** Once per frame. Without a camera everybody is drawn at the first level. */
    update(dt, camera) {
      let ex = 0, ey = 0, ez = 0; if (camera) { camera.updateMatrixWorld(); PV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse.copy(camera.matrixWorld).invert()); frustum.setFromProjectionMatrix(PV); const e = camera.matrixWorld.elements; ex = e[12]; ey = e[13]; ez = e[14]; }
      for (const t of tiers) t.n = 0; drawn = 0;
      for (const m of men) {
        const c = table[m.clip]; m.t += dt * m.speed; if (m.left > 0) m.left -= dt; if (!c.loop && m.t >= c.seconds) { m.t = c.seconds; m.done = true; }
        if (m.hidden || drawn >= max) continue; let l = 0;
        if (camera) {
          ball.center.set(m.x, m.y + height * .5 * m.scale, m.z); ball.radius = height * .95 * m.scale; if (!frustum.intersectsSphere(ball)) continue;
          const d = Math.hypot(m.x - ex, m.y - ey, m.z - ez); while (l < tiers.length - 1 && d > distances[l] * (l < m.level ? .9 : 1.05)) l++; m.level = l;   // a little slack, or people on the border flicker
        }
        const tier = tiers[l], i = tier.n++ * 4, [A, P, L] = tier.attrs; rowsAt(c, m.t, tmp); drawn++;
        A.array[i] = m.x; A.array[i + 1] = m.y; A.array[i + 2] = m.z; A.array[i + 3] = m.turn;
        if (m.left > 0) { P.array[i] = tmp[2] < .5 ? tmp[0] : tmp[1]; P.array[i + 1] = m.from; P.array[i + 2] = m.left / m.fade; } else { P.array[i] = tmp[0]; P.array[i + 1] = tmp[1]; P.array[i + 2] = tmp[2]; }
        L.array[i] = m.tint[0]; L.array[i + 1] = m.tint[1]; L.array[i + 2] = m.tint[2]; L.array[i + 3] = m.scale;
      }
      for (const t of tiers) { for (const s of t.shapes) { s.geometry.instanceCount = t.n; s.visible = t.n > 0; } for (const a of t.attrs) { a.updateRange ? a.updateRange.count = t.n * 4 : (a.clearUpdateRanges(), a.addUpdateRange(0, t.n * 4)); if (t.n) a.needsUpdate = true; } }
    },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { rowsAt, createHorde });
P.parts.horde = '0.54.0';
})();
