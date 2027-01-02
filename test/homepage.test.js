import test from 'node:test'; import assert from 'node:assert/strict';
import { homeModes, homePicture } from '../src/control/view/homepage.js';
const go = () => {}, labels = list => list.filter(m => !m.hidden).map(m => m.items ? [m.label, labels(m.items)] : m.label);
test('home page: the layout alone says what is there, in what order and by what name', () => {
  const actions = { a: go, b: { onPick: go, sub: '雨' }, c: { onPick: go, hidden: true } };
  const modes = [{ id: 'g', label: '組', items: [{ id: 'a', label: '甲', sub: '晴' }, { id: 'b', label: '乙', sub: '晴' }] }, { id: 'c', label: '丙' }];
  assert.deepEqual(labels(homeModes(modes, actions)), [['組', ['甲', '乙']]]);
  assert.deepEqual(labels(homeModes([{ id: 'b', label: '新名字' }, modes[0]], actions)), ['新名字', ['組', ['甲', '乙']]]);
  assert.deepEqual(labels(homeModes([{ ...modes[0], items: [{ ...modes[0].items[0], hidden: true }, modes[0].items[1]] }], actions)), [['組', ['乙']]]);
  const [{ items: [a, b] }] = homeModes(modes, actions);
  assert.deepEqual([a.sub, b.sub, a.onPick, b.onPick], ['晴', '雨', go, go]);
  assert.equal(homeModes([{ id: 'b', label: '乙', sub: '晴' }], { b: { onPick: go, sub: '' } })[0].sub, '', 'the game can take the small words away');
  assert.deepEqual(modes[0].items[0], { id: 'a', label: '甲', sub: '晴' }, 'the layout itself stays as it is');
});
test('home page: two rows can do the same, and a code name nobody knows is left out with a word', t => {
  const warn = t.mock.method(console, 'warn', () => {});
  assert.deepEqual(homeModes([{ id: 'x', action: 'a', label: '甲' }, { id: 'toString', label: '乙' }], { a: go }).map(m => [m.id, m.onPick]), [['x', go]]);
  assert.match(warn.mock.calls[0].arguments[0], /toString/);
  homeModes([{ id: 'later', label: '丙', hidden: true }], {}); assert.equal(warn.mock.callCount(), 1, 'a hidden one may wait for its code');
  assert.deepEqual(homeModes(undefined), []);
});
test('home page: the picture of a row is its own, or that of its group, or that of the page', () => {
  const pic = image => ({ image }), page = pic('page'), own = pic('own'), group = pic('group');
  const modes = [{ id: 'g', background: group, items: [{ id: 'a', background: own }, { id: 'b' }, { id: 'c', background: 'keep' }, { id: 'd', background: {} }] }, { id: 'h', items: [{ id: 'e' }, { id: 'f', background: own }] }, null, { id: 'i' }, { id: 'j', background: 'keep' }];
  const of = id => homePicture(modes, page, id);
  assert.deepEqual(['a', 'b', 'c', 'd', 'g'].map(of), [own, group, 'keep', group, group]);
  assert.deepEqual(['e', 'f', 'h', 'i', 'j', 'nobody', null].map(of), [page, own, page, page, 'keep', page, page]);
  assert.equal(homePicture(undefined, page, 'a'), page); assert.equal(homePicture(modes, undefined, 'e'), null); assert.equal(homePicture([], { image: [] }, 'e'), null, 'an empty one is none');
});
