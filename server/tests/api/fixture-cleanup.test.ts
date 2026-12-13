import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { db, fixture, setup } from '../support/queue-fixture.js';

beforeAll(setup);
afterAll(() => db.$disconnect());

test('fixture cleanup removes audit references to an actor on another fixture entry', async () => {
  const actorFixture = await fixture(); const ownerFixture = await fixture();
  const entry = await ownerFixture.entry();
  const event = await db.queueEvent.create({ data: { entryId: entry.id, actorId: actorFixture.customer.id, eventType: 'JOINED', toStatus: 'WAITING' } });
  try {
    await actorFixture.clean();
    expect(await db.user.findUnique({ where: { id: actorFixture.customer.id } })).toBeNull();
    expect(await db.queueEntry.findUnique({ where: { id: entry.id } })).not.toBeNull();
    expect(await db.queueEvent.findUnique({ where: { id: event.id } })).toBeNull();
  } finally {
    await db.queueEvent.deleteMany({ where: { id: event.id } });
    await actorFixture.clean(); await ownerFixture.clean();
  }
});

test('fixture cleanup removes account activity actor and target references before users', async () => {
  const f = await fixture();
  const manager = await db.user.create({ data: { email: `${randomUUID()}@example.test`, displayName: 'Fixture Manager', role: 'MANAGER', passwordHash: 'synthetic hash' } });
  const event = await db.accountActivity.create({ data: { actorId: manager.id, targetUserId: f.customer.id,
    actorDisplayName: manager.displayName, actorEmail: manager.email, targetDisplayName: 'Fixture customer', targetEmail: 'fixture@example.test', action: 'PROFILE_UPDATED', before: {}, after: {} } });
  try {
    await f.clean();
    expect(await db.accountActivity.findUnique({ where: { id: event.id } })).toBeNull();
    expect(await db.user.findUnique({ where: { id: manager.id } })).not.toBeNull();
  } finally {
    await db.accountActivity.deleteMany({ where: { id: event.id } });
    await f.clean(); await db.user.deleteMany({ where: { id: manager.id } });
  }
});

test('fixture cleanup rolls every deletion back when a later cleanup operation fails', async () => {
  const f = await fixture(); const entry = await f.entry();
  const event = await db.queueEvent.create({ data: { entryId: entry.id, actorId: f.customer.id, eventType: 'JOINED', toStatus: 'WAITING' } });
  const suffix = randomUUID().replaceAll('-', '');
  const fn = `reject_fixture_cleanup_${suffix}`; const trigger = `fixture_cleanup_${suffix}`;
  await db.$executeRawUnsafe(`CREATE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic cleanup failure'; END $$`);
  try {
    await db.$executeRawUnsafe(`CREATE TRIGGER ${trigger} BEFORE DELETE ON users FOR EACH ROW EXECUTE FUNCTION ${fn}()`);
    await expect(f.clean()).rejects.toThrow();
    expect(await db.queueEvent.findUnique({ where: { id: event.id } })).not.toBeNull();
    expect(await db.queueEntry.findUnique({ where: { id: entry.id } })).not.toBeNull();
    expect(await db.session.count({ where: { userId: f.customer.id } })).toBe(1);
    expect(await db.user.findUnique({ where: { id: f.customer.id } })).not.toBeNull();
  } finally {
    await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${trigger} ON users`);
    await db.$executeRawUnsafe(`DROP FUNCTION ${fn}()`); await f.clean();
  }
});

test('fixture cleanup handles an account activity actor and owned queues without deleting foreign users', async () => {
  const actor = await fixture(); const owner = await fixture();
  await db.user.update({ where: { id: actor.customer.id }, data: { role: 'MANAGER' } });
  const queue = await actor.newQueue();
  const entry = await owner.entry('WAITING', owner.customer, queue);
  const activity = await db.accountActivity.create({ data: { actorId: actor.customer.id, targetUserId: owner.customer.id,
    actorDisplayName: 'Fixture manager', actorEmail: 'fixture-manager@example.test', targetDisplayName: 'Foreign target', targetEmail: 'foreign@example.test', action: 'PROFILE_UPDATED', before: {}, after: {} } });
  try {
    await actor.clean();
    expect(await db.accountActivity.findUnique({ where: { id: activity.id } })).toBeNull();
    expect(await db.queueEntry.findUnique({ where: { id: entry.id } })).toBeNull();
    expect(await db.serviceCounter.count({ where: { queueId: queue.id } })).toBe(0);
    expect(await db.queue.findUnique({ where: { id: queue.id } })).toBeNull();
    expect(await db.user.findUnique({ where: { id: owner.customer.id } })).not.toBeNull();
    await actor.clean(); // teardown is safe when invoked again after partial failures
  } finally { await actor.clean(); await owner.clean(); }
});

test('entry foreign keys reject a late audit between separate cleanup statements', async () => {
  const f = await fixture(); const entry = await f.entry();
  const { PrismaClient } = await import('@prisma/client');
  const writer = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    // Deterministic interleaving of the old event-delete / entry-delete gap.
    await db.queueEvent.deleteMany({ where: { entryId: entry.id } });
    await writer.queueEvent.create({ data: { entryId: entry.id, actorId: f.customer.id, eventType: 'JOINED', toStatus: 'WAITING' } });
    await expect(db.queueEntry.deleteMany({ where: { id: entry.id } })).rejects.toThrow('queue_events_entry_id_fkey');
    expect(await db.queueEntry.findUnique({ where: { id: entry.id } })).not.toBeNull();
    await f.clean();
    expect(await db.queueEvent.count({ where: { entryId: entry.id } })).toBe(0);
  } finally { await writer.$disconnect(); await f.clean(); }
});
