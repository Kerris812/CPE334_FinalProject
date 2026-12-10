import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { PrismaClient, type EntryStatus, type Role } from '@prisma/client';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { createApp } from '../../src/app.js';
import { hashPassword } from '../../src/auth/password.js';
import { provisionManager } from '../../src/manager/bootstrap.js';
import { testDatabaseUrl } from '../../src/infrastructure/test-database.js';
import { seed } from '../../prisma/seed.js';
import { joinQueue } from '../../src/queues/service.js';

const db = new PrismaClient({ datasourceUrl: testDatabaseUrl(process.env.TEST_DATABASE_URL, undefined) });
const origin = 'http://127.0.0.1:5173';
const now = () => new Date('2026-12-10T03:00:00Z');
const url = '/api/v1/manager/users';
const password = 'Manager test password 2026';
let passwordHash: string;
const ids: string[] = [];
let queueSnapshots: { id: string; lastSequence: bigint }[] = [];
const api = (client = db) => request(createApp({ db: client, now, webOrigin: origin }));
async function actor(role: Role = 'MANAGER', name = 'Manager fixture') {
  const user = await db.user.create({ data: { email: `${randomUUID()}@example.test`, displayName: name, passwordHash, role } });
  ids.push(user.id);
  const token = randomBytes(32).toString('base64url');
  const session = await db.session.create({ data: { userId: user.id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date('2099-01-01') } });
  return { ...user, session, cookie: `qs_session=${token}` };
}
const creation = (extra = {}) => ({ displayName: 'New account', email: `${randomUUID()}@example.test`, role: 'CUSTOMER', password, confirmPassword: password, ...extra });
async function create(manager: Awaited<ReturnType<typeof actor>>, values = creation(), client = db) {
  const result = await api(client).post(url).set('Origin', origin).set('Cookie', manager.cookie).send(values);
  if (result.status === 201) ids.push(result.body.data.id);
  return result;
}
async function status(manager: Awaited<ReturnType<typeof actor>>, target: string, isActive: boolean, expectedVersion = 0) {
  return api().post(`${url}/${target}/status`).set('Cookie', manager.cookie).set('Origin', origin).send({ isActive, expectedVersion });
}
async function entry(customerId: string, state: EntryStatus = 'WAITING') {
  const queue = await db.queue.update({ where: { code: 'R' }, data: { lastSequence: { increment: 1 } } });
  const counter = await db.serviceCounter.findFirstOrThrow({ where: { queueId: queue.id } });
  return db.queueEntry.create({ data: { customerId, queueId: queue.id, sequence: queue.lastSequence, displayNumber: `R-${queue.lastSequence.toString().padStart(4, '0')}`, partySize: 2, status: state,
    ...(['CALLED', 'SERVING'].includes(state) ? { counterId: counter.id, calledAt: new Date('2026-12-01') } : {}),
    ...(state === 'SERVING' ? { servingAt: new Date('2026-12-01') } : {}) } });
}
beforeAll(async () => {
  passwordHash = await hashPassword(password);
  await seed(db, { DEMO_CUSTOMER_PASSWORD: password, DEMO_OPERATOR_PASSWORD: password });
});
beforeEach(async () => { queueSnapshots = await db.queue.findMany({ where: { code: { in: ['R', 'S'] } }, select: { id: true, lastSequence: true } }); });
afterEach(async () => {
  await db.accountActivity.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { targetUserId: { in: ids } }] } });
  await db.queueEvent.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { entry: { customerId: { in: ids } } }] } });
  await db.queueEntry.deleteMany({ where: { customerId: { in: ids } } });
  await db.session.deleteMany({ where: { userId: { in: ids } } });
  await db.operatorQueueAssignment.deleteMany({ where: { operatorId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids.splice(0) } } });
  for (const queue of queueSnapshots) await db.queue.update({ where: { id: queue.id }, data: { lastSequence: queue.lastSequence } });
});
afterAll(() => db.$disconnect());

test('TEST-23 controlled Manager provisioning is idempotent, non-destructive and rejects role conflicts', async () => {
  const values = creation();
  const first = await provisionManager(db, { displayName: values.displayName, email: values.email, password }); ids.push(first.id);
  const before = await db.user.findUniqueOrThrow({ where: { id: first.id } });
  const second = await provisionManager(db, { displayName: 'Do not overwrite', email: ` ${values.email.toUpperCase()} `, password: 'Different long password 2026' });
  expect(second).toMatchObject({ id: first.id, created: false });
  expect(await db.user.findUniqueOrThrow({ where: { id: first.id } })).toEqual(before);
  const customer = await actor('CUSTOMER');
  await expect(provisionManager(db, { displayName: 'Conflict', email: customer.email, password })).rejects.toThrow('conflicts');
  expect((await db.user.findUniqueOrThrow({ where: { id: customer.id } })).role).toBe('CUSTOMER');
});

test('TEST-24 all Manager endpoints gate authentication/roles before target lookup and body validation', async () => {
  const manager = await actor();
  const paths = [url, `${url}/not-a-uuid`, `${url}/${manager.id}`];
  for (const path of paths) expect((await api().get(path)).status).toBe(401);
  for (const role of ['CUSTOMER', 'OPERATOR'] as const) {
    const user = await actor(role);
    expect((await api().get(url).set('Cookie', user.cookie)).status).toBe(403);
    expect((await api().post(url).set('Cookie', user.cookie).send({})).status).toBe(403);
    expect((await api().patch(`${url}/not-a-uuid`).set('Cookie', user.cookie).send({})).status).toBe(403);
    expect((await api().delete(`${url}/not-a-uuid`).set('Cookie', user.cookie).send({})).status).toBe(403);
    expect((await api().post(`${url}/not-a-uuid/status`).set('Cookie', user.cookie).send({})).status).toBe(403);
    expect((await api().get('/api/v1/manager/queues').set('Cookie', user.cookie)).status).toBe(403);
  }
  for (const id of [manager.id, randomUUID(), 'bad']) {
    expect((await api().get(`${url}/${id}`).set('Cookie', manager.cookie)).status).toBe(404);
    expect((await status(manager, id, false)).status).toBe(404);
  }
  for (const path of ['/api/v1/customer/history', '/api/v1/operator/dashboard', '/api/v1/queues']) {
    expect((await api().get(path).set('Cookie', manager.cookie)).status).toBe(403);
  }
  expect((await create(manager, creation({ role: 'MANAGER' }))).status).toBe(422);
  await db.user.update({ where: { id: manager.id }, data: { isActive: false } });
  expect((await api().get(url).set('Cookie', manager.cookie)).status).toBe(401);
});

test('TEST-25 Customer/Operator creation uses explicit queue scope and safe DTOs', async () => {
  const manager = await actor();
  const choices = await api().get('/api/v1/manager/queues').set('Cookie', manager.cookie);
  expect(choices.body.data.map((q: {code: string}) => q.code)).toEqual(['R', 'S']);
  const r = choices.body.data[0].id;
  const customer = await create(manager);
  expect(customer.status).toBe(201);
  expect(Object.keys(customer.body.data).sort()).toEqual(['id', 'displayName', 'email', 'role', 'status', 'createdAt', 'deletedAt', 'accountVersion', 'queues'].sort());
  expect(customer.body.data).toMatchObject({ role: 'CUSTOMER', status: 'ACTIVE', accountVersion: 0, queues: [] });
  const operator = await create(manager, creation({ role: 'OPERATOR', queueIds: [r] }));
  expect(operator.status).toBe(201);
  expect(operator.body.data.queues).toEqual([{ id: r, code: 'R' }]);
  const login = await api().post('/api/v1/auth/login').set('Origin', origin).send({ email: operator.body.data.email, password });
  expect(login.status).toBe(200);
  const cookie = login.headers['set-cookie'];
  expect((await api().get('/api/v1/operator/queues').set('Cookie', cookie)).body.data.map((q: {code: string}) => q.code)).toEqual(['R']);
  const audit = await db.accountActivity.findMany({ where: { targetUserId: operator.body.data.id } });
  expect(audit).toHaveLength(1); expect(audit[0].after).toMatchObject({ queueIds: [r] });
});

test('TEST-25 creation rejects unexpected fields, invalid credentials and missing/duplicate/foreign assignments', async () => {
  const manager = await actor();
  const r = await db.queue.findUniqueOrThrow({ where: { code: 'R' } });
  for (const extra of [{ password: 'short' }, { displayName: '\n' }, { email: 'bad' }, { isActive: false }, { role: 'CUSTOMER', queueIds: [] }, { role: 'OPERATOR' }, { role: 'OPERATOR', queueIds: [] }, { role: 'OPERATOR', queueIds: [r.id, r.id.toUpperCase()] }, { role: 'OPERATOR', queueIds: [randomUUID()] }, { actorId: manager.id }]) {
    const values = creation(extra); const result = await create(manager, values);
    expect(result.status, JSON.stringify(extra)).toBe(422);
    expect(await db.user.findUnique({ where: { email: values.email } })).toBeNull();
  }
});

test('TEST-26 updates require versions, preserve sessions for names and revoke all sessions for email changes', async () => {
  const manager = await actor(); const customer = await actor('CUSTOMER');
  const update = (values: object) => api().patch(`${url}/${customer.id}`).set('Cookie', manager.cookie).set('Origin', origin).send(values);
  const name = await update({ displayName: 'Renamed', email: customer.email, expectedVersion: 0 });
  expect(name.status).toBe(200); expect(name.body.data.user.accountVersion).toBe(1);
  expect((await db.session.findUniqueOrThrow({ where: { id: customer.session.id } })).revokedAt).toBeNull();
  const email = `${randomUUID()}@example.test`;
  expect((await update({ displayName: 'Renamed', email: ` ${email.toUpperCase()} `, expectedVersion: 1 })).status).toBe(200);
  expect((await db.session.findUniqueOrThrow({ where: { id: customer.session.id } })).revokedAt).not.toBeNull();
  expect((await api().get('/api/v1/account/profile').set('Cookie', customer.cookie)).status).toBe(401);
  expect((await update({ displayName: 'Renamed', email, expectedVersion: 2 })).body.data.changed).toBe(false);
  expect((await update({ displayName: 'Lost', email, expectedVersion: 0 })).status).toBe(409);
  expect((await update({ displayName: 'Lost', email, expectedVersion: 2, role: 'OPERATOR' })).status).toBe(422);
  expect(await db.accountActivity.count({ where: { targetUserId: customer.id } })).toBe(2);
});

test('TEST-27 concurrent same-version changes have one winner and version exhaustion does not wrap', async () => {
  const manager = await actor(); const other = await actor(); const target = await actor('CUSTOMER');
  const responses = await Promise.all([status(manager, target.id, false), status(other, target.id, false)]);
  expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
  expect(await db.accountActivity.count({ where: { targetUserId: target.id } })).toBe(1);
  await db.user.update({ where: { id: target.id }, data: { accountVersion: 2147483647 } });
  expect((await status(manager, target.id, true, 2147483647)).body.error.code).toBe('ACCOUNT_VERSION_EXHAUSTED');
  expect((await status(manager, target.id, false, 2147483647)).body.data.changed).toBe(false);
});

test('TEST-28 search is literal and case insensitive; role/status filtering excludes Managers and deleted defaults', async () => {
  const manager = await actor(); const customer = await actor('CUSTOMER', 'Literal %_ Café'); const operator = await actor('OPERATOR', 'Other café');
  const get = (query = {}) => api().get(url).set('Cookie', manager.cookie).query(query);
  expect((await get({ q: '%_' })).body.data.items.map((u: {id: string}) => u.id)).toEqual([customer.id]);
  expect((await get({ q: customer.email.toUpperCase() })).body.data.items.map((u: {id: string}) => u.id)).toEqual([customer.id]);
  expect((await get({ q: 'CAFÉ', role: 'OPERATOR' })).body.data.items.map((u: {id: string}) => u.id)).toEqual([operator.id]);
  await db.user.update({ where: { id: customer.id }, data: { isActive: false, deletedAt: now() } });
  expect((await get({ q: customer.email })).body.data.items).toEqual([]);
  expect((await get({ status: 'DELETED', q: customer.email })).body.data.items[0].status).toBe('DELETED');
  for (const query of ['role=MANAGER', 'status=NON_DELETED', 'q=%20%20', 'limit=01', 'limit=101', 'q=a&q=b', 'unknown=x', 'cursor=abc=']) {
    expect((await api().get(`${url}?${query}`).set('Cookie', manager.cookie)).status, query).toBe(422);
  }
});

test('TEST-28 pagination preserves PostgreSQL microseconds/ties and binds filters, kind and Manager', async () => {
  const manager = await actor(); const other = await actor(); const name = randomUUID();
  const targets = await Promise.all([1, 2, 3].map(() => actor('CUSTOMER', name)));
  await db.$executeRaw`UPDATE users SET created_at = '2026-12-01T00:00:00.000001Z'::timestamptz WHERE id IN (${targets[0].id}::uuid,${targets[1].id}::uuid)`;
  await db.$executeRaw`UPDATE users SET created_at = '2026-12-01T00:00:00.000002Z'::timestamptz WHERE id = ${targets[2].id}::uuid`;
  const first = await api().get(url).set('Cookie', manager.cookie).query({ q: name, limit: 1 });
  const cursor = first.body.data.page.nextCursor;
  expect(first.body.data.items[0].id).toBe(targets[2].id);
  const seen = [targets[2].id]; let next = cursor;
  while (next) { const page = await api().get(url).set('Cookie', manager.cookie).query({ q: name, limit: 1, cursor: next }); expect(page.status).toBe(200); seen.push(page.body.data.items[0].id); next = page.body.data.page.nextCursor; }
  expect(new Set(seen).size).toBe(3);
  expect(seen.slice(1)).toEqual(targets.slice(0, 2).map(t => t.id).sort().reverse());
  const decoded = JSON.parse(Buffer.from(cursor, 'base64url').toString());
  for (const invalidDate of ['0000-01-01T00:00:00Z', '2026-02-30T00:00:00Z']) {
    const invalidCursor = Buffer.from(JSON.stringify({ ...decoded, lastAt: invalidDate })).toString('base64url');
    expect((await api().get(url).set('Cookie', manager.cookie).query({ q: name, cursor: invalidCursor })).status).toBe(422);
  }
  expect((await api().get(url).set('Cookie', other.cookie).query({ q: name, cursor })).status).toBe(422);
  expect((await api().get(url).set('Cookie', manager.cookie).query({ q: 'different', cursor })).status).toBe(422);
});

test('TEST-29 deactivate revokes sessions and reactivation never restores old sessions', async () => {
  const manager = await actor(); const customer = await actor('CUSTOMER');
  expect((await status(manager, customer.id, false)).status).toBe(200);
  expect((await api().post('/api/v1/auth/login').set('Origin', origin).send({ email: customer.email, password })).status).toBe(401);
  expect((await status(manager, customer.id, true, 1)).status).toBe(200);
  expect((await api().get('/api/v1/account/profile').set('Cookie', customer.cookie)).status).toBe(401);
  expect((await api().post('/api/v1/auth/login').set('Origin', origin).send({ email: customer.email, password })).status).toBe(200);
});

test.each(['WAITING', 'CALLED', 'SERVING'] as const)('TEST-29/30 protects active %s Customers without queue/session/audit mutation', async state => {
  const manager = await actor(); const customer = await actor('CUSTOMER'); const row = await entry(customer.id, state);
  const before = await db.user.findUniqueOrThrow({ where: { id: customer.id } });
  expect((await status(manager, customer.id, false)).body.error.code).toBe('CUSTOMER_HAS_ACTIVE_ENTRY');
  const deleted = await api().delete(`${url}/${customer.id}`).set('Cookie', manager.cookie).set('Origin', origin).send({ expectedVersion: 0 });
  expect(deleted.status).toBe(409);
  expect(await db.user.findUniqueOrThrow({ where: { id: customer.id } })).toEqual(before);
  expect(await db.queueEntry.findUniqueOrThrow({ where: { id: row.id } })).toEqual(row);
  expect((await db.session.findUniqueOrThrow({ where: { id: customer.session.id } })).revokedAt).toBeNull();
  expect(await db.accountActivity.count({ where: { targetUserId: customer.id } })).toBe(0);
});

test('TEST-30 soft deletion preserves service history and reserves email; deleted accounts cannot be restored', async () => {
  const manager = await actor(); const customer = await actor('CUSTOMER'); const row = await entry(customer.id, 'COMPLETED');
  const event = await db.queueEvent.create({ data: { entryId: row.id, actorId: customer.id, eventType: 'LEGACY', toStatus: 'COMPLETED' } });
  expect((await api().delete(`${url}/${customer.id}`).set('Cookie', manager.cookie).set('Origin', origin).send({ expectedVersion: 0 })).status).toBe(204);
  expect((await db.user.findUniqueOrThrow({ where: { id: customer.id } }))).toMatchObject({ isActive: false, deletedAt: now(), accountVersion: 1 });
  expect(await db.queueEntry.findUnique({ where: { id: row.id } })).toEqual(row);
  expect(await db.queueEvent.findUnique({ where: { id: event.id } })).toEqual(event);
  expect((await api().get(`${url}/${customer.id}`).set('Cookie', manager.cookie)).status).toBe(404);
  expect((await status(manager, customer.id, true, 1)).status).toBe(404);
  expect((await create(manager, creation({ email: customer.email }))).body.error.code).toBe('EMAIL_UNAVAILABLE');
  expect((await api().get('/api/v1/account/profile').set('Cookie', customer.cookie)).status).toBe(401);
});

test('TEST-35/36 audit insertion failure rolls back creation, assignments, updates, session revocation and deletion', async () => {
  const manager = await actor(); const customer = await actor('CUSTOMER');
  const broken = db.$extends({ query: { accountActivity: { create() { throw new Error('Injected audit failure'); } } } }) as unknown as PrismaClient;
  const email = `${randomUUID()}@example.test`;
  expect((await create(manager, creation({ email }), broken)).status).toBe(500);
  expect(await db.user.findUnique({ where: { email } })).toBeNull();
  const before = await db.user.findUnique({ where: { id: customer.id } });
  for (const action of ['status', 'email', 'delete']) {
    const base = `${url}/${customer.id}`;
    const call = action === 'status' ? api(broken).post(base + '/status').send({ isActive: false, expectedVersion: 0 }) :
      action === 'email' ? api(broken).patch(base).send({ displayName: 'Changed', email, expectedVersion: 0 }) : api(broken).delete(base).send({ expectedVersion: 0 });
    expect((await call.set('Cookie', manager.cookie).set('Origin', origin)).status).toBe(500);
    expect(await db.user.findUnique({ where: { id: customer.id } })).toEqual(before);
    expect((await db.session.findUniqueOrThrow({ where: { id: customer.session.id } })).revokedAt).toBeNull();
  }
});

test('TEST-37 Manager change snapshots are immutable safe values with no credentials', async () => {
  const manager = await actor(); const target = await actor('CUSTOMER');
  await status(manager, target.id, false);
  const event = await db.accountActivity.findFirstOrThrow({ where: { targetUserId: target.id } });
  expect(Object.keys(event.before as object).sort()).toEqual(['displayName', 'email', 'role', 'isActive', 'deletedAt', 'queueIds'].sort());
  await db.user.update({ where: { id: target.id }, data: { displayName: 'Later target' } });
  await db.user.update({ where: { id: manager.id }, data: { displayName: 'Later Manager' } });
  expect(await db.accountActivity.findUnique({ where: { id: event.id } })).toEqual(event);
  expect(JSON.stringify(event)).not.toContain(password);
  expect(JSON.stringify(event)).not.toContain(passwordHash);
});

test('TEST-43 private Manager requests enforce origin/content/query guards and expected-account isolation', async () => {
  const manager = await actor();
  expect((await api().post(url).set('Cookie', manager.cookie).send(creation())).status).toBe(403);
  expect((await api().post(url).set('Cookie', manager.cookie).set('Origin', origin).set('Content-Type', 'text/plain').send('text')).status).toBe(415);
  expect((await api().get(url).set('Cookie', manager.cookie).set('X-Expected-Account', randomUUID())).status).toBe(401);
  expect((await api().post(url + '?unknown=x').set('Cookie', manager.cookie).set('Origin', origin).send(creation())).status).toBe(422);
});

for (const operation of ['deactivate', 'delete'] as const) {
  test.each(['join-first', 'manager-first'] as const)(`TEST-31 ${operation} versus %s serializes on the Customer row`, async order => {
    const manager = await actor(); const customer = await actor('CUSTOMER');
    const queue = await db.queue.findUniqueOrThrow({ where: { code: 'R' } });
    let release!: () => void; let observed!: () => void;
    const barrier = new Promise<void>(resolve => { release = resolve; });
    const acquired = new Promise<void>(resolve => { observed = resolve; });
    const delayed = db.$extends({ query: {
      user: { async findUnique({ args, query }) {
        const value = await query(args);
        if (order === 'manager-first' && args.where.id === customer.id) { observed(); await barrier; }
        return value;
      } },
      queueEntry: { async findFirst({ args, query }) {
        const value = await query(args);
        if (order === 'join-first' && args.where?.customerId === customer.id) { observed(); await barrier; }
        return value;
      } },
    } }) as unknown as PrismaClient;
    const manage = (client: PrismaClient) => {
      const base = `${url}/${customer.id}`;
      const call = operation === 'delete' ? api(client).delete(base).send({ expectedVersion: 0 }) : api(client).post(base + '/status').send({ isActive: false, expectedVersion: 0 });
      return call.set('Cookie', manager.cookie).set('Origin', origin).then(result => result.status);
    };
    const join = (client: PrismaClient) => joinQueue(client, customer.id, queue.id, { partySize: 2 }).then(() => 201, (error: {status: number}) => error.status);
    const first = order === 'join-first' ? join(delayed) : manage(delayed);
    await acquired;
    const second = order === 'join-first' ? manage(db) : join(db);
    try {
      await expect.poll(async () => (await db.$queryRaw<{n: number}[]>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`)[0].n).toBeGreaterThan(0);
    } finally { release(); }
    const results = await Promise.all([first, second]);
    expect(results).toEqual(order === 'join-first' ? [201, 409] : [operation === 'delete' ? 204 : 200, 401]);
    expect(await db.queueEntry.count({ where: { customerId: customer.id, status: 'WAITING' } })).toBe(order === 'join-first' ? 1 : 0);
  });
}

test('TEST-32 a deactivated Operator cannot act again, and another assigned Operator finishes active service', async () => {
  const manager = await actor(); const a = await actor('OPERATOR'); const b = await actor('OPERATOR'); const customer = await actor('CUSTOMER');
  const row = await entry(customer.id, 'CALLED');
  await db.operatorQueueAssignment.createMany({ data: [{ operatorId: a.id, queueId: row.queueId }, { operatorId: b.id, queueId: row.queueId }] });
  expect((await status(manager, a.id, false)).status).toBe(200);
  const start = (cookie: string) => api().post(`/api/v1/operator/entries/${row.id}/start-service`).set('Cookie', cookie).set('Origin', origin).send({});
  expect((await start(a.cookie)).status).toBe(401);
  expect((await start(b.cookie)).status).toBe(200);
  expect((await api().post(`/api/v1/operator/entries/${row.id}/complete`).set('Cookie', b.cookie).set('Origin', origin).send({})).status).toBe(200);
  expect((await db.queueEntry.findUniqueOrThrow({ where: { id: row.id } })).counterId).toBe(row.counterId);
  expect((await db.queueEvent.findMany({ where: { entryId: row.id } })).map(e => e.actorId)).toEqual([b.id, b.id]);
});
