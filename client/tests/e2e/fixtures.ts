import { test as base, type Browser } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { fork, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { PrismaClient } from '../../../server/node_modules/@prisma/client/index.js';
import { testDatabaseUrl } from '../../../server/src/infrastructure/test-database';
import { clearBrowserDatabase, stopBrowserApiSessions } from '../../../server/tests/support/fixture-cleanup';
import { seed } from '../../../server/prisma/seed';
export { expect, type Page, type BrowserContext } from '@playwright/test';

async function stopApi(child: ChildProcess | undefined) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  // There is no shutdown handler in the test-only API. Waiting for process exit
  // prevents aborted HTTP handlers from continuing database work after cleanup.
  child.kill('SIGTERM');
  await exited;
}
async function closeContexts(browser: Browser) {
  await Promise.all(browser.contexts().map(async context => {
    // Cancel deferred route handlers rather than allowing them to send requests
    // against the next test's API process on this same port.
    await context.unrouteAll({ behavior: 'ignoreErrors' });
    await context.close({ reason: 'Isolated test cleanup' });
  }));
}
export const test = base.extend<{ isolatedApplication: { quiesce: () => Promise<void> }; quiesce: () => Promise<void> }>({
  quiesce: async ({ isolatedApplication }, use) => { await use(isolatedApplication.quiesce); },
  isolatedApplication: [async ({ browser, baseURL }, use, info) => {
    assert.equal(info.config.workers, 1, 'The shared browser database requires exactly one worker.');
    const datasourceUrl = testDatabaseUrl(process.env.TEST_DATABASE_URL, process.env.DATABASE_URL);
    const database = new PrismaClient({ datasourceUrl });
    const applicationName = 'e2e_api_' + randomUUID().replaceAll('-', '');
    let child: ChildProcess | undefined;
    let stopped: Promise<void> | undefined;
    const quiesce = () => stopped ??= (async () => {
      try { await closeContexts(browser); } finally {
        await stopApi(child);
        await stopBrowserApiSessions(database, applicationName);
      }
    })();
    try {
      // The API is not running here. Never reset a database while writers live.
      await clearBrowserDatabase(database);
      await seed(database);
      const queues = await database.queue.findMany({ orderBy: { code: 'asc' }, include: { counters: true } });
      assert.deepEqual(queues.map(q => [q.code, q.state, q.lastSequence, q.counters.map(c => c.code)]), [
        ['R', 'OPEN', 0n, ['R']], ['S', 'OPEN', 0n, ['S']],
      ]);
      const expected = process.env.BROWSER_TEST_DATABASE;
      child = fork(fileURLToPath(new URL('../../../server/scripts/e2e-server.ts', import.meta.url)), [], {
        cwd: fileURLToPath(new URL('../../../server/', import.meta.url)),
        execArgv: ['--import', 'tsx'], stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
        env: { ...process.env, PORT: process.env.E2E_API_PORT ?? '3000', WEB_ORIGIN: baseURL!, E2E_API_SESSION: applicationName },
      });
      await new Promise<void>((resolve, reject) => {
        const api = child!;
        const onExit = () => reject(new Error('Isolated browser API exited before readiness.'));
        api.once('exit', onExit); api.once('error', reject);
        api.once('message', message => {
          if (typeof message !== 'object' || message === null || !('type' in message) || message.type !== 'e2e-ready'
            || !('database' in message) || message.database !== expected || !('applicationName' in message) || message.applicationName !== applicationName) {
            reject(new Error('Isolated browser API readiness/database mismatch.')); return;
          }
          api.off('exit', onExit); resolve();
        });
      });
      await use({ quiesce });
    } finally {
      try {
        await quiesce();
        await clearBrowserDatabase(database);
      } finally { await database.$disconnect(); }
    }
  }, { auto: true }],
});
