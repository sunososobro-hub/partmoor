import test from 'node:test'; import assert from 'node:assert/strict';
// imported with no window at all: importing must do nothing
const S = await import('../src/control/view/sideways.js');
const page = { width: 390, height: 760, shift: 0 };

test('a point goes from the page to the picture and back, on both sides, pushed or not', () => {
  for (const side of ['left', 'right']) for (const shift of [0, 50]) for (const [x, y] of [[0, 0], [390, 760], [17, 301]])
    assert.deepEqual(S.toPage({ ...page, side, shift }, ...S.toPicture({ ...page, side, shift }, x, y)), [x, y], `${side} ${shift}`);
  assert.deepEqual(S.toPicture({ ...page, side: 'left' }, 390, 0), [0, 0], 'left: the upper right of the page is the upper left of the picture');
  assert.deepEqual(S.toPicture({ ...page, side: 'right' }, 0, 760), [0, 0]);
});
test('the transform puts the picture where the sums say it is', () => {
  for (const side of ['left', 'right']) for (const shift of [0, 50]) {
    const turn = { ...page, side, shift }, [a, b, c, d, e, f] = S.turnMatrix(turn).slice(7, -1).split(',').map(Number);
    for (const [x, y] of [[0, 0], [760, 390], [100, 30]]) assert.deepEqual([a * x + c * y + e, b * x + d * y + f], S.toPage(turn, x, y), `${side} ${shift} ${x},${y}`);
  }
});
test('a way moved turns the same way a point does', () => {
  for (const side of ['left', 'right']) {
    const turn = { ...page, side }, [x0, y0] = S.toPicture(turn, 100, 100), [x1, y1] = S.toPicture(turn, 110, 103);
    assert.deepEqual(S.toPictureMove(turn, 10, 3), [x1 - x0, y1 - y0]);
  }
});
test('only an upright page is turned, and the keyboard is not a turn', () => {
  assert.equal(S.isTurnNeeded({ width: 390, height: 760 }, null, false), true);
  assert.equal(S.isTurnNeeded({ width: 760, height: 390 }, { width: 390, isTurned: true }, false), false);
  assert.equal(S.isTurnNeeded({ width: 360, height: 300 }, { width: 360, isTurned: true }, true), true);
  assert.equal(S.isTurnNeeded({ width: 640, height: 200 }, { width: 360, isTurned: true }, true), false);
});
test('styles: which conditions are about the shape, and what they become', () => {
  assert.equal(S.swapMedia('(max-height:480px) and (orientation:landscape)'), '(max-width:480px) and (orientation:portrait)');
  assert.equal(S.swapMedia('(min-width: 600px)'), '(min-height: 600px)');
  assert.equal(S.swapMedia(S.swapMedia('screen and (max-width:1px) and (orientation: portrait)')), 'screen and (max-width:1px) and (orientation: portrait)');
  for (const c of ['(max-width:1px)', '(orientation: portrait)', '(min-height: 2em)']) assert.ok(S.isAboutShape(c), c);
  for (const c of ['(pointer:coarse)', '(prefers-reduced-motion:reduce)', '(display-mode: standalone)']) assert.ok(!S.isAboutShape(c), c);
});
test('the side a phone lies on is believed after twelve readings in a row', () => {
  const find = S.createSideFinder();
  for (let i = 0; i < 11; i++) assert.equal(find(9, 1), null);
  assert.equal(find(9, 1), 'left');
  assert.equal(find(-9, 1), null);
  for (let i = 0; i < 10; i++) find(-9, 1);
  assert.equal(find(-9, 1), 'right');
  for (let i = 0; i < 20; i++) assert.equal(find(1, 9), null, 'held upright says nothing');
});
