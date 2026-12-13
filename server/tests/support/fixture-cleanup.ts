import type { PrismaClient } from '@prisma/client';
import { testDatabaseUrl } from '../../src/infrastructure/test-database.js';

/** Validate the connected database, not merely an unrelated environment variable. */
export async function assertFixtureDatabase(client: PrismaClient) {
  const url = testDatabaseUrl(process.env.TEST_DATABASE_URL, undefined);
  const expected = decodeURIComponent(new URL(url).pathname.slice(1));
  const [actual] = await client.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  if (actual?.name !== expected) throw new Error('Fixture client is not connected to the configured test database.');
  return expected;
}

interface CleanupScope { userIds: string[]; queueIds?: string[]; snapshots?: { id: string; lastSequence: bigint; state: 'OPEN' | 'PAUSED' | 'CLOSED' }[] }
/** Call only after browser/API writers have stopped, or after awaited API calls. */
export async function cleanupFixture(client: PrismaClient, { userIds, queueIds = [], snapshots = [] }: CleanupScope) {
  await assertFixtureDatabase(client);
  await client.$transaction(async tx => {
    await tx.queueEvent.deleteMany({ where: { OR: [
      { actorId: { in: userIds } }, { entry: { customerId: { in: userIds } } }, { entry: { queueId: { in: queueIds } } },
    ] } });
    await tx.accountActivity.deleteMany({ where: { OR: [{ actorId: { in: userIds } }, { targetUserId: { in: userIds } }] } });
    await tx.queueEntry.deleteMany({ where: { OR: [{ customerId: { in: userIds } }, { queueId: { in: queueIds } }] } });
    await tx.session.deleteMany({ where: { userId: { in: userIds } } });
    await tx.operatorQueueAssignment.deleteMany({ where: { OR: [{ operatorId: { in: userIds } }, { queueId: { in: queueIds } }] } });
    await tx.serviceCounter.deleteMany({ where: { queueId: { in: queueIds } } });
    await tx.queue.deleteMany({ where: { id: { in: queueIds } } });
    await tx.user.deleteMany({ where: { id: { in: userIds } } });
    for (const row of snapshots) await tx.queue.update({ where: { id: row.id }, data: { lastSequence: row.lastSequence, state: row.state } });
  });
}

/** Only the browser runner's generated, disposable DB can be cleared wholesale. */
export async function assertBrowserDatabase(client: PrismaClient) {
  const expected = process.env.BROWSER_TEST_DATABASE;
  if (process.env.NODE_ENV !== 'test' || !expected || !/^browser_[a-f0-9]{32}_test$/.test(expected)) {
    throw new Error('Browser cleanup requires a database owned by the isolated browser runner.');
  }
  if (await assertFixtureDatabase(client) !== expected) throw new Error('Browser cleanup database ownership mismatch.');
  return expected;
}

/** Finish backend work too, including statements still running after Node exits. */
export async function stopBrowserApiSessions(client: PrismaClient, applicationName: string) {
  const expected = await assertBrowserDatabase(client);
  if (!/^e2e_api_[a-f0-9]{32}$/.test(applicationName)) throw new Error('Invalid owned browser API session name.');
  const rows = await client.$queryRaw<{ terminated: boolean }[]>`
    SELECT pg_terminate_backend(pid, 1000) AS terminated FROM pg_stat_activity
    WHERE datname = ${expected} AND application_name = ${applicationName} AND pid <> pg_backend_pid()
  `;
  if (rows.some(row => !row.terminated)) throw new Error('Browser API database session did not terminate.');
}

export async function clearBrowserDatabase(client: PrismaClient) {
  const expected = await assertBrowserDatabase(client);
  const [writers] = await client.$queryRaw<{ count: bigint }[]>`
    SELECT count(*) FROM pg_stat_activity WHERE datname = ${expected}
      AND application_name ~ '^e2e_api_[a-f0-9]{32}$'
  `;
  if (writers.count !== 0n) throw new Error('Stop browser API writers before clearing test data.');
  await client.$transaction(async tx => {
    await tx.queueEvent.deleteMany();
    await tx.accountActivity.deleteMany();
    await tx.queueEntry.deleteMany();
    await tx.session.deleteMany();
    await tx.operatorQueueAssignment.deleteMany();
    await tx.serviceCounter.deleteMany();
    await tx.queue.deleteMany();
    await tx.user.deleteMany();
    await tx.accountRateBucket.deleteMany();
  });
}
