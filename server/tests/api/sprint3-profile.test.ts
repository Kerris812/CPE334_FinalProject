import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { PrismaClient, type Role } from '@prisma/client';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { hashPassword } from '../../src/auth/password.js';
import { testDatabaseUrl } from '../../src/infrastructure/test-database.js';

const url = testDatabaseUrl(process.env.TEST_DATABASE_URL, undefined);
const db = new PrismaClient({ datasourceUrl: url });
const origin = 'http://127.0.0.1:5173';
const ids: string[] = [];
const legacy = 'old';
const fresh = ` ${randomUUID()} 🐱 `;
const profile = '/api/v1/account/profile';
const password = '/api/v1/account/password';
const app = (client = db) => request(createApp({ db: client, webOrigin: origin }));
const payload = (currentPassword = legacy, newPassword = fresh) => ({ currentPassword, newPassword, confirmPassword: newPassword });
async function actor(role: Role = 'CUSTOMER', currentPassword = legacy) {
  const user = await db.user.create({ data: { email: `${randomUUID()}@example.test`, displayName: 'Profile Fixture', role, passwordHash: await hashPassword(currentPassword) } });
  ids.push(user.id);
  return user;
}
async function session(userId: string, values: { expiresAt?: Date; revokedAt?: Date } = {}) {
  const token = randomBytes(32).toString('base64url');
  await db.session.create({ data: { userId, expiresAt: new Date(Date.now() + 60000), tokenHash: createHash('sha256').update(token).digest('hex'), ...values } });
  return `qs_session=${token}`;
}
function change(cookie: string, body = payload(), api = app()) {
  return api.post(password).set('Cookie', cookie).set('Origin', origin).send(body);
}
function save(cookie: string, body: object) {
  return app().patch(profile).set('Cookie', cookie).set('Origin', origin).send(body);
}
const login = (email: string, password: string, api = app()) => api.post('/api/v1/auth/login').set('Origin', origin).send({ email, password });

beforeEach(() => {
  vi.stubEnv('ACCOUNT_RATE_SECRET', randomBytes(32).toString('hex'));
  vi.stubEnv('ACCOUNT_RATE_IP_MODE', 'direct');
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await db.session.deleteMany({ where: { userId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids.splice(0) } } });
  await db.accountRateBucket.deleteMany();
});
afterAll(() => db.$disconnect());

test.each(['CUSTOMER', 'OPERATOR', 'MANAGER'] as const)('S3-ACC-TEST-08 %s owns a safe editable profile without gained queue privileges', async role => {
  const roles = await db.$queryRaw<{ role: string }[]>`SELECT unnest(enum_range(NULL::"Role"))::text AS role`;
  expect(roles.map(row => row.role)).toContain(role);
  const user = await actor(role as Role);
  const cookie = await session(user.id);
  const result = await app().get(profile).set('Cookie', cookie);
  expect(result.status).toBe(200);
  expect(result.body).toEqual({ data: { id: user.id, displayName: user.displayName, email: user.email, role, accountVersion: 0 } });
  const updated = await save(cookie, { displayName: '  新名 🐱  ', expectedVersion: 0 });
  expect(updated.status).toBe(200);
  expect(updated.body.data).toEqual({ changed: true, profile: { ...result.body.data, displayName: '新名 🐱', accountVersion: 1 } });
  expect(await app().get('/api/v1/auth/me').set('Cookie', cookie).then(r => r.body)).toEqual({ data: { user: { id: user.id, displayName: '新名 🐱', role } } });
  if (role === 'MANAGER') {
    expect((await app().get('/api/v1/queues').set('Cookie', cookie)).status).toBe(403);
    expect((await app().get('/api/v1/operator/dashboard').set('Cookie', cookie)).status).toBe(403);
  }
  expect((await change(cookie)).status).toBe(204);
});

test('S3-ACC-TEST-08 auth precedes parsing and unauthorized or foreign fields cannot change a profile', async () => {
  const user = await actor();
  const other = await actor();
  const cookie = await session(user.id);
  expect((await app().get(profile)).status).toBe(401);
  expect((await app().patch(profile).type('json').send('{')).status).toBe(401);
  for (const values of [{ expiresAt: new Date(0) }, { revokedAt: new Date() }]) {
    expect((await app().get(profile).set('Cookie', await session(user.id, values))).status).toBe(401);
  }
  for (const field of ['email', 'role', 'status', 'isActive', 'userId', 'customerId', 'unexpected']) {
    expect((await save(cookie, { displayName: 'Forged', expectedVersion: 0, [field]: other.id })).status).toBe(422);
  }
  expect((await app().get(`${profile}/${other.id}`).set('Cookie', cookie)).status).toBe(404);
  expect((await app().get(`${profile}?userId=${other.id}`).set('Cookie', cookie)).status).toBe(422);
  await db.user.update({ where: { id: user.id }, data: { isActive: false } });
  expect((await app().get(profile).set('Cookie', cookie)).status).toBe(401);
  await db.user.update({ where: { id: user.id }, data: { deletedAt: new Date() } });
  expect((await app().get(profile).set('Cookie', cookie)).status).toBe(401);
  expect((await db.user.findUniqueOrThrow({ where: { id: other.id } })).displayName).toBe(other.displayName);
});

test('S3-ACC-TEST-09/10 preserves no-ops and serializes simultaneous writes at one version', async () => {
  const user = await actor();
  const cookie = await session(user.id);
  for (const displayName of [' ', '\u0001Name', '🐱'.repeat(101)]) {
    expect((await save(cookie, { displayName, expectedVersion: 0 })).status).toBe(422);
  }
  for (const expectedVersion of [-1, '0', 1.5, 2147483648]) {
    expect((await save(cookie, { displayName: 'Valid', expectedVersion })).status).toBe(422);
  }
  const noOp = await save(cookie, { displayName: user.displayName, expectedVersion: 0 });
  expect(noOp.status).toBe(200);
  expect(noOp.body.data.changed).toBe(false);
  const attempts = await Promise.all(['First', 'Second'].map(displayName => save(cookie, { displayName, expectedVersion: 0 })));
  expect(attempts.map(response => response.status).sort()).toEqual([200, 409]);
  const winner = attempts.find(response => response.status === 200)!.body.data.profile;
  expect((await save(cookie, { displayName: winner.displayName, expectedVersion: 0 })).body.error.code).toBe('ACCOUNT_CHANGED');
  await db.user.update({ where: { id: user.id }, data: { accountVersion: 2147483647 } });
  expect((await save(cookie, { displayName: winner.displayName, expectedVersion: 2147483647 })).body.data.changed).toBe(false);
  expect((await save(cookie, { displayName: 'Exhausted', expectedVersion: 2147483647 })).body.error.code).toBe('ACCOUNT_VERSION_EXHAUSTED');
});

test('S3-ACC-TEST-11 rejects wrong credentials, reuse and invalid new fields without changing state', async () => {
  const user = await actor('CUSTOMER', fresh);
  const cookie = await session(user.id);
  expect((await change(cookie, payload('wrong'))).body.error?.code).toBe('CURRENT_PASSWORD_INVALID');
  const rejects = [
    payload(fresh, fresh), payload(fresh, 'a'.repeat(14)), payload(fresh, '🐱'.repeat(129)),
    { ...payload(fresh, randomUUID()), confirmPassword: 'different' },
  ];
  for (const body of rejects) expect((await change(cookie, body)).status).toBe(422);
  const unchanged = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  expect(unchanged.accountVersion).toBe(0);
  expect(unchanged.passwordHash === user.passwordHash).toBe(true);
  expect((await app().get(profile).set('Cookie', cookie)).status).toBe(200);
});

test.each(['\r', '\n'])('S3-ACC-TEST-11 rejects control line breaks when setting passwords and preserves legacy login', async separator => {
  const old = `legacy${separator}secret`;
  const user = await actor('CUSTOMER', old);
  const cookie = await session(user.id);
  const email = `${randomUUID()}@example.test`;
  const invalid = ` ${randomUUID()}${separator} `;
  const signup = await app().post('/api/v1/auth/register').set('Origin', origin).send({
    displayName: 'Line Break Fixture', email, password: invalid, confirmPassword: invalid,
  });
  if (signup.status === 201) ids.push(signup.body.data.user.id);
  expect(signup.status).toBe(422);
  expect(signup.body.error.details.fields.password).toEqual(expect.any(String));
  expect((await login(user.email, old)).status).toBe(200);
  const rejected = await change(cookie, payload(old, invalid));
  expect(rejected.status).toBe(422);
  expect(rejected.body.error.details.fields.newPassword).toEqual(expect.any(String));
  expect((await change(cookie, payload(old))).status).toBe(204);
});

test('S3-ACC-TEST-12 revokes both devices, clears the cookie and preserves unrelated sessions', async () => {
  const user = await actor();
  const other = await actor();
  const [first, second, unrelated] = await Promise.all([session(user.id), session(user.id), session(other.id)]);
  const changed = await change(first);
  expect(changed.status).toBe(204);
  expect(String(changed.headers['set-cookie'])).toMatch(/qs_session=;/);
  expect(changed.text).toBe('');
  expect(await db.session.count({ where: { userId: user.id, revokedAt: { not: null } } })).toBe(2);
  for (const cookie of [first, second]) expect((await app().get(profile).set('Cookie', cookie)).status).toBe(401);
  expect((await app().get(profile).set('Cookie', unrelated)).status).toBe(200);
  expect((await login(user.email, legacy)).status).toBe(401);
  expect((await login(user.email, fresh)).status).toBe(200);
  expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).accountVersion).toBe(1);
});

test.each(['password change', 'email update', 'deactivation'])('S3-ACC-TEST-13 a stale login cannot issue a session after %s', async operation => {
  const user = await actor();
  const cookie = await session(user.id);
  let resume!: () => void;
  let observed!: () => void;
  const waiting = new Promise<void>(resolve => { observed = resolve; });
  const barrier = new Promise<void>(resolve => { resume = resolve; });
  const delayed = db.$extends({ query: { user: { async findUnique({ args, query }) {
    const snapshot = await query(args);
    if (args.where.email === user.email) { observed(); await barrier; }
    return snapshot;
  } } } });
  const pending = login(user.email, legacy, app(delayed as unknown as PrismaClient)).then(response => response);
  await waiting;
  try {
    if (operation === 'password change') expect((await change(cookie)).status).toBe(204);
    else await db.$transaction(async tx => {
      await tx.user.update({
        where: { id: user.id },
        data: operation === 'email update' ? { email: `${randomUUID()}@example.test` } : { isActive: false },
      });
      await tx.session.updateMany({ where: { userId: user.id }, data: { revokedAt: new Date() } });
    });
  } finally {
    resume();
    await pending;
  }
  expect((await pending).status).toBe(401);
  expect((await pending).headers['set-cookie']).toBeUndefined();
  expect(await db.session.count({ where: { userId: user.id, revokedAt: null } })).toBe(0);
});

test('S3-ACC-TEST-13 competing password changes allow only one committed write', async () => {
  const user = await actor();
  const cookies = await Promise.all([session(user.id), session(user.id)]);
  const results = await Promise.all(cookies.map((cookie, i) => change(cookie, payload(legacy, `${fresh}${i}`))));
  expect(results.map(response => response.status).sort()).toEqual([204, 401]);
  expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).accountVersion).toBe(1);
});

test('S3-ACC-TEST-13 revocation failure rolls back the password and version', async () => {
  const user = await actor();
  const cookie = await session(user.id);
  const broken = db.$extends({ query: { session: { updateMany() { throw new Error('Injected revocation failure'); } } } });
  const result = await change(cookie, payload(), app(broken as unknown as PrismaClient));
  expect(result.status).toBe(500);
  expect(result.body.error.code).toBe('INTERNAL_ERROR');
  expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash === user.passwordHash).toBe(true);
  expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).accountVersion).toBe(0);
  expect((await app().get(profile).set('Cookie', cookie)).status).toBe(200);
});

test('S3-ACC-TEST-14 invalid attempts count against a shared per-user budget and unavailable limiter fails closed', async () => {
  const first = await actor();
  const second = await actor();
  const a = await session(first.id);
  const b = await session(second.id);
  const another = app();
  expect((await app().post(password).set('Cookie', a).send(payload())).status).toBe(403);
  for (let i = 0; i < 5; i++) {
    expect((await change(a, payload('wrong'), i % 2 ? another : app())).status).toBe(422);
  }
  const rejected = await change(a, payload(), another);
  expect(rejected.status).toBe(429);
  expect(Number(rejected.headers['retry-after'])).toBeGreaterThan(0);
  expect((await change(b, payload('wrong'))).status).toBe(422);
  vi.stubEnv('ACCOUNT_RATE_SECRET', '');
  expect((await change(b)).status).toBe(503);
  expect((await db.user.findUniqueOrThrow({ where: { id: first.id } })).accountVersion).toBe(0);
});

test('S3-ACC-TEST-15 self-service preserves populated queue, counter, assignment and audit rows', async () => {
  const customer = await actor();
  const operator = await actor('OPERATOR');
  const queue = await db.queue.create({ data: { code: `T${randomUUID().slice(0, 7).toUpperCase()}`, name: 'Issue 24 fixture', lastSequence: 1 } });
  try {
    const counter = await db.serviceCounter.create({ data: { code: queue.code, name: 'Fixture counter', queueId: queue.id } });
    await db.operatorQueueAssignment.create({ data: { operatorId: operator.id, queueId: queue.id } });
    const entry = await db.queueEntry.create({ data: {
      customerId: customer.id, queueId: queue.id, counterId: counter.id, partySize: 4,
      sequence: 1, displayNumber: `${queue.code}-0001`, status: 'CALLED', calledAt: new Date(),
    } });
    await db.queueEvent.create({ data: { entryId: entry.id, actorId: operator.id, eventType: 'CALLED', fromStatus: 'WAITING', toStatus: 'CALLED' } });
    const operations = () => db.$queryRaw`SELECT
      (SELECT to_jsonb(q) FROM queues q WHERE id = ${queue.id}::uuid) AS queue,
      (SELECT to_jsonb(e) FROM queue_entries e WHERE id = ${entry.id}::uuid) AS entry,
      (SELECT to_jsonb(c) FROM service_counters c WHERE id = ${counter.id}::uuid) AS counter,
      (SELECT to_jsonb(a) FROM operator_queue_assignments a WHERE queue_id = ${queue.id}::uuid) AS assignment,
      (SELECT to_jsonb(e) FROM queue_events e WHERE entry_id = ${entry.id}::uuid) AS audit`;
    const before = await operations();
    for (const user of [customer, operator]) {
      const cookie = await session(user.id);
      expect((await save(cookie, { displayName: 'Preserved', expectedVersion: 0 })).status).toBe(200);
      expect((await change(cookie)).status).toBe(204);
    }
    expect(await operations()).toEqual(before);
  } finally {
    await db.queueEvent.deleteMany({ where: { entry: { queueId: queue.id } } });
    await db.queueEntry.deleteMany({ where: { queueId: queue.id } });
    await db.operatorQueueAssignment.deleteMany({ where: { queueId: queue.id } });
    await db.serviceCounter.deleteMany({ where: { queueId: queue.id } });
    await db.queue.delete({ where: { id: queue.id } });
  }
});
