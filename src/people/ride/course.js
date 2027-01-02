/* A run from a start to a finish along a road, and the marks for it: how far one has come (only by going along the road, no short cuts), what
 * was done wrong and what it costs, lines painted on the road that may not be crossed, and the result. Numbers only: no drawing, no words, no
 * roads of its own. The way comes from `route` (`findRoute`) or is any line; what is a fault and what it costs says the game.
 *
 * Ground plane x, z in units of the game's world, `scale` of them make a meter. Headings as in `drive`: 0 faces +z, towards +x it grows.
 * To the right is positive.
 *
 * run = createRun(route, rules)
 *   route { points: [[x, z], ...], scale (1), halves: [half the width of the road, meters, for each piece between two points] (left out: 4) }
 *   rules (all may be left out)
 *     full (100) points to begin with, least (0) never fewer than that
 *     faults { name: { once: points each time, each: points for every `every` (1) seconds it goes on, rest (1): seconds without it until it
 *              can be one more, after: seconds it has to go on before it counts at all (0) } }
 *     beside (6) meters beside the edge of the road that still count as on the way, finish (3) meters before the end that are there
 *     gain (2), slack (8): of every meter driven no more than `gain` along the road count, and `slack` more: a bend may be cut, a hairpin not
 *     fastest (120) m/s: whoever is farther off after a frame was put there and did not drive
 * startRun(run, count = 0)        begins, after so many seconds of counting down
 * stepRun(run, { x, z, heading, speed, isRiding }, seconds)    once a frame, always with the place of the vehicle, also while nobody is in it
 *   @returns what happened: [{ kind: 'go' | 'done' | 'astray' | 'back' }, ...]
 *   run.stage      'ready', 'counting', 'running', 'done' or 'void';  run.count: seconds left until it begins
 *   run.seconds, run.top (m/s), run.at (meters come along the road), run.left, run.length, run.way (heading of the road there)
 *   run.isAstray   off the way: nothing counts until one is back where one left it, at run.place { x, z }, run.back meters from here
 *   run.isBackwards    goes the wrong way
 * addFault(run, name)             one more, now; @returns { kind: 'fault', name, points } or null while the last one rests
 * holdFault(run, name, isOn, seconds)    once a frame for what goes on for a while: counted once when it begins, and then by the seconds.
 *   @returns as `addFault`. What ends and begins again within `rest` seconds is the same one
 *   addSeconds (false as the 5th argument): only by the seconds, it did not begin as a fault
 * voidRun(run, why)               it does not count any more: run.why
 * getResult(run)                  { score, seconds, top, length, faults: [{ name, times, seconds, points }], isDone, why }: score is `full` less all points, never under `least`
 * isBetter(a, b)                  two results: more points, and with the same points less time. b may be null
 *
 * watch = createLineWatch();  found = watchLine(watch, lines, pose, spec, way, { reach, room, keep })    once a frame
 *   lines [[ax, az, bx, bz], ...] the pieces of painted line around, only where there really is one; pose { x, z, heading }; spec { length, width } meters
 *   way   heading of the direction whose side is to the right of the line: that of the road, not of the vehicle
 *   reach (12) meters a line may be beside one, room (0.18) half as wide as the line is, keep (4) meters without any after which one starts afresh
 *   found { isOver: all of the vehicle is on the wrong side and a line is beside it, isCrossed: it came over just now, across the line,
 *     hasCrossed: this time over there began that way and not through a gap, aside: meters right of the line, null without one }
 *   Wheels on the line are not over it, and to come back counts nothing. Over again is only who was all back before */

const turnOf = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const Usual = { full: 100, least: 0, beside: 6, finish: 3, gain: 2, slack: 8, fastest: 120 };
/** Half the width of a road nobody says anything about, meters */
const Half = 4;
/** The road goes the way it does over so many meters before and behind, not that of its smallest piece */
const Ahead = 4;
/** Going the wrong way for so long is no turning round after a fall, seconds; slower than that it is none at all, m/s */
const BackwardsAfter = 1.5;
const BackwardsFrom = 1.5;

export function createRun({ points, scale = 1, halves = null }, rules = {}) {
    const ats = [0];
    for (let i = 1; i < points.length; i++) {
        ats.push(ats[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]) / scale);
    }
    const { faults = {}, ...given } = rules;
    const run = {
        points, ats, scale, halves, length: ats[ats.length - 1], rules: { ...Usual, ...given, faults },
        stage: 'ready', count: 0, seconds: 0, top: 0, at: 0, done: 0, left: 0, way: 0, place: null, back: 0, isAstray: false, isBackwards: false,
        why: null, faults: {}, credit: 0, last: null, backwards: 0
    };
    for (const name of Object.keys(faults)) {
        run.faults[name] = { times: 0, seconds: 0, points: 0, rest: 0, on: 0, isOn: false, paid: 0 };
    }
    settle(run, 0);
    return run;
}

function placeAt({ points, ats, length }, at) {
    const to = clamp(at, 0, length);
    let [low, high] = [0, points.length - 2];
    while (low < high) {
        const middle = (low + high + 1) >> 1;
        if (ats[middle] <= to) {
            low = middle;
        } else {
            high = middle - 1;
        }
    }
    const t = ats[low + 1] > ats[low] ? (to - ats[low]) / (ats[low + 1] - ats[low]) : 0;
    const [[ax, az], [bx, bz]] = [points[low], points[low + 1]];
    return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, i: low };
}

function settle(run, at) {
    run.at = at;
    run.left = Math.max(0, run.length - at);
    run.place = placeAt(run, at);
    const [a, b] = [placeAt(run, at - Ahead), placeAt(run, at + Ahead)];
    run.way = Math.atan2(b.x - a.x, b.z - a.z);
}

/** The nearest place of the road from `low` to `high` meters along it */
function nearest({ points, ats, scale, halves }, x, z, low, high) {
    let best = null;
    for (let i = 0; i + 1 < points.length; i++) {
        if (ats[i + 1] < low || ats[i] > high) {
            continue;
        }
        const [ax, az] = points[i];
        const [dx, dz] = [points[i + 1][0] - ax, points[i + 1][1] - az];
        const long = ats[i + 1] - ats[i];
        if (long === 0) {
            continue;
        }
        const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), Math.max(0, (low - ats[i]) / long), Math.min(1, (high - ats[i]) / long));
        const aside = Math.hypot(ax + dx * t - x, az + dz * t - z) / scale;
        if (!best || aside < best.aside) {
            best = { at: ats[i] + long * t, aside, half: halves?.[i] ?? Half };
        }
    }
    return best;
}

export function startRun(run, count = 0) {
    run.stage = count > 0 ? 'counting' : 'running';
    run.count = count;
}

export function stepRun(run, { x, z, heading, speed, isRiding = true }, seconds) {
    const { rules } = run;
    const events = [];
    const { last } = run;
    run.last = { x, z };
    if (run.stage === 'counting') {
        run.count -= seconds;
        if (run.count > 0) {
            return events;
        }
        run.count = 0;
        run.stage = 'running';
        events.push({ kind: 'go' });
        return events;
    }
    if (run.stage !== 'running') {
        return events;
    }
    run.seconds += seconds;
    for (const fault of Object.values(run.faults)) {
        fault.rest -= seconds;
    }
    if (isRiding) {
        run.top = Math.max(run.top, Math.abs(speed));
    }
    const gone = last ? Math.hypot(x - last.x, z - last.z) / run.scale : 0;
    const moved = gone <= rules.fastest * seconds + 1 ? gone : 0;
    // off the way nothing is earned: on again only where one left it, or before
    run.credit = Math.min(rules.slack, run.credit) + (run.isAstray ? 0 : moved * rules.gain);
    const found = nearest(run, x, z, run.isAstray ? 0 : run.at - moved * rules.gain - rules.slack, run.at + run.credit);
    const isOn = found !== null && found.aside <= found.half + rules.beside;
    if (isOn) {
        run.credit -= Math.max(0, found.at - run.at);
        settle(run, found.at);
        run.done = Math.max(run.done, run.at);
    }
    run.back = isOn ? 0 : Math.hypot(run.place.x - x, run.place.z - z) / run.scale;
    if (isOn === run.isAstray) {
        run.isAstray = !isOn;
        events.push({ kind: isOn ? 'back' : 'astray' });
    }
    const isAgainst = isOn && isRiding && speed > BackwardsFrom && Math.cos(heading - run.way) < -0.3;
    run.backwards = isAgainst ? run.backwards + seconds : 0;
    run.isBackwards = run.backwards > BackwardsAfter;
    if (isOn && isRiding && run.at >= run.length - rules.finish) {
        run.stage = 'done';
        run.isBackwards = false;
        events.push({ kind: 'done' });
    }
    return events;
}

const costOf = (run, name) => run.rules.faults[name] ?? {};

function charge(fault, name, points) {
    fault.points += points;
    return { kind: 'fault', name, points };
}

export function addFault(run, name) {
    const fault = run.faults[name];
    if (run.stage !== 'running' || !fault) {
        return null;
    }
    const isResting = fault.rest > 0;
    const { once = 0, rest = 1 } = costOf(run, name);
    // it goes on: the rest begins when it is over
    fault.rest = rest;
    if (isResting) {
        return null;
    }
    fault.times++;
    return charge(fault, name, once);
}

export function holdFault(run, name, isOn, seconds, addOnce = true) {
    const fault = run.faults[name];
    if (run.stage !== 'running' || !fault) {
        return null;
    }
    const { once = 0, each = 0, every = 1, rest = 1, after = 0 } = costOf(run, name);
    if (!isOn) {
        // a moment of it that did not count yet is forgotten at once
        if (fault.isOn ? fault.rest <= 0 : true) {
            Object.assign(fault, { isOn: false, on: 0, paid: 0 });
        }
        return null;
    }
    fault.rest = rest;
    fault.on += seconds;
    if (!fault.isOn) {
        if (fault.on < after) {
            return null;
        }
        Object.assign(fault, { isOn: true, on: 0, paid: 0 });
        if (addOnce) {
            fault.times++;
            return charge(fault, name, once);
        }
        return null;
    }
    fault.seconds += seconds;
    const due = Math.floor(fault.on / every + 1e-9);
    if (each === 0 || due <= fault.paid) {
        return null;
    }
    const points = (due - fault.paid) * each;
    fault.paid = due;
    return charge(fault, name, points);
}

export function voidRun(run, why) {
    if (run.stage !== 'done') {
        run.stage = 'void';
        run.why = why;
    }
}

export function getResult(run) {
    const faults = Object.entries(run.faults).map(([name, { times, seconds, points }]) => ({ name, times, seconds, points }));
    const { full, least } = run.rules;
    return {
        score: Math.max(least, full - faults.reduce((sum, { points }) => sum + points, 0)),
        seconds: run.seconds, top: run.top, length: run.length, faults, isDone: run.stage === 'done', why: run.why
    };
}

export const isBetter = (a, b) => !b || a.score > b.score || a.score === b.score && a.seconds < b.seconds;

/** `side`: 1 on the right of the line, -1 over it, 0 not known yet */
export const createLineWatch = () => ({ side: 0, hasCrossed: false, without: 0, last: null });

/** A line that does not go the way of the road, more or less, is one of another road, radians */
const Along = 0.9;

export function watchLine(watch, lines, { x, z, heading }, { length, width }, way, { scale = 1, reach = 12, room = 0.18, keep = 4 } = {}) {
    let best = null;
    for (const [ax, az, bx, bz] of lines) {
        const [dx, dz] = [bx - ax, bz - az];
        const long = Math.hypot(dx, dz);
        if (long === 0) {
            continue;
        }
        const t = ((x - ax) * dx + (z - az) * dz) / (long * long);
        // a bend is made of straight pieces: on its outside there is a wedge between two of them
        const over = Math.max(0, -t, t - 1) * long / scale;
        const along = Math.atan2(dx, dz);
        const turn = turnOf(along - way);
        const isSame = Math.abs(turn) < Along;
        if (!isSame && Math.PI - Math.abs(turn) >= Along) {
            continue;
        }
        const aside = (-(x - ax) * dz + (z - az) * dx) / long / scale * (isSame ? 1 : -1);
        // as far as the wedge can be wide there
        if (Math.abs(aside) > reach || over > Math.min(2, 0.3 + Math.abs(aside) * 0.4)) {
            continue;
        }
        const distance = Math.hypot(aside, over);
        if (!best || distance < best.distance) {
            best = { aside, distance, along: isSame ? along : along + Math.PI };
        }
    }
    const moved = watch.last ? Math.hypot(x - watch.last.x, z - watch.last.z) / scale : 0;
    watch.last = { x, z };
    if (!best) {
        watch.without += moved;
        if (watch.without > keep) {
            Object.assign(watch, { side: 0, hasCrossed: false });
        }
        return { isOver: false, isCrossed: false, hasCrossed: watch.hasCrossed, aside: null };
    }
    watch.without = 0;
    const askew = heading - best.along;
    const reached = Math.abs(Math.cos(askew)) * width / 2 + Math.abs(Math.sin(askew)) * length / 2 + room;
    let isCrossed = false;
    if (best.aside >= reached || watch.side === 0 && best.aside >= 0) {
        Object.assign(watch, { side: 1, hasCrossed: false });
    } else if (best.aside <= -reached && watch.side !== -1) {
        isCrossed = watch.side === 1;
        Object.assign(watch, { side: -1, hasCrossed: isCrossed });
    }
    return { isOver: watch.side === -1, isCrossed, hasCrossed: watch.hasCrossed, aside: best.aside };
}
