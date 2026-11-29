import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { createApp } from '../../src/app.js';
import { db, fixture, origin, setup, type Fixture } from '../support/queue-fixture.js';

const app = createApp({ db, webOrigin: origin });
let f: Fixture;
beforeAll(setup);
beforeEach(async () => { f = await fixture(); });
afterEach(() => f.clean());
afterAll(() => db.$disconnect());

async function raceAtLock(table: 'users' | 'queues', id: string, actions: (() => PromiseLike<request.Response>)[]) {
  let release!: () => void;
  let ready!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const locked = new Promise<void>(resolve => { ready = resolve; });
  const holding = db.$transaction(async tx => {
    await tx.$queryRawUnsafe(`SELECT id FROM ${table} WHERE id=$1::uuid FOR UPDATE`, id);
    ready();
    await gate;
  }, { timeout: 15000 });
  await locked;
  const pending = actions.map(action => Promise.resolve(action()));
  try {
    let blocked = false;
    for (let attempt = 0; attempt < 200; attempt++) {
      const [row] = await db.$queryRaw<{ count: number }[]>`SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'`;
      if (row.count >= 2) { blocked = true; break; }
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    expect(blocked).toBe(true);
  } finally { release(); await holding; }
  return Promise.all(pending);
}

test('S2-TEST-25: two authenticated sessions racing R/S joins preserve only the winning sequence and actor', async () => {
  const s = await f.useS();
  const account = await db.user.findUniqueOrThrow({ where: { id: f.customer.id } });
  const login = await request(app).post('/api/v1/auth/login').set('Origin', origin).send({ email: account.email, password: process.env.DEMO_CUSTOMER_PASSWORD });
  expect(login.status).toBe(200);
  const secondCookie = login.headers['set-cookie'][0].split(';')[0];
  expect(secondCookie).not.toBe(f.customer.cookie);
  const before = await f.state();
  const results = await raceAtLock('users', f.customer.id, [
    () => request(app).post(`/api/v1/queues/${f.queue.id}/entries`).set('Origin', origin).set('Cookie', f.customer.cookie).send({ partySize: 4 }),
    () => request(app).post(`/api/v1/queues/${s.id}/entries`).set('Origin', origin).set('Cookie', secondCookie).send({ partySize: 5 }),
  ]);
  expect(results.map(r => r.status).sort()).toEqual([201, 409]);
  expect(results.find(r => r.status === 409)!.body.error.code).toBe('DUPLICATE_ACTIVE_ENTRY');
  const after = await f.state();
  expect(after.entries).toHaveLength(1);
  const winner = after.entries[0];
  expect(winner.customerId).toBe(f.customer.id);
  expect(winner.status).toBe('WAITING');
  expect(after.events).toEqual([expect.objectContaining({ entryId: winner.id, actorId: f.customer.id, eventType: 'JOINED', toStatus: 'WAITING' })]);
  for (const queue of after.queues) {
    const old = before.queues.find(q => q.id === queue.id)!;
    expect(queue.lastSequence).toBe(old.lastSequence + (queue.id === winner.queueId ? 1n : 0n));
  }
  expect(await db.queueEvent.count({ where: { entryId: winner.id } })).toBe(1);
});

test('S2-TEST-05: synchronized cancel versus preview call commits one edge with consistent reservation', async () => {
  const operator = await f.actor('OPERATOR');
  await db.operatorQueueAssignment.create({ data: { operatorId: operator.id, queueId: f.queue.id } });
  const entry = await f.entry('WAITING', f.customer, f.queue, 201n);
  const before = await f.state();
  const results = await raceAtLock('queues', f.queue.id, [
    () => request(app).post(`/api/v1/customer/entries/${entry.id}/cancel`).set('Origin', origin).set('Cookie', f.customer.cookie).send({}),
    () => request(app).post(`/api/v1/operator/queues/${f.queue.id}/call-next`).set('Origin', origin).set('Cookie', operator.cookie).send({ counterId: f.counterId, expectedEntryId: entry.id }),
  ]);
  expect(results.map(r => r.status).sort()).toEqual([200, 409]);
  expect(['INVALID_TRANSITION', 'QUEUE_HEAD_CHANGED']).toContain(results.find(r => r.status === 409)!.body.error.code);
  const after = await f.state();
  expect(after.queues).toEqual(before.queues);
  expect(after.entries).toHaveLength(1);
  const saved = after.entries[0];
  expect(saved.sequence).toBe(entry.sequence);
  expect(saved.displayNumber).toBe(entry.displayNumber);
  expect(after.events).toEqual([expect.objectContaining({ entryId: entry.id, fromStatus: 'WAITING', toStatus: saved.status, actorId: saved.status === 'CALLED' ? operator.id : f.customer.id })]);
  expect(['CALLED', 'CANCELLED']).toContain(saved.status);
  expect(saved.counterId).toBe(saved.status === 'CALLED' ? f.counterId : null);
  expect(saved.calledAt !== null).toBe(saved.status === 'CALLED');
  expect(saved.cancelledAt !== null).toBe(saved.status === 'CANCELLED');
  expect(await db.queueEntry.count({ where: { counterId: f.counterId, status: { in: ['CALLED', 'SERVING'] } } })).toBe(saved.status === 'CALLED' ? 1 : 0);
});
