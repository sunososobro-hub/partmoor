import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSight, easeSight, findSightLift, getSightShare, stepSight } from '../src/av/sight.js';

// somebody at the origin looking to +x, the camera behind and above
const camera = { x: -3.6, y: 2, z: 0 }, head = { x: 0, y: 1.6, z: 0 }, chest = { x: 0, y: 1.1, z: 0 };
const bush = (x, z, top = 2.2, radius = 0.6) => ({ x, z, radius, bottom: 0, top });
const share = (thing) => getSightShare(camera, [head, chest], thing);

test('only what is between the camera and the person fades', () => {
    assert.equal(share(bush(-1.8, 0)), 1);
    assert.equal(share(bush(-1.8, 3)), 0);
    assert.equal(share(bush(3, 0)), 0);
    assert.equal(share(bush(-6, 0)), 0);
    // round the person, and round the camera
    assert.equal(share(bush(0.2, 0)), 1);
    assert.equal(share(bush(-3.6, 0)), 1);
    // just beyond the person and not reaching them
    assert.equal(share(bush(0.7, 0)), 0);
});

test('a thing fades less the more it is to the side or under the line', () => {
    const near = share(bush(-1.8, 0.7)), farther = share(bush(-1.8, 0.85));
    assert.ok(near > farther && farther > 0 && near < 1, `${near} ${farther}`);
    assert.equal(share(bush(-1.8, 0, 0.4)), 0);
    const low = share(bush(-1.8, 0, 1.2));
    assert.ok(low > 0 && low <= 1, `${low}`);
});

test('fading in is quicker than coming back, and what is back is forgotten', () => {
    const sight = createSight();
    stepSight(sight, [['a', 1]], 0.15);
    const inward = sight.get('a');
    assert.ok(inward > 0.6 && inward < 0.7);
    for (let i = 0; i < 60; i++) stepSight(sight, [['a', 1]], 1 / 60);
    assert.equal(sight.get('a'), 1);
    stepSight(sight, [], 0.15);
    assert.ok(sight.get('a') > 1 - inward);
    for (let i = 0; i < 300; i++) stepSight(sight, [], 1 / 60);
    assert.equal(sight.size, 0);
    assert.equal(easeSight(0, 1, 1 / 60, { inSeconds: 0 }), 1);
});

const ground = { x: 4, y: 0.5, z: 0 };
/** A wall across the way, `top` high, from `x` */
const wall = (x, top) => (px, py) => px >= x && px <= x + 0.3 && py <= top;

test('nothing in the way leaves the camera alone', () => {
    assert.deepEqual(findSightLift(camera, [chest, ground], () => false), { lift: 0, pull: 0, tilt: 0, seen: true });
});

test('a low wall ahead raises the camera until the ground behind it is seen', () => {
    const found = findSightLift(camera, [head, ground], wall(1, 1.3));
    assert.ok(found.seen && found.lift > 0 && found.pull === 0 && found.tilt > 0, JSON.stringify(found));
});

test('a wall behind the person: up over it, or in front of it', () => {
    const low = findSightLift(camera, [chest], wall(-1.6, 1.8));
    assert.ok(low.seen && low.lift > 0 && low.pull === 0, JSON.stringify(low));
    const tall = findSightLift(camera, [chest], wall(-3, 9), { maxPull: 0.8 });
    assert.ok(tall.seen && tall.pull >= 0.2, JSON.stringify(tall));
});

test('a ceiling stops the camera going up, and what cannot be seen is said so', () => {
    const ceiling = (x, y) => y > 2.3 || (x >= 1 && x <= 1.3 && y <= 2.2);
    const found = findSightLift(camera, [head, ground], ceiling);
    assert.equal(found.seen, false);
    assert.ok(found.lift <= 0.2 + 1e-9, JSON.stringify(found));
});

test('the last whole step of lift is tried', () => {
    const found = findSightLift(camera, [head, ground], wall(1, 9), { maxLift: 0.6, maxPull: 0 });
    let highest = 0;
    findSightLift(camera, [head, ground], (x, y) => { if (x === camera.x) highest = Math.max(highest, y - camera.y); return wall(1, 9)(x, y); }, { maxLift: 0.6, maxPull: 0 });
    assert.equal(found.seen, false);
    assert.ok(Math.abs(highest - 0.6) < 1e-9, `${highest}`);
});
