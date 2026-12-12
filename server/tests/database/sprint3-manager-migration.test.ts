import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { expect, test } from 'vitest';
import { testDatabaseUrl } from '../../src/infrastructure/test-database.js';
import { seed } from '../../prisma/seed.js';

const base = testDatabaseUrl(process.env.TEST_DATABASE_URL, process.env.DATABASE_URL);
test('TEST-44 Manager migration preserves populated users, sessions, queues, assignments, entries and lifecycle audit', async () => {
  const admin = new PrismaClient({ datasourceUrl: base });
  const name = `manager_migration_${randomUUID().replaceAll('-', '')}_test`;
  const target = new URL(base); target.pathname = '/' + name;
  let db: PrismaClient | undefined;
  try {
    await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
    db = new PrismaClient({ datasourceUrl: target.toString() });
    function sql(file: string) { execFileSync('psql', [target.toString(), '-X', '-v', 'ON_ERROR_STOP=1'], { input: readFileSync(file, 'utf8'), stdio: 'pipe' }); }
    for (const migration of ['0001_foundation', '0002_immutable_queue_sequence', '0003_service_counters', '0004_customer_signup_foundation', '0005_profile_manager_role']) sql(`prisma/migrations/${migration}/migration.sql`);
    await seed(db, { DEMO_CUSTOMER_PASSWORD: 'Synthetic password 2026', DEMO_OPERATOR_PASSWORD: 'Synthetic password 2026' });
    const customer = await db.user.findUniqueOrThrow({ where: { email: 'customer.a@example.test' } });
    const queue = await db.queue.findUniqueOrThrow({ where: { code: 'R' } });
    await db.session.create({ data: { userId: customer.id, tokenHash: 'a'.repeat(64), expiresAt: new Date('2099-01-01') } });
    const entry = await db.queueEntry.create({ data: { customerId: customer.id, queueId: queue.id, sequence: 1, displayNumber: 'R-0001', partySize: 2, status: 'COMPLETED' } });
    await db.queueEvent.create({ data: { entryId: entry.id, actorId: customer.id, eventType: 'LEGACY', toStatus: 'COMPLETED' } });
    const snapshot = async () => ({ users: await db!.user.findMany({ orderBy: { id: 'asc' } }), sessions: await db!.session.findMany(), queues: await db!.queue.findMany({ orderBy: { id: 'asc' } }), counters: await db!.serviceCounter.findMany({ orderBy: { id: 'asc' } }), assignments: await db!.operatorQueueAssignment.findMany({ orderBy: [{ operatorId: 'asc' }, { queueId: 'asc' }] }), entries: await db!.queueEntry.findMany(), events: await db!.queueEvent.findMany() });
    const before = await snapshot();
    sql('prisma/migrations/0006_manager_account_activity/migration.sql');
    expect(await snapshot()).toEqual(before);
    expect(await db.accountActivity.count()).toBe(0);
    await db.$disconnect(); db = new PrismaClient({ datasourceUrl: target.toString() });
    expect(await snapshot()).toEqual(before);
  } finally {
    await db?.$disconnect();
    await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin.$disconnect();
  }
});
