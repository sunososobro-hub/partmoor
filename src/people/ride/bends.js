/* The road ahead of whoever drives: where it goes, how sharp it bends, how fast that can be taken, and a helping hand with it.
 * Numbers only: no drawing, no engine, and no road of its own. The game gives the middle lines of its roads; they may come in
 * pieces, cut at the edges of map tiles and at crossings.
 *
 * Ground plane x, z and `heading` as in `drive`: 0 faces +z and turns towards +x, so turning right makes it smaller. Everything is in
 * meters except the places: `scale` is how many units of the game's world make a meter. To the right is positive, as `steer`.
 *
 * road = traceRoad(roads, x, z, heading, { scale, ... });            null where no road goes that way
 *   roads [{ points: [[x, z], ...], half (half its width, world units), oneway }]
 *   reach (150) how far ahead, behind (14), near (6) how far beside the road one may be, every (2) between two points,
 *   snap (3) the widest gap between two pieces of one road, turn (2) the sharpest way on at a crossing, radians: the straightest is taken
 *   smooth (3) points to each side that the line is evened out with: map lines have corners where the road is round
 * road: points [[x, z] in meters from road.x, road.z], curves (1/radius, to the right positive), halves, every, scale
 * place = findOnRoad(road, x, z, heading);   { at: meters along it, aside: meters right of the middle, askew: radians the nose points to the right, half }
 *
 * getRoadSpeed(road, place, { hold, brake, most, early })   m/s one may go here to get through everything that follows:
 *   hold (m/s² to the side in the bends; the less, the more is kept in hand), brake (m/s² to slow down before them), most (m/s), early (seconds, 0.3)
 * getNextBend(road, place, { hold, below, least })          the bend one is in or comes to next, or null:
 *   { distance (0 in it), way (1 right, -1 left), speed (m/s at `hold`), radius, turn (radians all in all), length }
 *   below: bends that can be taken faster than this do not count, m/s;  least (0.2): nor those that turn less than this, radians
 * getSteer(spec, speed, curve)                              what to steer for that curve, -1 to 1; spec as in `drive`
 *
 * help = createRideHelp();   every frame, before stepDrive: input = helpRide(help, input, state, spec, road, place, how, seconds)
 *   how.slow      { hold, brake, early }: eases off and brakes before a bend, whatever the throttle. Left out: never
 *   how.follow    0 to 1: how firmly it goes along the road while nobody steers. Any steering is obeyed at once. 0: never
 *   how.wait      seconds after the last steering until it begins to (0.1), how.ease  until all of it is there (0.2), how.keep  meters kept from the edge of the road (1)
 *   Only help: it never pulls harder than it was asked to. Going the other way, far beside the road, standing or backwards it does nothing
 *   help.slowing (0 to 1, how hard it brakes now, 0 while it only holds back the throttle), help.following (0 to 1) */

const Gravity = 9.81;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const turnOf = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Nearest place on a line: { i, t, distance } on the piece from point i to i + 1 */
function nearestOn(points, x, z) {
    let best = null;
    for (let i = 0; i + 1 < points.length; i++) {
        const [ax, az] = points[i];
        const dx = points[i + 1][0] - ax;
        const dz = points[i + 1][1] - az;
        const square = dx * dx + dz * dz;
        if (square === 0) {
            continue;
        }
        const t = clamp(((x - ax) * dx + (z - az) * dz) / square, 0, 1);
        const distance = Math.hypot(ax + dx * t - x, az + dz * t - z);
        if (!best || distance < best.distance) {
            best = { i, t, distance, along: Math.atan2(dx, dz) };
        }
    }
    return best;
}

/** Points from there to the end of the line, the place itself first. `way` 1 as it is drawn, -1 against it */
function restOf({ points }, { i, t }, way) {
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const start = [ax + (bx - ax) * t, az + (bz - az) * t];
    return [start, ...(way > 0 ? points.slice(i + 1) : points.slice(0, i + 1).reverse())];
}

/** Which way a line sets off: over its first meters, one short crooked piece says little */
function setsOff(points, far) {
    const [x, z] = points[0];
    let last = null;
    for (const [px, pz] of points) {
        const distance = Math.hypot(px - x, pz - z);
        if (distance > 0) {
            last = Math.atan2(px - x, pz - z);
        }
        if (distance >= far) {
            break;
        }
    }
    return last;
}

/** From one piece to the next for `reach`, in world units: [[x, z, half], ...] */
function walk(roads, road, place, way, reach, snap, turn, far) {
    const out = [];
    const used = new Set();
    let now = { road, points: restOf(road, place, way) };
    let left = reach;
    while (now) {
        used.add(now.road);
        for (const [x, z] of now.points) {
            const before = out[out.length - 1];
            const step = before ? Math.hypot(x - before[0], z - before[1]) : 0;
            if (before && step === 0) {
                continue;
            }
            out.push([x, z, now.road.half]);
            left -= step;
            if (left <= 0) {
                return out;
            }
        }
        if (out.length < 2) {
            return out;
        }
        const [x, z] = out[out.length - 1];
        // the way it came in over its last meters
        const heading = setsOff(out.slice(-12).reverse(), far) + Math.PI;
        let best = null;
        for (const other of roads) {
            if (used.has(other)) {
                continue;
            }
            const near = nearestOn(other.points, x, z);
            if (!near || near.distance > snap) {
                continue;
            }
            for (const side of other.oneway ? [1] : [1, -1]) {
                const points = restOf(other, near, side);
                const off = setsOff(points, far);
                if (off === null) {
                    continue;
                }
                const bent = Math.abs(turnOf(off - heading));
                if (bent <= turn && (!best || bent < best.bent)) {
                    best = { road: other, points, bent };
                }
            }
        }
        // the gap between the two pieces is no corner
        now = best && { road: best.road, points: best.points.slice(Math.hypot(best.points[0][0] - x, best.points[0][1] - z) > far / 8 ? 1 : 0) };
    }
    return out;
}

export function traceRoad(roads, x, z, heading, { scale = 1, reach = 150, behind = 14, near = 6, every = 2, snap = 3, turn = 2, smooth = 3 } = {}) {
    let best = null;
    for (const road of roads) {
        const place = nearestOn(road.points, x, z);
        if (!place || place.distance > road.half + near * scale) {
            continue;
        }
        const way = road.oneway || Math.cos(place.along - heading) >= 0 ? 1 : -1;
        const askew = Math.abs(turnOf(place.along + (way > 0 ? 0 : Math.PI) - heading));
        if (askew > Math.PI / 2) {
            continue;
        }
        // where two cross, the one it goes along
        const cost = place.distance / scale + askew * 8;
        if (!best || cost < best.cost) {
            best = { road, place, way, cost };
        }
    }
    if (!best) {
        return null;
    }
    const far = 8 * scale;
    const back = walk(roads.map(road => road.oneway ? { ...road, oneway: false } : road), best.road, best.place, -best.way, behind * scale, snap * scale, turn, far);
    const on = walk(roads, best.road, best.place, best.way, reach * scale, snap * scale, turn, far);
    const line = [...back.slice(1).reverse(), ...on];
    if (line.length < 2) {
        return null;
    }
    const flat = [];
    const halves = [];
    let left = 0;
    for (let i = 1; i < line.length; i++) {
        const [ax, az, half] = [(line[i - 1][0] - x) / scale, (line[i - 1][1] - z) / scale, line[i - 1][2] / scale];
        const [bx, bz] = [(line[i][0] - x) / scale, (line[i][1] - z) / scale];
        const long = Math.hypot(bx - ax, bz - az);
        for (; left < long; left += every) {
            flat.push([ax + (bx - ax) * left / long, az + (bz - az) * left / long]);
            halves.push(half);
        }
        left -= long;
    }
    const last = flat.length - 1;
    const points = flat.map((_, i) => {
        // fewer towards the ends, as many on both sides: or it would shrink there
        const reachable = Math.min(smooth, i, last - i);
        let px = 0;
        let pz = 0;
        for (let k = -reachable; k <= reachable; k++) {
            px += flat[i + k][0];
            pz += flat[i + k][1];
        }
        return [px / (2 * reachable + 1), pz / (2 * reachable + 1)];
    });
    const way = points.map((_, i) => {
        const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(last, i + 1)]];
        return Math.atan2(b[0] - a[0], b[1] - a[1]);
    });
    const curves = points.map((_, i) => {
        const [a, b] = [Math.max(0, i - 3), Math.min(last, i + 3)];
        return b > a ? -turnOf(way[b] - way[a]) / ((b - a) * every) : 0;
    });
    return { x, z, scale, every, points, ways: way, curves, halves };
}

export function findOnRoad(road, x, z, heading) {
    const [px, pz] = [(x - road.x) / road.scale, (z - road.z) / road.scale];
    const place = nearestOn(road.points, px, pz);
    if (!place) {
        return null;
    }
    const { i, t, along } = place;
    const [ax, az] = road.points[i];
    return {
        at: (i + t) * road.every,
        // right of somebody heading h is (-cos h, sin h)
        aside: -(px - ax) * Math.cos(along) + (pz - az) * Math.sin(along),
        askew: -turnOf(heading - along),
        half: road.halves[i]
    };
}

/** The curve as it is for one who rides beside the middle: tighter on the inner side */
function curveAt(road, i, aside) {
    const curve = road.curves[i];
    return curve / Math.max(0.3, 1 - curve * clamp(aside, -road.halves[i], road.halves[i]));
}

export function getRoadSpeed(road, { at, aside }, { hold, brake, most = Infinity, early = 0.3 }, speed = 0) {
    let least = most;
    // the bend that is just ending still counts
    for (let i = Math.max(0, Math.floor(at / road.every)); i < road.points.length; i++) {
        const own = Math.sqrt(hold / Math.max(1e-6, Math.abs(curveAt(road, i, aside))));
        if (own < least) {
            const distance = Math.max(0, i * road.every - at - speed * early);
            least = Math.min(least, Math.sqrt(own * own + 2 * brake * distance));
        }
    }
    return least;
}

/** A bend goes on while it is at least this share as sharp as one that counts */
const Ease = 0.4;

export function getNextBend(road, { at, aside }, { hold, below, least = 0.2 }) {
    const limit = hold / (below * below);
    const from = Math.max(0, Math.floor(at / road.every));
    const count = road.points.length;
    const curve = (i) => Math.abs(curveAt(road, i, aside));
    for (let i = from; i < count;) {
        if (curve(i) < limit * Ease) {
            i++;
            continue;
        }
        // all of one bend, where it eases for a moment too
        const way = Math.sign(road.curves[i]);
        const isSame = (k) => Math.sign(road.curves[k]) === way && curve(k) >= limit * Ease;
        let first = i;
        while (first > 0 && isSame(first - 1)) {
            first--;
        }
        let end = i;
        let most = 0;
        let turn = 0;
        for (let k = first; k < count && isSame(k); k++) {
            // what lies behind does not slow anybody any more
            most = k >= from ? Math.max(most, curve(k)) : most;
            turn += Math.abs(road.curves[k]) * road.every;
            end = k;
        }
        if (most >= limit && turn >= least) {
            return {
                distance: Math.max(0, first * road.every - at), way, speed: Math.sqrt(hold / most), radius: 1 / most, turn,
                length: (end - first + 1) * road.every
            };
        }
        i = end + 1;
    }
    return null;
}

export function getSteer(spec, speed, curve) {
    const { tilt, slip = 0 } = spec.feel ?? {};
    const square = speed * speed;
    const most = tilt === undefined ?
        1 / Math.max(spec.turnRadius, square / (spec.grip * (1 + slip))) :
        Math.min(1 / spec.turnRadius, Gravity * Math.tan(tilt) / Math.max(square, 1e-6));
    return clamp(curve / most, -1, 1);
}

export const createRideHelp = () => ({ idle: 0, slowing: 0, following: 0 });

/** Less steering than this is none: a thumb never lies still */
const Idle = 0.05;
/** Slower than this nobody needs help, m/s */
const Slowest = 2;

export function helpRide(help, input, state, spec, road, place, { slow, follow = 0, wait = 0.1, ease = 0.2, keep = 1 }, seconds) {
    help.idle = Math.abs(input.steer) > Idle ? 0 : help.idle + seconds;
    help.slowing = help.following = 0;
    if (!road || !place || input.handbrake || state.speed < Slowest || Math.abs(place.askew) > 1.2 || Math.abs(place.aside) > place.half + 4) {
        return input;
    }
    let { throttle, steer } = input;
    if (slow) {
        const most = getRoadSpeed(road, place, { most: spec.maxSpeed, ...slow }, state.speed);
        const over = state.speed - most;
        // the throttle of `drive` asks for a share of the top speed: no more than may be gone here, and the brake for what is too much
        const pedal = over > 0 ? -Math.min(1, over) : most / spec.maxSpeed;
        if (pedal < throttle) {
            throttle = pedal;
            help.slowing = Math.max(0, -pedal);
        }
    }
    if (follow > 0 && help.idle > 0) {
        const far = clamp(state.speed * 0.75, 5, 30);
        const to = Math.min(road.points.length - 1, Math.round((place.at + far) / road.every));
        const way = road.ways[to];
        const room = Math.max(0, place.half - keep);
        // on the side of the road where one is
        const aside = clamp(place.aside, -room, room);
        const [px, pz] = [road.points[to][0] - Math.cos(way) * aside, road.points[to][1] + Math.sin(way) * aside];
        const [dx, dz] = [px - (state.x - road.x) / road.scale, pz - (state.z - road.z) / road.scale];
        const distance = Math.hypot(dx, dz);
        if (distance > far / 2) {
            const curve = -2 * Math.sin(turnOf(Math.atan2(dx, dz) - state.heading)) / distance;
            help.following = follow * clamp((help.idle - wait) / ease, 0, 1);
            steer += getSteer(spec, state.speed, curve) * help.following;
        }
    }
    return { ...input, throttle, steer: clamp(steer, -1, 1) };
}
