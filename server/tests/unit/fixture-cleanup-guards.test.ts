import { afterEach, expect, test, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { cleanupFixture, clearBrowserDatabase } from '../support/fixture-cleanup.js';
function client(name: string) {
  return { $queryRaw: vi.fn().mockResolvedValue([{ name }]), $transaction: vi.fn() };
}
afterEach(() => vi.unstubAllEnvs());
test('cleanup rejects non-test URLs before issuing a query or mutation', async () => {
  vi.stubEnv('TEST_DATABASE_URL', 'postgresql://test:synthetic@localhost/production');
  const db = client('production');
  await expect(cleanupFixture(db as unknown as PrismaClient, { userIds: [] })).rejects.toThrow('must end in _test');
  expect(db.$queryRaw).not.toHaveBeenCalled(); expect(db.$transaction).not.toHaveBeenCalled();
});
test('a safe environment variable cannot authorize cleanup on a different connected database', async () => {
  vi.stubEnv('TEST_DATABASE_URL', 'postgresql://test:synthetic@localhost/admin_test');
  const db = client('production');
  await expect(cleanupFixture(db as unknown as PrismaClient, { userIds: [] })).rejects.toThrow('not connected');
  expect(db.$transaction).not.toHaveBeenCalled();
});
test('whole-browser cleanup rejects a configured admin test DB not owned by the run', async () => {
  vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('BROWSER_TEST_DATABASE', 'admin_test');
  const db = client('admin_test');
  await expect(clearBrowserDatabase(db as unknown as PrismaClient)).rejects.toThrow('owned by');
  expect(db.$queryRaw).not.toHaveBeenCalled(); expect(db.$transaction).not.toHaveBeenCalled();
});
test('whole-browser cleanup rejects a generated name pointing at another test DB', async () => {
  vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('BROWSER_TEST_DATABASE', 'browser_' + 'a'.repeat(32) + '_test');
  vi.stubEnv('TEST_DATABASE_URL', 'postgresql://test:synthetic@localhost/other_test');
  const db = client('other_test');
  await expect(clearBrowserDatabase(db as unknown as PrismaClient)).rejects.toThrow('ownership mismatch');
  expect(db.$transaction).not.toHaveBeenCalled();
});
test('whole-browser cleanup rejects production NODE_ENV even for generated names', async () => {
  vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('BROWSER_TEST_DATABASE', 'browser_' + 'a'.repeat(32) + '_test');
  const db = client('browser_' + 'a'.repeat(32) + '_test');
  await expect(clearBrowserDatabase(db as unknown as PrismaClient)).rejects.toThrow('owned by');
  expect(db.$transaction).not.toHaveBeenCalled();
});

test('browser reset refuses to delete rows while an owned API writer is still connected', async () => {
  const name = 'browser_' + 'a'.repeat(32) + '_test';
  vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('BROWSER_TEST_DATABASE', name);
  vi.stubEnv('TEST_DATABASE_URL', 'postgresql://test:synthetic@localhost/' + name);
  const db = client(name); db.$queryRaw.mockResolvedValueOnce([{ name }]).mockResolvedValueOnce([{ count: 1n }]);
  await expect(clearBrowserDatabase(db as unknown as PrismaClient)).rejects.toThrow('Stop browser API writers');
  expect(db.$transaction).not.toHaveBeenCalled();
});
test('session cleanup refuses arbitrary application names before issuing termination', async () => {
  const { stopBrowserApiSessions } = await import('../support/fixture-cleanup.js');
  const name = 'browser_' + 'a'.repeat(32) + '_test';
  vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('BROWSER_TEST_DATABASE', name);
  vi.stubEnv('TEST_DATABASE_URL', 'postgresql://test:synthetic@localhost/' + name);
  const db = client(name);
  await expect(stopBrowserApiSessions(db as unknown as PrismaClient, 'production')).rejects.toThrow('Invalid owned');
  expect(db.$queryRaw).toHaveBeenCalledTimes(1); expect(db.$transaction).not.toHaveBeenCalled();
});
