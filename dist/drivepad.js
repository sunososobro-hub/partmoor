/* partmoor 0.61.0 drivepad | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* The controls of a car on a phone: a slider under one thumb that steers, two pedals under the other. What they make is
 * { steer -1..1 (right is positive), throttle -1 | 0 | 1, handbrake } for `drive`'s stepDrive; nothing here knows any game.
 * The car goes while the gas is held; one tap on the brake and it stops; pressed again after the stop it goes backwards.
 * The game places `wheel`, `gas` and `brake`, gives the words, the looks and the dead zone, hands in `press` of `buttons`,
 * and asks step() each frame. Looks: its own are the weakest there are, so any rule of the game's wins; colours from
 * --pad-glass, --pad-line, --pad-ink, --pad-lit. DOM only. Comes from the game 屍戰鬼島 (MIT). */

const DRIVEPAD_DEFAULTS = {
  labels: { wheel: '方向', gas: '油門', brake: '煞車' },
  deadZone: 0.08,      // nearer the middle of the slider than this share of its half is straight ahead
  standing: 0.4,       // slower than this is standing, metres per second
  slideSteer: 0.5,     // turned at least this far, braking slides the car round (handbrake); more than 1 never does
};

/** The steer of a thumb at `x` on a slider from `left`, `width` wide, whose knob is `knob` wide: -1..1. */
function sliderSteer(x, left, width, knob, deadZone = DRIVEPAD_DEFAULTS.deadZone) {
  const travel = (width - knob) / 2, dead = Math.max(0, Math.min(0.9, deadZone));
  if (!(travel > 0)) return 0;
  const away = Math.max(-1, Math.min(1, (x - left - width / 2) / travel));
  return Math.abs(away) <= dead ? 0 : Math.sign(away) * (Math.abs(away) - dead) / (1 - dead);
}

/**
 * Which pedal a thumb is on that came down on `from` and slid to `x`: over to the other one and back without being lifted.
 * Only sideways counts, a thumb moves in a bow; between the two it stays on the one it had. `gas` and `brake` are their
 * rectangles: the brake may be left or right of the gas. One above the other, a thumb stays on the one it came down on.
 */
function slidePedal(from, x, gas, brake) {
  if (brake.left >= gas.right) return x >= brake.left ? 'brake' : x <= gas.right ? 'gas' : from;
  if (brake.right > gas.left && gas.right > brake.left) return from;
  return x <= brake.right ? 'brake' : x >= gas.left ? 'gas' : from;
}

/** The pedals and the wheel as numbers, no page needed. `finger` is the pedal it came down on; speed in metres per second, negative backwards. */
function createPedals({ standing = DRIVEPAD_DEFAULTS.standing, slideSteer = DRIVEPAD_DEFAULTS.slideSteer } = {}) {
  const fingers = new Map();
  let brake = 'off', steer = 0;
  const isHeld = pedal => [...fingers.values()].includes(pedal);
  const put = (finger, pedal, speed) => {
    const was = isHeld('brake');
    if (pedal) fingers.set(finger, pedal); else fingers.delete(finger);
    const now = isHeld('brake');
    if (now && !was) brake = speed > standing ? 'stopping' : 'reverse';
    else if (!now && (brake === 'reverse' || isHeld('gas'))) brake = 'off';
  };
  return {
    isHeld,
    press(finger, speed) { put(finger, finger, speed); },
    /** The finger slid. One that was let go of meanwhile (`release`) has to come down again. */
    slide(finger, x, gas, brakeBox, speed) { const on = fingers.get(finger); if (on) put(finger, slidePedal(on, x, gas, brakeBox), speed); },
    lift(finger) { put(finger, null, 0); },
    turn(value) { steer = value; },
    release() { fingers.clear(); steer = 0; brake = 'off'; },
    step(speed) {
      if (brake === 'stopping' && speed <= standing) brake = 'off';
      const braking = isHeld('brake');
      // both held: the brake, and standing still after it
      return { throttle: brake !== 'off' ? -1 : isHeld('gas') && !braking ? 1 : 0, steer, handbrake: braking && brake === 'stopping' && Math.abs(steer) >= slideSteer };
    },
  };
}

// :where() weighs nothing, so a rule of the game's with one class is enough to change any of this
const CSS = `
:where(.pm-pad-wheel,.pm-pad-pedal){box-sizing:border-box;position:relative;margin:0;border:1.5px solid var(--pad-line,rgba(255,255,255,.45));
background-color:var(--pad-glass,rgba(12,12,14,.42));color:var(--pad-ink,rgba(255,255,255,.92));touch-action:none;-webkit-user-select:none;user-select:none;
-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;cursor:pointer}
:where(.pm-pad-wheel){display:flex;align-items:center;justify-content:space-between;width:200px;height:64px;padding:0 8px;border-radius:999px;container-type:size}
:where(.pm-pad-wheel svg){width:24px;height:24px;opacity:.75}
:where(.pm-pad-knob){position:absolute;top:4px;bottom:4px;aspect-ratio:1;left:calc(50% + var(--steer,0) * (50% - 50cqh));transform:translateX(-50%);
border-radius:50%;background:rgba(255,255,255,.78);pointer-events:none}
:where(.pm-pad-pedal){display:flex;align-items:flex-end;justify-content:center;width:84px;height:110px;padding:0 0 14px;border-radius:16px;font:700 16px/1.2 sans-serif;
background-image:repeating-linear-gradient(transparent 0 14px,rgba(255,255,255,.14) 14px 18px);background-clip:padding-box;transform-origin:50% 100%}
:where(.pm-pad-pedal.pm-pad-pressed){border-color:#fff;background-color:var(--pad-lit,rgba(226,60,46,.88));scale:1 .9}
.pm-pad-wheel[hidden],.pm-pad-pedal[hidden]{display:none!important}
`;

const arrow = path => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${path}"/></svg>`;

/**
 * @param {object} opts  DRIVEPAD_DEFAULTS plus:
 *   press     press of `buttons` (Partmoor.press), or anything that follows one finger on an element the same way (and returns {destroy}, so release() can forget a finger)
 *   speed     () => metres per second, negative backwards
 *   parent    where the three elements go; document.body
 *   classes   {wheel, knob, gas, brake, pedal, pressed}: the game's class names, added beside pm-pad-wheel, -knob, -gas, -brake, -pedal, -pressed
 *   css       false: none of the looks above (then the game's CSS needs touch-action:none, the knob's place from --steer, and [hidden])
 * @returns { wheel, gas, brake, knob, step(speed?), release(), hidden, held(pedal), destroy() }
 */
function createDrivePad(opts = {}) {
  const o = { ...DRIVEPAD_DEFAULTS, css: true, ...opts, labels: { ...DRIVEPAD_DEFAULTS.labels, ...opts.labels }, classes: { ...opts.classes } };
  if (typeof o.press !== 'function') throw new Error('createDrivePad: hand in press (Partmoor.press of `buttons`)');
  const doc = o.document || document, win = doc.defaultView, speed = o.speed || (() => 0), pedals = createPedals(o);
  const make = (tag, name, also) => { const e = doc.createElement(tag); e.className = ['pm-pad-' + name, also].filter(Boolean).join(' '); return e; };
  const wheel = make('div', 'wheel', o.classes.wheel), knob = make('div', 'knob', o.classes.knob);
  wheel.innerHTML = arrow('M15 5l-8 7 8 7z') + arrow('M9 5l8 7-8 7z');
  wheel.setAttribute('role', 'slider'); wheel.setAttribute('aria-label', o.labels.wheel); wheel.setAttribute('aria-valuemin', '-100'); wheel.setAttribute('aria-valuemax', '100');
  wheel.append(knob); wheel.dataset.phone = 'wheel';
  const [gas, brake] = ['gas', 'brake'].map(name => {
    const e = make('button', name, [o.classes.pedal, o.classes[name]].filter(Boolean).join(' '));
    e.classList.add('pm-pad-pedal'); e.type = 'button'; e.dataset.phone = name; e.textContent = o.labels[name]; return e;
  });
  const style = o.css ? doc.createElement('style') : null;
  if (style) { style.textContent = CSS; doc.head.append(style); }

  const show = value => { wheel.style.setProperty('--steer', String(value)); wheel.setAttribute('aria-valuenow', String(Math.round(value * 100))); };
  const paint = () => { for (const [name, e] of [['gas', gas], ['brake', brake]]) for (const c of ['pm-pad-pressed', ...String(o.classes.pressed || '').split(/\s+/).filter(Boolean)]) e.classList.toggle(c, pedals.isHeld(name)); };
  const turn = x => {
    const box = wheel.getBoundingClientRect(), value = sliderSteer(x, box.left, box.width, knob.getBoundingClientRect().width, o.deadZone);
    pedals.turn(value); show(value);
  };
  let hands = [];
  const hold = () => {
    hands = [o.press(wheel, { down: ({ x }) => turn(x), move: (dx, dy, { x }) => turn(x), up: () => { pedals.turn(0); show(0); } }),
      ...[['gas', gas], ['brake', brake]].map(([name, e]) => o.press(e, {
        down: () => { pedals.press(name, speed()); paint(); },
        move: (dx, dy, { x }) => { pedals.slide(name, x, gas.getBoundingClientRect(), brake.getBoundingClientRect(), speed()); paint(); },
        up: () => { pedals.lift(name); paint(); },
      }))];
  };
  const drop = () => { for (const h of hands) h?.destroy?.(); hands = []; };
  /** Lets go of everything. A finger still down is no longer heard: it has to come down again. */
  const release = () => {
    if (!hands.length) return;
    const anew = hands.every(h => typeof h?.destroy === 'function');   // a press with no way to take it back is not bound twice
    if (anew) drop();
    pedals.release(); show(0); paint();
    if (anew) hold();
  };
  // nobody hears a finger lifted from a page that is not in front
  const away = () => { if (doc.visibilityState === 'hidden') release(); };
  doc.addEventListener('visibilitychange', away); win?.addEventListener('blur', release);
  let hidden = false;
  show(0); hold(); (o.parent || doc.body).append(wheel, gas, brake);

  return {
    wheel, gas, brake, knob,
    step(now = speed()) { paint(); return pedals.step(now); },
    release,
    held: pedal => pedals.isHeld(pedal),
    get hidden() { return hidden; },
    set hidden(v) { if (!!v === hidden) return; hidden = !!v; release(); for (const e of [wheel, gas, brake]) e.hidden = hidden; },
    destroy() {
      drop(); pedals.release(); doc.removeEventListener('visibilitychange', away); win?.removeEventListener('blur', release);
      for (const e of [wheel, gas, brake, style]) e?.remove();
    },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { DRIVEPAD_DEFAULTS, sliderSteer, slidePedal, createPedals, createDrivePad });
P.parts.drivepad = '0.61.0';
})();
