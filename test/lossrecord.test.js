import test from 'node:test'; import assert from 'node:assert/strict';
import { createLossRecord } from '../src/data/lossrecord.js'; import { scrubText } from '../src/net/scrub.js'; import { createStartLog } from '../src/data/startlog.js';
const box = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m }; };

test('needs a name and a cleaner', () => { assert.throws(() => createLossRecord('', { clean: scrubText })); assert.throws(() => createLossRecord('g', {})); });
test('the last minute, the peak, marks and errors', () => {
  const storage = box(); let mb = 0;
  const r = createLossRecord('g', { clean: scrubText, storage, read: () => ({ textureMB: mb }), state: () => ['城裡', 'WebGPU'] });
  assert.equal(r.last, null);
  for (let s = 0; s < 100; s++) { mb = s === 50 ? 999 : s; r.play(1); if (s % 10 === 0) r.mark('shader ' + s); }
  for (let i = 0; i < 5; i++) r.noteError(new Error('same')); 
  const loss = r.close({ api: 'WebGPU', reason: 'unknown', message: 'lost' });
  assert.equal(loss.facts.second, 100); assert.equal(loss.facts.rows.length, 12); assert.equal(loss.facts.peak.textureMB, 999); assert.equal(loss.facts.marks.length, 6);
  assert.deepEqual(loss.facts.errors, ['WebGPU unknown：lost', 'same']);
  assert.ok(loss.short.includes('城裡') && loss.text.includes('原因：WebGPU unknown：lost') && loss.text.includes('上次開場：沒接'));
  assert.equal(r.close('later'), loss, 'the first counts');
  assert.deepEqual(createLossRecord('g', { clean: scrubText, storage }).last, JSON.parse(JSON.stringify(loss)));
});
test('nothing personal is kept', () => {
  const storage = box(), secret = 'zzfake@example.com https://example.com/?u=zzfake 25.03,121.56 0900000000';
  const startlog = box(); startlog.setItem('g-start', JSON.stringify({ step: secret, seconds: 3, open: true, fails: 1, safe: false, about: secret, note: secret, at: Date.now() }));
  const r = createLossRecord('g', { clean: scrubText, storage, log: createStartLog('g', { storage: startlog }), read: () => ({ a: 1, 'zzfake@x': 2, b: 'zzfake' }), state: () => [secret] });
  r.play(.1); r.mark(secret); r.noteError(secret);
  const out = JSON.stringify([r.close(new Error(secret)), r.facts(secret), storage.m.get('g-lost')]);
  for (const p of ['zzfake', 'example.com', '121.56', '25.03', '0900000000']) assert.ok(!out.includes(p), p);
  assert.ok(out.includes('突然斷掉'));
});
test('what cannot be read is said so, and nothing throws', () => {
  const bad = () => { throw new Error('no'); };
  const r = createLossRecord('g', { clean: scrubText, storage: { getItem: bad, setItem: bad }, read: bad, state: bad });
  r.play(1); r.noteError(undefined);
  const loss = r.close();
  assert.equal(loss.facts.memory, null); assert.equal(loss.facts.peak, null); assert.ok(loss.text.includes('用量：讀不到') && loss.text.includes('最高：讀不到'));
  const none = createLossRecord('g', { clean: bad, storage: null }).close('zzfake@example.com');
  assert.ok(!JSON.stringify(none).includes('zzfake'), 'a cleaner that fails lets nothing through'); assert.ok(none.text.includes('原因：不知道'));
  assert.equal(createLossRecord('g', { clean: scrubText, storage: { getItem: () => '{"text":1}', setItem() {} } }).last, null);
});
