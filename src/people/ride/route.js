/* The way along the roads from one place to another: which streets to take, how far it is, how much of it is left, and whether one has
 * left it. Numbers only: no drawing, no map and no roads of its own. The game gives the middle lines of its roads, tile by tile as they
 * come; where two lines share a point one can turn from one into the other, where they only cross (a bridge) one cannot.
 *
 * Ground plane x, z in units of the game's world, `scale` of them make a meter. Headings as in `drive`: 0 faces +z, towards +x it grows.
 *
 * net = createRoadNet({ scale = 1, join = 0.6 })         join: points nearer than this are one, meters: tiles round them differently
 * addRoads(net, key, roads)      roads of one tile, again with the same key takes the place of those before; nothing ([]) is fine
 *   { points: [[x, z], ...], oneway: along the points, cost: what a meter of it counts for (1; 2 is avoided, Infinity never taken), name: anything }
 * removeRoads(net, key)          net.size: how many pieces there are; net.version: another number after every change
 * clipRoad(points, { left, right, top, bottom })         a line cut to its tile, as pieces: tiles that reach over their edge would give every road twice
 *   left < right along x, top < bottom along z
 *
 * route = findRoute(net, from, to, { ... })              from, to { x, z }; null where no road leads there
 *   reach (120) how far off the road one may begin or end, meters; off (3) what a meter off the road counts for
 *   heading, turnBack (40): setting off the other way than one faces counts for so many meters more
 *   isClosed(a, b)  true where a piece cannot be taken now, asked with its two ends [x, z]
 *   most (200000)   places looked at before it gives up
 * route: points [[x, z], ...] on the road, ats (meters from the start to each), length (meters, all on the road),
 *        before, after (meters off the road at both ends), names (of each piece between two points), to
 *
 * place = followRoute(route, x, z, last)                 { at, left, aside, x, z, i }: meters gone, meters left with what comes after the road,
 *   meters beside it, the nearest place on it. `last`: the place of the frame before; { at: 0 } at first. Then a way that comes back along itself is no puzzle
 * aheadOn(route, at)                                     { x, z, i }: the place so many meters along it
 * restOfRoute(route, place)                              [[x, z], ...] from there to the end, to be drawn
 * nextTurn(route, place, { least = 0.6, over = 12 })     { distance, turn (radians, right positive), x, z, name } or null: the next corner. A road that only changes its name has none:
 *   least: bends of less are none, radians; over: measured over so many meters to both sides, so that a rounded corner is one */

const turnOf = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

export const createRoadNet = ({ scale = 1, join = 0.6 } = {}) => ({
    scale, join: join * scale, size: 0, version: 0,
    /** Places where lines have a point: { x, z, out: pieces that leave it, uses } */
    nodes: new Map(), cells: new Map(), tiles: new Map(), ids: 0
});

/** Cells to look a piece up by, meters */
const Cell = 60;
const cellKey = (i, j) => `${i},${j}`;

/** The point that is there already, or a new one */
function nodeAt(net, x, z) {
    const [i, j] = [Math.floor(x / net.join), Math.floor(z / net.join)];
    for (let a = i - 1; a <= i + 1; a++) {
        for (let b = j - 1; b <= j + 1; b++) {
            const node = net.nodes.get(cellKey(a, b));
            if (node && Math.hypot(node.x - x, node.z - z) < net.join) {
                return node;
            }
        }
    }
    // two in one cell are nearer than `join` or the cell is full: then they are one too
    const key = cellKey(i, j);
    const node = net.nodes.get(key) ?? { id: net.ids++, key, x, z, out: [], uses: 0 };
    net.nodes.set(key, node);
    return node;
}

function* cellsOf(net, { a, b }, around = 0) {
    const size = Cell * net.scale;
    for (let i = Math.floor(Math.min(a.x, b.x) / size - around); i <= Math.floor(Math.max(a.x, b.x) / size + around); i++) {
        for (let j = Math.floor(Math.min(a.z, b.z) / size - around); j <= Math.floor(Math.max(a.z, b.z) / size + around); j++) {
            yield cellKey(i, j);
        }
    }
}

export function removeRoads(net, key) {
    for (const piece of net.tiles.get(key) ?? []) {
        for (const cell of cellsOf(net, piece)) {
            net.cells.get(cell)?.delete(piece);
            if (net.cells.get(cell)?.size === 0) {
                net.cells.delete(cell);
            }
        }
        for (const node of [piece.a, piece.b]) {
            node.out = node.out.filter(one => one !== piece);
            node.uses--;
            if (node.uses === 0) {
                net.nodes.delete(node.key);
            }
        }
        net.size--;
    }
    if (net.tiles.delete(key)) {
        net.version++;
    }
}

export function addRoads(net, key, roads) {
    removeRoads(net, key);
    const pieces = [];
    for (const { points, oneway = false, cost = 1, name = null } of roads) {
        let a = null;
        for (const [x, z] of points) {
            const b = nodeAt(net, x, z);
            if (a && a !== b) {
                const piece = { a, b, oneway, cost, name, length: Math.hypot(b.x - a.x, b.z - a.z) / net.scale };
                a.out.push(piece);
                b.out.push(piece);
                a.uses++;
                b.uses++;
                pieces.push(piece);
                for (const cell of cellsOf(net, piece)) {
                    if (!net.cells.has(cell)) {
                        net.cells.set(cell, new Set());
                    }
                    net.cells.get(cell).add(piece);
                }
            }
            a = b;
        }
        if (a && a.uses === 0) {
            net.nodes.delete(a.key);
        }
    }
    net.tiles.set(key, pieces);
    net.size += pieces.length;
    net.version++;
}

export function clipRoad(points, { left, right, top, bottom }) {
    const pieces = [];
    let now = null;
    for (let i = 1; i < points.length; i++) {
        const [ax, az] = points[i - 1];
        const [dx, dz] = [points[i][0] - ax, points[i][1] - az];
        let [from, to] = [0, 1];
        for (const [step, room] of [[-dx, ax - left], [dx, right - ax], [-dz, az - top], [dz, bottom - az]]) {
            if (step === 0) {
                // beside the tile all along. On its edge it belongs to it
                from = room < 0 ? 2 : from;
            } else if (step < 0) {
                from = Math.max(from, room / step);
            } else {
                to = Math.min(to, room / step);
            }
        }
        if (from > to || from === to && (dx !== 0 || dz !== 0) && from !== 0 && to !== 1) {
            now = null;
            continue;
        }
        if (!now || from > 0) {
            now = [[ax + dx * from, az + dz * from]];
            pieces.push(now);
        }
        now.push([ax + dx * to, az + dz * to]);
        if (to < 1) {
            now = null;
        }
    }
    return pieces.filter(piece => piece.some(([x, z]) => x !== piece[0][0] || z !== piece[0][1]));
}

/** Where on a piece it is nearest: { piece, t, distance (meters) } */
function projectOn(net, piece, x, z) {
    const { a, b } = piece;
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    return { piece, t, distance: Math.hypot(a.x + dx * t - x, a.z + dz * t - z) / net.scale };
}

/** The pieces around that one may begin or end on: the nearest, and those hardly farther: the other side of a divided road */
const Hardly = 15;
function piecesNear(net, { x, z }, reach, isOpen) {
    const at = { x, z };
    // the next piece of the same road is not another way to get on it
    const choose = (found) => {
        const few = found.filter(({ distance }) => distance <= found[0].distance + Hardly);
        return few.filter(({ piece, t, distance }) => t > 0 && t < 1 || !few.some(other => (
            other.distance < distance && [other.piece.a, other.piece.b].includes(t === 0 ? piece.a : piece.b)
        )));
    };
    for (let around = 1; (around - 1) * Cell <= reach; around++) {
        const seen = new Set();
        for (const key of cellsOf(net, { a: at, b: at }, around)) {
            net.cells.get(key)?.forEach(piece => seen.add(piece));
        }
        const found = [...seen].filter(isOpen).map(piece => projectOn(net, piece, x, z)).filter(({ distance }) => distance <= reach).sort((p, q) => p.distance - q.distance);
        // as far as this was looked there is no nearer one
        if (found.length && found[0].distance + Hardly <= around * Cell) {
            return choose(found);
        }
        if (around * Cell > reach + Hardly) {
            return choose(found);
        }
    }
    return [];
}

/** The cheapest first */
class Heap {
    items = [];
    push(item) {
        const { items } = this;
        let i = items.length;
        items.push(item);
        while (i > 0) {
            const up = (i - 1) >> 1;
            if (items[up].guess <= item.guess) {
                break;
            }
            items[i] = items[up];
            i = up;
        }
        items[i] = item;
    }
    pop() {
        const { items } = this;
        const first = items[0];
        const last = items.pop();
        if (items.length) {
            let i = 0;
            for (;;) {
                let down = 2 * i + 1;
                if (down >= items.length) {
                    break;
                }
                if (down + 1 < items.length && items[down + 1].guess < items[down].guess) {
                    down++;
                }
                if (items[down].guess >= last.guess) {
                    break;
                }
                items[i] = items[down];
                i = down;
            }
            items[i] = last;
        }
        return first;
    }
}

export function findRoute(net, from, to, { reach = 120, off = 3, heading = null, turnBack = 40, isClosed = null, most = 200000 } = {}) {
    const closed = new Map();
    const isOpen = (piece) => {
        if (piece.cost === Infinity) {
            return false;
        }
        if (!isClosed) {
            return true;
        }
        if (!closed.has(piece)) {
            closed.set(piece, Boolean(isClosed([piece.a.x, piece.a.z], [piece.b.x, piece.b.z])));
        }
        return !closed.get(piece);
    };
    const starts = piecesNear(net, from, reach, isOpen);
    const ends = starts.length ? piecesNear(net, to, reach, isOpen) : [];
    if (!ends.length) {
        return null;
    }
    const backwards = (piece, isAlong) => {
        if (heading === null) {
            return 0;
        }
        const way = Math.atan2(piece.b.x - piece.a.x, piece.b.z - piece.a.z) + (isAlong ? 0 : Math.PI);
        return Math.cos(way - heading) < -0.2 ? turnBack : 0;
    };
    // nothing costs less than a meter of the cheapest road
    let cheapest = 1;
    for (const pieces of net.tiles.values()) {
        for (const { cost } of pieces) {
            cheapest = Math.min(cheapest, cost);
        }
    }
    const guess = (node) => Math.hypot(node.x - to.x, node.z - to.z) / net.scale * cheapest;
    const spent = new Map();
    const heap = new Heap();
    const reached = (node, cost, by) => {
        if (cost < (spent.get(node)?.cost ?? Infinity)) {
            spent.set(node, { cost, by });
            heap.push({ node, cost, guess: cost + guess(node) });
        }
    };
    let best = null;
    for (const start of starts) {
        const { piece, t, distance } = start;
        const whole = piece.length * piece.cost;
        reached(piece.b, distance * off + (1 - t) * whole + backwards(piece, true), { start });
        if (!piece.oneway) {
            reached(piece.a, distance * off + t * whole + backwards(piece, false), { start });
        }
        for (const end of ends) {
            if (end.piece === piece && (!piece.oneway || end.t >= t)) {
                const cost = (distance + end.distance) * off + Math.abs(end.t - t) * whole + backwards(piece, end.t >= t);
                best = !best || cost < best.cost ? { cost, start, end, node: null } : best;
            }
        }
    }
    const into = new Map();
    for (const end of ends) {
        const { piece, t, distance } = end;
        const whole = piece.length * piece.cost;
        for (const [node, cost] of [[piece.a, t * whole], ...piece.oneway ? [] : [[piece.b, (1 - t) * whole]]]) {
            into.set(node, [...into.get(node) ?? [], { end, cost: cost + distance * off }]);
        }
    }
    for (let looked = 0; heap.items.length && looked < most; looked++) {
        const { node, cost, guess: least } = heap.pop();
        if (best && least >= best.cost) {
            break;
        }
        if (cost > spent.get(node).cost) {
            continue;
        }
        for (const { end, cost: last } of into.get(node) ?? []) {
            best = !best || cost + last < best.cost ? { cost: cost + last, start: null, end, node } : best;
        }
        for (const piece of node.out) {
            if (piece.oneway && piece.b === node || !isOpen(piece)) {
                continue;
            }
            reached(piece.a === node ? piece.b : piece.a, cost + piece.length * piece.cost, { node, piece });
        }
    }
    return best && build(net, best, spent, to);
}

const placeOn = ({ piece: { a, b }, t }) => [a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t];

function build(net, { start: direct, end, node }, spent, to) {
    const points = [placeOn(end)];
    const names = [];
    let start = direct;
    let now = node;
    let name = end.piece.name;
    while (now) {
        points.push([now.x, now.z]);
        names.push(name);
        const { by } = spent.get(now);
        start = by.start ?? null;
        name = (by.start?.piece ?? by.piece).name;
        now = by.node;
    }
    points.push(placeOn(start));
    names.push(name);
    points.reverse();
    names.reverse();
    // a point twice, where one began or ended right on a corner
    for (let i = points.length - 1; i > 0; i--) {
        if (points.length > 2 && points[i][0] === points[i - 1][0] && points[i][1] === points[i - 1][1]) {
            points.splice(i, 1);
            names.splice(Math.min(i, names.length - 1), 1);
        }
    }
    const ats = [0];
    for (let i = 1; i < points.length; i++) {
        ats.push(ats[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]) / net.scale);
    }
    return { points, ats, length: ats[ats.length - 1], before: start.distance, after: end.distance, names, scale: net.scale, to: { x: to.x, z: to.z } };
}

/** Meters before and after the place of the last frame that are looked at first; what a meter from there counts for beside one off the road */
const Window = 80;
const Jump = 0.1;
const JumpBack = 0.3;

export function followRoute({ points, ats, length, after, scale }, x, z, last = null) {
    let best = null;
    const look = (isIn) => {
        for (let i = 0; i + 1 < points.length; i++) {
            if (!isIn(i)) {
                continue;
            }
            const [ax, az] = points[i];
            const [dx, dz] = [points[i + 1][0] - ax, points[i + 1][1] - az];
            const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
            const [px, pz] = [ax + dx * t, az + dz * t];
            const aside = Math.hypot(px - x, pz - z) / scale;
            const at = ats[i] + (ats[i + 1] - ats[i]) * t;
            const cost = aside + (last && isIn(i) === 1 ? (at > last.at ? (at - last.at) * Jump : (last.at - at) * JumpBack) : 0);
            if (!best || cost < best.cost) {
                best = { at, aside, x: px, z: pz, i, cost };
            }
        }
    };
    if (last) {
        look(i => ats[i + 1] > last.at - Window && ats[i] < last.at + Window ? 1 : 0);
    }
    // far beside what comes next: perhaps it is another part of it
    if (!best || best.aside > Window / 4) {
        best = null;
        look(() => 2);
    }
    const { at, aside, i } = best;
    return { at, aside, x: best.x, z: best.z, i, left: length - at + after };
}

export function aheadOn({ points, ats, length }, at) {
    const to = Math.max(0, Math.min(length, at));
    let i = 0;
    while (i + 2 < points.length && ats[i + 1] < to) {
        i++;
    }
    const t = ats[i + 1] > ats[i] ? (to - ats[i]) / (ats[i + 1] - ats[i]) : 0;
    return { x: points[i][0] + (points[i + 1][0] - points[i][0]) * t, z: points[i][1] + (points[i + 1][1] - points[i][1]) * t, i };
}

export const restOfRoute = ({ points }, { x, z, i }) => [[x, z], ...points.slice(i + 1)];

export function nextTurn(route, place, { least = 0.6, over = 12 } = {}) {
    const { points, ats, length, names } = route;
    const way = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
    // to the right is a heading that gets smaller
    const turnAt = (at) => turnOf(way(aheadOn(route, at - over), aheadOn(route, at)) - way(aheadOn(route, at), aheadOn(route, at + over)));
    let best = null;
    for (let i = place.i + 1; i + 1 < points.length; i++) {
        if (ats[i] < over / 2 || ats[i] > length - over / 2 || best && ats[i] > ats[best.i] + over) {
            if (best) {
                break;
            }
            continue;
        }
        const turn = turnAt(ats[i]);
        if (Math.abs(turn) >= least && (!best || Math.abs(turn) > Math.abs(best.turn))) {
            best = { i, turn };
        }
    }
    return best && { distance: Math.max(0, ats[best.i] - place.at), turn: best.turn, x: points[best.i][0], z: points[best.i][1], name: names[best.i] ?? null };
}
