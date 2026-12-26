/* partmoor 0.15.0 drive | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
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
 *   depth(x, z, radius) -> how deep that circle is in something solid, world units, 0 when free */

/** Longer steps than this could jump through a wall, meters */
const Step = 0.25;
const Touch = 0.001;

function createDriveState({ x, z, heading }) {
    return { x, z, heading, speed: 0, steer: 0, lean: 0, run: 0 };
}
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const towards = (value, target, step) => (value < target ? Math.min(target, value + step) : Math.max(target, value - step));

/** A point of the vehicle in the world: `left` and `forward` meters from its middle */
function getVehiclePoint({ x, z, heading }, left, forward, scale) {
    const sin = Math.sin(heading);
    const cos = Math.cos(heading);
    return [x + (sin * forward + cos * left) * scale, z + (cos * forward - sin * left) * scale];
}

/** Circles that cover the footprint, along the middle */
function getFootprint(pose, { length, width }, scale) {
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
function stepDrive(state, input, spec, seconds, scale, depth) {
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

/** Meters from a point of the world to the side of the vehicle, 0 inside it */
function getDistanceToVehicle(pose, { length, width }, x, z, scale) {
    const dx = (x - pose.x) / scale;
    const dz = (z - pose.z) / scale;
    const forward = dx * Math.sin(pose.heading) + dz * Math.cos(pose.heading);
    const left = dx * Math.cos(pose.heading) - dz * Math.sin(pose.heading);
    return Math.hypot(Math.max(0, Math.abs(left) - width / 2), Math.max(0, Math.abs(forward) - length / 2));
}

/** The one of `vehicles` somebody at (x, z) can get into: the nearest within `reach` meters, or null */
function findVehicle(vehicles, x, z, reach, scale) {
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
function getExitSpot(pose, { length, width }, radius, scale, isFree) {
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

/** Keys as `KeyboardEvent.code` and a thumb stick (x right, y up, each -1 to 1) into what the driver does */
function getDriveInput(keys, stickX = 0, stickY = 0) {
    const axis = (positive, negative) => ((positive.some(key => keys.has(key)) ? 1 : 0) - (negative.some(key => keys.has(key)) ? 1 : 0));
    return {
        throttle: clamp(axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']) + stickY, -1, 1),
        steer: clamp(axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']) + stickX, -1, 1),
        handbrake: keys.has('Space')
    };
}

/** The driver's eyes in the world. `ground` is the height under the vehicle */
function getDriverEye(pose, { eye }, ground, scale) {
    const [x, z] = getVehiclePoint(pose, eye.left, eye.forward, scale);
    return { x, y: ground + eye.up * scale, z };
}

/**
 * The camera behind: over the middle of the vehicle and back along the way it looks, drawn in where something is in the way.
 * `yaw` and `pitch` of the camera: its forward is (cos yaw, ·, sin yaw) and positive pitch looks down
 */
function getChaseCamera({ x, z }, { chase }, ground, yaw, pitch, scale, isBlocked) {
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
const getForwardYaw = (heading) => Math.PI / 2 - heading;

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { createDriveState, getVehiclePoint, getFootprint, stepDrive, getDistanceToVehicle, findVehicle, getExitSpot, getDriveInput, getDriverEye, getChaseCamera, getForwardYaw });
P.parts.drive = '0.15.0';
})();
