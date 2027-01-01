/* partmoor 0.56.0 lens | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* The picture as a small camera on the chest sees it: fisheye, colour fringes, dark corners, sharpening, grain, motion blur, laid over a picture that is
 * already drawn; how such a camera shakes while its wearer walks, turns, stops and shoots; and how it needs a moment to get used to the light.
 * The lens is in TSL, for WebGPURenderer (three.js r180 or newer). Shake and light are plain numbers and need no three.js.
 * How to draw only: who sees it, signs on top of the picture and what happens when the shader fails are the game's business.
 * Nothing is imported here: THREE and TSL are handed in. */

/** What is used when nothing is said. A game that keeps its own numbers can start from these */
const LENS = { bend: .32, fringe: .014, shade: .93, shadeFrom: .5, grain: .09, sharpen: .3, blurSteps: 8 };
const SHAKE = { stride: 1.5, walk: 2.5, mostWalk: 1.5, swayX: .006, swayY: .004, swayRoll: .009, lean: .008, mostLean: .03, stop: .05, kick: .35, stiffness: 220, damping: 16, mostSpring: .03, shutter: .014, mostSmear: .06, maxStep: 5 };
const EXPOSURE = { adapt: .3, out: 1.3, in: .55, night: .25 };

/**
 * A material for a quad over the whole picture, drawn last: `new THREE.QuadMesh(lens.material).render(renderer)` with renderer.autoClear off.
 * It reads what is already drawn (viewportSharedTexture), so no extra pass has to be set up.
 * @param {object} THREE   three/webgpu
 * @param {object} TSL     three/tsl
 * @param {object} look    every number but blurSteps may also be a TSL node (a uniform), so it can be changed while the game runs without new shaders
 *   bend       how strongly the fisheye bends (.32); 0 = not at all
 *   fringe     how far red and blue part at the rim, of the picture (.014)
 *   shade      how dark the corners get (.93); 0 = not, 1 = black
 *   shadeFrom  where that begins: 0 = the middle, 1 = the corners (.5). Less than 1
 *   grain      noise in the dark (.09)
 *   sharpen    how much the camera's own sharpening adds (.3)
 *   blurSteps  looks along the way of a turn, for the motion blur (8). A plain whole number, built into the shader; 0 = no motion blur at all, which is cheaper
 * @returns {object}
 *   material
 *   uniforms   { offset, roll, smear, gain, seed, lens }, set through .value:
 *     offset   Vector2, how far the camera is off, of half the picture's diagonal;  roll   radians
 *     smear    Vector2, how far the picture moves while the shutter is open, of the picture: right and down
 *     gain     brightness, see stepExposure (1);  seed   any number, another one every frame for grain that moves
 *     lens     how much of bend, fringe and shade is on, 0..1 (1). Grain, sharpening, blur and shake stay
 *   follow(shake, camera)   takes offset, roll and smear from createShake() for this PerspectiveCamera and moves the grain on; once per frame
 */
function createLens(THREE, TSL, look = {}) {
  const { Fn, float, interleavedGradientNoise, mix, screenCoordinate, screenSize, screenUV, smoothstep, uniform, vec2, vec3, vec4, viewportSharedTexture } = TSL;
  const { bend, fringe, shade, shadeFrom, grain, sharpen, blurSteps } = { ...LENS, ...look };
  const uniforms = { offset: uniform(new THREE.Vector2()), roll: uniform(0), smear: uniform(new THREE.Vector2()), gain: uniform(1), seed: uniform(0), lens: uniform(1) }, { offset, roll, smear, gain, seed, lens } = uniforms;
  const material = new THREE.NodeMaterial(); material.depthTest = material.depthWrite = false;
  material.fragmentNode = Fn(() => {
    // from the middle of the picture, 1 long in the corners whatever the shape of the window
    const half = screenSize.mul(.5), diagonal = half.length(), place = screenUV.sub(.5).mul(screenSize).div(diagonal).toVar(), far = place.dot(place).toVar();
    // the middle grows and the rim is squeezed: straight lines bow outwards, the corners look past the picture.
    // The middle of the two nearer edges stays put, so hands at the bottom are not cut off
    const near = half.x.min(half.y).div(diagonal), bent = place.mul(far.mul(bend).mul(lens).add(1).div(near.mul(near).mul(bend).mul(lens).add(1))).toVar(), toPicture = diagonal.div(screenSize);
    const turned = vec2(bent.x.mul(roll.cos()).sub(bent.y.mul(roll.sin())), bent.x.mul(roll.sin()).add(bent.y.mul(roll.cos()))).add(offset);
    const at = turned.mul(toPicture).add(.5).toVar(), apart = bent.mul(far.mul(fringe).mul(lens)).mul(toPicture).toVar(), town = viewportSharedTexture(at);
    const sharp = vec3(viewportSharedTexture(at.add(apart)).r, town.g, viewportSharedTexture(at.sub(apart)).b).toVar(), pixel = vec2(1, 1).div(screenSize);
    const around = viewportSharedTexture(at.add(pixel)).rgb.add(viewportSharedTexture(at.sub(pixel)).rgb).mul(.5);
    sharp.addAssign(sharp.sub(around).mul(sharpen));
    let seen = sharp;
    if (blurSteps > 0) {
      // what the shutter sees during a turn, as many looks along the way; the noise hides that they are few
      const jitter = interleavedGradientNoise(screenCoordinate.xy.add(seed)).toVar(), trail = vec3(0).toVar();
      for (let i = 0; i < blurSteps; i++) trail.addAssign(viewportSharedTexture(at.add(smear.mul(jitter.add(i).div(blurSteps).sub(.5))).clamp(.001, .999)).rgb);
      // less than a pixel or two is no blur: the sharp picture stays
      seen = mix(sharp, trail.div(blurSteps), smoothstep(float(.7), float(3), smear.mul(screenSize).length()));
    }
    const rgb = seen.max(0).mul(gain).toVar(), dark = rgb.dot(vec3(.3, .6, .1)).min(1).oneMinus();
    const noise = screenCoordinate.xy.add(seed).dot(vec2(12.9898, 78.233)).sin().mul(43758.5453).fract().sub(.5);
    rgb.addAssign(noise.mul(dark.mul(dark).mul(dark).mul(grain)));
    // nothing is out there: black instead of the edge drawn out
    const outside = at.sub(.5).abs().sub(.5).max(vec2(0, 0)), inside = smoothstep(float(0), float(.02), outside.x.max(outside.y)).oneMinus();
    const light = smoothstep(float(shadeFrom), float(1), place.length()).mul(shade).mul(lens).oneMinus();
    return vec4(rgb.max(0).mul(light).mul(inside), 1);
  })();
  return { material, uniforms, follow(shake, camera) {
    const high = 2 * Math.tan(camera.fov * Math.PI / 360);
    offset.value.set(shake.x, shake.y); roll.value = shake.roll; smear.value.set(shake.smear / (high * camera.aspect), -shake.smearUp / high); seed.value = (seed.value + 17) % 997;
  } };
}

const clamp = (value, most) => Math.max(-most, Math.min(most, value));

/**
 * How a camera strapped to the chest moves: sways with the steps, leans into turns, jolts at a shot and at a sudden stop. Only the picture moves; where one aims does not.
 * @param {object} numbers   changes to SHAKE; set() changes more of them later
 *   stride       metres per step (1.5), more than 0;  walk   m/s at which the sway is full (2.5), more than 0;  mostWalk   how much more it gets when running (1.5)
 *   swayX, swayY, swayRoll   sideways, up and down (of half the picture's diagonal) and tilting (radians) with the steps (.006, .004, .009)
 *   lean, mostLean           radians per rad/s of turning, and at most (.008, .03)
 *   stop, kick               how hard losing speed and a shot throw the camera (.05, .35); stiffness, damping, mostSpring   how it swings back (220, 16, .03)
 *   shutter, mostSmear       seconds the shutter stays open, and radians one frame may smear at most (.014, .06)
 *   maxStep                  metres; a longer move in one frame is a jump to another place and does not count (5)
 * @returns {{x, y, roll, smear, smearUp, update, reset, set}}   smear, smearUp: radians the view turns while the shutter is open, to the right and up
 *   update(seconds, { x, z, yaw, pitch, shot })   once per frame: where one stands in metres, where one looks in radians (yaw grows to the right), shot = true while a shot is seen
 *   reset()                                       after a cut, or when the view was off
 */
function createShake(numbers = {}) {
  const N = { ...SHAKE, ...numbers }; let last, phase, speed, lean, spring, velocity, wasShot;
  const me = {
    x: 0, y: 0, roll: 0, smear: 0, smearUp: 0,
    set(more) { Object.assign(N, more); },
    reset() { me.x = me.y = me.roll = me.smear = me.smearUp = phase = speed = lean = spring = velocity = 0; last = null; wasShot = false; },
    update(seconds, { x, z, yaw, pitch = 0, shot = false }) {
      const was = last, dt = Math.min(seconds, .05), fired = shot && !wasShot; last = { x, z, yaw, pitch }; wasShot = shot;
      if (!was || !(dt > 0)) return;
      const step = Math.hypot(x - was.x, z - was.z), moved = step < N.maxStep ? step : 0, turned = Math.atan2(Math.sin(yaw - was.yaw), Math.cos(yaw - was.yaw));
      const ease = 1 - Math.exp(-10 * dt), now = speed + (moved / seconds - speed) * ease;
      // losing speed fast throws the camera forward
      velocity += Math.max(0, speed - now) * N.stop; speed = now; if (fired) velocity -= N.kick;
      velocity += (-N.stiffness * spring - N.damping * velocity) * dt; spring += velocity * dt;
      phase = (phase + moved / N.stride * Math.PI) % (Math.PI * 2); lean += (clamp(turned / dt * N.lean, N.mostLean) - lean) * ease;
      const amount = Math.min(speed / N.walk, N.mostWalk);
      me.x = Math.sin(phase) * N.swayX * amount; me.y = Math.sin(phase * 2) * N.swayY * amount + clamp(spring, N.mostSpring); me.roll = Math.sin(phase) * N.swayRoll * amount + lean;
      // the mouse comes in jumps: a little of the last frame evens them out
      const open = Math.min(N.shutter, seconds) / seconds, even = 1 - Math.exp(-40 * dt);
      me.smear += (clamp(turned * open, N.mostSmear) - me.smear) * even; me.smearUp += (clamp((pitch - was.pitch) * open, N.mostSmear) - me.smearUp) * even;
    },
  };
  me.reset(); return me;
}

/**
 * How bright the camera takes the picture, for uniforms.gain. Coming out of a house it is too bright for a moment, going in too dark. Once per frame.
 * @param {number} gain                what this gave last frame; start with 1
 * @param {boolean|null} wasIndoors    last frame; null when there was none
 * @param {boolean} isIndoors
 * @param {number} daylight            height of the sun, sine: below 0 there is little difference
 * @param {number} seconds             since last frame
 * @param {object} numbers             changes to EXPOSURE: adapt   seconds to get most of the way there (.3), more than 0; out, in   how much too bright and too dark at first (1.3, .55); night   how much of that is left at night (.25)
 */
function stepExposure(gain, wasIndoors, isIndoors, daylight, seconds, numbers = {}) {
  const { adapt, out, in: into, night } = { ...EXPOSURE, ...numbers };
  if (wasIndoors != null && wasIndoors !== isIndoors) { const much = night + (1 - night) * Math.max(0, Math.min(1, daylight * 3)); return isIndoors ? 1 - into * much : 1 + out * much; }
  return 1 + (gain - 1) * Math.exp(-seconds / adapt);
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { LENS, SHAKE, EXPOSURE, createLens, createShake, stepExposure });
P.parts.lens = '0.56.0';
})();
