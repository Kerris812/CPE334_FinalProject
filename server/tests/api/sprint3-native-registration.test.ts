import { randomBytes, randomUUID, createHmac } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { generateKeyPair, exportJWK, createLocalJWKSet, SignJWT } from 'jose';
import { createApp } from '../../src/app.js';
import { testDatabaseUrl } from '../../src/infrastructure/test-database.js';
import { assertionAudience, normalizeIp } from '../../../shared/cloud-run-registration.mjs';

const keys = vi.hoisted(() => ({ resolve: undefined as ((...args: Parameters<ReturnType<typeof import('jose').createLocalJWKSet>>) => Promise<CryptoKey>) | undefined }));
vi.mock('jose', async original => ({ ...await original<typeof import('jose')>(),
  createRemoteJWKSet: () => (...args: Parameters<ReturnType<typeof import('jose').createLocalJWKSet>>) => keys.resolve!(...args),
}));
const db = new PrismaClient({ datasourceUrl: testDatabaseUrl(process.env.TEST_DATABASE_URL, undefined) });
const db2 = new PrismaClient({ datasourceUrl: testDatabaseUrl(process.env.TEST_DATABASE_URL, undefined) });
const origin = 'http://127.0.0.1:5173';
const path = '/api/v1/auth/register';
const audience = 'https://candidate-api.example.run.app';
const subject = '123456789012345678901';
const secret = randomBytes(32).toString('hex');
const ip = '192.0.2.24';
let privateKey: CryptoKey;
const emails: string[] = [];
const app = (database = db) => createApp({ db: database, webOrigin: origin });
const direct = (api: ReturnType<typeof app>, address = ip, body: object = {}) => request(api).post(path)
  .set('Origin', origin).set('X-Forwarded-For', address).send(body);
function input() {
  const email = `${randomUUID()}@example.test`; emails.push(email);
  return { displayName: 'Native Customer', email, password: randomUUID(), confirmPassword: '' };
}
async function envelope(body = '{}', address = ip, options: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  const assertion = { v: 1, ip: normalizeIp(address), ts: now, nonce: randomBytes(16).toString('hex'), ...(options.assertion as object ?? {}) };
  const target = String(options.target ?? path);
  const aud = assertionAudience(audience, 'POST', target, Buffer.from(body), assertion as never);
  const token = await new SignJWT({}).setProtectedHeader({ alg: 'RS256', kid: 'test' })
    .setIssuer(String(options.issuer ?? 'https://accounts.google.com'))
    .setAudience(String(options.audience ?? aud)).setSubject(String(options.subject ?? subject))
    .setIssuedAt(Number(options.iat ?? now)).setExpirationTime(Number(options.exp ?? now + 3600))
    .sign(privateKey);
  return { body, target, assertion, headers: {
    'X-Queue-Registration-Path': 'frontend',
    'X-Queue-Registration-Assertion': Buffer.from(JSON.stringify(assertion)).toString('base64url'),
    'X-Queue-Registration-Token': token,
  } };
}
function proxy(api: ReturnType<typeof app>, e: Awaited<ReturnType<typeof envelope>>, body = e.body, target = e.target) {
  return request(api).post(target).set('Origin', origin).set(e.headers).type('json').send(body);
}
beforeAll(async () => {
  const pair = await generateKeyPair('RS256', { extractable: true }); privateKey = pair.privateKey;
  const jwk = await exportJWK(pair.publicKey); keys.resolve = createLocalJWKSet({ keys: [{ ...jwk, kid: 'test', alg: 'RS256' }] });
});
beforeEach(async () => {
  for (const [key, value] of Object.entries({ ACCOUNT_RATE_SECRET: secret, ACCOUNT_RATE_IP_MODE: 'cloud-run-native',
    REGISTRATION_MANAGED_INGRESS: 'run-app-v1', REGISTRATION_API_AUDIENCE: audience, REGISTRATION_FRONTEND_SUBJECT: subject })) vi.stubEnv(key, value);
  await db.accountRateBucket.deleteMany();
});
afterEach(async () => {
  vi.restoreAllMocks(); vi.unstubAllEnvs();
  await db.user.deleteMany({ where: { email: { in: emails.splice(0) } } });
  await db.accountRateBucket.deleteMany();
});
afterAll(async () => { await Promise.all([db.$disconnect(), db2.$disconnect()]); });

test('native signup, duplicate detection and no automatic authentication remain unchanged', async () => {
  const body = input(); body.confirmPassword = body.password;
  const first = await proxy(app(), await envelope(JSON.stringify(body)));
  expect(first.status).toBe(201); expect(first.body.data.user.role).toBe('CUSTOMER');
  expect(first.headers['set-cookie']).toBeUndefined();
  expect((await direct(app(), ip, body)).status).toBe(409);
});
test('successful direct native signup uses the same registration validation', async () => {
  const body = input(); body.confirmPassword = body.password;
  expect((await direct(app(), ip, body)).status).toBe(201);
});
test('one five-attempt quota spans direct and signed frontend paths and independent instances', async () => {
  const first = app(); const second = app(db2);
  for (let i = 0; i < 5; i++) expect((i % 2 ? await proxy(second, await envelope()) : await direct(first)).status).toBe(422);
  expect((await proxy(second, await envelope())).status).toBe(429);
  expect((await direct(first, '192.0.2.99')).status).toBe(422);
  const hash = createHmac('sha256', Buffer.from(secret, 'hex')).update(JSON.stringify(['registration', ip])).digest('hex');
  expect((await db.accountRateBucket.findFirstOrThrow({ where: { keyHash: hash } })).count).toBe(5);
  expect(JSON.stringify(await db.accountRateBucket.findMany())).not.toContain(ip);
});
test('concurrent direct and signed admissions across instances admit exactly five', async () => {
  const first = app(); const second = app(db2);
  const statuses = await Promise.all(Array.from({ length: 12 }, async (_, i) => {
    const body = input(); body.confirmPassword = body.password;
    return (i % 2 ? await proxy(second, await envelope(JSON.stringify(body))) : await direct(first, ip, body)).status;
  }));
  expect(statuses.filter(s => s === 201)).toHaveLength(5);
  expect(statuses.filter(s => s === 429)).toHaveLength(7);
});
test('managed suffix ignores forged XFF prefixes, duplicate lines, Forwarded and X-Real-IP', async () => {
  const api = app();
  for (let i = 0; i < 5; i++) expect((await request(api).post(path).set('Origin', origin)
    .set({ 'X-Forwarded-For': [`203.0.113.${i}`, ip] }).set('Forwarded', `for=203.0.113.${i}`)
    .set('X-Real-IP', `203.0.113.${i}`).send({})).status).toBe(422);
  expect((await direct(api, `198.51.100.1, ${ip}`)).status).toBe(429);
});
test('frontend identity ignores the second managed ingress suffix and other forwarding values', async () => {
  const api = app();
  for (let i = 0; i < 5; i++) expect((await proxy(api, await envelope())
    .set('X-Forwarded-For', `198.51.100.${i}`).set('Forwarded', 'for=203.0.113.1').set('X-Real-IP', '203.0.113.1')).status).toBe(422);
  expect((await direct(api)).status).toBe(429);
});
test.each(['', 'unknown', '192.0.2.1:443', 'fe80::1%eth0'])('invalid managed suffix fails closed: %s', async address => {
  expect((await direct(app(), address)).status).toBe(503);
  expect(await db.accountRateBucket.count()).toBe(0);
});
test.each([
  { issuer: 'https://attacker.example' }, { audience: 'https://wrong.run.app' }, { subject: '999999999999999999999' },
  { exp: 1 }, { iat: 1 }, { assertion: { ts: 1 } }, { assertion: { ip: 'unknown' } },
  { assertion: { ip: '2001:0db8::1' } }, { assertion: { nonce: '' } },
])('invalid signed identity is rejected without a weaker fallback: %j', async options => {
  expect((await proxy(app(), await envelope('{}', ip, options)).set('X-Forwarded-For', ip)).status).toBe(503);
  expect(await db.accountRateBucket.count()).toBe(0);
});
test('missing, forged, duplicate and incorrectly signed tokens fail closed', async () => {
  const api = app(); const e = await envelope();
  for (const token of ['', 'forged', e.headers['X-Queue-Registration-Token'].slice(0, -20) + 'a'.repeat(20)]) {
    expect((await proxy(api, e).set('X-Queue-Registration-Token', token)).status).toBe(503);
  }
  expect((await proxy(api, e).unset('X-Queue-Registration-Token')).status).toBe(503);
  expect((await proxy(api, e).set({ 'X-Queue-Registration-Token': [e.headers['X-Queue-Registration-Token'], e.headers['X-Queue-Registration-Token']] })).status).toBe(503);
  expect((await direct(api).set('X-Queue-Registration-Path', 'frontend')).status).toBe(503);
  expect((await direct(api).set('X-Queue-Client-IP', ip)).status).toBe(503);
  expect(await db.accountRateBucket.count()).toBe(0);
});
test('token signature binds identity, body, raw target and nonce', async () => {
  const api = app(); const e = await envelope();
  expect((await proxy(api, e, '{"displayName":"tampered"}')).status).toBe(503);
  expect((await proxy(api, e, e.body, path + '?tampered=1')).status).toBe(503);
  for (const changes of [{ ip: '192.0.2.99' }, { nonce: randomBytes(16).toString('hex') }]) {
    const encoded = Buffer.from(JSON.stringify({ ...e.assertion, ...changes })).toString('base64url');
    expect((await proxy(api, e).set('X-Queue-Registration-Assertion', encoded)).status).toBe(503);
  }
  expect(await db.accountRateBucket.count()).toBe(0);
});
test('an admitted assertion cannot replay on another instance', async () => {
  const e = await envelope();
  expect((await proxy(app(), e)).status).toBe(422);
  expect((await proxy(app(db2), e)).status).toBe(503);
});
test('IPv6 canonicalization and mapped IPv4 preserve identity across both paths', async () => {
  const api = app();
  expect((await direct(api, '2001:0db8:0:0::1')).status).toBe(422);
  expect((await proxy(api, await envelope('{}', '2001:db8::1'))).status).toBe(422);
  expect((await direct(api, '::ffff:192.0.2.24')).status).toBe(422);
  expect((await proxy(api, await envelope())).status).toBe(422);
  expect((await db.accountRateBucket.findMany({ where: { count: 2 } }))).toHaveLength(2);
});
test.each(['ACCOUNT_RATE_SECRET', 'REGISTRATION_MANAGED_INGRESS', 'REGISTRATION_API_AUDIENCE', 'REGISTRATION_FRONTEND_SUBJECT'])('missing configuration fails closed: %s', async key => {
  vi.stubEnv(key, ''); expect((await direct(app())).status).toBe(503);
  expect(await db.accountRateBucket.count()).toBe(0);
});
test('database and Google key resolution failures fail closed without leaking internals', async () => {
  const e = await envelope(); const resolver = keys.resolve;
  keys.resolve = async () => { throw Error('private failure'); };
  try { expect((await proxy(app(), e)).status).toBe(503); } finally { keys.resolve = resolver; }
  vi.spyOn(db, '$queryRaw').mockRejectedValue(Error('private database failure'));
  const result = await direct(app()); expect(result.status).toBe(503);
  expect(JSON.stringify(result.body)).not.toContain('private');
});

test('empty signed JSON body reaches unchanged field validation', async () => {
  expect((await proxy(app(), await envelope(''))).status).toBe(422);
});

test('unsigned and wrong-key tokens cannot attest frontend identities', async () => {
  const e = await envelope(); const pair = await generateKeyPair('RS256');
  const wrong = await new SignJWT({}).setProtectedHeader({ alg: 'RS256', kid: 'test' })
    .setIssuer('https://accounts.google.com').setSubject(subject)
    .setAudience(assertionAudience(audience, 'POST', path, Buffer.from(e.body), e.assertion as never))
    .setIssuedAt().setExpirationTime('1h').sign(pair.privateKey);
  const unsigned = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url') + '.' + e.headers['X-Queue-Registration-Token'].split('.')[1] + '.';
  for (const token of [wrong, unsigned]) expect((await proxy(app(), e).set('X-Queue-Registration-Token', token)).status).toBe(503);
  expect(await db.accountRateBucket.count()).toBe(0);
});
