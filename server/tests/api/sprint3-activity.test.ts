import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { PrismaClient, Prisma, type AccountAction, type Role } from '@prisma/client';
import request from 'supertest';
import { afterAll, afterEach, expect, test } from 'vitest';
import { createApp } from '../../src/app.js';
import { testDatabaseUrl } from '../../src/infrastructure/test-database.js';

const db = new PrismaClient({ datasourceUrl: testDatabaseUrl(process.env.TEST_DATABASE_URL, undefined) });
const origin = 'http://127.0.0.1:5173';
const now = () => new Date('2026-12-11T03:00:00Z');
const url = '/api/v1/manager/activity';
const ids: string[] = [];
const api = (client = db) => request(createApp({ db: client, now, webOrigin: origin }));
async function actor(role: Role = 'MANAGER') {
  const user = await db.user.create({ data: { email: `${randomUUID()}@example.test`, displayName: `${role} fixture`, role, passwordHash: 'not-used-by-fixture-sessions' } }); ids.push(user.id);
  const token = randomBytes(32).toString('base64url');
  const session = await db.session.create({ data: { userId: user.id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date('2099-01-01') } });
  return { ...user, session, cookie: `qs_session=${token}` };
}
const snap = (email: string) => ({ displayName: 'Target snapshot', email, role: 'CUSTOMER', isActive: true, deletedAt: null, queueIds: [] });
async function event(manager: Awaited<ReturnType<typeof actor>>, target: Awaited<ReturnType<typeof actor>>, action: AccountAction = 'ACCOUNT_CREATED', at = '2026-12-10T01:00:00Z') {
  return db.accountActivity.create({ data: { actorId: manager.id, targetUserId: target.id, actorDisplayName: manager.displayName, actorEmail: manager.email,
    targetDisplayName: target.displayName, targetEmail: target.email, action, occurredAt: new Date(at), before: Prisma.JsonNull, after: snap(target.email) } });
}
const get = (cookie: string, query = {}, client = db) => api(client).get(url).set('Cookie', cookie).query(query);
afterEach(async () => {
  await db.accountActivity.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { targetUserId: { in: ids } }] } });
  await db.session.deleteMany({ where: { userId: { in: ids } } });
  await db.operatorQueueAssignment.deleteMany({ where: { operatorId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids.splice(0) } } });
});
afterAll(() => db.$disconnect());

test('TEST-38 only active Managers read logs; no application audit-write endpoint exists', async () => {
  expect((await api().get(url)).status).toBe(401);
  for (const role of ['CUSTOMER', 'OPERATOR'] as const) {
    const user = await actor(role);
    expect((await get(user.cookie)).status).toBe(403);
    expect((await get(user.cookie, { actorId: 'bad' })).status).toBe(403);
  }
  const manager = await actor(); const target = await actor('CUSTOMER'); const row = await event(manager, target);
  const before = await db.accountActivity.findMany({ where: { id: row.id } });
  for (const suffix of ['', `/${row.id}`]) for (const method of ['post', 'patch', 'delete'] as const) {
    expect((await api()[method](url + suffix).set('Cookie', manager.cookie).set('Origin', origin).send({})).status).toBe(404);
  }
  expect((await get(manager.cookie)).headers['cache-control']).toBe('no-store');
  expect(await db.accountActivity.findMany({ where: { id: row.id } })).toEqual(before);
  await db.user.update({ where: { id: manager.id }, data: { isActive: false } });
  expect((await get(manager.cookie)).status).toBe(401);
  await db.user.update({ where: { id: manager.id }, data: { deletedAt: now() } });
  expect((await get(manager.cookie)).status).toBe(401);
});

test('TEST-37 exact safe projection uses historical snapshots and strips unexpected JSON keys', async () => {
  const manager = await actor(); const target = await actor('CUSTOMER'); const row = await event(manager, target);
  await db.accountActivity.update({ where: { id: row.id }, data: { after: { ...snap(target.email), password: 'PRIVATE_PASSWORD_MARKER', passwordHash: 'PRIVATE_HASH_MARKER', nested: { token: 'PRIVATE_TOKEN_MARKER' } } } });
  await db.user.update({ where: { id: manager.id }, data: { displayName: 'Later Manager', email: `${randomUUID()}@example.test` } });
  await db.user.update({ where: { id: target.id }, data: { displayName: 'Later target', isActive: false, deletedAt: now() } });
  const result = await get(manager.cookie, { targetUserId: target.id });
  expect(result.status).toBe(200);
  const item = result.body.data.items[0];
  expect(Object.keys(item).sort()).toEqual(['id', 'action', 'occurredAt', 'actor', 'target', 'before', 'after'].sort());
  expect(item.actor).toEqual({ id: manager.id, displayName: manager.displayName, email: manager.email });
  expect(item.target).toEqual({ id: target.id, displayName: target.displayName, email: target.email });
  expect(item.before).toBeNull(); expect(item.after).toEqual(snap(target.email));
  expect(JSON.stringify(result.body)).not.toContain('PRIVATE_');
  expect(JSON.stringify(result.body)).not.toContain('passwordHash');
});

test('TEST-39 filters combine Manager/target/action, accept unknown IDs as empty, normalize UUID casing', async () => {
  const manager = await actor(); const other = await actor(); const a = await actor('CUSTOMER'); const b = await actor('CUSTOMER');
  const wanted = await event(manager, a, 'ACCOUNT_DEACTIVATED');
  await event(other, a, 'ACCOUNT_DEACTIVATED'); await event(manager, b, 'ACCOUNT_DEACTIVATED'); await event(manager, a, 'PROFILE_UPDATED');
  const result = await get(manager.cookie, { actorId: manager.id.toUpperCase(), targetUserId: a.id, action: 'ACCOUNT_DEACTIVATED' });
  expect(result.status).toBe(200); expect(result.body.data.items.map((item: {id: string}) => item.id)).toEqual([wanted.id]);
  expect(result.body.data.filters.actorId).toBe(manager.id);
  expect((await get(manager.cookie, { actorId: randomUUID() })).body.data.items).toEqual([]);
  expect((await get(manager.cookie, { targetUserId: randomUUID() })).body.data.items).toEqual([]);
  expect((await get(manager.cookie, { actorId: manager.id })).body.data.items).toHaveLength(3);
});

test('TEST-39 Bangkok dates use a half-open interval at exact microsecond boundaries', async () => {
  const manager = await actor(); const target = await actor('CUSTOMER');
  const values = ['2026-12-09T16:59:59.999999Z', '2026-12-09T17:00:00Z', '2026-12-10T16:59:59.999999Z', '2026-12-10T17:00:00Z'];
  const rows = [];
  for (const at of values) {
    const row = await event(manager, target);
    await db.$executeRaw`UPDATE account_activities SET occurred_at = ${at}::timestamptz WHERE id = ${row.id}::uuid`; rows.push(row);
  }
  const result = await get(manager.cookie, { targetUserId: target.id, fromDate: '2026-12-10', toDate: '2026-12-10' });
  expect(result.body.data.items.map((item: {id: string}) => item.id).sort()).toEqual([rows[1].id, rows[2].id].sort());
  expect(result.body.data.filters).toMatchObject({ timezone: 'Asia/Bangkok', startInclusive: '2026-12-09T17:00:00.000Z', endExclusive: '2026-12-10T17:00:00.000Z' });
  expect((await get(manager.cookie, { targetUserId: target.id })).body.data.items).toHaveLength(4);
});

test('TEST-39 rejects malformed/repeated/unknown queries and calendar/range/limit boundaries', async () => {
  const manager = await actor();
  for (const query of ['actorId=bad', 'targetUserId=bad', 'action=LOGIN', 'action=account_created', 'limit=0', 'limit=01', 'limit=101', 'limit=1.5', 'cursor=abc=',
    'fromDate=2026-12-01', 'toDate=2026-12-01', 'fromDate=2025-02-29&toDate=2025-03-01', 'fromDate=2026-12-11&toDate=2026-12-10', 'fromDate=2026-12-12&toDate=2026-12-12',
    'fromDate=2024-01-01&toDate=2025-01-01', 'fromDate=1999-01-01&toDate=1999-01-01', 'action=PROFILE_UPDATED&action=ACCOUNT_CREATED', 'unknown=x', '__proto__=x']) {
    const result = await api().get(url + '?' + query).set('Cookie', manager.cookie);
    expect(result.status, query).toBe(422); expect(result.body.error.code).toBe('VALIDATION_ERROR');
  }
  for (const dates of [{ fromDate: '2024-01-01', toDate: '2024-12-31' }, { fromDate: '2024-02-29', toDate: '2024-02-29' }]) {
    expect((await get(manager.cookie, dates)).status).toBe(200);
  }
  const polluted = `${url}?${Array.from({length:1002}, () => 'limit=1').join('&')}`;
  expect((await api().get(polluted).set('Cookie', manager.cookie)).status).toBe(422);
});

test('TEST-39 precise tied keyset pages bind kind, actor and filters without duplicates', async () => {
  const manager = await actor(); const other = await actor(); const target = await actor('CUSTOMER');
  const rows = [];
  for (let i = 0; i < 27; i++) {
    const row = await event(manager, target); rows.push(row);
    await db.$executeRaw`UPDATE account_activities SET occurred_at = ${i === 26 ? '2026-12-10T00:00:00.000002Z' : '2026-12-10T00:00:00.000001Z'}::timestamptz WHERE id = ${row.id}::uuid`;
  }
  const first = await get(manager.cookie, { targetUserId: target.id, limit: 1 }); const cursor = first.body.data.page.nextCursor;
  expect(first.body.data.items[0].id).toBe(rows[26].id);
  const seen: string[] = []; let next: string | null = null;
  do {
    const result = await get(manager.cookie, { targetUserId: target.id, limit: 5, ...(next ? { cursor: next } : {}) });
    expect(result.status).toBe(200); seen.push(...result.body.data.items.map((item: {id: string}) => item.id)); next = result.body.data.page.nextCursor;
  } while (next);
  expect(seen).toEqual([rows[26].id, ...rows.slice(0, 26).map(row => row.id).sort().reverse()]);
  expect(new Set(seen).size).toBe(27);
  for (const [cookie, query] of [[other.cookie, { targetUserId: target.id, cursor }], [manager.cookie, { action: 'ACCOUNT_CREATED', cursor }]] as const) expect((await get(cookie, query)).status).toBe(422);
  const decoded = JSON.parse(Buffer.from(cursor, 'base64url').toString());
  for (const patch of [{ kind: 'managed-users' }, { v: 2 }, { lastAt: '0000-01-01T00:00:00Z' }, { lastAt: '2026-02-30T00:00:00Z' }, { lastId: 'bad' }, { extra: true }]) {
    const tampered = Buffer.from(JSON.stringify({ ...decoded, ...patch })).toString('base64url');
    expect((await get(manager.cookie, { targetUserId: target.id, cursor: tampered })).status).toBe(422);
  }
});

test('TEST-35/36 effective Manager mutations appear exactly once; no-op, failure and own profile edits do not', async () => {
  const manager = await actor();
  const email = `${randomUUID()}@example.test`;
  const values = { displayName: 'New target', email, role: 'CUSTOMER', password: 'Synthetic password 2026', confirmPassword: 'Synthetic password 2026' };
  const created = await api().post('/api/v1/manager/users').set('Cookie', manager.cookie).set('Origin', origin).send(values);
  expect(created.status).toBe(201); const targetId = created.body.data.id; ids.push(targetId);
  const status = (active: boolean, version: number, client = db) => api(client).post(`/api/v1/manager/users/${targetId}/status`).set('Cookie', manager.cookie).set('Origin', origin).send({ isActive: active, expectedVersion: version });
  expect((await status(false, 0)).status).toBe(200);
  expect((await status(false, 1)).body.data.changed).toBe(false);
  expect((await status(true, 0)).status).toBe(409);
  const broken = db.$extends({ query: { accountActivity: { create() { throw new Error('Injected audit failure'); } } } }) as unknown as PrismaClient;
  expect((await status(true, 1, broken)).status).toBe(500);
  expect((await db.user.findUniqueOrThrow({ where: { id: targetId } })).isActive).toBe(false);
  expect((await status(true, 1)).status).toBe(200);
  expect((await api().patch(`/api/v1/manager/users/${targetId}`).set('Cookie', manager.cookie).set('Origin', origin).send({ displayName: 'Updated target', email, expectedVersion: 2 })).status).toBe(200);
  expect((await api().delete(`/api/v1/manager/users/${targetId}`).set('Cookie', manager.cookie).set('Origin', origin).send({ expectedVersion: 3 })).status).toBe(204);
  expect((await api().patch('/api/v1/account/profile').set('Cookie', manager.cookie).set('Origin', origin).send({ displayName: 'Own name', expectedVersion: 0 })).status).toBe(200);
  const items = (await get(manager.cookie, { targetUserId: targetId })).body.data.items;
  expect(items).toHaveLength(5);
  expect(items.map((item: {action: string}) => item.action).sort()).toEqual(['ACCOUNT_CREATED', 'ACCOUNT_DEACTIVATED', 'ACCOUNT_ACTIVATED', 'PROFILE_UPDATED', 'ACCOUNT_DELETED'].sort());
  expect(items.find((item: {action: string}) => item.action === 'ACCOUNT_CREATED').before).toBeNull();
});

test('TEST-40 activity is read-only and persists across fresh client/app connections after deletion', async () => {
  const manager = await actor(); const target = await actor('CUSTOMER'); await event(manager, target);
  await db.user.update({ where: { id: target.id }, data: { isActive: false, deletedAt: now() } });
  const before = await db.accountActivity.findMany({ where: { targetUserId: target.id } });
  const first = await get(manager.cookie, { targetUserId: target.id });
  const fresh = new PrismaClient({ datasourceUrl: testDatabaseUrl(process.env.TEST_DATABASE_URL, undefined) });
  try {
    const second = await get(manager.cookie, { targetUserId: target.id }, fresh);
    expect(second.body).toEqual(first.body);
    expect(await fresh.accountActivity.findMany({ where: { targetUserId: target.id } })).toEqual(before);
  } finally { await fresh.$disconnect(); }
});

test('TEST-37 malformed historical snapshots fail safely instead of exposing arbitrary JSON', async () => {
  const manager = await actor(); const target = await actor('CUSTOMER'); const row = await event(manager, target);
  await db.accountActivity.update({ where: { id: row.id }, data: { after: { ...snap(target.email), role: ['CUSTOMER'], token: 'PRIVATE_TOKEN_MARKER' } } });
  const result = await get(manager.cookie, { targetUserId: target.id });
  expect(result.status).toBe(500); expect(result.body.error.code).toBe('INTERNAL_ERROR');
  expect(JSON.stringify(result.body)).not.toContain('PRIVATE_');
});

test('TEST-40 persisted events survive an actual API process restart with the same PostgreSQL database', async () => {
  const { spawn } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const manager = await actor(); const target = await actor('CUSTOMER'); await event(manager, target);
  async function server() {
    const code = `import { createApp } from ${JSON.stringify(new URL('../../src/app.ts', import.meta.url).href)};
      const server=createApp().listen(0,'127.0.0.1',()=>console.log(server.address().port));
      process.on('SIGTERM',()=>server.close(()=>process.exit(0)));`;
    const child = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '--eval', code], {
      cwd: fileURLToPath(new URL('../../', import.meta.url)), stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, DATABASE_URL: testDatabaseUrl(process.env.TEST_DATABASE_URL, undefined), NODE_ENV: 'test' },
    });
    const port = await new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => { child.kill(); reject(new Error('API startup timed out')); }, 8000);
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', () => { clearTimeout(timer); reject(new Error('API exited before startup')); });
      child.stdout.once('data', chunk => { clearTimeout(timer); resolve(Number(String(chunk).trim())); });
    });
    return { pid: child.pid, async read() {
      const response = await fetch(`http://127.0.0.1:${port}${url}?targetUserId=${target.id}`, { headers: { Cookie: manager.cookie } });
      expect(response.status).toBe(200); return (await response.json()).data.items;
    }, async stop() {
      if (child.exitCode !== null) return;
      const stopped = new Promise<void>(resolve => child.once('exit', () => resolve())); child.kill('SIGTERM'); await stopped;
    } };
  }
  const first = await server(); let before: unknown;
  try { before = await first.read(); } finally { await first.stop(); }
  const second = await server();
  try { expect(second.pid).not.toBe(first.pid); expect(await second.read()).toEqual(before); }
  finally { await second.stop(); }
}, 15000);
