import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { gzipSync } from 'node:zlib';
import { createRegistrationProxy } from './registration-helper.mjs';
import { assertionAudience, parseAssertion } from '../../shared/cloud-run-registration.mjs';
const env = { REGISTRATION_PROXY_MODE: 'cloud-run-native', REGISTRATION_MANAGED_INGRESS: 'run-app-v1',
  REGISTRATION_API_AUDIENCE: 'https://api.example.run.app', BACKEND_URL: 'https://api.example.run.app' };
async function withProxy(options, run) {
  const captured = [];
  const server = createRegistrationProxy({ env, tokenProvider: async audience => { captured.push(audience); return 'private-token'; },
    send: async (backend, target, headers, body, res) => {
      captured.push({ backend, target, headers, body: body.toString() }); res.writeHead(422).end('{}');
    }, ...options });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const call = (headers = {}, body = '{}', target = '/api/v1/auth/register', method = 'POST') => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.address().port, path: target, method,
      headers: { 'content-type': 'application/json', 'x-forwarded-for': 'forged, 192.0.2.24', ...headers } }, res => {
      let data = ''; res.on('data', c => { data += c; }); res.on('end', () => resolve({ status: res.statusCode, data }));
    }); req.on('error', reject); req.end(body);
  });
  try { await run(call, captured); } finally { await new Promise(resolve => server.close(resolve)); }
}
test('overwrites client assertions, strips authentication and forwarding headers, binds body and identity', async () => {
  await withProxy({}, async (call, captured) => {
    const result = await call({ authorization: 'attacker', 'x-serverless-authorization': 'attacker',
      'x-queue-registration-token': 'attacker', 'x-queue-registration-assertion': 'attacker',
      'x-queue-client-ip': '203.0.113.1', forwarded: 'for=203.0.113.1', 'x-real-ip': '203.0.113.1', origin: 'https://web.example.run.app' });
    assert.equal(result.status, 422);
    const upstream = captured[1]; const a = parseAssertion(upstream.headers['x-queue-registration-assertion']);
    assert.equal(a.ip, '192.0.2.24'); assert.equal(upstream.headers['x-queue-registration-token'], 'private-token');
    assert.equal(captured[0], assertionAudience(env.REGISTRATION_API_AUDIENCE, 'POST', upstream.target, Buffer.from(upstream.body), a));
    for (const name of ['authorization', 'x-serverless-authorization', 'x-forwarded-for', 'forwarded', 'x-real-ip', 'x-queue-client-ip']) assert.equal(upstream.headers[name], undefined);
    assert.equal(upstream.headers.origin, 'https://web.example.run.app');
    assert.ok(!result.data.includes('private-token'));
  });
});
test('repeated requests mint unique request-bound audiences rather than reusing tokens', async () => {
  await withProxy({}, async (call, captured) => {
    await call(); await call(); assert.notEqual(captured[0], captured[2]);
    assert.notEqual(captured[1].headers['x-queue-registration-assertion'], captured[3].headers['x-queue-registration-assertion']);
  });
});
test('malformed ingress, missing configuration and metadata failures fail closed without forwarding', async () => {
  await withProxy({}, async (call, captured) => {
    for (const value of ['', 'unknown', '192.0.2.1:80', 'fe80::1%eth0']) assert.equal((await call({ 'x-forwarded-for': value })).status, 503);
    assert.equal(captured.length, 0);
  });
  await withProxy({ env: {} }, async (call, captured) => { assert.equal((await call()).status, 503); assert.equal(captured.length, 0); });
  await withProxy({ tokenProvider: async () => { throw Error('secret failure'); } }, async call => {
    const result = await call(); assert.equal(result.status, 503); assert.ok(!result.data.includes('secret failure'));
  });
});
test('supports case and optional slash routes; rejects arbitrary targets and methods', async () => {
  await withProxy({}, async call => {
    assert.equal((await call({}, '{}', '/API/v1/AUTH/REGISTER/')).status, 422);
    for (const target of ['/admin', '//attacker.example/', '/api/v1/auth/register/../login']) assert.equal((await call({}, '{}', target)).status, 503);
    assert.equal((await call({}, '', '/api/v1/auth/register', 'GET')).status, 503);
  });
});
test('compressed JSON is bound to the same decompressed bytes forwarded to Express', async () => {
  await withProxy({}, async (call, captured) => {
    assert.equal((await call({ 'content-encoding': 'gzip' }, gzipSync('{"name":"test"}'))).status, 422);
    assert.equal(captured[1].body, '{"name":"test"}'); assert.equal(captured[1].headers['content-encoding'], undefined);
  });
});

test('oversized plain or compressed payloads retain the existing 413 limit', async () => {
  await withProxy({}, async (call, captured) => {
    assert.equal((await call({}, 'x'.repeat(17000))).status, 413);
    assert.equal((await call({ 'content-encoding': 'gzip' }, gzipSync('x'.repeat(17000)))).status, 413);
    assert.equal(captured.length, 0);
  });
});
