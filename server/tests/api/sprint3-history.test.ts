import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { PrismaClient, type Role } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createApp } from '../../src/app.js';
import { testDatabaseUrl } from '../../src/infrastructure/test-database.js';

const db = new PrismaClient({ datasourceUrl: testDatabaseUrl(process.env.TEST_DATABASE_URL, undefined) });
const now = () => new Date('2025-01-01T18:00:00Z');
const api = () => request(createApp({ db, now }));
const url = '/api/v1/customer/history';
const users: string[] = [];
const queueId = randomUUID();
const code = randomUUID().slice(0, 8).toUpperCase();
let sequence = 0;
async function loginAs(role: Role) {
  const user = await db.user.create({ data: { role, email: `${randomUUID()}@example.test`, displayName: 'Fixture', passwordHash: 'unused' } });
  users.push(user.id);
  const token = randomBytes(32).toString('base64url');
  await db.session.create({ data: { userId: user.id, expiresAt: new Date('2099-01-01'), tokenHash: createHash('sha256').update(token).digest('hex') } });
  return { id: user.id, cookie: `qs_session=${token}` };
}
async function visit(customerId: string, status: 'COMPLETED' | 'CANCELLED' | 'NO_SHOW' | 'WAITING', joined: string, outcome?: string) {
  const id = randomUUID();
  const number = ++sequence;
  await db.$executeRaw`INSERT INTO queue_entries (id, queue_id, customer_id, sequence, display_number, party_size, status, joined_at, completed_at, cancelled_at, no_show_at)
    VALUES (${id}::uuid, ${queueId}::uuid, ${customerId}::uuid, ${number}, ${code + '-' + number}, 2, ${status}::"EntryStatus", ${joined}::timestamptz,
    ${status === 'COMPLETED' ? outcome ?? null : null}::timestamptz, ${status === 'CANCELLED' ? outcome ?? null : null}::timestamptz, ${status === 'NO_SHOW' ? outcome ?? null : null}::timestamptz)`;
  return id;
}
beforeAll(() => db.queue.create({ data: { id: queueId, code, name: 'History café' } }));
afterAll(async () => {
  await db.queueEvent.deleteMany({ where: { entry: { queueId } } });
  await db.queueEntry.deleteMany({ where: { queueId } });
  await db.serviceCounter.deleteMany({ where: { queueId } });
  await db.queue.delete({ where: { id: queueId } });
  await db.session.deleteMany({ where: { userId: { in: users } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

test('TEST-16 gates roles, owns every row and rejects selector parameters', async () => {
  expect((await api().get(url)).status).toBe(401);
  for (const role of ['OPERATOR', 'MANAGER'] as const) {
    expect((await api().get(url).set('Cookie', (await loginAs(role)).cookie)).status).toBe(403);
  }
  const customer = await loginAs('CUSTOMER');
  const other = await loginAs('CUSTOMER');
  await visit(other.id, 'COMPLETED', '2024-12-30Z');
  await visit(customer.id, 'WAITING', '2024-12-30Z');
  expect((await api().get(url).set('Cookie', customer.cookie)).body.data?.items).toEqual([]);
  for (const key of ['customerId', 'entryId']) {
    expect((await api().get(url).query({ [key]: other.id }).set('Cookie', customer.cookie)).status).toBe(422);
  }
});

test('TEST-17/18 projects exact safe fields and applies Bangkok outcome boundaries at microsecond precision', async () => {
  const customer = await loginAs('CUSTOMER');
  const joined = '2024-12-29T00:00:00Z';
  const start = await visit(customer.id, 'COMPLETED', joined, '2024-12-31T17:00:00Z');
  const end = await visit(customer.id, 'CANCELLED', joined, '2025-01-01T16:59:59.999999Z');
  const missing = await visit(customer.id, 'NO_SHOW', joined);
  await visit(customer.id, 'NO_SHOW', joined, '2025-01-01T17:00:00Z');
  await visit(customer.id, 'COMPLETED', joined, '2024-12-31T16:59:59.999999Z');
  const get = (query = {}) => api().get(url).query(query).set('Cookie', customer.cookie);
  const all = await get();
  expect(all.status).toBe(200);
  expect(all.body.data.items).toContainEqual(expect.objectContaining({ id: missing, terminalAt: null }));
  const filtered = await get({ fromDate: '2025-01-01', toDate: '2025-01-01' });
  expect(filtered.body.data.filters).toMatchObject({ timezone: 'Asia/Bangkok', startInclusive: '2024-12-31T17:00:00.000Z', endExclusive: '2025-01-01T17:00:00.000Z' });
  expect(filtered.body.data.items.map((item: {id: string}) => item.id).sort()).toEqual([start, end].sort());
  const item = filtered.body.data.items.find((item: {id: string}) => item.id === start);
  expect(item).toEqual({ id: start, displayNumber: expect.stringMatching(code), queueCode: code, queueName: 'History café', partySize: 2, status: 'COMPLETED', joinedAt: '2024-12-29T00:00:00.000Z', terminalAt: '2024-12-31T17:00:00.000Z' });
});

test('TEST-19 rejects malformed filters and accepts leap day, 366 days and Bangkok today', async () => {
  const { cookie } = await loginAs('CUSTOMER');
  for (const query of ['status=WAITING', 'status=completed', 'status=NO_SHOW&status=COMPLETED', 'limit=01', 'limit=101', 'limit=0', 'cursor=abc=', 'fromDate=2024-01-01', 'fromDate=2023-02-29&toDate=2023-03-01', 'fromDate=2024-01-01&toDate=2025-01-01', 'fromDate=2025-01-03&toDate=2025-01-03', 'fromDate=2025-01-02&toDate=2025-01-01']) {
    const result = await api().get(`${url}?${query}`).set('Cookie', cookie);
    expect(result.status, query).toBe(422);
    expect(result.body.error.code).toBe('VALIDATION_ERROR');
  }
  for (const [fromDate, toDate] of [['2024-02-29', '2024-02-29'], ['2024-01-01', '2024-12-31'], ['2025-01-02', '2025-01-02']]) {
    expect((await api().get(url).query({ fromDate, toDate }).set('Cookie', cookie)).status).toBe(200);
  }
});

test('TEST-20/21 pages exact timestamp ties and microseconds without changing rows across app instances', async () => {
  const customer = await loginAs('CUSTOMER');
  const older = await visit(customer.id, 'COMPLETED', '2024-12-29T00:00:00.000001Z');
  const ties = await Promise.all([1, 2].map(() => visit(customer.id, 'COMPLETED', '2024-12-29T00:00:00.000002Z')));
  const active = await visit(customer.id, 'WAITING', '2024-12-31T00:00:00Z');
  const before = await db.queueEntry.findMany({ where: { customerId: customer.id }, orderBy: { id: 'asc' } });
  const seen: string[] = [];
  let cursor: string | null = null;
  let firstCursor: string | null = null;
  for (let page = 0; page < 3; page++) {
    const result = await api().get(url).set('Cookie', customer.cookie).query({ limit: 1, ...(cursor ? { cursor } : {}) });
    expect(result.status).toBe(200);
    seen.push(result.body.data.items[0].id);
    cursor = result.body.data.page.nextCursor;
    if (!page) {
      firstCursor = cursor;
      expect(JSON.parse(Buffer.from(cursor!, 'base64url').toString()).lastAt).toBe('2024-12-29T00:00:00.000002Z');
      expect((await api().get(url).set('Cookie', customer.cookie).query({ cursor, status: 'COMPLETED' })).status).toBe(422);
      const decoded = JSON.parse(Buffer.from(cursor!, 'base64url').toString());
      const wrongKind = Buffer.from(JSON.stringify({ ...decoded, kind: 'managed-users' })).toString('base64url');
      expect((await api().get(url).set('Cookie', customer.cookie).query({ cursor: wrongKind })).status).toBe(422);
      const other = await loginAs('CUSTOMER');
      expect((await api().get(url).set('Cookie', other.cookie).query({ cursor })).status).toBe(422);
    }
  }
  expect(seen).toEqual([...ties.sort().reverse(), older]);
  expect(cursor).toBeNull();
  expect(await db.queueEntry.findMany({ where: { customerId: customer.id }, orderBy: { id: 'asc' } })).toEqual(before);
  await db.queueEntry.update({ where: { id: active }, data: { status: 'CANCELLED', cancelledAt: now() } });
  const next = await api().get(url).set('Cookie', customer.cookie).query({ cursor: firstCursor });
  expect(next.status).toBe(200);
  expect(next.body.data.items.map((item: { id: string }) => item.id)).toEqual(seen.slice(1));
  const refreshed = await api().get(url).set('Cookie', customer.cookie);
  expect(refreshed.body.data.items[0].id).toBe(active);
});

test('history rejects unknown and repeated parameters beyond the Express parser limit', async () => {
  const { cookie } = await loginAs('CUSTOMER');
  const padding = '&'.repeat(1100);
  for (const [query, field, message] of [
    [padding + 'customerId=forged', 'customerId', 'Unknown query parameter.'],
    [padding + 'entryId=forged', 'entryId', 'Unknown query parameter.'],
    ['status=COMPLETED&' + padding + 'status=CANCELLED', 'status', 'Supply this parameter only once.'],
  ]) {
    const response = await api().get(`${url}?${query}`).set('Cookie', cookie);
    expect(response.status, field).toBe(422);
    expect(response.body.error).toMatchObject({ code: 'VALIDATION_ERROR', details: { fields: { [field]: message } } });
  }
});

test('a read tied to an obsolete identity cannot return records for the replacement session', async () => {
  const old = await loginAs('CUSTOMER');
  const replacement = await loginAs('CUSTOMER');
  await visit(replacement.id, 'COMPLETED', '2024-12-30T00:00:00Z');
  const bound = await api().get(url).set('Cookie', replacement.cookie).set('X-Expected-Account', old.id);
  expect(bound.status).toBe(401);
  expect(bound.body).not.toHaveProperty('data');
  const own = await api().get(url).set('Cookie', replacement.cookie).set('X-Expected-Account', replacement.id);
  expect(own.status).toBe(200);
  expect(own.body.data.items).toHaveLength(1);
});

test('TEST-17 exact history envelope and all outcome timestamps exclude active statuses and staff events', async () => {
  const { id, cookie } = await loginAs('CUSTOMER');
  const joinedAt = '2024-12-29T00:00:00.000Z';
  const outcomeTimes = {
    completedAt: new Date('2024-12-30T01:00:00Z'),
    cancelledAt: new Date('2024-12-30T02:00:00Z'),
    noShowAt: new Date('2024-12-30T03:00:00Z'),
  };
  const terminal = await Promise.all(([
    ['COMPLETED', outcomeTimes.completedAt], ['CANCELLED', outcomeTimes.cancelledAt], ['NO_SHOW', outcomeTimes.noShowAt],
  ] as const).map(async ([status, terminalAt]) => {
    const entryId = await visit(id, status, joinedAt);
    const entry = await db.queueEntry.update({ where: { id: entryId }, data: outcomeTimes });
    await db.queueEvent.create({ data: { entryId, fromStatus: 'WAITING', toStatus: status, eventType: status, reason: 'Staff-only evidence fixture' } });
    return { id: entryId, displayNumber: entry.displayNumber, queueCode: code, queueName: 'History café', partySize: 2, status, joinedAt, terminalAt: terminalAt.toISOString() };
  }));
  const legacy = await visit(id, 'NO_SHOW', joinedAt);
  const legacyRow = await db.queueEntry.findUniqueOrThrow({ where: { id: legacy } });
  const items = [...terminal, {
    id: legacy, displayNumber: legacyRow.displayNumber, queueCode: code, queueName: 'History café',
    partySize: 2, status: 'NO_SHOW', joinedAt, terminalAt: null,
  }].sort((left, right) => right.id.localeCompare(left.id));
  const active = await visit(id, 'WAITING', '2024-12-31T00:00:00Z');
  const counter = await db.serviceCounter.create({ data: { queueId, code, name: 'History test counter' } });
  for (const status of ['WAITING', 'CALLED', 'SERVING'] as const) {
    await db.queueEntry.update({ where: { id: active }, data: { status, counterId: status === 'WAITING' ? null : counter.id } });
    const result = await api().get(url).set('Cookie', cookie);
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ data: {
      asOf: now().toISOString(),
      filters: { status: null, fromDate: null, toDate: null, timezone: 'Asia/Bangkok', startInclusive: null, endExclusive: null },
      items, page: { limit: 25, hasMore: false, nextCursor: null },
    } });
  }
});

test.each(['COMPLETED', 'CANCELLED', 'NO_SHOW'] as const)('TEST-18 %s filters exact Bangkok outcome boundaries', async status => {
  const { id, cookie } = await loginAs('CUSTOMER');
  const joined = '2024-12-29T00:00:00Z';
  await visit(id, status, joined);
  await visit(id, status, joined, '2024-12-31T16:59:59.999999Z');
  const inclusive = await visit(id, status, joined, '2024-12-31T17:00:00Z');
  const beforeEnd = await visit(id, status, joined, '2025-01-01T16:59:59.999999Z');
  await visit(id, status, joined, '2025-01-01T17:00:00Z');
  await visit(id, status === 'COMPLETED' ? 'CANCELLED' : 'COMPLETED', joined, '2024-12-31T17:00:00Z');
  const response = await api().get(url).query({ status, fromDate: '2025-01-01', toDate: '2025-01-01' }).set('Cookie', cookie);
  expect(response.status).toBe(200);
  expect(response.body.data.filters).toEqual({
    status, fromDate: '2025-01-01', toDate: '2025-01-01', timezone: 'Asia/Bangkok',
    startInclusive: '2024-12-31T17:00:00.000Z', endExclusive: '2025-01-01T17:00:00.000Z',
  });
  expect(response.body.data.items.map((item: {id: string}) => item.id).sort()).toEqual([inclusive, beforeEnd].sort());
});

test('TEST-19 and TEST-20 validate individual query fields and decoded cursors', async () => {
  const { id, cookie } = await loginAs('CUSTOMER');
  for (const [query, field, message] of [
    ['toDate=2025-01-01', 'fromDate', 'Enter a start date.'],
    ['fromDate=2025-01-01', 'toDate', 'Enter an end date.'],
    ['fromDate=2025-01-01&fromDate=2025-01-01', 'fromDate', 'Supply this parameter only once.'],
    ['toDate=2025-01-01&toDate=2025-01-01', 'toDate', 'Supply this parameter only once.'],
    ['limit=1&limit=1', 'limit', 'Supply this parameter only once.'],
    ['cursor=a&cursor=a', 'cursor', 'Supply this parameter only once.'],
    ['limit=%2B25', 'limit', 'Use an integer from 1 to 100.'],
    ['status=CALLED', 'status', 'Choose a terminal outcome.'],
    ['fromDate=2025-01-01&toDate=2025-01-03', 'toDate', 'Enter a date no later than today in Bangkok.'],
  ]) {
    const result = await api().get(`${url}?${query}`).set('Cookie', cookie);
    expect(result.status).toBe(422);
    expect(result.body.error.details).toEqual({ fields: { [field]: message } });
  }

  await visit(id, 'COMPLETED', '2024-12-29T00:00:00Z', '2025-01-01T00:00:00Z');
  await visit(id, 'COMPLETED', '2024-12-29T00:00:00Z', '2025-01-01T00:00:00Z');
  const filters = { fromDate: '2025-01-01', toDate: '2025-01-01' };
  const get = (query: Record<string, string | number>) => api().get(url).query(query).set('Cookie', cookie);
  const first = await get({ ...filters, limit: 1 });
  const cursor = first.body.data.page.nextCursor;
  const key = JSON.parse(Buffer.from(cursor, 'base64url').toString());
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  for (const invalid of [
    Buffer.from('{').toString('base64url'),
    encode({ ...key, v: 2 }), encode({ ...key, extra: true }),
    encode({ ...key, filtersHash: '0' }), encode({ ...key, lastId: 'invalid' }),
    encode({ ...key, lastAt: '2024-02-30T00:00:00.000001Z' }),
    encode({ ...key, lastAt: '2024-12-29T00:00:00.0000001Z' }),
  ]) {
    const result = await get({ ...filters, cursor: invalid });
    expect(result.status).toBe(422);
    expect(result.body.error.details).toEqual({ fields: { cursor: 'Use a valid cursor for these history filters.' } });
  }
  const changed = await get({ ...filters, toDate: '2025-01-02', cursor });
  expect(changed.status).toBe(422);
  expect(changed.body.error.details).toEqual({ fields: { cursor: 'Use a valid cursor for these history filters.' } });
});

test('TEST-20 bounds each page and orders more than 100 tied visits at limits 1, 25 and 100', async () => {
  const { id, cookie } = await loginAs('CUSTOMER');
  const firstSequence = sequence + 1;
  sequence += 103;
  await db.$executeRaw`
    INSERT INTO queue_entries (id, queue_id, customer_id, sequence, display_number, party_size, status, joined_at)
    SELECT gen_random_uuid(), ${queueId}::uuid, ${id}::uuid, seq, ${code} || '-' || seq, 2, 'COMPLETED',
      TIMESTAMPTZ '2024-12-29T00:00:00Z' + ((seq % 3) * INTERVAL '1 microsecond')
    FROM generate_series(${firstSequence}::int, ${sequence}::int) AS seq`;
  const ordered = await db.queueEntry.findMany({ where: { customerId: id }, orderBy: [{ joinedAt: 'desc' }, { id: 'desc' }], select: { id: true } });
  for (const limit of [1, 25, 100]) {
    let cursor: string | null = null;
    for (let start = 0; start < ordered.length; start += limit) {
      const response = await api().get(url).set('Cookie', cookie).query({ limit, ...(cursor ? { cursor } : {}) });
      expect(response.status).toBe(200);
      expect(response.body.data.items.map((item: {id: string}) => ({ id: item.id }))).toEqual(ordered.slice(start, start + limit));
      const hasMore = start + limit < ordered.length;
      expect(response.body.data.page).toEqual({ limit, hasMore, nextCursor: hasMore ? expect.any(String) : null });
      cursor = response.body.data.page.nextCursor;
    }
  }
});

test('TEST-21 history leaves exact latest/current ETA, entries, queue sequences, counters and audit rows unchanged', async () => {
  const { id, cookie } = await loginAs('CUSTOMER');
  const active = await visit(id, 'WAITING', '2025-01-01T17:50:00Z');
  const previous = await visit(id, 'COMPLETED', '2025-01-01T16:00:00Z', '2025-01-01T16:10:00Z');
  await visit(id, 'CANCELLED', '2025-01-01T16:00:00Z', '2025-01-01T16:10:00Z');
  await db.queueEvent.create({ data: { entryId: previous, actorId: id, eventType: 'COMPLETED', fromStatus: 'SERVING', toStatus: 'COMPLETED' } });
  const entryUrl = '/api/v1/customer/entries';
  async function snapshot() {
    const latest = await api().get(entryUrl + '/latest').set('Cookie', cookie);
    const current = await api().get(entryUrl + '/' + active).set('Cookie', cookie);
    expect(latest.status).toBe(200);
    expect(current.status).toBe(200);
    expect(latest.body.data).toMatchObject({ id: active, status: 'WAITING', position: expect.any(Number), estimatedWaitMinutes: expect.any(Number) });
    expect(current.body.data).toEqual(latest.body.data);
    return {
      latest: latest.body, current: current.body,
      entries: await db.queueEntry.findMany({ where: { queueId }, orderBy: { id: 'asc' } }),
      queue: await db.queue.findUniqueOrThrow({ where: { id: queueId } }),
      counters: await db.serviceCounter.findMany({ where: { queueId }, orderBy: { id: 'asc' } }),
      audit: await db.queueEvent.findMany({ where: { entry: { queueId } }, orderBy: { id: 'asc' } }),
    };
  }
  const before = await snapshot();
  const first = await api().get(url).set('Cookie', cookie).query({ limit: 1 });
  expect(first.status).toBe(200);
  const next = await api().get(url).set('Cookie', cookie).query({ limit: 1, cursor: first.body.data.page.nextCursor });
  expect(next.status).toBe(200);
  const filtered = await api().get(url).set('Cookie', cookie).query({ status: 'COMPLETED', fromDate: '2025-01-01', toDate: '2025-01-01' });
  expect(filtered.body.data.items.map((item: {id: string}) => item.id)).toEqual([previous]);
  expect(await snapshot()).toEqual(before);
});
