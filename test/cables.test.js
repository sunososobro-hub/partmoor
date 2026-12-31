import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cableHeight, findAnchor, hangCable, hangerPlaces, rodMatrix, sagTo } from '../src/world/land/cables.js';

const near = (a, b, by = 1e-9) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);
const apply = (m, [x, y, z]) => [0, 1, 2].map(i => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]);

test('a cable starts and ends at its towers and hangs lowest half way between two of one height', () => {
    const line = hangCable([0, 20, 0], [100, 20, 0], 15, 20);
    assert.equal(line.length, 21);
    assert.deepEqual([line[0], line[20]], [[0, 20, 0], [100, 20, 0]]);
    near(line[10][1], 5);
    assert.equal(Math.min(...line.map(p => p[1])), line[10][1]);
});

test('the sag that is asked for brings the lowest place there, also between towers of two heights', () => {
    for (const [a, b, low] of [[20, 20, 4], [30, 18, 6], [12, 40, 12], [5, 5, 5]]) {
        const sag = sagTo(a, b, low), all = Array.from({ length: 10001 }, (_, i) => cableHeight(a, b, sag, i / 10000));
        near(Math.min(...all), low, 1e-3);
    }
});

test('a stay comes down sooner on a hillside and later down a bank, and waits where the ground is not known', () => {
    const top = [0, 20, 0], flat = findAnchor(top, [2, 0], () => 0, { fall: .5 });
    near(flat[0], 40); near(flat[1], 0);
    assert.ok(findAnchor(top, [1, 0], x => x * .3, { fall: .5 })[0] < flat[0]);
    assert.ok(findAnchor(top, [1, 0], x => -x * .2, { fall: .5 })[0] > flat[0]);
    assert.equal(findAnchor(top, [1, 0], x => x > 10 ? null : 0), null);
    assert.ok(findAnchor(top, [0, 1], () => -1e4, { reach: 30 })[2] <= 30);
});

test('hangers are evenly spaced, none at the towers', () => {
    assert.deepEqual(hangerPlaces(10, 2.5), [.25, .5, .75]);
    assert.deepEqual(hangerPlaces(1, 5), []);
});

test('a rod lies from one place to the other, as thick as asked, and is not turned inside out', () => {
    for (const [a, b] of [[[1, 2, 3], [4, 9, -2]], [[0, 0, 0], [0, 5, 0]], [[0, 5, 0], [0, 0, 0]], [[0, 0, 0], [7, 0, 0]], [[2, 1, 0], [2, 1, -4]]]) {
        const m = rodMatrix(a, b, .2);
        apply(m, [0, 0, 0]).forEach((v, i) => near(v, a[i]));
        apply(m, [0, 1, 0]).forEach((v, i) => near(v, b[i]));
        const [s, u, t] = [m.slice(0, 3), m.slice(4, 7), m.slice(8, 11)], dot = (p, q) => p.reduce((sum, v, i) => sum + v * q[i], 0);
        near(Math.hypot(...s), .2); near(Math.hypot(...t), .2); near(dot(s, u), 0); near(dot(s, t), 0); near(dot(u, t), 0);
        // the same way round as before: front faces stay in front
        assert.ok(dot([s[1] * u[2] - s[2] * u[1], s[2] * u[0] - s[0] * u[2], s[0] * u[1] - s[1] * u[0]], t) > 0);
    }
    const all = new Float32Array(32); rodMatrix([0, 0, 0], [0, 1, 0], 1, all, 16);
    assert.equal(all[31], 1); assert.equal(all[0], 0);
});
