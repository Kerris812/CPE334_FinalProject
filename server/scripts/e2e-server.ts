import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { testDatabaseUrl } from '../src/infrastructure/test-database.js';

const url = testDatabaseUrl(process.env.TEST_DATABASE_URL, process.env.DATABASE_URL);
const name = decodeURIComponent(new URL(url).pathname.slice(1));
if (process.env.NODE_ENV !== 'test' || name !== process.env.BROWSER_TEST_DATABASE
  || !/^browser_[a-f0-9]{32}_test$/.test(name) || !process.send) {
  throw new Error('Start the browser API only through its isolated Playwright fixture.');
}
const applicationName = process.env.E2E_API_SESSION;
if (!applicationName || !/^e2e_api_[a-f0-9]{32}$/.test(applicationName)) throw new Error('Invalid browser API session ownership.');
const connection = new URL(url); connection.searchParams.set('application_name', applicationName);
process.env.DATABASE_URL = connection.toString();
process.env.COOKIE_SECURE = 'false';
// A fresh API lifetime and limiter key per test; all requests within that test
// still use the real shared PostgreSQL limiter and the same key.
process.env.ACCOUNT_RATE_SECRET = randomBytes(32).toString('hex');
process.env.ACCOUNT_RATE_IP_MODE = 'direct';
const { createApp } = await import('../src/app.js');
const db = new PrismaClient({ datasourceUrl: connection.toString() });
const [actual] = await db.$queryRaw<{ name: string; application: string }[]>`SELECT current_database() AS name, current_setting('application_name') AS application`;
if (actual?.name !== name || actual.application !== applicationName) throw new Error('Browser API database mismatch.');
const port = Number(process.env.PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid browser API port.');
// Exit when the owning Playwright worker dies too; never orphan a test writer.
process.once('disconnect', () => process.exit(0));
createApp({ db, webOrigin: process.env.WEB_ORIGIN }).listen(port, '127.0.0.1', () => {
  process.send!({ type: 'e2e-ready', database: actual.name, applicationName });
}).on('error', () => process.exit(1));
