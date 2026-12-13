import assert from 'node:assert/strict';
import { test } from 'node:test';
import http from 'node:http';
import { observer, createDiagnostic, normalizeIp } from './diagnostic.mjs';
const key = 'a'.repeat(64);
function req(rawHeaders, peer = '203.0.113.5') { return { rawHeaders, headers: {}, socket: { remoteAddress: peer }, httpVersion: '1.1' }; }

test('equivalent IP forms have consistent protected fingerprints', () => {
  const observe = observer(key, 'backend', 'test');
  const a = observe(req(['X-Forwarded-For', '192.0.2.10']));
  const b = observe(req(['X-Forwarded-For', '::ffff:192.0.2.10']));
  assert.deepEqual(a.rightmostCandidate, b.rightmostCandidate);
  assert.equal(normalizeIp('2001:0db8::1'), '2001:db8::1');
  assert.equal(normalizeIp('fe80::1%eth0'), undefined);
});
test('only explicit header whitelist is captured; secrets and raw values never returned', () => {
  const observe = observer(key, 'backend', 'test');
  const output = JSON.stringify(observe(req(['Authorization', 'Bearer sensitive', 'Cookie', 'secret-cookie',
    'X-Forwarded-For', '192.0.2.10, unknown', 'Forwarded', 'for=192.0.2.10', 'X-Real-IP', '192.0.2.10'])));
  for (const raw of [key, 'sensitive', 'secret-cookie', '192.0.2.10', '203.0.113.5', 'unknown']) assert.ok(!output.includes(raw));
});
test('duplicate lines and malformed tail remain observations, never trusted identities', () => {
  const result = observer(key, 'backend')(req(['X-Forwarded-For', '192.0.2.10', 'x-forwarded-for', 'unknown']));
  assert.equal(result.xff.observerLineCount, 2);
  assert.equal(result.xff.entries.length, 2);
  assert.equal(result.rightmostCandidate.valid, false);
  assert.equal(observer(key, 'backend')(req([])).rightmostCandidate, null);
});
test('fingerprints correlate across roles/processes while process IDs differ', () => {
  const first = observer(key, 'backend', 'one')(req(['X-Forwarded-For', '192.0.2.10']));
  const second = observer(key, 'frontend', 'two')(req(['X-Forwarded-For', '192.0.2.10']));
  assert.deepEqual(first.rightmostCandidate, second.rightmostCandidate);
  assert.notEqual(first.processFingerprint, second.processFingerprint);
});
test('configuration fails closed and only frontend can expose private token helper', async () => {
  assert.throws(() => createDiagnostic({ key: '', role: 'backend' }));
  assert.throws(() => createDiagnostic({ key, role: 'frontend', backendUrl: 'http://attacker.invalid' }));
  const server = createDiagnostic({ key, role: 'backend' });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    assert.equal((await fetch(base + '/token')).status, 404);
    assert.equal((await fetch(base + '/diag', { method: 'POST' })).status, 404);
    const response = await fetch(base + '/diag');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal((await response.json()).schema, 1);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
