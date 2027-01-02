/* Getting into a vehicle, driving it and getting out again, on a keyboard or a thumb stick. Numbers only: no drawing, no engine.
 * The game says how big and how fast each vehicle is and where one sits in it, and what is solid.
 *
 * Ground plane x, z with y up, right-handed. `heading` 0 faces +z and turns towards +x (turning right makes it smaller).
 * Sizes, speeds and places are meters; `scale` is how many units of the game's world make a meter.
 *
 * spec (all from the game): length, width, maxSpeed, reverseSpeed, acceleration, braking, drag (m/s and m/s² ),
 *   turnRadius (the tightest circle), grip (m/s² the tyres hold to the side: fast means wide turns),
 *   lean (radians two wheels lean at most, 0 for the rest), eye {left, up, forward}, chase {back, up},
 *   steerRate (how fast the wheel follows, default 6), leanRate (default 5)
 * state = createDriveState({x, z, heading});  every frame: stepDrive(state, getDriveInput(keys, stickX, stickY), spec, seconds, scale, depth)
 *   depth(x, z, radius) -> how deep that circle is in something solid, world units, 0 when free
 *
 * spec.feel: weight, sliding, bumps. Without it everything is as described above; with it each number left out switches its own thing off.
 *   response        m/s³: how fast a pedal takes hold. Letting go is immediate
 *   slip            the nose turns this much harder than the tyres hold (0.3 = 30 %), so fast corners drift. 0: only bumps and the handbrake slide
 *   handbrakeGrip   share of `grip` left with the handbrake on, handbrakeBrake: share of `braking` it has. Both 1 when left out
 *   align           how strongly a sliding vehicle turns back to where it is going, 1/s (2)
 *   slope           share of gravity that pulls it along a slope; needs `ground`
 *   dive            radians the nose goes down at full braking, half of it up at full throttle
 *   roll            radians the body leans out of a bend at the limit of its grip (cars)
 *   bank            radians it leans into the bend at that limit (two wheels), in place of `lean`; comes out in state.lean
 *   tilt            radians: it turns by leaning, like a motorcycle, and this far at most (in place of `bank`, also in state.lean). First it
 *                   goes over, then it turns; upright it does not. Walking pace is steered with the bars (`turnRadius`). What it can hold,
 *                   g·tan(tilt) or `grip`, makes fast bends wide: too fast it runs out of the road
 *   tiltRate        how fast it is thrown over, rad/s (2.4);  tiltHeavy   the speed at which that is half of it, m/s (25)
 *   tiltEase        how soon a lean begins and ends, 1/s (14)
 *   rise            share of the lean the pulling engine takes out: opening up stands it up (0)
 *   circle          share of the side grip that braking as hard as it can takes, and the engine by as much as it pulls (0)
 *   steerBack       how fast the steering goes back to the middle when let go, 1/s (`steerRate`)
 *   lift            radians the nose comes up when the engine pulls as hard as it can (half of `dive`)
 *   stiffness, damping   of the springs under dive, roll and bank: radians/s (9), share of critical (0.5)
 *   bounce          share of the speed into a wall that comes back, 0..1. Left out: it stops dead. Slower than 1 m/s nothing comes back
 *   scrape          share of the speed along the wall lost in a hard hit (0.2)
 *   twist           how freely a hit off the middle turns the vehicle, 0..1 (0.4); settle: how fast that dies out, 1/s (3)
 *   jolt            how hard a hit shakes the body on its springs, rad/s per m/s
 * stepDrive(..., depth, { ground }):  ground(x, z) -> height, world units
 * With feel the state also has:
 *   slide   m/s to the left, next to `speed` ahead;  spin   rad/s from a hit
 *   pitch   radians, nose down is positive;  roll   radians, to the right is positive, like `lean`;  grade   radians, uphill is positive
 *   hit     null, or the hardest hit of this frame: { speed (m/s into it, what stepDrive returns), x, z (unit vector, the way the vehicle is pushed),
 *           left, forward (where on the vehicle, meters from its middle) }
 *
 * The camera's weight: camera = createDriveCamera(state);  every frame, after stepDrive: stepDriveCamera(camera, state, spec, seconds)
 * spec.camera, each left out = off: wide (degrees more at top speed), lag (seconds it trails the turn), maxLag (radians, 0.6),
 *   shake (meters at the hardest), shakeSpeed (the hit that gives that, m/s, 10), shakeSeconds (0.5),
 *   look (radians the driver's eyes turn into the bend at full lock), buzz (meters the engine shakes the seat)
 *   rush (meters the wind trembles the picture at top speed, for either view: it is in camera.x and y)
 *   camera.heading   for getForwardYaw;  camera.wide   degrees to add to the angle of view;  camera.x, y   meters to the side and up;  camera.roll   radians
 *   camera.look   radians to add to the heading for the driver's own eyes;  camera.buzz   meters up for them
 *
 * A two-wheeler that lost its rider: fallen = {share: 0, vx, vz} (m/s, as it was going), then every frame stepFallen(state, fallen, seconds, scale, canLie) */

/** Longer steps than this could jump through a wall, meters */
const Step = 0.25;
const Touch = 0.001;

export function createDriveState({ x, z, heading }) {
    return { x, z, heading, speed: 0, steer: 0, lean: 0, run: 0 };
}
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const towards = (value, target, step) => (value < target ? Math.min(target, value + step) : Math.max(target, value - step));

/** A point of the vehicle in the world: `left` and `forward` meters from its middle */
export function getVehiclePoint({ x, z, heading }, left, forward, scale) {
    const sin = Math.sin(heading);
    const cos = Math.cos(heading);
    return [x + (sin * forward + cos * left) * scale, z + (cos * forward - sin * left) * scale];
}

/** Circles that cover the footprint, along the middle */
export function getFootprint(pose, { length, width }, scale) {
    const radius = width / 2;
    const reach = Math.max(0, length / 2 - radius);
    // neighbours overlap, or a pole could slip in between
    const count = Math.max(1, Math.ceil(2 * reach / radius) + 1);
    return Array.from({ length: count }, (_, i) => {
        const forward = count === 1 ? 0 : -reach + 2 * reach * i / (count - 1);
        const [x, z] = getVehiclePoint(pose, 0, forward, scale);
        return { x, z, radius: radius * scale };
    });
}

function getDepth(pose, spec, scale, depth) {
    return getFootprint(pose, spec, scale).reduce((sum, { x, z, radius }) => sum + depth(x, z, radius), 0);
}

function getSpeed(speed, { throttle, handbrake }, spec, seconds) {
    if (handbrake) {
        return towards(speed, 0, spec.braking * seconds);
    }
    if (throttle > 0) {
        return speed < 0 ?
            towards(speed, 0, spec.braking * seconds) :
            towards(speed, spec.maxSpeed * throttle, spec.acceleration * seconds);
    }
    if (throttle < 0) {
        return speed > 0 ?
            towards(speed, 0, spec.braking * -throttle * seconds) :
            towards(speed, spec.reverseSpeed * throttle, spec.acceleration * seconds);
    }
    return towards(speed, 0, spec.drag * seconds);
}

/** One frame of driving. What is in the way stops the vehicle. @returns the speed it hit something with, meters per second, or 0 */
export function stepDrive(state, input, spec, seconds, scale, depth, { ground } = {}) {
    if (spec.feel) {
        return stepFeel(state, input, spec, seconds, scale, depth, ground);
    }
    state.speed = getSpeed(state.speed, input, spec, seconds);
    state.steer = towards(state.steer, clamp(input.steer, -1, 1), (spec.steerRate ?? 6) * seconds);
    const radius = Math.max(spec.turnRadius, state.speed * state.speed / spec.grip);
    // radians of heading per meter run
    const curve = -state.steer / radius;
    const lean = spec.lean * state.steer * clamp(Math.abs(state.speed) / (spec.maxSpeed / 2), 0, 1);
    state.lean = towards(state.lean, lean, (spec.leanRate ?? 5) * spec.lean * seconds);
    const distance = state.speed * seconds;
    const steps = Math.ceil(Math.abs(distance) / Step);
    let now = steps > 0 ? getDepth(state, spec, scale, depth) : 0;
    for (let i = 0; i < steps; i++) {
        const step = distance / steps;
        const heading = state.heading + curve * step;
        const middle = state.heading + curve * step / 2;
        const next = { x: state.x + Math.sin(middle) * step * scale, z: state.z + Math.cos(middle) * step * scale, heading };
        // Straight on when only the turn is in the way, such as a tail that would swing into a wall
        const straight = {
            x: state.x + Math.sin(state.heading) * step * scale,
            z: state.z + Math.cos(state.heading) * step * scale,
            heading: state.heading
        };
        let moved = false;
        for (const pose of [next, straight]) {
            const then = getDepth(pose, spec, scale, depth);
            // Not deeper than before: whoever starts against a wall can still drive away from it
            if (then <= now + Touch * scale) {
                Object.assign(state, pose);
                state.run += step;
                now = then;
                moved = true;
                break;
            }
        }
        if (!moved) {
            const hit = Math.abs(state.speed);
            state.speed = 0;
            return hit;
        }
    }
    return 0;
}

const Gravity = 9.81;
/** Below this speed into a wall it stays against it, m/s: or it would tremble there */
const Resting = 1;
/** Harder hits do not throw the body any further, m/s */
const HardestJolt = 14;

/** Speed after the pedals and the slope, along the vehicle */
function getHeavySpeed(state, input, spec, seconds) {
    const { response, slope = 0, handbrakeBrake = 1 } = spec.feel;
    const pull = slope * Gravity * Math.sin(state.grade);
    // The engine works against the slope; brakes and drag only hold, so there the slope pulls first and they stop what is left.
    // Left alone on a slope it stays, like a car in gear
    const isDriven = !input.handbrake && input.throttle * state.speed >= 0 && input.throttle !== 0;
    const isParked = !input.handbrake && input.throttle === 0 && Math.abs(state.speed) < 0.3;
    const rolled = isParked ? 0 : pull * seconds;
    const speed = isDriven ? state.speed : state.speed - rolled;
    const after = isDriven ? rolled : 0;
    // An engine that also has to climb does not reach the same speed
    const climb = clamp(1 - pull / spec.acceleration, 0.15, 1.4);
    const drop = clamp(1 + pull / spec.acceleration, 0.15, 1.4);
    const own = slope === 0 && handbrakeBrake === 1 ? spec : {
        ...spec,
        maxSpeed: spec.maxSpeed * climb,
        reverseSpeed: spec.reverseSpeed * drop,
        braking: spec.braking * (input.handbrake ? handbrakeBrake : 1)
    };
    const asked = getSpeed(speed, input, own, seconds);
    if (!isDriven && state.speed === 0 && asked === 0) {
        // standing, and what holds it is stronger than the slope
        return [0, 0];
    }
    if (response === undefined) {
        return [asked - after, (asked - speed) / seconds];
    }
    const force = (asked - speed) / seconds;
    const from = force * state.push > 0 ? state.push : 0;
    state.push = Math.abs(force) < Math.abs(from) ? force : towards(from, force, response * seconds);
    return [speed + state.push * seconds - after, state.push];
}

/** Below the first it is steered with the bars, above the second by leaning, m/s */
const Walking = 2;
const Riding = 5;

/** A motorcycle: the lean follows the bars, not at once, and the slower the faster it goes. @returns radians of heading per meter */
function stepTilt(state, spec, seconds, push, grip) {
    const { tilt, tiltRate = 2.4, tiltHeavy = 25, tiltEase = 14, rise = 0 } = spec.feel;
    const speed = Math.abs(state.speed);
    const pull = rise * clamp(push / spec.acceleration, 0, 1);
    // to the side, m/s²: as tight as the bars go while slow, as far over as it goes when fast
    const asked = state.steer * Math.min(speed * speed / spec.turnRadius, Gravity * Math.tan(tilt));
    const target = state.speed > 0 ? Math.atan(asked / Gravity) * (1 - pull) : 0;
    const isRising = Math.abs(target) < Math.abs(state.lean);
    const most = tiltRate / (1 + speed / tiltHeavy) * (isRising ? 1 + pull : 1);
    const count = Math.ceil(seconds * 120);
    const step = seconds / count;
    for (let i = 0; i < count; i++) {
        const rate = clamp((target - state.lean) * tiltEase / 3, -most, most);
        state.leanRate += (rate - state.leanRate) * (1 - Math.exp(-tiltEase * step));
        state.lean += state.leanRate * step;
    }
    const share = state.speed > 0 ? clamp((speed - Walking) / (Riding - Walking), 0, 1) : 0;
    const leaning = Gravity * Math.tan(clamp(state.lean, -1.3, 1.3)) / Math.max(speed * speed, Walking * Walking);
    const curve = state.steer / spec.turnRadius * (1 - share) + leaning * share;
    const tightest = Math.min(1 / spec.turnRadius, grip / Math.max(speed * speed, 1e-6));
    return -clamp(curve, -tightest, tightest);
}

/** A damped spring in steps short enough to stay calm on a slow phone */
function swing(state, name, rate, target, { stiffness = 9, damping = 0.5 }, seconds) {
    const count = Math.ceil(seconds * 120);
    const step = seconds / count;
    for (let i = 0; i < count; i++) {
        state[rate] += ((target - state[name]) * stiffness * stiffness - 2 * damping * stiffness * state[rate]) * step;
        state[name] += state[rate] * step;
    }
}

/** The way out of what `pose` is in, and the circle that is deepest in it */
function getContact(pose, spec, scale, depth, moveX, moveZ) {
    const e = 0.05 * scale;
    let x = 0;
    let z = 0;
    let deepest = null;
    let most = 0;
    for (const circle of getFootprint(pose, spec, scale)) {
        const here = depth(circle.x, circle.z, circle.radius);
        if (here > 0) {
            x += depth(circle.x - e, circle.z, circle.radius) - depth(circle.x + e, circle.z, circle.radius);
            z += depth(circle.x, circle.z - e, circle.radius) - depth(circle.x, circle.z + e, circle.radius);
        }
        if (here > most) {
            most = here;
            deepest = circle;
        }
    }
    let length = Math.hypot(x, z);
    if (length < 1e-6 * scale) {
        // `depth` does not say which way: back where it came from
        [x, z, length] = [-moveX, -moveZ, Math.hypot(moveX, moveZ)];
    }
    x /= length;
    z /= length;
    const at = deepest ?? { x: pose.x, z: pose.z, radius: 0 };
    return { x, z, armX: (at.x - pose.x - x * at.radius) / scale, armZ: (at.z - pose.z - z * at.radius) / scale };
}

function stepFeel(state, input, spec, seconds, scale, depth, ground) {
    const { feel } = spec;
    const { slip = 0, handbrakeGrip = 1, align = 2, slope = 0, dive, roll, bank, bounce, scrape = 0.2, twist = 0.4, settle = 3, jolt = 0, tilt, circle = 0, steerBack } = feel;
    for (const name of ['slide', 'spin', 'push', 'pitch', 'pitchRate', 'roll', 'rollRate', 'leanRate', 'grade']) {
        state[name] ??= 0;
    }
    state.hit = null;
    if (!(seconds > 0)) {
        return 0;
    }
    if (ground) {
        const [ax, az] = getVehiclePoint(state, 0, spec.length / 2, scale);
        const [bx, bz] = getVehiclePoint(state, 0, -spec.length / 2, scale);
        state.grade = Math.atan2(ground(ax, az) - ground(bx, bz), spec.length * scale);
    } else {
        state.grade = 0;
    }
    // It can only move sideways when something can make it
    const isLoose = slip > 0 || bounce !== undefined || handbrakeGrip < 1;
    const [speed, push] = getHeavySpeed(state, input, spec, seconds);
    state.speed = speed;
    const asked = clamp(input.steer, -1, 1);
    const isLetGo = steerBack !== undefined && Math.abs(asked) < Math.abs(state.steer) && asked * state.steer >= 0;
    state.steer = towards(state.steer, asked, (isLetGo ? steerBack : spec.steerRate ?? 6) * seconds);

    // what the tyres still hold to the side while they also brake or pull
    const used = Math.min(0.95, circle * clamp(Math.abs(push) / spec.braking, 0, 1));
    const sideGrip = spec.grip * (input.handbrake ? handbrakeGrip : 1) * Math.sqrt(1 - used * used);
    const curve = tilt === undefined ?
        -state.steer / Math.max(spec.turnRadius, speed * speed / (spec.grip * (1 + slip))) :
        stepTilt(state, spec, seconds, push, sideGrip * (1 + slip));
    const total = speed * speed + state.slide * state.slide;
    // sine times cosine of the angle it slides at: nothing when it goes straight, forwards or backwards
    const back = total > 0.01 ? align * (input.handbrake ? handbrakeGrip : 1) * speed * state.slide / total : 0;
    const turning = speed * curve + (isLoose ? back : 0) + state.spin;
    let sin = Math.sin(state.heading);
    let cos = Math.cos(state.heading);
    let vx = sin * speed + cos * state.slide;
    let vz = cos * speed - sin * state.slide;

    const steps = Math.ceil(Math.max(Math.hypot(speed, state.slide) * seconds / Step, Math.abs(state.spin) * seconds * spec.length / 2 / Step));
    const time = seconds / steps;
    let now = steps > 0 ? getDepth(state, spec, scale, depth) : 0;
    // Rubbing along something for a minute may not work its way into it, a little every step
    const room = () => (isLoose && now > 0.02 * scale ? 1e-6 : Touch) * scale;
    let kickPitch = 0;
    let kickRoll = 0;
    let hits = 0;
    for (let i = 0; i < steps; i++) {
        const turned = turning * time;
        const middle = state.heading + turned / 2;
        const at = (part, turn, x, z) => ({ x: state.x + x * time * part * scale, z: state.z + z * time * part * scale, heading: state.heading + turn * part });
        const next = isLoose ? at(1, turned, vx, vz) : at(1, turned, Math.sin(middle) * speed, Math.cos(middle) * speed);
        const straight = isLoose ? at(1, 0, vx, vz) : at(1, 0, Math.sin(state.heading) * speed, Math.cos(state.heading) * speed);
        const run = (isLoose ? Math.sign(speed) * Math.hypot(vx, vz) : speed) * time;
        let moved = false;
        for (const pose of [next, straight]) {
            const then = getDepth(pose, spec, scale, depth);
            if (then <= now + room()) {
                Object.assign(state, pose);
                state.run += run;
                now = then;
                moved = true;
                break;
            }
        }
        if (moved) {
            continue;
        }
        const moveX = (straight.x - state.x) / scale / time;
        const moveZ = (straight.z - state.z) / scale / time;
        const contact = getContact(straight, spec, scale, depth, moveX, moveZ);
        let into = -(moveX * contact.x + moveZ * contact.z);
        if (!(into > 0)) {
            // it was already leaving that wall: something behind it is in the way
            const fast = Math.hypot(moveX, moveZ) || 1;
            Object.assign(contact, { x: -moveX / fast, z: -moveZ / fast });
            into = Math.hypot(moveX, moveZ);
        }
        sin = Math.sin(state.heading);
        cos = Math.cos(state.heading);
        if (into > (state.hit?.speed ?? 0)) {
            state.hit = {
                speed: into, x: contact.x, z: contact.z,
                left: contact.armX * cos - contact.armZ * sin, forward: contact.armX * sin + contact.armZ * cos
            };
        }
        kickPitch -= (contact.x * sin + contact.z * cos) * into;
        kickRoll += (contact.x * cos - contact.z * sin) * into;
        if (bounce === undefined) {
            vx = vz = state.spin = 0;
            break;
        }
        // Up to the wall first, so that it does not turn back in front of it
        let part = 0;
        for (let half = 0.5; half > 0.05; half /= 2) {
            const pose = at(part + half, 0, moveX, moveZ);
            if (getDepth(pose, spec, scale, depth) <= now + room()) {
                part += half;
            }
        }
        Object.assign(state, at(part, 0, moveX, moveZ));
        // A hit off the middle goes partly into turning it
        const arm = contact.armZ * contact.x - contact.armX * contact.z;
        const inertia = (spec.length * spec.length + spec.width * spec.width) / 12;
        const strike = into * (1 + (into > Resting ? bounce : 0)) / (1 + twist * arm * arm / inertia);
        const along = Math.max(0, 1 - scrape * into / Math.max(into, Math.hypot(vx, vz)));
        const alongX = (vx + contact.x * into) * along;
        const alongZ = (vz + contact.z * into) * along;
        vx = alongX + contact.x * (strike - into);
        vz = alongZ + contact.z * (strike - into);
        state.spin += twist * arm * strike / inertia;
        // boxed in: the rest of this frame changes nothing
        if (++hits === 4) {
            break;
        }
    }

    sin = Math.sin(state.heading);
    cos = Math.cos(state.heading);
    // m/s² the tyres push it sideways, to the left is positive
    let hold = speed * turning;
    if (isLoose || state.hit) {
        state.speed = vx * sin + vz * cos;
        const slide = vx * cos - vz * sin;
        state.slide = towards(slide, 0, sideGrip * seconds);
        hold = (state.slide - slide) / seconds;
    }
    state.spin *= Math.exp(-settle * seconds);
    if (Math.abs(state.spin) < 0.001) {
        state.spin = 0;
    }

    // The body on its springs
    const side = clamp(hold / spec.grip, -1, 1);
    const thrown = clamp(kickPitch, -HardestJolt, HardestJolt) * jolt;
    const tipped = clamp(kickRoll, -HardestJolt, HardestJolt) * jolt;
    if (dive !== undefined || feel.lift !== undefined || jolt) {
        state.pitchRate += thrown;
        const nose = feel.lift !== undefined && push > 0 ?
            -feel.lift * clamp(push / spec.acceleration, 0, 1) :
            (dive ?? 0) * clamp(-push / spec.braking, -0.5, 1);
        swing(state, 'pitch', 'pitchRate', nose, feel, seconds);
    }
    if (tilt !== undefined) {
        state.leanRate += tipped;
    } else if (bank !== undefined) {
        state.leanRate += tipped;
        swing(state, 'lean', 'leanRate', -bank * side, feel, seconds);
    } else {
        const lean = spec.lean * state.steer * clamp(Math.abs(state.speed) / (spec.maxSpeed / 2), 0, 1);
        state.lean = towards(state.lean, lean, (spec.leanRate ?? 5) * spec.lean * seconds);
        if (roll !== undefined || jolt) {
            state.rollRate += tipped;
            swing(state, 'roll', 'rollRate', (roll ?? 0) * side, feel, seconds);
        }
    }
    return state.hit?.speed ?? 0;
}

export function createDriveCamera({ heading }) {
    return { heading, wide: 0, x: 0, y: 0, roll: 0, shock: 0, time: 0, look: 0, buzz: 0 };
}

/** One frame of the camera's weight, after stepDrive */
export function stepDriveCamera(camera, state, spec, seconds) {
    const { wide = 0, lag = 0, maxLag = 0.6, shake = 0, shakeSpeed = 10, shakeSeconds = 0.5, look = 0, buzz = 0, rush = 0 } = spec.camera ?? {};
    const behind = (state.heading - camera.heading) * (lag > 0 ? Math.exp(-seconds / lag) : 0);
    camera.heading = state.heading - clamp(behind, -maxLag, maxLag);
    const fast = clamp(Math.hypot(state.speed, state.slide ?? 0) / spec.maxSpeed, 0, 1);
    // the square: nothing in town traffic, all of it at full speed
    camera.wide += (wide * fast * fast - camera.wide) * (1 - Math.exp(-3 * seconds));
    camera.time += seconds;
    const hit = state.hit?.speed ?? 0;
    camera.shock = Math.max(camera.shock - seconds / shakeSeconds, hit > Resting ? Math.min(1, hit / shakeSpeed) : 0, 0);
    const force = shake * camera.shock * camera.shock;
    // uneven waves instead of chance: the same hit looks the same twice
    const wave = (a, b) => (Math.sin(camera.time * a) + Math.sin(camera.time * b + 1.3)) / 2;
    const wind = rush * fast * fast;
    camera.x = force * wave(61, 97) + (wind && wind * wave(83, 131));
    camera.y = force * wave(73, 113) + (wind && wind * wave(109, 71));
    camera.roll = force * 0.15 * wave(53, 83);
    // into the bend only while rolling forward, and straight again as the wheel comes back
    const into = -(state.steer ?? 0) * look * clamp(state.speed / 3, 0, 1);
    camera.look += (into - camera.look) * (1 - Math.exp(-4 * seconds));
    // idling is felt too, and more as it goes faster
    camera.buzz = buzz * (0.5 + fast / 2) * wave(151, 211);
    return camera;
}

/** Meters from a point of the world to the side of the vehicle, 0 inside it */
export function getDistanceToVehicle(pose, { length, width }, x, z, scale) {
    const dx = (x - pose.x) / scale;
    const dz = (z - pose.z) / scale;
    const forward = dx * Math.sin(pose.heading) + dz * Math.cos(pose.heading);
    const left = dx * Math.cos(pose.heading) - dz * Math.sin(pose.heading);
    return Math.hypot(Math.max(0, Math.abs(left) - width / 2), Math.max(0, Math.abs(forward) - length / 2));
}

/** The one of `vehicles` somebody at (x, z) can get into: the nearest within `reach` meters, or null */
export function findVehicle(vehicles, x, z, reach, scale) {
    let nearest = null;
    let least = reach;
    for (const vehicle of vehicles) {
        const distance = getDistanceToVehicle(vehicle.pose, vehicle.spec, x, z, scale);
        if (distance <= least) {
            least = distance;
            nearest = vehicle;
        }
    }
    return nearest;
}

/** Where the driver stands after getting out: on the left, or wherever there is room. Null when boxed in */
export function getExitSpot(pose, { length, width }, radius, scale, isFree) {
    const aside = width / 2 + radius + 0.15;
    const along = length / 2 + radius + 0.15;
    const spots = [
        [aside, 0], [-aside, 0], [aside, length / 3], [aside, -length / 3], [-aside, length / 3], [-aside, -length / 3],
        [0, -along], [0, along], [aside + 1, 0], [-aside - 1, 0], [0, -along - 1.5]
    ];
    for (const [left, forward] of spots) {
        const spot = getVehiclePoint(pose, left, forward, scale);
        if (isFree(spot[0], spot[1])) {
            return spot;
        }
    }
    return null;
}

/** Without its rider: goes over on its side (fallen.share, 0 upright to 1 flat) and slides until it stops.
 *  canLie(x, z) false: a wall, a tree, water, too far from the road. It stops short of it, and stays where it is if it lies in one already.
 *  Left out it slides through everything. fallSeconds until it lies flat, drag what the ground takes, m/s². True while it still slides */
export function stepFallen(state, fallen, seconds, scale, canLie = () => true, { fallSeconds = 0.45, drag = 6 } = {}) {
    fallen.share = Math.min(1, fallen.share + seconds / fallSeconds);
    const before = Math.hypot(fallen.vx, fallen.vz);
    if (before === 0) {
        return false;
    }
    const left = Math.max(0, before - drag * seconds) / before;
    fallen.vx *= left;
    fallen.vz *= left;
    const [dx, dz] = [fallen.vx * seconds * scale, fallen.vz * seconds * scale];
    const count = Math.ceil(Math.hypot(dx, dz) / (Step * scale));
    for (let i = 0; i < count; i++) {
        const [x, z] = [state.x + dx / count, state.z + dz / count];
        if (!canLie(x, z)) {
            fallen.vx = fallen.vz = 0;
            break;
        }
        state.x = x;
        state.z = z;
    }
    return fallen.vx !== 0 || fallen.vz !== 0;
}

/** Keys as `KeyboardEvent.code` and a thumb stick (x right, y up, each -1 to 1) into what the driver does */
export function getDriveInput(keys, stickX = 0, stickY = 0) {
    const axis = (positive, negative) => ((positive.some(key => keys.has(key)) ? 1 : 0) - (negative.some(key => keys.has(key)) ? 1 : 0));
    return {
        throttle: clamp(axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']) + stickY, -1, 1),
        steer: clamp(axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']) + stickX, -1, 1),
        handbrake: keys.has('Space')
    };
}

/** The driver's eyes in the world. `ground` is the height under the vehicle */
export function getDriverEye(pose, { eye }, ground, scale) {
    const [x, z] = getVehiclePoint(pose, eye.left, eye.forward, scale);
    return { x, y: ground + eye.up * scale, z };
}

/**
 * The camera behind: over the middle of the vehicle and back along the way it looks, drawn in where something is in the way.
 * `yaw` and `pitch` of the camera: its forward is (cos yaw, ·, sin yaw) and positive pitch looks down
 */
export function getChaseCamera({ x, z }, { chase }, ground, yaw, pitch, scale, isBlocked) {
    const at = (distance) => ({
        x: x - Math.cos(pitch) * Math.cos(yaw) * distance * scale,
        y: ground + (chase.up + Math.sin(pitch) * distance) * scale,
        z: z - Math.cos(pitch) * Math.sin(yaw) * distance * scale,
        distance
    });
    let distance = 0;
    while (distance < chase.back) {
        const next = Math.min(chase.back, distance + Step);
        const point = at(next);
        if (isBlocked(point.x, point.y, point.z)) {
            break;
        }
        distance = next;
    }
    return at(distance);
}

/** The camera's yaw when it looks where the vehicle goes */
export const getForwardYaw = (heading) => Math.PI / 2 - heading;
