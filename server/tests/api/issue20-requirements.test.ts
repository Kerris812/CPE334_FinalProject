import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { createApp } from '../../src/app.js';
import { db, fixture, origin, setup, type Fixture } from '../support/queue-fixture.js';

const asOf = new Date('2035-01-01T10:00:00Z');
const minute = 60_000;
const ago = (minutes: number) => new Date(asOf.getTime() - minutes * minute);
const app = createApp({ db, webOrigin: origin, now: () => asOf });
let f: Fixture;
beforeAll(setup);
beforeEach(async () => {
  f = await fixture();
  await alignSession(f.customer);
});
afterEach(async () => { await f.clean(); });
afterAll(() => db.$disconnect());

// The application uses the injected read clock to validate sessions as well.
async function alignSession(actor: { id: string }) {
  await db.session.updateMany({ where: { userId: actor.id }, data: { expiresAt: new Date(asOf.getTime() + 60 * minute) } });
}

function get(path: string, actor?: { cookie: string }) {
  const call = request(app).get('/api/v1' + path);
  return actor ? call.set('Cookie', actor.cookie) : call;
}

async function assign(actor: { id: string }, ...queues: { id: string }[]) {
  await alignSession(actor);
  await db.operatorQueueAssignment.createMany({ data: queues.map(queue => ({ operatorId: actor.id, queueId: queue.id })) });
}

async function history(duration: number, sequence: bigint, completedAt = ago(30), queue = f.queue) {
  const row = await f.entry('COMPLETED', await f.actor(), queue, sequence);
  await db.queueEntry.update({ where: { id: row.id }, data: {
    joinedAt: new Date(completedAt.getTime() - (duration + 5) * minute),
    calledAt: new Date(completedAt.getTime() - (duration + 1) * minute),
    servingAt: new Date(completedAt.getTime() - duration * minute),
    completedAt,
  } });
}

test('S2-TEST-09: dashboard is private and an unassigned operator receives empty scope', async () => {
  const operator = await f.actor('OPERATOR');
  await alignSession(operator);
  expect((await get('/operator/dashboard')).status).toBe(401);
  expect((await get('/operator/dashboard', f.customer)).status).toBe(403);
  const empty = await get('/operator/dashboard', operator);
  expect(empty.status).toBe(200);
  expect(empty.headers['cache-control']).toBe('no-store');
  expect(empty.body.data).toEqual({ asOf: asOf.toISOString(), queues: [], counters: [] });
});

test('S2-TEST-09: assigned dashboard lists FIFO waiters and only dedicated in-scope counters', async () => {
  const a = await f.actor('OPERATOR');
  const b = await f.actor('OPERATOR');
  const rOnly = await f.actor('OPERATOR');
  const s = await f.useS();
  await assign(a, s, f.queue);
  await assign(b, f.queue, s);
  await assign(rOnly, f.queue);
  const tail = await f.entry('WAITING', f.customer, f.queue, 9n);
  const head = await f.entry('WAITING', await f.actor(), f.queue, 3n);
  await f.entry('CANCELLED', await f.actor(), f.queue, 2n);
  const occupied = await f.entry('SERVING', await f.actor(), s);
  await db.queueEntry.update({ where: { id: occupied.id }, data: { calledAt: ago(3), servingAt: ago(2) } });
  for (const actor of [a, b, rOnly]) {
    const scoped = actor === rOnly;
    const response = await get('/operator/dashboard', actor);
    expect(response.status).toBe(200);
    expect(response.body.data.queues.map((row: { code: string }) => row.code)).toEqual(scoped ? ['R'] : ['R', 'S']);
    expect(response.body.data.queues[0]).toMatchObject({
      id: f.queue.id, name: f.queue.name, state: 'OPEN', waitingCount: 2, activeEntries: [], nextWaitingEstimatedWaitMinutes: 0,
      waitingEntries: [head, tail].map(({ id, displayNumber, partySize, status }) => ({ id, displayNumber, partySize, status })),
    });
    const counters = response.body.data.counters;
    expect(counters.map((row: { code: string }) => row.code)).toEqual(scoped ? ['R'] : ['R', 'S']);
    expect(counters[0]).toEqual({ id: f.counterId, code: 'R', name: 'Counter R', eligibleQueueIds: [f.queue.id], busy: false, occupant: null });
    if (!scoped) {
      expect(response.body.data.queues[1]).toMatchObject({ waitingCount: 0, waitingEntries: [], nextWaitingEstimatedWaitMinutes: null, activeEntries: [{ id: occupied.id, counterId: occupied.counterId, status: 'SERVING' }] });
      expect(counters[1]).toEqual({ id: occupied.counterId, code: 'S', name: 'Counter S', eligibleQueueIds: [s.id], busy: true, occupant: { queueId: s.id, entryId: occupied.id } });
    }
  }
});

test('S2-TEST-09: assignment revocation removes the queue and its counter from the same session', async () => {
  const actor = await f.actor('OPERATOR');
  const s = await f.useS();
  await assign(actor, f.queue, s);
  const waiting = await f.entry();
  const initial = await get('/operator/dashboard', actor);
  await db.operatorQueueAssignment.delete({ where: { operatorId_queueId: { operatorId: actor.id, queueId: f.queue.id } } });
  const before = await f.state();
  const desk = await get(`/operator/queues/${f.queue.id}/desk`, actor);
  const call = await request(app).post(`/api/v1/operator/queues/${f.queue.id}/call-next`)
    .set('Cookie', actor.cookie).set('Origin', origin).send({ counterId: f.counterId, expectedEntryId: waiting.id });
  for (const response of [desk, call]) {
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('QUEUE_ACCESS_DENIED');
  }
  expect((await get(`/operator/queues/${s.id}/desk`, actor)).status).toBe(200);
  expect(await f.state()).toEqual(before);
  expect(initial.status).toBe(200);
  expect(initial.body.data.queues.map((row: { code: string }) => row.code)).toEqual(['R', 'S']);
  const updated = await get('/operator/dashboard', actor);
  expect(updated.status).toBe(200);
  expect(updated.body.data.queues.map((row: { code: string }) => row.code)).toEqual(['S']);
  expect(updated.body.data.counters.map((row: { code: string }) => row.code)).toEqual(['S']);
});

async function estimate(entry: { id: string }, position: number | null, estimatedWaitMinutes: number | null) {
  for (const path of ['/customer/entries/latest', `/customer/entries/${entry.id}`]) {
    const response = await get(path, f.customer);
    expect(response.status).toBe(200);
    expect.soft(response.body.data, path).toMatchObject({ id: entry.id, position, estimatedWaitMinutes });
    expect.soft(response.body.data, path).toHaveProperty('cancelledAt');
    expect.soft(response.body.data, path).toHaveProperty('noShowAt');
  }
}

test('S2-TEST-21: FIFO position excludes terminal rows and foreign queue waiters, with fallback until five valid samples', async () => {
  const s = await f.useS();
  await f.entry('WAITING', await f.actor(), s);
  await f.entry('WAITING', await f.actor(), f.queue, 4n);
  await f.entry('WAITING', await f.actor(), f.queue, 7n);
  await f.entry('CANCELLED', await f.actor(), f.queue, 2n);
  const target = await f.entry('WAITING', f.customer, f.queue, 10n);
  for (let i = 0; i < 4; i++) await history(8, BigInt(11 + i));
  await history(0, 15n);
  await history(8, 16n, ago(-1));
  await history(8, 2n, ago(30), s);
  await estimate(target, 3, 20);
  await history(8, 17n, asOf);
  await estimate(target, 3, 16);
});

test('S2-TEST-21: mean uses the latest twenty qualifying completions and rounds the final estimate up', async () => {
  const target = await f.entry('WAITING', f.customer, f.queue, 2n);
  await f.entry('WAITING', await f.actor(), f.queue, 1n);
  for (let i = 0; i < 20; i++) await history(i === 19 ? 9 : 8, BigInt(3 + i), ago(20 + i));
  await history(100, 23n, ago(90));
  await history(0, 24n, ago(1));
  await estimate(target, 2, 9);
});

test.each([
  ['SERVING', 4, 6], ['SERVING', 11, 0], ['CALLED', 2, 13], ['CALLED', 5, 10],
] as const)('S2-TEST-22: %s at %i elapsed minutes gives %i ETA without releasing occupancy', async (status, elapsed, eta) => {
  const occupant = await f.entry(status, await f.actor());
  await db.queueEntry.update({ where: { id: occupant.id }, data: {
    calledAt: ago(elapsed + (status === 'SERVING' ? 1 : 0)), servingAt: status === 'SERVING' ? ago(elapsed) : null,
  } });
  const target = await f.entry('WAITING', f.customer, f.queue, 2n);
  const initial = await f.state();
  await estimate(target, 1, eta);
  expect(await f.state()).toEqual(initial);
});

test.each(['PAUSED', 'CLOSED', 'unprovisioned'] as const)('S2-TEST-22: %s queue retains position with null ETA', async state => {
  const queue = state === 'unprovisioned' ? await f.newQueue() : f.queue;
  if (state === 'unprovisioned') await db.serviceCounter.deleteMany({ where: { queueId: queue.id } });
  else await db.queue.update({ where: { id: queue.id }, data: { state } });
  await estimate(await f.entry('WAITING', f.customer, queue), 1, null);
});

test.each(['CALLED', 'SERVING', 'COMPLETED', 'CANCELLED', 'NO_SHOW'] as const)('S2-TEST-23: %s has explicit null position and ETA', async status => {
  const row = await f.entry(status);
  await db.queueEntry.update({ where: { id: row.id }, data: {
    calledAt: status === 'CANCELLED' ? null : ago(7),
    servingAt: status === 'SERVING' || status === 'COMPLETED' ? ago(5) : null,
    completedAt: status === 'COMPLETED' ? ago(2) : null,
    cancelledAt: status === 'CANCELLED' ? ago(2) : null,
    noShowAt: status === 'NO_SHOW' ? ago(2) : null,
  } });
  await estimate(row, null, null);
});

test('S2-TEST-22/23/24: foreign occupancy does not delay R and private ETA does not leak', async () => {
  const s = await f.useS();
  const other = await f.actor();
  await alignSession(other);
  const occupant = await f.entry('CALLED', other, s);
  await db.queueEntry.update({ where: { id: occupant.id }, data: { calledAt: ago(1) } });
  const target = await f.entry();
  const foreign = await get(`/customer/entries/${target.id}`, other);
  expect(foreign.status).toBe(404);
  expect(foreign.body.error.code).toBe('ENTRY_NOT_FOUND');
  const board = await get('/public/queues/R/board');
  expect(board.status).toBe(200);
  expect(board.body.data).toEqual({ queueCode: 'R', calledNumber: null, serviceState: null, waitingCount: 1, activeEntries: [] });
  await estimate(target, 1, 0);
  const own = await get('/customer/entries/latest', f.customer);
  expect(Object.keys(own.body.data).sort()).toEqual([
    'calledAt', 'cancelledAt', 'completedAt', 'displayNumber', 'estimatedWaitMinutes', 'id', 'joinedAt',
    'noShowAt', 'partySize', 'position', 'queueCode', 'servingAt', 'status',
  ]);
});

test('S2-TEST-23: fresh owner reads reflect predecessor cancellation, call, and committed no-show', async () => {
  const operator = await f.actor('OPERATOR');
  await assign(operator, f.queue);
  const head = await f.entry('WAITING', await f.actor(), f.queue, 1n);
  const next = await f.entry('WAITING', await f.actor(), f.queue, 2n);
  const target = await f.entry('WAITING', f.customer, f.queue, 3n);
  const post = (path: string, body: object) => request(app).post('/api/v1' + path)
    .set('Cookie', operator.cookie).set('Origin', origin).send(body);

  await estimate(target, 3, 20);
  expect((await post(`/operator/entries/${head.id}/cancel`, { reason: 'Customer requested cancellation' })).status).toBe(200);
  await estimate(target, 2, 10);
  expect((await post(`/operator/queues/${f.queue.id}/call-next`, { counterId: f.counterId, expectedEntryId: next.id })).status).toBe(200);
  // Pin the persisted call time for the exact manual no-show boundary.
  await db.queueEntry.update({ where: { id: next.id }, data: { calledAt: ago(5) } });
  await estimate(target, 1, 10);
  expect((await post(`/operator/entries/${next.id}/no-show`, {})).status).toBe(200);
  await estimate(target, 1, 0);
});

test('S2-TEST-09/23: dashboard and owner agree on the waiting head ETA before and after service completion', async () => {
  const operator = await f.actor('OPERATOR');
  await assign(operator, f.queue);
  const reference = new Date();
  const snapshotApp = createApp({ db, webOrigin: origin, now: () => reference });
  const active = await f.entry('SERVING', await f.actor(), f.queue, 1n);
  await db.queueEntry.update({ where: { id: active.id }, data: {
    joinedAt: new Date(reference.getTime() - 6 * minute),
    calledAt: new Date(reference.getTime() - 5 * minute),
    servingAt: new Date(reference.getTime() - 4 * minute),
  } });
  const head = await f.entry('WAITING', f.customer, f.queue, 2n);
  const dashboard = () => request(snapshotApp).get('/api/v1/operator/dashboard').set('Cookie', operator.cookie);
  const detail = () => request(snapshotApp).get(`/api/v1/customer/entries/${head.id}`).set('Cookie', f.customer.cookie);

  const initial = await dashboard();
  expect(initial.status).toBe(200);
  expect(initial.body.data).toMatchObject({
    asOf: reference.toISOString(),
    queues: [{ nextWaitingEstimatedWaitMinutes: 6, activeEntries: [{ id: active.id }] }],
    counters: [{ busy: true, occupant: { queueId: f.queue.id, entryId: active.id } }],
  });
  const initialDetail = await detail();
  expect(initialDetail.status).toBe(200);
  expect(initialDetail.body.data).toMatchObject({ position: 1, estimatedWaitMinutes: 6 });

  const completed = await request(snapshotApp).post(`/api/v1/operator/entries/${active.id}/complete`)
    .set('Cookie', operator.cookie).set('Origin', origin).send({});
  expect(completed.status).toBe(200);
  expect(completed.body.data).toMatchObject({ status: 'COMPLETED', counterId: f.counterId });

  const refreshed = await dashboard();
  expect(refreshed.status).toBe(200);
  expect(refreshed.body.data).toMatchObject({
    queues: [{ nextWaitingEstimatedWaitMinutes: 0, activeEntries: [] }],
    counters: [{ busy: false, occupant: null }],
  });
  const refreshedDetail = await detail();
  expect(refreshedDetail.status).toBe(200);
  expect(refreshedDetail.body.data).toMatchObject({ position: 1, estimatedWaitMinutes: 0 });
});
