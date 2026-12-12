import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { argon2id, hash, verify } from 'argon2';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { testDatabaseUrl } from '../../src/infrastructure/test-database.js';
import { seed } from '../../prisma/seed.js';

import { assertPublicBoard } from '../support/public-board-assertions.js';

const datasourceUrl = testDatabaseUrl(process.env.TEST_DATABASE_URL, undefined);
const db = new PrismaClient({ datasourceUrl });
const origin = 'http://127.0.0.1:5173';
const appOptions = { webOrigin: origin };
let app: ReturnType<typeof createApp>;
const emails: string[] = [];
const password = ` ${randomUUID()} `;
function input() {
  const email = `${randomUUID()}@example.test`;
  emails.push(email);
  return { displayName: ' New Customer ', email, password, confirmPassword: password };
}
const register = (body: unknown, api = app) => request(api).post('/api/v1/auth/register').set('Origin', origin).type('json').send(JSON.stringify(body));
async function sideEffects() {
  const [activity] = await db.$queryRaw<{ present: boolean }[]>`SELECT to_regclass('account_activity') IS NOT NULL AS present`;
  const counts = await Promise.all([db.session.count(), db.queueEntry.count(), db.operatorQueueAssignment.count(), db.queueEvent.count()]);
  if (!activity.present) return counts;
  const [row] = await db.$queryRaw<{ count: bigint }[]>`SELECT count(*) FROM account_activity`;
  return [...counts, row.count];
}
beforeAll(() => seed(db));
beforeEach(() => {
  vi.stubEnv('ACCOUNT_RATE_SECRET', randomBytes(32).toString('hex'));
  vi.stubEnv('ACCOUNT_RATE_IP_MODE', 'direct');
  app = createApp({ ...appOptions, db });
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await db.accountRateBucket.deleteMany();
  const users = await db.user.findMany({ where: { email: { in: emails } }, select: { id: true } });
  await db.session.deleteMany({ where: { userId: { in: users.map(user => user.id) } } });
  await db.user.deleteMany({ where: { email: { in: emails.splice(0) } } });
});
afterAll(() => db.$disconnect());

test('S3-ACC-TEST-01 creates an active Customer with safe identity and no side effects', async () => {
  const body = input();
  const before = await sideEffects();
  const response = await register(body);
  expect(response.status).toBe(201);
  const account = await db.user.findUniqueOrThrow({ where: { email: body.email } });
  const [state] = await db.$queryRaw<{ account_version: number; deleted_at: Date | null }[]>`SELECT account_version, deleted_at FROM users WHERE email = ${body.email}`;
  expect(state).toEqual({ account_version: 0, deleted_at: null });
  expect(account).toMatchObject({ displayName: 'New Customer', role: 'CUSTOMER', isActive: true });
  expect(response.body).toEqual({ data: { user: { id: account.id, displayName: 'New Customer', role: 'CUSTOMER' } } });
  expect(response.headers['set-cookie']).toBeUndefined();
  expect(account.passwordHash.startsWith('$argon2id$')).toBe(true);
  expect(await verify(account.passwordHash, body.password)).toBe(true);
  expect(await verify(account.passwordHash, body.password.trim())).toBe(false);
  expect(await sideEffects()).toEqual(before);
});

test('S3-ACC-TEST-02 accepts exact Unicode name, password and email boundaries', async () => {
  const body = input();
  const suffix = '@example.test';
  const longEmail = body.email.split('@')[0].padEnd(254 - suffix.length, 'x') + suffix;
  emails.push(longEmail);
  for (const candidate of [
    { ...body, displayName: '界', password: 'x'.repeat(15), confirmPassword: 'x'.repeat(15) },
    { ...input(), email: ` ${longEmail.toUpperCase()} `, displayName: '😺'.repeat(100), password: '😺'.repeat(128), confirmPassword: '😺'.repeat(128) },
    { ...input(), password: '界'.repeat(256), confirmPassword: '界'.repeat(256) },
  ]) {
    expect((await register(candidate)).status).toBe(201);
  }
  expect(await db.user.findUnique({ where: { email: longEmail } })).toMatchObject({ displayName: '😺'.repeat(100) });
});

const invalidFields: [string, Record<string, unknown>][] = [
  ['displayName', { displayName: ' ' }],
  ['displayName', { displayName: '😺'.repeat(101) }],
  ['displayName', { displayName: 'a\nb' }],
  ['displayName', { displayName: 'a\u0000b' }],
  ['displayName', { displayName: 'a\u2028b' }],
  ['email', { email: 'missing-domain' }],
  ['email', { email: 'a'.repeat(242) + '@example.test' }],
  ['password', { password: '😺'.repeat(14), confirmPassword: '😺'.repeat(14) }],
  ['password', { password: '😺'.repeat(129), confirmPassword: '😺'.repeat(129) }],
  ['password', { password: 'x'.repeat(257), confirmPassword: 'x'.repeat(257) }],
  ['password', { password: 123 }],
  ['confirmPassword', { confirmPassword: undefined }],
  ['confirmPassword', { confirmPassword: 'mismatch' }],
  ['form', { role: 'OPERATOR' }],
  ['form', { isActive: false }],
  ['form', { status: 'ACTIVE' }],
  ['form', { queueIds: [] }],
  ['form', { id: randomUUID() }],
  ['form', { accountVersion: 1 }],
  ['form', { unexpected: 1 }],
];
test.each(invalidFields)('S3-ACC-TEST-02 rejects invalid %s (%#)', async (field, overrides) => {
  const body = input();
  const response = await register({ ...body, ...overrides });
  expect(response.status).toBe(422);
  expect(response.body.error).toMatchObject({ code: 'VALIDATION_ERROR', details: { fields: { [field]: expect.any(String) } } });
  expect(await db.user.findUnique({ where: { email: body.email } })).toBeNull();
});

test('S3-ACC-TEST-02 reserves normalized emails even after soft deletion', async () => {
  const body = input();
  expect((await register(body)).status).toBe(201);
  const duplicate = () => register({ ...body, email: ` ${body.email.toUpperCase()} ` });
  for (const softDeleted of [false, true]) {
    if (softDeleted) {
      await db.$executeRaw`UPDATE users SET is_active = false, deleted_at = now() WHERE email = ${body.email}`;
    }
    const response = await duplicate();
    expect(response.status).toBe(409);
    expect(response.body.error).toMatchObject({ code: 'EMAIL_UNAVAILABLE', details: { fields: { email: expect.any(String) } } });
    expect(await db.user.count({ where: { email: body.email } })).toBe(1);
  }
});

test('S3-ACC-TEST-02 preserves login for existing short passwords', async () => {
  const { email } = input();
  const legacy = randomUUID().slice(0, 8);
  await db.user.create({ data: { email, displayName: 'Legacy Customer', passwordHash: await hash(legacy, { type: argon2id }), role: 'CUSTOMER' } });
  expect((await request(app).post('/api/v1/auth/login').set('Origin', origin).send({ email, password: legacy })).status).toBe(200);
});

test('S3-ACC-TEST-03 two instances racing for a normalized email yield one account', async () => {
  const otherDb = new PrismaClient({ datasourceUrl });
  const second = createApp({ ...appOptions, db: otherDb });
  try {
    const body = input();
    let start!: () => void;
    const barrier = new Promise<void>(resolve => { start = resolve; });
    const attempts = [
      barrier.then(() => register(body)),
      barrier.then(() => register({ ...body, email: ` ${body.email.toUpperCase()} ` }, second)),
    ];
    start();
    const responses = await Promise.all(attempts);
    expect(responses.map(response => response.status).sort()).toEqual([201, 409]);
    expect(responses.find(response => response.status === 409)?.body.error.code).toBe('EMAIL_UNAVAILABLE');
    expect(await db.user.count({ where: { email: body.email } })).toBe(1);
  } finally {
    await otherDb.$disconnect();
  }
});

test('S3-ACC-TEST-04 registration outputs and existing DTOs exclude credentials', async () => {
  const logs = ['log', 'info', 'warn', 'error'].map(level => vi.spyOn(console, level as 'log').mockImplementation(() => {}));
  const body = input();
  const confirmation = randomUUID();
  const malformedConfirmation = await register({ ...body, confirmPassword: confirmation });
  const created = await register(body);
  expect(created.status).toBe(201);
  const account = await db.user.findUniqueOrThrow({ where: { email: body.email } });
  const duplicate = await register(body);
  expect(duplicate.status).toBe(409);
  const login = await request(app).post('/api/v1/auth/login').set('Origin', origin).send({ email: body.email, password: body.password });
  expect(login.status).toBe(200);
  const cookie = login.headers['set-cookie'][0].split(';')[0];
  const token = cookie.split('=')[1];
  const me = await request(app).get('/api/v1/auth/me').set('Cookie', cookie);
  expect(me.status).toBe(200);
  const identity = { id: account.id, displayName: account.displayName, role: 'CUSTOMER' };
  expect(me.body).toEqual({ data: { user: identity } });
  expect(login.body).toEqual({ data: { user: identity, expiresAt: expect.any(String) } });
  const queue = await db.queue.findUniqueOrThrow({ where: { code: 'R' } });
  const board = await request(app).get(`/api/v1/public/queues/${queue.id}/board`);
  expect(board.status).toBe(200);
  assertPublicBoard(board.body);
  expect(malformedConfirmation.status).toBe(422);
  for (const response of [created, duplicate, malformedConfirmation]) {
    expect(response.headers['set-cookie']).toBeUndefined();
  }
  const output = JSON.stringify([created.body, duplicate.body, malformedConfirmation.body, login.body, me.body, board.body, ...logs.map(log => log.mock.calls)]);
  const session = await db.session.findFirstOrThrow({ where: { userId: account.id } });
  const safe = [body.password.trim(), confirmation, account.passwordHash, token, session.tokenHash].every(secret => !output.includes(secret));
  expect(safe, 'credential markers are absent from serialized output').toBe(true);
});

test('Registration stays closed in the normal application without limiter configuration', async () => {
  vi.stubEnv('ACCOUNT_RATE_SECRET', '');
  const body = input();
  expect((await register(body, createApp({ db, webOrigin: origin }))).status).toBe(503);
  expect(await db.user.count({ where: { email: body.email } })).toBe(0);
});

test('Registration applies existing origin and JSON protections', async () => {
  const path = '/api/v1/auth/register';
  expect((await request(app).post(path).send(input())).status).toBe(403);
  expect((await request(app).post(path).set('Origin', origin).type('text').send('text')).status).toBe(415);
  expect((await request(app).post(path).set('Origin', origin).type('json').send('{')).status).toBe(400);
  expect((await register([])).status).toBe(422);
  expect((await register(null)).status).toBe(422);
});
