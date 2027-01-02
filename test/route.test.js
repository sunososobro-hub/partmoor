// The way along the roads: `route`. Streets here are a small made-up town, a tile of 200 m at a time
import test from 'node:test'; import assert from 'node:assert/strict';
import { createRoadNet, addRoads, removeRoads, clipRoad, findRoute, followRoute, aheadOn, restOfRoute, nextTurn } from '../src/people/ride/route.js';

const near = (a, b, by, what = '') => assert.ok(Math.abs(a - b) <= by, `${what} ${a} is not ${b}`);
/** One net of some roads, all in one tile */
const town = (roads, options) => { const net = createRoadNet(options); addRoads(net, 'a', roads); return net; };
/** Streets every 100 m, 500 m each way */
const grid = () => [0, 100, 200, 300, 400, 500].flatMap(at => [{ points: [0, 100, 200, 300, 400, 500].map(x => [x, at]) }, { points: [0, 100, 200, 300, 400, 500].map(z => [at, z]) }]);

test('it goes along the roads, and is as long as they are', () => {
  const route = findRoute(town(grid()), { x: 5, z: 50 }, { x: 420, z: 310 });
  near(route.length, 50 + 200 + 400 + 20, 60, 'length'); assert.equal(route.ats.length, route.points.length); assert.equal(route.names.length, route.points.length - 1);
  near(route.before, 5, .01); near(route.after, 10, .01);
  for (let i = 1; i < route.points.length; i++) assert.ok(route.points[i].some((v, k) => Math.abs(v - route.points[i - 1][k]) < 1e-9), 'never across the houses');
});

test('nobody drives against a one-way street, neither through it nor at its ends', () => {
  const ring = [{ points: [[0, 0], [100, 0]], oneway: true }, { points: [[100, 0], [100, 100]] }, { points: [[100, 100], [0, 100]] }, { points: [[0, 100], [0, 0]] }], net = town(ring);
  near(findRoute(net, { x: 0, z: 0 }, { x: 100, z: 0 }).length, 100, .1); near(findRoute(net, { x: 100, z: 0 }, { x: 0, z: 0 }).length, 300, .1);
  near(findRoute(net, { x: 60, z: 0 }, { x: 40, z: 0 }).length, 380, .1, 'the place behind one in the same one-way street is all the way round');
  near(findRoute(net, { x: 40, z: 0 }, { x: 60, z: 0 }).length, 20, .1); assert.equal(findRoute(town([ring[0]]), { x: 90, z: 0 }, { x: 10, z: 0 }), null);
});

test('one crosses a river on the bridge, and cannot turn off a bridge into the street below it', () => {
  const banks = [{ points: [[0, 0], [1000, 0]] }, { points: [[0, 100], [500, 100], [1000, 100]] }];
  assert.equal(findRoute(town(banks), { x: 100, z: 0 }, { x: 100, z: 100 }, { reach: 20 }), null, 'no bridge, no way');
  near(findRoute(town([...banks, { points: [[1000, 0], [1000, 100]] }]), { x: 100, z: 0 }, { x: 100, z: 100 }, { reach: 20 }).length, 1900, .1);
  const over = town([{ points: [[-200, 0], [200, 0]] }, { points: [[0, -200], [0, 200]] }]); assert.equal(findRoute(over, { x: -100, z: 0 }, { x: 0, z: 150 }, { reach: 20 }), null, 'they only cross');
});

test('a dear road is gone round where the way is not much longer, and one that is closed always', () => {
  const two = cost => [{ points: [[0, 0], [300, 0]], cost }, { points: [[0, 0], [0, 50], [300, 50], [300, 0]] }], ends = [{ x: 0, z: 0 }, { x: 300, z: 0 }];
  near(findRoute(town(two(1)), ...ends).length, 300, .1); near(findRoute(town(two(1.2)), ...ends).length, 300, .1); near(findRoute(town(two(2)), ...ends).length, 400, .1);
  near(findRoute(town(two(Infinity)), ...ends).length, 400, .1);
  near(findRoute(town(two(1)), ...ends, { isClosed: (a, b) => a[1] === 0 && b[1] === 0 }).length, 400, .1); assert.equal(findRoute(town(two(1)), ...ends, { isClosed: () => true }), null);
});

test('cut into tiles that reach over their edges it is the same town, in any order, and with a tile gone there is a hole', () => {
  const whole = town(grid()), net = createRoadNet(), ends = [{ x: 20, z: 0 }, { x: 480, z: 500 }], keys = [];
  for (const i of [2, 0, 1]) for (const j of [1, 2, 0]) {
    const box = { left: i * 200, right: i * 200 + 200, top: j * 200, bottom: j * 200 + 200 }, off = (i * 7 + j * 3) % 5 / 50;
    // every tile rounds its points its own way
    addRoads(net, `${i}/${j}`, grid().flatMap(({ points }) => clipRoad(points, box).map(points => ({ points: points.map(([x, z]) => [x + off, z - off]) })))); keys.push(`${i}/${j}`);
  }
  near(findRoute(net, ...ends).length, findRoute(whole, ...ends).length, 1); near(findRoute(whole, ...ends).length, 960, .1);
  for (const key of keys.filter(key => key.startsWith('1/'))) removeRoads(net, key); assert.equal(findRoute(net, ...ends), null);
  for (const key of keys) removeRoads(net, key); assert.deepEqual([net.size, net.nodes.size, net.cells.size], [0, 0, 0]);
});

test('a line is cut where it leaves its tile, as often as it does', () => {
  const box = { left: 0, right: 10, top: 0, bottom: 10 };
  assert.deepEqual(clipRoad([[-5, 5], [15, 5]], box), [[[0, 5], [10, 5]]]); assert.deepEqual(clipRoad([[2, 2], [2, 8]], box), [[[2, 2], [2, 8]]]);
  assert.deepEqual(clipRoad([[5, 5], [5, 15], [8, 15], [8, 5]], box), [[[5, 5], [5, 10]], [[8, 10], [8, 5]]]); assert.deepEqual(clipRoad([[-5, 20], [20, 20]], box), []); assert.deepEqual(clipRoad([[-5, 5], [5, -5]], box), []);
});

test('the same road added again takes the place of the one before', () => {
  const net = town([{ points: [[0, 0], [100, 0]] }]), { version } = net; addRoads(net, 'a', [{ points: [[0, 0], [0, 100]] }]);
  assert.equal(net.size, 1); assert.notEqual(net.version, version); assert.equal(findRoute(net, { x: 90, z: 0 }, { x: 95, z: 0 }, { reach: 20 }), null);
});

test('whoever drives does not turn round for a few meters, and does for many', () => {
  const ring = town([{ points: [[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]] }]), at = { x: 40, z: 0 };
  // facing +x: to the right of the ring is 200 m, to the left 180
  const to = { x: 60, z: 100 }, facing = Math.PI / 2;
  near(findRoute(ring, at, { x: 30, z: 100 }).length, 170, .1); near(findRoute(ring, at, { x: 30, z: 100 }, { heading: facing, turnBack: 80 }).length, 230, .1);
  near(findRoute(ring, at, { x: 30, z: 100 }, { heading: facing, turnBack: 20 }).length, 170, .1); near(findRoute(ring, at, to, { heading: facing }).length, 200, .1);
});

test('on the way it knows how far one has come and how much is left, also where the way comes back beside itself', () => {
  const net = town([{ points: [[0, 0], [300, 0], [300, 6], [0, 6]] }]), route = findRoute(net, { x: 0, z: 0 }, { x: 0, z: 30 }, { reach: 26, off: 1000 }), { length } = route; near(length, 606, .1);
  let place = { at: 0 }; for (let x = 0; x <= 300; x += 5) { place = followRoute(route, x, 3.5, place); near(place.at, x, 6); } for (let x = 300; x >= 0; x -= 5) { place = followRoute(route, x, 2.5, place); near(place.at, 606 - x, 8); }
  near(place.left, 24, 3); near(followRoute(route, 150, -40).aside, 40, .1); near(followRoute(route, 290, 100, { at: 10 }).at, 316, .1, 'put somewhere else it is found again');
  assert.deepEqual(aheadOn(route, 150), { x: 150, z: 0, i: 0 }); assert.equal(aheadOn(route, 9999).x, 0); assert.deepEqual(restOfRoute(route, { x: 150, z: 0, i: 0 }), [[150, 0], [300, 0], [300, 6], [0, 6]]);
});

test('the next turn is told with its side and its distance, a rounded corner as one and a bend of the road as none', () => {
  // facing +z, right is towards -x
  const name = 'x', right = findRoute(town([{ points: [[0, 0], [0, 100]] }, { points: [[0, 100], [-3, 106], [-9, 109], [-100, 110]], name }]), { x: 0, z: 0 }, { x: -100, z: 110 }, { reach: 5 }), turn = nextTurn(right, followRoute(right, 0, 20));
  assert.ok(turn.turn > 1, `${turn.turn}`); near(turn.distance, 83, 6); assert.equal(nextTurn(right, followRoute(right, -50, 110)), null); assert.equal(turn.name, name);
  const bend = findRoute(town([{ points: [[0, 0], [0, 50], [8, 100], [24, 150]] }]), { x: 0, z: 0 }, { x: 24, z: 150 }); assert.equal(nextTurn(bend, followRoute(bend, 0, 0)), null);
});

test('in a world of other units it is the same in meters, and a whole town is quick', () => {
  const big = grid().map(({ points }) => ({ points: points.map(([x, z]) => [x * 1.1 + 2.8e6, z * 1.1 + 1.35e7]) })), at = (x, z) => ({ x: x * 1.1 + 2.8e6, z: z * 1.1 + 1.35e7 });
  near(findRoute(town(big, { scale: 1.1 }), at(20, 0), at(480, 500)).length, 960, .1);
  const many = Array.from({ length: 120 }, (_, i) => i).flatMap(i => [{ points: Array.from({ length: 120 }, (_, k) => [k * 50, i * 50]) }, { points: Array.from({ length: 120 }, (_, k) => [i * 50, k * 50]) }]), net = town(many), began = performance.now();
  near(findRoute(net, { x: 0, z: 0 }, { x: 5950, z: 5950 }).length, 11900, 1); assert.ok(performance.now() - began < 1500, `${performance.now() - began} ms`);
});
